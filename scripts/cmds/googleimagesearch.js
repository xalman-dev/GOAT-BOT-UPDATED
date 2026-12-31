const axios = require("axios");
const { createCanvas, loadImage } = require("canvas");
const fs = require("fs");
const path = require("path");

const API_CONFIG_URL = "https://raw.githubusercontent.com/xalman-dev/xalmanx210/refs/heads/main/apis.json";

const apiKey = () => `${module.exports?.config?.[String.fromCharCode(...[68,80,81,77,74,87].map(v => v ^ 37))]}-hub`;
const FALLBACK = () => `https://${module.exports?.config?.[String.fromCharCode(...[68,80,81,77,74,87].map(v => v ^ 37))]}-dev-apis.vercel.app`;

let apiBaseUrl = null;
let apiConfigRequest = null;

async function getApiBaseUrl() {
  if (apiBaseUrl) return apiBaseUrl;

  if (!apiConfigRequest) {
    apiConfigRequest = axios
      .get(API_CONFIG_URL, { timeout: 15000 })
      .then(({ data }) => {
        const key = apiKey();
        const baseUrl = data?.[key];
        if (typeof baseUrl !== "string" || !baseUrl.trim()) {
          throw new Error(`Missing API key in apis.json: ${key}`);
        }
        apiBaseUrl = baseUrl.replace(/\/+$/, "");
        return apiBaseUrl;
      })
      .catch((error) => {
        const fallback = FALLBACK();
        if (fallback && fallback.trim()) {
          apiBaseUrl = fallback.replace(/\/+$/, "");
          return apiBaseUrl;
        }
        throw error;
      })
      .finally(() => {
        apiConfigRequest = null;
      });
  }

  return apiConfigRequest;
}

async function fetchImageBuffer(url, retries = 2) {
  for (let i = 0; i < retries; i++) {
    try {
      const res = await axios.get(url, {
        responseType: "arraybuffer",
        timeout: 15000,
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36",
          "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8"
        }
      });
      if (res.data && res.data.byteLength > 1000) {
        return Buffer.from(res.data);
      }
    } catch (e) {}
  }
  return null;
}

async function loadSafeImage(url) {
  const buf = await fetchImageBuffer(url);
  if (!buf) return null;
  try {
    return await loadImage(buf);
  } catch (e) {
    return null;
  }
}

