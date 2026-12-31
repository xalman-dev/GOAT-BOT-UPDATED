const axios = require("axios");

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
    name: "gmail",
    aliases: ["gbox"],
    version: "3.0.0",
    author: "xalman",
    countDown: 5,
    role: 0,
    shortDescription: { en: "Generate and check temporary Gmail inbox" },
    longDescription: { en: "Create temporary Gmail addresses and check incoming messages." },
    category: "utility",
    guide: {
      en: "{pn} gen\n{pn} inbox <email>\n{pn} check <email>"
    }
  },

  onStart: async function ({ message, args, event, api }) {
    const action = String(args[0] || "gen").toLowerCase().trim();

    try {
      api.setMessageReaction("⏳", event.messageID, () => {}, true);

      const base = await getApiBaseUrl();
      const apiUrl = `${base}/api/ghostinbox`;

      if (["inbox", "check", "read"].includes(action)) {
        const email = String(args[1] || "").trim().toLowerCase();

        if (!email) {
          api.setMessageReaction("❌", event.messageID, () => {}, true);
          return message.reply(
            `╭───〔 👻 𝗚𝗛𝗢𝗦𝗧 𝗜𝗡𝗕𝗢𝗫 〕───╮\n│\n│ ⚠️ Usage: ${event.prefix || "/"}gmail inbox <email>\n│\n╰─────────────────────`
          );
        }

        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          api.setMessageReaction("❌", event.messageID, () => {}, true);
          return message.reply(
            `╭───〔 👻 𝗚𝗛𝗢𝗦𝗧 𝗜𝗡𝗕𝗢𝗫 〕───╮\n│\n│ ❌ Invalid email address.\n│\n╰─────────────────────`
          );
        }

        const res = await axios.get(apiUrl, {
          params: { action: "Inbox", email },
          timeout: 30000,
          validateStatus: () => true,
          headers: { "User-Agent": "Mozilla/5.0" }
        });

        let data = res.data;
        if (typeof data === "string") {
          try { data = JSON.parse(data); } catch {}
        }

        if (!data?.status) {
          throw new Error(data?.message || "Failed to fetch inbox.");
        }

        const mails = Array.isArray(data.emails) ? data.emails : [];
        if (!mails.length) {
          api.setMessageReaction("✅", event.messageID, () => {}, true);
          return message.reply(
            `╭───〔 📭 𝗚𝗛𝗢𝗦𝗧 𝗜𝗡𝗕𝗢𝗫 〕───╮\n│\n│ 📧 Email : ${email}\n│ 📭 Status: Inbox Empty\n│\n╰─────────────────────`
          );
        }

        const lines = mails.slice(0, 5).map((mail, i) => {
          let timeStr = "N/A";
          if (Array.isArray(mail.timestamp) && mail.timestamp[0]) {
            timeStr = String(mail.timestamp[0]).replace("T", " ").slice(0, 19);
          } else if (typeof mail.timestamp === "string") {
            timeStr = mail.timestamp.replace("T", " ").slice(0, 19);
          }

          const body = String(mail.body || "").replace(/\s+/g, " ").trim().slice(0, 300);

          return (
            `├──〔 ✉️ 𝗠𝗔𝗜𝗟 ${i + 1} 〕──\n` +
            `│ 📌 Subject: ${mail.subject || "(no subject)"}\n` +
            `│ 👤 From: ${mail.from || "Unknown"} <${mail.sender_email || "N/A"}>\n` +
            `│ 🕒 Time: ${timeStr}\n` +
            `│ 📝 Body: ${body || "(empty)"}`
          );
        });

        api.setMessageReaction("✅", event.messageID, () => {}, true);
        return message.reply(
          `╭───〔 👻 𝗚𝗛𝗢𝗦𝗧 𝗜𝗡𝗕𝗢𝗫 〕───╮\n` +
          `│\n` +
          `│ 📧 Email : ${data.email || email}\n` +
          `│ 📬 Total : ${data.count ?? mails.length} mail(s)\n` +
          `│\n` +
          `${lines.join("\n│\n")}\n` +
          `│\n` +
          `╰─────────────────────`
        );
      }

      if (action !== "gen" && action !== "create") {
        api.setMessageReaction("❌", event.messageID, () => {}, true);
        return message.reply(
          `╭───〔 👻 𝗚𝗛𝗢𝗦𝗧 𝗜𝗡𝗕𝗢𝗫 〕───╮\n│\n│ 📖 Usage:\n│ • gmail gen\n│ • gmail inbox <email>\n│\n╰─────────────────────`
        );
      }

      const res = await axios.get(apiUrl, {
        params: { action: "gen", email: "" },
        timeout: 30000,
        validateStatus: () => true,
        headers: { "User-Agent": "Mozilla/5.0" }
      });

      let data = res.data;
      if (typeof data === "string") {
        try { data = JSON.parse(data); } catch {}
      }

      if (!data?.status || !data?.email) {
        throw new Error(data?.message || "Failed to generate email.");
      }

      api.setMessageReaction("✅", event.messageID, () => {}, true);
      return message.reply(
        `╭───〔 👻 𝗚𝗛𝗢𝗦𝗧 𝗜𝗡𝗕𝗢𝗫 〕───╮\n│\n` +
        `│ 📧 𝗧𝗲𝗺𝗽 𝗚𝗺𝗮𝗶𝗹 𝗖𝗿𝗲𝗮𝘁𝗲𝗱\n│\n` +
        `│ 📩 Email : ${data.email}\n│\n` +
        `│ 🔍 Check:\n│ gmail inbox ${data.email}\n│\n` +
        `╰─────────────────────`
      );

    } catch (error) {
      api.setMessageReaction("❌", event.messageID, () => {}, true);
      const msg = error?.response?.data?.message || error?.message || "Unknown error";
      return message.reply(
        `╭───〔 👻 𝗚𝗛𝗢𝗦𝗧 𝗜𝗡𝗕𝗢𝗫 〕───╮\n│\n│ ❌ Error: ${msg}\n│\n╰─────────────────────`
      );
    }
  }
};