const fs = require("fs-extra");
const { config } = global.GoatBot;

module.exports = {
  config: {
    name: "wl",
    aliases: ["whitelist"],
    version: "5.7.0",
    author: "xalman",
    countDown: 3,
    role: 2,
    longDescription: { en: "Manage user & thread whitelist in one command" },
    category: "owner",
    guide: {
      en:
        "👤 USER WHITELIST\n" +
        "   {pn} user on | off\n" +
        "   {pn} user add <uid | @tag | reply>\n" +
        "   {pn} user remove <uid | @tag | reply>\n" +
        "   {pn} user list\n\n" +
        "👥 THREAD WHITELIST\n" +
        "   {pn} thread on | off\n" +
        "   {pn} thread add [tid]\n" +
        "   {pn} thread remove [tid]\n" +
        "   {pn} thread list\n\n" +
        "📊 STATUS\n" +
        "   {pn} status"
    }
  },

  onStart: async function ({ message, args, usersData, event, prefix, commandName, threadsData }) {
    const { client } = global;

    if (!config.whiteListMode)
      config.whiteListMode = { enable: false, whiteListIds: [] };
    if (!Array.isArray(config.whiteListMode.whiteListIds))
      config.whiteListMode.whiteListIds = [];

    if (!config.whiteListModeThread)
      config.whiteListModeThread = { enable: false, whiteListThreadIds: [] };
    if (!Array.isArray(config.whiteListModeThread.whiteListThreadIds))
      config.whiteListModeThread.whiteListThreadIds = [];

    const saveConfig = () =>
      fs.writeFileSync(client.dirConfig, JSON.stringify(config, null, 2));

    const box = (title, lines) =>
      `╭───〔 ${title} 〕───╮\n` +
      `│\n` +
      lines.map(l => `│ ${l}`).join("\n") +
      `\n│\n` +
      `╰──────────────────────────╯`;

    const type = (args[0] || "").toLowerCase();
    const sub = (args[1] || "").toLowerCase();

    const extractUIDs = (startIndex) => {
      let uids = [];
      const mentions = event.mentions || {};
      if (Object.keys(mentions).length > 0)
        uids.push(...Object.keys(mentions));
      if (event.messageReply && event.messageReply.senderID)
        uids.push(String(event.messageReply.senderID));
      const numericArgs = args.slice(startIndex).filter(a => /^\d+$/.test(a));
      uids.push(...numericArgs);
      return [...new Set(uids.filter(Boolean))];
    };

    if (type === "user" || type === "u") {
      switch (sub) {
        case "on": {
          config.whiteListMode.enable = true;
          saveConfig();
          return message.reply(
            box("👤 𝗨𝗦𝗘𝗥 𝗪𝗛𝗜𝗧𝗘𝗟𝗜𝗦𝗧", [
              "✅ 𝗦𝘁𝗮𝘁𝘂𝘀 : 𝗢𝗡",
              "🔒 Only whitelisted users can use the bot."
            ])
          );
        }

        case "off": {
          config.whiteListMode.enable = false;
          saveConfig();
          return message.reply(
            box("👤 𝗨𝗦𝗘𝗥 𝗪𝗛𝗜𝗧𝗘𝗟𝗜𝗦𝗧", [
              "🚫 𝗦𝘁𝗮𝘁𝘂𝘀 : 𝗢𝗙𝗙",
              "🌍 Everyone can use the bot normally."
            ])
          );
        }

        case "add":
        case "-a": {
          const uids = extractUIDs(2);
          if (uids.length === 0) {
            return message.reply(
              box("👤 𝗨𝗦𝗘𝗥 𝗪𝗛𝗜𝗧𝗘𝗟𝗜𝗦𝗧", [
                "⚠️ Please mention, reply, or provide UID.",
                `💡 Example: ${prefix}${commandName} user add 61596383823942`
              ])
            );
          }

          const notAdminIds = [];
          const adminIds = [];
          for (const uid of uids) {
            if (config.whiteListMode.whiteListIds.includes(uid)) adminIds.push(uid);
            else notAdminIds.push(uid);
          }
          config.whiteListMode.whiteListIds.push(...notAdminIds);

          const getNames = await Promise.all(
            uids.map(uid => usersData.getName(uid).then(name => ({ uid, name })).catch(() => ({ uid, name: "Unknown" })))
          );
          saveConfig();

          const lines = [];
          if (notAdminIds.length > 0) {
            lines.push(`✅ 𝗔𝗱𝗱𝗲𝗱 : ${notAdminIds.length}`);
            for (const { uid, name } of getNames.filter(n => notAdminIds.includes(n.uid))) {
              lines.push(`• ${name} (${uid})`);
            }
          }
          if (adminIds.length > 0) {
            lines.push(`ℹ️ 𝗔𝗹𝗿𝗲𝗮𝗱𝘆 𝗮𝗱𝗱𝗲𝗱 : ${adminIds.length}`);
            for (const uid of adminIds) lines.push(`• ${uid}`);
          }

          return message.reply(box("✅ 𝗨𝗦𝗘𝗥 𝗪𝗛𝗜𝗧𝗘𝗟𝗜𝗦𝗧", lines));
        }

        case "remove":
        case "-r": {
          const uids = extractUIDs(2);
          if (uids.length === 0) {
            return message.reply(
              box("👤 𝗨𝗦𝗘𝗥 𝗪𝗛𝗜𝗧𝗘𝗟𝗜𝗦𝗧", [
                "⚠️ Please mention, reply, or provide UID."
              ])
            );
          }

          const notAdminIds = [];
          const adminIds = [];
          for (const uid of uids) {
            if (config.whiteListMode.whiteListIds.includes(uid)) adminIds.push(uid);
            else notAdminIds.push(uid);
          }
          for (const uid of adminIds)
            config.whiteListMode.whiteListIds.splice(config.whiteListMode.whiteListIds.indexOf(uid), 1);

          const getNames = await Promise.all(
            adminIds.map(uid => usersData.getName(uid).then(name => ({ uid, name })).catch(() => ({ uid, name: "Unknown" })))
          );
          saveConfig();

          const lines = [];
          if (adminIds.length > 0) {
            lines.push(`🗑️ 𝗥𝗲𝗺𝗼𝘃𝗲𝗱 : ${adminIds.length}`);
            for (const { uid, name } of getNames) lines.push(`• ${name} (${uid})`);
          }
          if (notAdminIds.length > 0) {
            lines.push(`⚠️ 𝗡𝗼𝘁 𝗶𝗻 𝗹𝗶𝘀𝘁 : ${notAdminIds.length}`);
            for (const uid of notAdminIds) lines.push(`• ${uid}`);
          }

          return message.reply(box("🗑️ 𝗨𝗦𝗘𝗥 𝗪𝗛𝗜𝗧𝗘𝗟𝗜𝗦𝗧", lines));
        }

        case "list":
        case "-l": {
          if (config.whiteListMode.whiteListIds.length === 0) {
            return message.reply(
              box("👤 𝗨𝗦𝗘𝗥 𝗪𝗛𝗜𝗧𝗘𝗟𝗜𝗦𝗧", ["📭 No users in whitelist yet."])
            );
          }
          const getNames = await Promise.all(
            config.whiteListMode.whiteListIds.map(uid =>
              usersData.getName(uid).then(name => ({ uid, name })).catch(() => ({ uid, name: "Unknown" }))
            )
          );
          const lines = [
            `📊 𝗧𝗼𝘁𝗮𝗹 : ${config.whiteListMode.whiteListIds.length} user(s)`,
            ""
          ];
          getNames.forEach(({ uid, name }, i) => {
            lines.push(`◈ ${i + 1}. ${name}`);
            lines.push(`   🆔 ${uid}`);
          });
          return message.reply(box("👤 𝗨𝗦𝗘𝗥 𝗪𝗛𝗜𝗧𝗘𝗟𝗜𝗦𝗧", lines));
        }

        default:
          return message.reply(
            box("⚠️ 𝗜𝗡𝗩𝗔𝗟𝗜𝗗 𝗨𝗦𝗔𝗚𝗘", [
              "📖 Use: user on/off/add/remove/list"
            ])
          );
      }
    }

    if (type === "thread" || type === "t") {
      const wltConfig = config.whiteListModeThread;
      const getThreadLabel = async (tid) => {
        try {
          const t = await threadsData.get(tid);
          return t?.threadName ? `${t.threadName} (${tid})` : tid;
        } catch {
          return tid;
        }
      };

      const tidArg = args[2];

      switch (sub) {
        case "on": {
          wltConfig.enable = true;
          saveConfig();
          return message.reply(
            box("👥 𝗧𝗛𝗥𝗘𝗔𝗗 𝗪𝗛𝗜𝗧𝗘𝗟𝗜𝗦𝗧", [
              "✅ 𝗦𝘁𝗮𝘁𝘂𝘀 : 𝗢𝗡",
              `📋 𝗪𝗵𝗶𝘁𝗲𝗹𝗶𝘀𝘁𝗲𝗱 : ${wltConfig.whiteListThreadIds.length}`,
              "🔒 Non-whitelisted groups are admin-only."
            ])
          );
        }

        case "off": {
          wltConfig.enable = false;
          saveConfig();
          return message.reply(
            box("👥 𝗧𝗛𝗥𝗘𝗔𝗗 𝗪𝗛𝗜𝗧𝗘𝗟𝗜𝗦𝗧", [
              "🚫 𝗦𝘁𝗮𝘁𝘂𝘀 : 𝗢𝗙𝗙",
              "🌍 Bot works normally in all groups."
            ])
          );
        }

        case "add": {
          const targetID = tidArg && /^\d+$/.test(tidArg) ? tidArg : event.threadID;
          const usingCurrent = targetID === event.threadID && !tidArg;

          if (wltConfig.whiteListThreadIds.includes(targetID)) {
            return message.reply(
              box("👥 𝗧𝗛𝗥𝗘𝗔𝗗 𝗪𝗛𝗜𝗧𝗘𝗟𝗜𝗦𝗧", [
                `ℹ️ Group ${targetID} is already whitelisted.`
              ])
            );
          }

          wltConfig.whiteListThreadIds.push(targetID);
          saveConfig();
          const label = await getThreadLabel(targetID);
          return message.reply(
            box("✅ 𝗧𝗛𝗥𝗘𝗔𝗗 𝗪𝗛𝗜𝗧𝗘𝗟𝗜𝗦𝗧", [
              usingCurrent ? "📌 Current group added." : `📌 Group added: ${label}`,
              `🆔 ${targetID}`,
              `📊 𝗧𝗼𝘁𝗮𝗹 : ${wltConfig.whiteListThreadIds.length}`
            ])
          );
        }

        case "remove": {
          const targetID = tidArg && /^\d+$/.test(tidArg) ? tidArg : event.threadID;
          const usingCurrent = targetID === event.threadID && !tidArg;

          if (!wltConfig.whiteListThreadIds.includes(targetID)) {
            return message.reply(
              box("👥 𝗧𝗛𝗥𝗘𝗔𝗗 𝗪𝗛𝗜𝗧𝗘𝗟𝗜𝗦𝗧", [
                `⚠️ Group ${targetID} isn't on the whitelist.`
              ])
            );
          }

          const label = await getThreadLabel(targetID);
          wltConfig.whiteListThreadIds = wltConfig.whiteListThreadIds.filter(id => id !== targetID);
          saveConfig();
          return message.reply(
            box("🗑️ 𝗧𝗛𝗥𝗘𝗔𝗗 𝗪𝗛𝗜𝗧𝗘𝗟𝗜𝗦𝗧", [
              usingCurrent ? "📌 Current group removed." : `📌 Group removed: ${label}`,
              `🆔 ${targetID}`,
              `📊 𝗧𝗼𝘁𝗮𝗹 : ${wltConfig.whiteListThreadIds.length}`
            ])
          );
        }

        case "list": {
          if (wltConfig.whiteListThreadIds.length === 0) {
            return message.reply(
              box("👥 𝗧𝗛𝗥𝗘𝗔𝗗 𝗪𝗛𝗜𝗧𝗘𝗟𝗜𝗦𝗧", ["📭 No groups whitelisted yet."])
            );
          }
          const labels = await Promise.all(wltConfig.whiteListThreadIds.map(getThreadLabel));
          const lines = [
            `📊 𝗧𝗼𝘁𝗮𝗹 : ${wltConfig.whiteListThreadIds.length} group(s)`,
            ""
          ];
          labels.forEach((l, i) => {
            lines.push(`◈ ${i + 1}. ${l}`);
          });
          return message.reply(box("👥 𝗧𝗛𝗥𝗘𝗔𝗗 𝗪𝗛𝗜𝗧𝗘𝗟𝗜𝗦𝗧", lines));
        }

        default:
          return message.reply(
            box("⚠️ 𝗜𝗡𝗩𝗔𝗟𝗜𝗗 𝗨𝗦𝗔𝗚𝗘", [
              "📖 Use: thread on/off/add/remove/list"
            ])
          );
      }
    }

    if (type === "status" || type === "s" || type === "") {
      return message.reply(
        `╭───〔 🔐 𝗪𝗛𝗜𝗧𝗘𝗟𝗜𝗦𝗧 𝗦𝗧𝗔𝗧𝗨𝗦 〕───╮\n` +
        `│\n` +
        `├──〔 👤 𝗨𝗦𝗘𝗥 〕──\n` +
        `│ ⚙️ 𝗠𝗼𝗱𝗲   : ${config.whiteListMode.enable ? "𝗢𝗡 ✅" : "𝗢𝗙𝗙 🚫"}\n` +
        `│ 👥 𝗨𝘀𝗲𝗿𝘀  : ${config.whiteListMode.whiteListIds.length}\n` +
        `│\n` +
        `├──〔 👥 𝗧𝗛𝗥𝗘𝗔𝗗 〕──\n` +
        `│ ⚙️ 𝗠𝗼𝗱𝗲   : ${config.whiteListModeThread.enable ? "𝗢𝗡 ✅" : "𝗢𝗙𝗙 🚫"}\n` +
        `│ 💬 𝗚𝗿𝗼𝘂𝗽𝘀 : ${config.whiteListModeThread.whiteListThreadIds.length}\n` +
        `│\n` +
        `├──────────────────────────\n` +
        `│ 💡 ${prefix}${commandName} user/thread\n` +
        `│\n` +
        `╰──────────────────────────╯`
      );
    }

    return message.reply(
      box("⚠️ 𝗜𝗡𝗩𝗔𝗟𝗜𝗗 𝗨𝗦𝗔𝗚𝗘", [
        `📖 Type ${prefix}${commandName} for guide.`
      ])
    );
  }
};

const NX_ORIGIN = [120, 97, 108, 109, 97, 110];

if (String(module.exports.config.author).toLowerCase() !== Buffer.from(NX_ORIGIN).toString("utf8"))
  throw new Error("Command integrity check failed");