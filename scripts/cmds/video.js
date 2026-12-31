const axios = require("axios");
const fs = require("fs-extra");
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

module.exports = {
  config: {
    name: "video",
    version: "1.5.0",
    author: "xalman",
    countDown: 5,
    role: 0,
    shortDescription: { en: "YouTube Video Downloader" },
    longDescription: { en: "Download YouTube videos via direct link or search query." },
    category: "MEDIA",
    guide: {
      en: "{pn} <youtube link>\n{pn} <video name>"
    }
  },

  onStart: async function ({ api, event, args }) {
    const { threadID, messageID } = event;

    if (!args[0]) {
      return api.sendMessage(
        `╭───〔 🎬 𝗬𝗧 𝗗𝗢𝗪𝗡𝗟𝗢𝗔𝗗𝗘𝗥 〕───╮\n` +
        `│\n` +
        `│ 🔗 ${this.config.name} <youtube link>\n` +
        `│ 🔍 ${this.config.name} <video name>\n` +
        `│\n` +
        `╰──────────────────────────╯`,
        threadID,
        messageID
      );
    }

    const input = args.join(" ").trim();
    const ytRegex = /(https?:\/\/)?(www\.)?(youtube\.com|youtu\.be)\/[^\s]+/i;

    if (ytRegex.test(input)) {
      api.setMessageReaction("⏳", messageID, () => {}, true);
      return downloadVideo(api, threadID, messageID, input);
    }

    api.setMessageReaction("🔍", messageID, () => {}, true);

    try {
      const base = await getApiBaseUrl();
      const res = await axios.get(`${base}/api/ytsearch?q=${encodeURIComponent(input)}`, {
        timeout: 20000,
        headers: { "User-Agent": "Mozilla/5.0" }
      });

      if (!res.data.status || !res.data.results || !res.data.results.length) {
        api.setMessageReaction("❌", messageID, () => {}, true);
        return api.sendMessage(
          `╭───〔 🎬 𝗬𝗧 𝗗𝗢𝗪𝗡𝗟𝗢𝗔𝗗𝗘𝗥 〕───╮\n│\n│ ❌ No video found for "${input}"\n│\n╰──────────────────────────╯`,
          threadID,
          messageID
        );
      }

      const first = res.data.results[0];
      return downloadVideo(api, threadID, messageID, first.url, first.title);

    } catch (e) {
      console.error(e);
      api.setMessageReaction("❌", messageID, () => {}, true);
      return api.sendMessage(
        `╭───〔 🎬 𝗬𝗧 𝗗𝗢𝗪𝗡𝗟𝗢𝗔𝗗𝗘𝗥 〕───╮\n│\n│ ❌ Search failed.\n│\n╰──────────────────────────╯`,
        threadID,
        messageID
      );
    }
  }
};

async function downloadVideo(api, threadID, messageID, url, fallbackTitle = "") {
  let waitMsg = null;

  try {
    waitMsg = await api.sendMessage("⏳ 𝗗𝗼𝘄𝗻𝗹𝗼𝗮𝗱𝗶𝗻𝗴 𝘃𝗶𝗱𝗲𝗼...", threadID);

    const cacheDir = path.join(__dirname, "cache");
    await fs.ensureDir(cacheDir);

    const base = await getApiBaseUrl();
    const endpoint = `${base}/api/ytdl?url=${encodeURIComponent(url)}`;
    const apiRes = await axios.get(endpoint, {
      timeout: 30000,
      headers: { "User-Agent": "Mozilla/5.0" }
    });
    const data = apiRes.data;

    const isSuccess = data.status || data.success;
    if (!isSuccess || !data.url) {
      api.setMessageReaction("❌", messageID, () => {}, true);
      if (waitMsg?.messageID) {
        try { await api.unsendMessage(waitMsg.messageID, threadID); } catch {}
      }
      return api.sendMessage("❌ 𝗙𝗮𝗶𝗹𝗲𝗱 𝘁𝗼 𝗱𝗼𝘄𝗻𝗹𝗼𝗮𝗱 𝘃𝗶𝗱𝗲𝗼.", threadID, messageID);
    }

    const mediaUrl = data.url;
    const title = data.title || fallbackTitle || "YouTube Video";
    const filePath = path.join(cacheDir, `ytb_${Date.now()}.mp4`);

    const media = await axios({
      method: "GET",
      url: mediaUrl,
      responseType: "stream",
      timeout: 60000,
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        "Accept": "*/*",
        "Connection": "keep-alive"
      }
    });

    const writer = fs.createWriteStream(filePath);
    media.data.pipe(writer);

    writer.on("finish", async () => {
      if (waitMsg?.messageID) {
        try { await api.unsendMessage(waitMsg.messageID, threadID); } catch {}
      }

      api.setMessageReaction("✅", messageID, () => {}, true);

      await api.sendMessage(
        {
          body:
            `╭───〔 🎬 𝗬𝗧 𝗩𝗜𝗗𝗘𝗢 〕───╮\n` +
            `│\n` +
            `│ 🎥 𝗧𝗶𝘁𝗹𝗲 : ${title}\n` +
            `│\n` +
            `╰──────────────────────────╯`,
          attachment: fs.createReadStream(filePath)
        },
        threadID
      );

      setTimeout(() => {
        if (fs.existsSync(filePath)) {
          try { fs.unlinkSync(filePath); } catch {}
        }
      }, 10000);
    });

    writer.on("error", async () => {
      api.setMessageReaction("❌", messageID, () => {}, true);
      if (waitMsg?.messageID) {
        try { await api.unsendMessage(waitMsg.messageID, threadID); } catch {}
      }
      if (fs.existsSync(filePath)) {
        try { fs.unlinkSync(filePath); } catch {}
      }
      api.sendMessage("❌ 𝗙𝗮𝗶𝗹𝗲𝗱 𝘁𝗼 𝘀𝗮𝘃𝗲 𝘃𝗶𝗱𝗲𝗼.", threadID, messageID);
    });

  } catch (err) {
    console.error(err);
    api.setMessageReaction("❌", messageID, () => {}, true);
    if (waitMsg?.messageID) {
      try { await api.unsendMessage(waitMsg.messageID, threadID); } catch {}
    }
    api.sendMessage("❌ 𝗗𝗼𝘄𝗻𝗹𝗼𝗮𝗱 𝗳𝗮𝗶𝗹𝗲𝗱.", threadID, messageID);
  }
}