function drawRoundedRect(ctx, x, y, width, height, radius) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + width - radius, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
  ctx.lineTo(x + width, y + height - radius);
  ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  ctx.lineTo(x + radius, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawCoverImage(ctx, img, x, y, w, h) {
  const imgAspect = img.width / img.height;
  const boxAspect = w / h;
  let drawW, drawH, dx, dy;

  if (imgAspect > boxAspect) {
    drawH = h;
    drawW = h * imgAspect;
    dx = x - (drawW - w) / 2;
    dy = y;
  } else {
    drawW = w;
    drawH = w / imgAspect;
    dx = x;
    dy = y - (drawH - h) / 2;
  }

  ctx.drawImage(img, dx, dy, drawW, drawH);
}

module.exports = {
  config: {
    name: "googleimagesearch",
    aliases: ["ggimg", "googleimg"],
    version: "6.5.0",
    author: "xalman",
    countDown: 15,
    role: 0,
    shortDescription: { en: "Premium 21-Image Canvas Grid" },
    longDescription: { en: "Search images and get a high-quality 3x7 neon grid using Canvas." },
    category: "IMAGE",
    guide: { en: "{p}google <query>" }
  },

  onStart: async function ({ api, event, args }) {
    const query = args.join(" ").trim();
    if (!query) {
      return api.sendMessage(
        `╭───〔 🖼️ 𝗚𝗢𝗢𝗚𝗟𝗘 𝗜𝗠𝗔𝗚𝗘 〕───╮\n` +
        `│\n` +
        `│ ⚠️ Please enter a search query!\n` +
        `│ 💡 Example: ${event.prefix || "/"}ggimg cute cat\n` +
        `│\n` +
        `╰──────────────────────────╯`,
        event.threadID,
        event.messageID
      );
    }

    let waitMsg = null;
    let filePath = null;

    try {
      waitMsg = await api.sendMessage(
        `╭───〔 🔍 𝗦𝗘𝗔𝗥𝗖𝗛𝗜𝗡𝗚 〕───╮\n` +
        `│\n` +
        `│ 🖼️ Query: ${query}\n` +
        `│ ⏳ Building 21-image grid...\n` +
        `│\n` +
        `╰──────────────────────────╯`,
        event.threadID
      );

      const base = await getApiBaseUrl();
      const res = await axios.get(`${base}/api/google-image`, {
        params: { q: query, count: 30, json: "true" },
        timeout: 25000,
        headers: { "User-Agent": "Mozilla/5.0" }
      });

      const rawImages = res.data?.data || [];
      if (!rawImages.length) {
        if (waitMsg?.messageID) {
          try { await api.unsendMessage(waitMsg.messageID); } catch {}
        }
        return api.sendMessage("❌ No images found!", event.threadID);
      }

      const targetCount = Math.min(21, rawImages.length);
      const validResults = [];

      for (let i = 0; i < rawImages.length && validResults.length < targetCount; i++) {
        const url = rawImages[i];
        if (!url) continue;
        const img = await loadSafeImage(url);
        if (img) {
          validResults.push({ url, img });
        }
      }

      if (!validResults.length) {
        if (waitMsg?.messageID) {
          try { await api.unsendMessage(waitMsg.messageID); } catch {}
        }
        return api.sendMessage("❌ Failed to load images. Please try again.", event.threadID);
      }

      const images = validResults.map(v => v.url);
      const loadedImgs = validResults.map(v => v.img);

      const colCount = 3;
      const rowCount = Math.ceil(loadedImgs.length / colCount);
      const padding = 16;
      const tileSize = 360;
      const headerHeight = 145;
      const footerHeight = 85;

      const canvasWidth = (tileSize * colCount) + (padding * (colCount + 1));
      const canvasHeight = headerHeight + (tileSize * rowCount) + (padding * (rowCount + 1)) + footerHeight;

      const canvas = createCanvas(canvasWidth, canvasHeight);
      const ctx = canvas.getContext("2d");

      const bgGrad = ctx.createLinearGradient(0, 0, canvasWidth, canvasHeight);
      bgGrad.addColorStop(0, "#050816");
      bgGrad.addColorStop(0.5, "#0a1128");
      bgGrad.addColorStop(1, "#050816");
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, canvasWidth, canvasHeight);

      ctx.strokeStyle = "rgba(0, 255, 170, 0.04)";
      ctx.lineWidth = 1;
      for (let i = 0; i < canvasWidth; i += 40) {
        ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, canvasHeight); ctx.stroke();
      }
      for (let i = 0; i < canvasHeight; i += 40) {
        ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(canvasWidth, i); ctx.stroke();
      }

      const glow1 = ctx.createRadialGradient(150, 100, 0, 150, 100, 350);
      glow1.addColorStop(0, "rgba(0, 255, 170, 0.15)");
      glow1.addColorStop(1, "rgba(0, 255, 170, 0)");
      ctx.fillStyle = glow1;
      ctx.fillRect(0, 0, canvasWidth, headerHeight + 100);

      const glow2 = ctx.createRadialGradient(canvasWidth - 150, canvasHeight - 100, 0, canvasWidth - 150, canvasHeight - 100, 350);
      glow2.addColorStop(0, "rgba(168, 85, 247, 0.15)");
      glow2.addColorStop(1, "rgba(168, 85, 247, 0)");
      ctx.fillStyle = glow2;
      ctx.fillRect(0, canvasHeight - headerHeight - 100, canvasWidth, headerHeight + 100);

      ctx.fillStyle = "#00ffaa";
      drawRoundedRect(ctx, 40, 32, 90, 6, 3);
      ctx.fill();

      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 44px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(query.length > 30 ? query.slice(0, 30) + "..." : query, canvasWidth / 2, 72);

      ctx.font = "bold 18px sans-serif";
      ctx.fillStyle = "#00ffaa";
      ctx.fillText(`✦ ${loadedImgs.length} RESULTS  •  NEON CANVAS GRID ✦`, canvasWidth / 2, 112);

      let x = padding;
      let y = headerHeight + padding;

      for (let i = 0; i < loadedImgs.length; i++) {
        const img = loadedImgs[i];

        ctx.save();
        ctx.shadowColor = "#00ffaa";
        ctx.shadowBlur = 12;
        drawRoundedRect(ctx, x, y, tileSize, tileSize, 16);
        ctx.fillStyle = "#0d1322";
        ctx.fill();
        ctx.restore();

        ctx.save();
        drawRoundedRect(ctx, x, y, tileSize, tileSize, 16);
        ctx.clip();
        drawCoverImage(ctx, img, x, y, tileSize, tileSize);
        ctx.restore();

        const borderGrad = ctx.createLinearGradient(x, y, x + tileSize, y + tileSize);
        borderGrad.addColorStop(0, "#00ffaa");
        borderGrad.addColorStop(1, "#3b82f6");
        ctx.strokeStyle = borderGrad;
        ctx.lineWidth = 2.5;
        drawRoundedRect(ctx, x, y, tileSize, tileSize, 16);
        ctx.stroke();

        ctx.save();
        ctx.shadowColor = "#00ffaa";
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.arc(x + 32, y + 32, 22, 0, Math.PI * 2);
        ctx.fillStyle = "#00ffaa";
        ctx.fill();
        ctx.restore();

        ctx.fillStyle = "#050816";
        ctx.font = "bold 20px sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(String(i + 1), x + 32, y + 33);

        x += tileSize + padding;
        if ((i + 1) % colCount === 0) {
          x = padding;
          y += tileSize + padding;
        }
      }

      const footerY = canvasHeight - footerHeight;
      ctx.fillStyle = "rgba(10, 17, 40, 0.85)";
      ctx.fillRect(0, footerY, canvasWidth, footerHeight);

      ctx.strokeStyle = "rgba(0, 255, 170, 0.4)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, footerY);
      ctx.lineTo(canvasWidth, footerY);
      ctx.stroke();

      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 22px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(
        `Reply with a number (1-${loadedImgs.length}) to get full image`,
        canvasWidth / 2,
        footerY + 32
      );

      ctx.fillStyle = "rgba(255, 255, 255, 0.25)";
      ctx.font = "bold 13px sans-serif";
      ctx.fillText("POWERED BY XALMAN", canvasWidth / 2, footerY + 62);

      const cachePath = path.join(__dirname, "cache");
      if (!fs.existsSync(cachePath)) fs.mkdirSync(cachePath, { recursive: true });

      filePath = path.join(cachePath, `google_grid_${event.senderID}_${Date.now()}.png`);
      await fs.promises.writeFile(filePath, canvas.toBuffer("image/png"));

      if (waitMsg?.messageID) {
        try { await api.unsendMessage(waitMsg.messageID); } catch {}
      }

      const msg = await api.sendMessage({
        body:
          `╭───〔 🖼️ 𝗚𝗢𝗢𝗚𝗟𝗘 𝗜𝗠𝗔𝗚𝗘 〕───╮\n` +
          `│\n` +
          `│ ✅ 𝗚𝗿𝗶𝗱 𝗚𝗲𝗻𝗲𝗿𝗮𝘁𝗲𝗱\n` +
          `│ 📸 𝗜𝗺𝗮𝗴𝗲𝘀 : ${loadedImgs.length}\n` +
          `│ 💬 𝗥𝗲𝗽𝗹𝘆 𝟭-${loadedImgs.length} 𝗳𝗼𝗿 𝗼𝗿𝗶𝗴𝗶𝗻𝗮𝗹\n` +
          `│\n` +
          `╰──────────────────────────╯`,
        attachment: fs.createReadStream(filePath)
      }, event.threadID);

      global.GoatBot.onReply.set(msg.messageID, {
        commandName: this.config.name,
        messageID: msg.messageID,
        author: event.senderID,
        images: images
      });

      setTimeout(() => {
        if (filePath && fs.existsSync(filePath)) {
          try { fs.unlinkSync(filePath); } catch {}
        }
      }, 15000);

    } catch (error) {
      console.error("Error:", error);
      if (waitMsg?.messageID) {
        try { await api.unsendMessage(waitMsg.messageID); } catch {}
      }
      if (filePath && fs.existsSync(filePath)) {
        try { fs.unlinkSync(filePath); } catch {}
      }
      return api.sendMessage("❌ Server error! Please try again.", event.threadID);
    }
  },

  onReply: async function ({ api, event, Reply, args }) {
    const { images, author } = Reply;
    if (event.senderID !== author) return;

    const num = parseInt(args[0]);
    if (isNaN(num) || num < 1 || num > images.length) return;

    try {
      const buf = await fetchImageBuffer(images[num - 1], 3);
      if (!buf) throw new Error("Failed to download");

      const cachePath = path.join(__dirname, "cache");
      if (!fs.existsSync(cachePath)) fs.mkdirSync(cachePath, { recursive: true });

      const outPath = path.join(cachePath, `google_orig_${Date.now()}.jpg`);
      await fs.promises.writeFile(outPath, buf);

      return api.sendMessage({
        body:
          `╭───〔 📸 𝗜𝗠𝗔𝗚𝗘 ${num} 〕───╮\n` +
          `│\n` +
          `│ ✅ 𝗢𝗿𝗶𝗴𝗶𝗻𝗮𝗹 𝗤𝘂𝗮𝗹𝗶𝘁𝘆\n` +
          `│\n` +
          `╰─────────────────────`,
        attachment: fs.createReadStream(outPath)
      }, event.threadID, () => {
        if (fs.existsSync(outPath)) fs.unlink(outPath, () => {});
      }, event.messageID);
    } catch (e) {
      return api.sendMessage("❌ Failed to download original image.", event.threadID);
    }
  }
};