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
    name: "v2a",
    aliases: ["video2audio"],
    version: "4.7.0",
    author: "xalman",
    countDown: 5,
    role: 0,
    shortDescription: { en: "Video to audio converter" },
    longDescription: { en: "Convert a replied video or video URL into MP3 audio." },
    category: "MEDIA",
    guide: {
      en: "{pn} <video url>\n{pn} (reply to a video)"
    }
  },

  onStart: async function ({ message, event, args, api }) {
    let filePath = null;

    try {
      let videoUrl = null;

      if (args[0] && /^https?:\/\//i.test(args[0])) {
        videoUrl = args[0];
      } else if (event.messageReply?.attachments?.length > 0) {
        const attachment = event.messageReply.attachments[0];
        if (attachment.type === "video" || attachment.type === "animated_image") {
          videoUrl = attachment.url;
        }
      }

      if (!videoUrl) {
        return message.reply(
          `╭───〔 🎵 𝗩𝗜𝗗𝗘𝗢 𝗧𝗢 𝗔𝗨𝗗𝗜𝗢 〕───╮\n` +
          `│\n` +
          `│ ❌ Reply to a video or provide a URL.\n` +
          `│ 💡 Example: ${event.prefix || "/"}v2a <video url>\n` +
          `│\n` +
          `╰──────────────────────────╯`
        );
      }

      api.setMessageReaction("⏳", event.messageID, () => {}, true);

      const base = await getApiBaseUrl();
      const apiUrl = `${base}/api/v2a?url=${encodeURIComponent(videoUrl)}`;

      const cacheDir = path.join(__dirname, "cache");
      await fs.ensureDir(cacheDir);
      filePath = path.join(cacheDir, `v2a_${Date.now()}.mp3`);

      const response = await axios({
        url: apiUrl,
        method: "GET",
        responseType: "arraybuffer",
        timeout: 60000,
        headers: { "User-Agent": "Mozilla/5.0" }
      });

      const contentType = response.headers["content-type"] || "";
      if (contentType.includes("json") || contentType.includes("text")) {
        let errMsg = "Conversion failed";
        try {
          const json = JSON.parse(Buffer.from(response.data).toString());
          if (json.message) errMsg = json.message;
        } catch {}
        throw new Error(errMsg);
      }

      await fs.writeFile(filePath, Buffer.from(response.data));

      api.setMessageReaction("✅", event.messageID, () => {}, true);

      await message.reply({
        body:
          `╭───〔 🎵 𝗔𝗨𝗗𝗜𝗢 𝗖𝗢𝗡𝗩𝗘𝗥𝗧𝗘𝗗 〕───╮\n` +
          `│\n` +
          `│ ✅ Video → Audio conversion done\n` +
          `│\n` +
          `╰──────────────────────────╯`,
        attachment: fs.createReadStream(filePath)
      });

      setTimeout(() => {
        if (filePath && fs.existsSync(filePath)) {
          try { fs.unlinkSync(filePath); } catch {}
        }
      }, 10000);

    } catch (err) {
      console.error(err);
      if (filePath && fs.existsSync(filePath)) {
        try { fs.unlinkSync(filePath); } catch {}
      }
      api.setMessageReaction("❌", event.messageID, () => {}, true);
      return message.reply(
        `╭───〔 🎵 𝗩𝗜𝗗𝗘𝗢 𝗧𝗢 𝗔𝗨𝗗𝗜𝗢 〕───╮\n` +
        `│\n` +
        `│ ❌ ${err.message || "Error while converting"}\n` +
        `│\n` +
        `╰──────────────────────────╯`
      );
    }
  }
};