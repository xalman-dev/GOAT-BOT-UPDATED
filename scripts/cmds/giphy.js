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

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

module.exports = {
  config: {
    name: "giphy",
    version: "1.5.0",
    author: "xalman",
    countDown: 5,
    role: 0,
    shortDescription: { en: "Search GIFs, Stickers, Clips & Tags from GIPHY" },
    longDescription: { en: "Fetch GIFs, stickers, clips, trending items, or tags using the GIPHY API." },
    category: "MEDIA",
    guide: {
      en:
        "{pn} <query> → search GIF\n" +
        "{pn} gif <query> → search GIF\n" +
        "{pn} sticker <query> → search Sticker\n" +
        "{pn} clip <query> → search Clip\n" +
        "{pn} trend → trending GIFs\n" +
        "{pn} tags <query> → search tags\n" +
        "Flags: -g (gif), -s (sticker), -c (clip), -t (tags)"
    }
  },

  onStart: async function ({ api, event, args, message }) {
    const { messageID } = event;
    let type = "gifs";
    let mode = "";
    let queryArgs = [...args];

    const first = (queryArgs[0] || "").toLowerCase();

    if (["gif", "gifs", "-g", "--gif"].includes(first)) {
      type = "gifs";
      queryArgs.shift();
    } else if (["sticker", "stickers", "-s", "--sticker"].includes(first)) {
      type = "stickers";
      queryArgs.shift();
    } else if (["clip", "clips", "video", "-c", "--clip"].includes(first)) {
      type = "clips";
      queryArgs.shift();
    } else if (["tags", "tag", "-t", "--tags"].includes(first)) {
      mode = "tags";
      type = "gifs";
      queryArgs.shift();
    } else if (["trend", "trending", "trends"].includes(first)) {
      queryArgs.shift();
    }

    const query = queryArgs.join(" ").trim();

    if (mode === "tags" && !query) {
      return message.reply(
        `╭───〔 🏷️ 𝗚𝗜𝗣𝗛𝗬 𝗧𝗔𝗚𝗦 〕───╮\n│\n│ ⚠️ Please provide a keyword.\n│ 💡 Example: giphy tags anime\n│\n╰─────────────────────`
      );
    }

    let filePath = null;

    try {
      api.setMessageReaction("⏳", messageID, () => {}, true);

      const base = await getApiBaseUrl();
      const params = new URLSearchParams();

      if (query) params.append("q", query);
      if (mode) params.append("mode", mode);
      else params.append("types", type);

      const apiUrl = `${base}/api/giphy?${params.toString()}`;

      const res = await axios.get(apiUrl, {
        timeout: 20000,
        validateStatus: () => true,
        headers: { "User-Agent": "Mozilla/5.0" }
      });

      let json = res.data;
      if (typeof json === "string") {
        try { json = JSON.parse(json); } catch (e) {}
      }

      if (!json?.status || !json?.data) {
        throw new Error(json?.message || "Failed to fetch GIPHY data.");
      }

      if (mode === "tags") {
        const tags = Array.isArray(json.data) ? json.data : [];
        if (!tags.length) {
          throw new Error(`No tags found for "${query}".`);
        }

        api.setMessageReaction("✅", messageID, () => {}, true);
        return message.reply(
          `╭───〔 🏷️ 𝗚𝗜𝗣𝗛𝗬 𝗧𝗔𝗚𝗦 〕───╮\n` +
          `│\n` +
          `│ 🔍 𝗤𝘂𝗲𝗿𝘆 : ${query}\n` +
          `│ 📦 𝗧𝗼𝘁𝗮𝗹 : ${tags.length} tags\n` +
          `│\n` +
          `├──────────────────────\n` +
          tags.slice(0, 15).map((t, i) => `│ ◈ ${i + 1}. ${t}`).join("\n") + `\n` +
          `│\n` +
          `╰─────────────────────`
        );
      }

      const items = Array.isArray(json.data) ? json.data : [];
      if (!items.length) {
        throw new Error(`No results found for "${query || "trending"}".`);
      }

      const item = pick(items.slice(0, 8));
      const mediaUrl = item.url || item.preview;
      if (!mediaUrl) {
        throw new Error("No media URL found in response.");
      }

      const isClip = item.type === "clip" || type === "clips" || mediaUrl.includes(".mp4");
      const ext = isClip ? "mp4" : "gif";

      const mediaRes = await axios.get(mediaUrl, {
        responseType: "arraybuffer",
        timeout: 30000,
        headers: { "User-Agent": "Mozilla/5.0" }
      });

      const cacheDir = path.join(__dirname, "cache");
      await fs.ensureDir(cacheDir);
      filePath = path.join(cacheDir, `giphy_${Date.now()}.${ext}`);
      await fs.writeFile(filePath, Buffer.from(mediaRes.data));

      api.setMessageReaction("✅", messageID, () => {}, true);

      const typeLabel = (json.type || type || "gifs").toUpperCase();

      return message.reply({
        body:
          `╭───〔 🎬 𝗚𝗜𝗣𝗛𝗬 ${typeLabel} 〕───╮\n` +
          `│\n` +
          `│ 🔍 𝗤𝘂𝗲𝗿𝘆 : ${query || "Trending"}\n` +
          `│ 📌 𝗧𝗶𝘁𝗹𝗲 : ${item.title || "Untitled"}\n` +
          `│ 🆔 𝗜𝗗    : ${item.id || "N/A"}\n` +
          `│\n` +
          `╰─────────────────────`,
        attachment: fs.createReadStream(filePath)
      }, threadIDCallback(event.threadID, filePath), messageID);

    } catch (err) {
      console.error(err);
      if (filePath && fs.existsSync(filePath)) await fs.unlink(filePath);
      api.setMessageReaction("❌", messageID, () => {}, true);
      return message.reply(
        `╭───〔 🎬 𝗚𝗜𝗣𝗛𝗬 〕───╮\n` +
        `│\n` +
        `│ ❌ ${err.message || "Request failed"}\n` +
        `│\n` +
        `╰─────────────────────`
      );
    }
  }
};

function threadIDCallback(threadID, filePath) {
  return async () => {
    if (filePath && fs.existsSync(filePath)) {
      try { await fs.unlink(filePath); } catch {}
    }
  };
}