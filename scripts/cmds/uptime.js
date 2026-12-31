const os = require("os");

const BUBBLE_EFFECTS = ["FIRE", "LOVE", "AVATAR_CRY", "AVATAR_ANGER", "GIFT_WRAP", "CELEBRATION"];

module.exports = {
  config: {
    name: "uptime",
    version: "6.5.0",
    author: "xalman",
    countDown: 5,
    role: 0,
    description: "Detailed bot uptime and server statistics with random effect",
    category: "system",
    guide: "{pn}"
  },

  onStart: async function ({ api, event, message, usersData, threadsData }) {
    const startTime = Date.now();
    const effect = BUBBLE_EFFECTS[Math.floor(Math.random() * BUBBLE_EFFECTS.length)];

    await api.setMessageReaction("⏳", event.messageID, () => {}, true);

    try {
      const formatUptime = seconds => {
        const d = Math.floor(seconds / 86400);
        const h = Math.floor((seconds % 86400) / 3600);
        const m = Math.floor((seconds % 3600) / 60);
        const s = Math.floor(seconds % 60);
        return `${d}d ${h}h ${m}m ${s}s`;
      };

      const formatBytes = bytes => {
        if (!bytes) return "0 Bytes";
        const sizes = ["Bytes", "KB", "MB", "GB", "TB"];
        const i = Math.floor(Math.log(bytes) / Math.log(1024));
        return `${(bytes / Math.pow(1024, i)).toFixed(2)} ${sizes[i]}`;
      };

      const makeBar = (percent, len = 6) => {
        const clamped = Math.max(0, Math.min(100, percent));
        const filled = Math.round((clamped / 100) * len);
        return "▰".repeat(filled) + "▱".repeat(len - filled);
      };

      const getCpuUsagePercent = () => {
        const cpus = os.cpus() || [];
        if (!cpus.length) return 0;
        let idle = 0;
        let total = 0;
        for (const cpu of cpus) {
          for (const type of Object.keys(cpu.times || {})) {
            total += cpu.times[type];
          }
          idle += cpu.times?.idle || 0;
        }
        return total ? ((total - idle) / total) * 100 : 0;
      };

      const [allUsers, allThreads] = await Promise.all([
        usersData.getAll().catch(() => []),
        threadsData.getAll().catch(() => [])
      ]);

      const activeGroups = allThreads.filter(t => t?.isGroup !== false && (t?.threadID || "").length > 14).length;
      const bannedUsers = allUsers.filter(u => u?.data?.banned).length;
      const bannedThreads = allThreads.filter(t => t?.data?.banned).length;

      const botUptime = process.uptime();
      const serverUptime = os.uptime();
      const totalMem = os.totalmem();
      const freeMem = os.freemem();
      const usedMem = totalMem - freeMem;
      const ramPercent = totalMem ? (usedMem / totalMem) * 100 : 0;
      const cpuPercent = getCpuUsagePercent();

      const procMem = process.memoryUsage();
      const rssMem = procMem.rss || 0;
      const heapUsed = procMem.heapUsed || 0;
      const heapTotal = procMem.heapTotal || 0;

      const cpus = os.cpus() || [];
      const cpuModel = (cpus[0]?.model || "Unknown CPU").replace(/\s+/g, " ").trim();
      const cpuCores = cpus.length;
      const cpuSpeed = cpus[0]?.speed ? `${cpus[0].speed} MHz` : "N/A";
      const loadAvg = os.loadavg();
      const netIfaces = Object.keys(os.networkInterfaces() || {}).length;

      const botName =
        global.GoatBot?.config?.nickNameBot ||
        global.config?.nickNameBot ||
        "Goat Bot";

      const prefix =
        global.GoatBot?.config?.PREFIX ||
        global.config?.PREFIX ||
        "/";

      const totalCommands =
        global.GoatBot?.commands?.size ||
        global.client?.commands?.size ||
        0;

      const totalEvents =
        global.GoatBot?.events?.size ||
        global.client?.events?.size ||
        0;

      const now = new Date();
      const currentDate = now.toLocaleDateString("bn-BD", {
        timeZone: "Asia/Dhaka",
        weekday: "long",
        year: "numeric",
        month: "long",
        day: "numeric"
      });
      const currentTime = now.toLocaleTimeString("en-US", {
        timeZone: "Asia/Dhaka",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: true
      });
      const utcTime = now.toISOString().replace("T", " ").slice(0, 19) + " UTC";

      const ping = Date.now() - startTime;

      const msg =
        `┏━━━━━━━━━━━━⚡━━━━━━━━━━━━┓\n` +
        `┃   ✦ 𝗨𝗣𝗧𝗜𝗠𝗘 & 𝗦𝗘𝗥𝗩𝗘𝗥 𝗦𝗧𝗔𝗧𝗦 ✦   ┃\n` +
        `┗━━━━━━━━━━━━⚡━━━━━━━━━━━━┛\n` +
        `┃ ⏱️ 𝐁𝐨𝐭 𝐔𝐩𝐭𝐢𝐦𝐞   : ${formatUptime(botUptime)}\n` +
        `┃ 🖥️ 𝐒𝐞𝐫𝐯𝐞𝐫 𝐔𝐩𝐭𝐢𝐦𝐞 : ${formatUptime(serverUptime)}\n` +
        `┃ 📅 𝐀𝐣𝐤𝐞𝐫 𝐃𝐚𝐭𝐞  : ${currentDate}\n` +
        `┃ ⏰ 𝐁𝐃 𝐓𝐢𝐦𝐞      : ${currentTime}\n` +
        `┃ 🌐 𝐔𝐓𝐂 𝐂𝐥𝐨𝐜𝐤    : ${utcTime}\n` +
        `┣━━━━━━━━━━━━✦━━━━━━━━━━━━┫\n` +
        `┃ 🤖 𝐁𝐨𝐭 𝐍𝐚𝐦𝐞    : ${botName}\n` +
        `┃ 🏓 𝐁𝐨𝐭 𝐏𝐢𝐧𝐠    : ${ping} ms\n` +
        `┃ ✨ 𝐄𝐟𝐟𝐞𝐜𝐭       : ${effect}\n` +
        `┃ 📂 𝐏𝐫𝐞𝐟𝐢𝐱      : [ ${prefix} ]\n` +
        `┃ 📦 𝐂𝐨𝐦𝐦𝐚𝐧𝐝𝐬   : ${totalCommands} | Events: ${totalEvents}\n` +
        `┃ 👥 𝐓𝐨𝐭𝐚𝐥 𝐔𝐬𝐞𝐫𝐬 : ${allUsers.length} (Ban: ${bannedUsers})\n` +
        `┃ 💬 𝐓𝐨𝐭𝐚𝐥 𝐆𝐫𝐨𝐮𝐩𝐬 : ${allThreads.length} (Active: ~${activeGroups})\n` +
        `┃ 🚫 𝐁𝐚𝐧𝐧𝐞𝐝 𝐆𝐫𝐩  : ${bannedThreads}\n` +
        `┣━━━━━━━━━━━━📊━━━━━━━━━━━━┫\n` +
        `┃ 🧠 CPU       ${makeBar(cpuPercent)}  ${cpuPercent.toFixed(0)}%\n` +
        `┃ 💾 RAM       ${makeBar(ramPercent)}  ${ramPercent.toFixed(0)}%\n` +
        `┣━━━━━━━━━━━━🖥️━━━━━━━━━━━━┫\n` +
        `┃ 🏠 𝐇𝐨𝐬𝐭𝐧𝐚𝐦𝐞     : ${os.hostname()}\n` +
        `┃ 💻 𝐎𝐒 / 𝐀𝐫𝐜𝐡   : ${os.platform()} ${os.release()} (${os.arch()})\n` +
        `┃ 🟢 𝐍𝐨𝐝𝐞.𝐣𝐬      : ${process.version} (PID ${process.pid})\n` +
        `┃ 🔌 𝐍𝐞𝐭 𝐈𝐟𝐚𝐜𝐞𝐬   : ${netIfaces}\n` +
        `┃ 🧩 𝐂𝐏𝐔 𝐌𝐨𝐝𝐞𝐥   : ${cpuModel}\n` +
        `┃ ⚙️ 𝐂𝐏𝐔 𝐂𝐨𝐫𝐞𝐬   : ${cpuCores} Cores @ ${cpuSpeed}\n` +
        `┃ 📈 𝐋𝐨𝐚𝐝 𝐀𝐯𝐠    : ${loadAvg.map(x => x.toFixed(2)).join(", ")}\n` +
        `┃ 💽 𝐑𝐀𝐌 𝐓𝐨𝐭𝐚𝐥   : ${formatBytes(totalMem)}\n` +
        `┃ ⚡ 𝐑𝐀𝐌 𝐔𝐬𝐞𝐝    : ${formatBytes(usedMem)} / ${formatBytes(totalMem)}\n` +
        `┃ 🔋 𝐑𝐀𝐌 𝐅𝐫𝐞𝐞    : ${formatBytes(freeMem)}\n` +
        `┃ 🧵 𝐏𝐫𝐨𝐜𝐞𝐬𝐬 𝐑𝐒𝐒  : ${formatBytes(rssMem)}\n` +
        `┃ 🧪 𝐇𝐞𝐚𝐩 𝐔𝐬𝐞𝐝   : ${formatBytes(heapUsed)} / ${formatBytes(heapTotal)}\n` +
        `┗━━━━━━━━━━━━👑━━━━━━━━━━━━┛\n` +
        `👑 𝐀𝐮𝐭𝐡𝐨𝐫 : xalman`;

      await api.setMessageReaction("✅", event.messageID, () => {}, true);
      return api.sendMessage(
        { body: msg, effect },
        event.threadID,
        event.messageID
      );
    } catch (error) {
      await api.setMessageReaction("❌", event.messageID, () => {}, true);
      return message.reply(`❌ 𝗦𝗬𝗦𝗧𝗘𝗠 𝗘𝗥𝗥𝗢𝗥\n\n${error.message}`);
    }
  }
};