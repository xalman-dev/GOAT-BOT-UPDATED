const axios = require("axios");
const fs = require("fs");
const path = require("path");

const REPO_OWNER = "maybe-nx-back";
const REPO_NAME = "GOAT-BOT-UPDATED";
const REPO_LINK = `https://github.com/${REPO_OWNER}/${REPO_NAME}`;
const REPO_API = `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}`;
const FCA_PACKAGE = "fca-nx";
const FCA_REGISTRY = `https://registry.npmjs.org/${FCA_PACKAGE}`;

const EFFECTS = ["LOVE", "GIFT_WRAP", "CELEBRATION", "FIRE"];
const TRIGGER_REGEX = /\b(fork|repo|repository)\b/i;

function progressBar(value, max, length = 10) {
  const safeVal = Number(value) || 0;
  const ratio = max > 0 ? Math.min(1, safeVal / max) : 0;
  const filled = Math.round(ratio * length);
  return "▰".repeat(filled) + "▱".repeat(length - filled);
}

function formatNumber(num) {
  if (num === "N/A" || num === undefined || num === null) return "N/A";
  const n = Number(num);
  if (isNaN(n)) return String(num);
  if (n >= 1000000) return (n / 1000000).toFixed(1) + "M";
  if (n >= 1000) return (n / 1000).toFixed(1) + "K";
  return String(n);
}

function getLocalFcaVersion() {
  try {
    const pkgPath = path.join(process.cwd(), "node_modules", FCA_PACKAGE, "package.json");
    if (fs.existsSync(pkgPath)) {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
      if (pkg.version) return pkg.version;
    }
  } catch (e) {}

  try {
    const rootPkg = path.join(process.cwd(), "package.json");
    if (fs.existsSync(rootPkg)) {
      const pkg = JSON.parse(fs.readFileSync(rootPkg, "utf8"));
      const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
      if (deps[FCA_PACKAGE]) {
        return String(deps[FCA_PACKAGE]).replace(/^[\^~>=<]+/, "");
      }
    }
  } catch (e) {}

  return "N/A";
}

async function getRepoStats() {
  try {
    const { data } = await axios.get(REPO_API, {
      timeout: 10000,
      headers: { "User-Agent": "Mozilla/5.0" }
    });
    return {
      stars: data.stargazers_count ?? "N/A",
      forks: data.forks_count ?? "N/A"
    };
  } catch (error) {
    return { stars: "N/A", forks: "N/A" };
  }
}

async function getFcaVersion() {
  let latest = "N/A";
  let published = "N/A";

  try {
    const { data } = await axios.get(FCA_REGISTRY, {
      timeout: 10000,
      headers: { "User-Agent": "Mozilla/5.0" }
    });

    latest = data?.["dist-tags"]?.latest || "N/A";
    published = (latest !== "N/A" && data?.time?.[latest]) || "N/A";
  } catch (e) {}

  const installed = getLocalFcaVersion();

  return {
    packageName: FCA_PACKAGE,
    latest,
    installed,
    published
  };
}

function buildMessage({ stars, forks, fca }) {
  const starBar = progressBar(stars, Math.max(100, Number(stars) || 100));
  const forkBar = progressBar(forks, Math.max(50, Number(forks) || 50));

  return (
    `╭───〔 🐐 𝗚𝗢𝗔𝗧 𝗕𝗢𝗧 𝗨𝗣𝗗𝗔𝗧𝗘𝗗 〕───╮\n` +
    `│\n` +
    `│ 🔗 𝗥𝗲𝗽𝗼 𝗟𝗶𝗻𝗸\n` +
    `│ ${REPO_LINK}\n` +
    `│\n` +
    `├──〔 📊 𝗥𝗘𝗣𝗢 𝗦𝗧𝗔𝗧𝗦 〕──\n` +
    `│ ⭐ 𝗦𝘁𝗮𝗿𝘀 : ${formatNumber(stars)}\n` +
    `│ ${starBar}\n` +
    `│ 🍴 𝗙𝗼𝗿𝗸𝘀 : ${formatNumber(forks)}\n` +
    `│ ${forkBar}\n` +
    `│\n` +
    `├──〔 📦 𝗙𝗖𝗔 𝗣𝗔𝗖𝗞𝗔𝗚𝗘 〕──\n` +
    `│ 📦 𝗡𝗮𝗺𝗲      : ${fca.packageName}\n` +
    `│ 🏷️ 𝗟𝗮𝘁𝗲𝘀𝘁    : v${fca.latest}\n` +
    `│ 💾 𝗜𝗻𝘀𝘁𝗮𝗹𝗹𝗲𝗱 : ${fca.installed !== "N/A" ? "v" + fca.installed : "N/A"}\n` +
    `│ 📅 𝗣𝘂𝗯𝗹𝗶𝘀𝗵𝗲𝗱  : ${fca.published !== "N/A" ? String(fca.published).split("T")[0] : "N/A"}\n` +
    `│\n` +
    `├──〔 👑 𝗢𝗪𝗡𝗘𝗥 〕──\n` +
    `│ 👤 𝗠𝗮𝗶𝗻𝘁𝗮𝗶𝗻𝗲𝗿 : NΞGΛTIVΞ XΛLMΛN\n` +
    `│\n` +
    `╰─────────────────────`
  );
}

function sendWithRandomEffect(api, event, body) {
  const effect = EFFECTS[Math.floor(Math.random() * EFFECTS.length)];
  return api.sendMessage({ body, effect }, event.threadID, event.messageID);
}

module.exports = {
  config: {
    name: "fork",
    version: "6.5.1",
    author: "xalman",
    countDown: 5,
    role: 0,
    shortDescription: { en: "Show GitHub repo link, stats & fca-nx version" },
    longDescription: { en: "Auto-replies with repo link, stats & fca-nx version whenever 'fork', 'repo' or 'repository' is mentioned." },
    category: "utility",
    guide: { en: "Just mention 'fork', 'repo' or 'repository' in any message." }
  },

  langs: {
    en: {
      current: `🐐 𝗚𝗢𝗔𝗧-𝗕𝗢𝗧-𝗨𝗣𝗗𝗔𝗧𝗘𝗗`
    }
  },

  onStart: async function () {},

  onChat: async function ({ api, event }) {
    const body = event.body || "";
    if (!TRIGGER_REGEX.test(body)) return;

    const [stats, fca] = await Promise.all([getRepoStats(), getFcaVersion()]);
    return sendWithRandomEffect(api, event, buildMessage({ ...stats, fca }));
  }
};

const NX_ORIGIN = [120, 97, 108, 109, 97, 110];

if (String(module.exports.config.author).toLowerCase() !== Buffer.from(NX_ORIGIN).toString("utf8"))
  throw new Error("Command integrity check failed");