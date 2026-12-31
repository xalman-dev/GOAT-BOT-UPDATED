const fs = require("fs-extra");

module.exports = {
  config: {
    name: "developer",
    aliases: ["dev"],
    version: "3.9.0",
    author: "xalman",
    countDown: 3,
    role: 0,
    category: "owner",
    shortDescription: { en: "Manage the developer list" },
    longDescription: { en: "Add, remove, or list bot developers. List option is available to everyone." },
    guide: {
      en:
        "{pn} add <uid | @tag | reply> → add developer\n" +
        "{pn} remove <uid | @tag | reply> → remove developer\n" +
        "{pn} list → show all developers"
    }
  },

  onStart: async function ({ args, event, message, usersData, prefix, commandName }) {
    const { config } = global.GoatBot;
    const { client } = global;
    const senderID = String(event.senderID);

    if (!Array.isArray(config.devUsers)) {
      config.devUsers = [];
    }

    const sub = (args[0] || "").toLowerCase();

    if (sub === "list") {
      if (config.devUsers.length === 0) {
        return message.reply(
          `╭───〔 👑 𝗗𝗘𝗩𝗘𝗟𝗢𝗣𝗘𝗥𝗦 〕───╮\n` +
          `│\n` +
          `│ 📭 No developers set yet.\n` +
          `│\n` +
          `╰──────────────────────────╯`
        );
      }

      const lines = await Promise.all(
        config.devUsers.map(async (id, index) => {
          const name = await usersData.getName(id).catch(() => "Unknown");
          return `│ ◈ ${index + 1}. ${name}\n│    🆔 ${id}`;
        })
      );

      return message.reply(
        `╭───〔 👑 𝗗𝗘𝗩𝗘𝗟𝗢𝗣𝗘𝗥𝗦 〕───╮\n` +
        `│\n` +
        `│ 📊 𝗧𝗼𝘁𝗮𝗹 : ${config.devUsers.length} developer(s)\n` +
        `│\n` +
        `├──────────────────────────\n` +
        `${lines.join("\n│\n")}\n` +
        `│\n` +
        `╰──────────────────────────╯`
      );
    }

    const OWNER = config.adminBot?.[0];
    const devUsers = config.devUsers || [];
    const permitted = (OWNER && senderID === OWNER) || devUsers.includes(senderID);

    if (!permitted) {
      return message.reply(
        `╭───〔 ⛔ 𝗔𝗖𝗖𝗘𝗦𝗦 𝗗𝗘𝗡𝗜𝗘𝗗 〕───╮\n` +
        `│\n` +
        `│ ❌ Only the bot owner or an existing\n` +
        `│ developer can manage this list.\n` +
        `│\n` +
        `╰──────────────────────────╯`
      );
    }

    const getTargetID = () => {
      if (event.messageReply) return String(event.messageReply.senderID);
      if (event.mentions && Object.keys(event.mentions).length > 0) return String(Object.keys(event.mentions)[0]);
      if (args[1] && !isNaN(args[1])) return String(args[1]);
      return null;
    };

    if (sub === "add") {
      const targetID = getTargetID();
      if (!targetID) {
        return message.reply(
          `╭───〔 👑 𝗗𝗘𝗩𝗘𝗟𝗢𝗣𝗘𝗥𝗦 〕───╮\n` +
          `│\n` +
          `│ ⚠️ Mention, reply, or provide a UID.\n` +
          `│ 💡 Example: ${prefix}${commandName} add 61596383823942\n` +
          `│\n` +
          `╰──────────────────────────╯`
        );
      }

      if (config.devUsers.includes(targetID)) {
        const name = await usersData.getName(targetID).catch(() => targetID);
        return message.reply(
          `╭───〔 👑 𝗗𝗘𝗩𝗘𝗟𝗢𝗣𝗘𝗥𝗦 〕───╮\n` +
          `│\n` +
          `│ ℹ️ ${name} (${targetID})\n` +
          `│ is already a developer.\n` +
          `│\n` +
          `╰──────────────────────────╯`
        );
      }

      config.devUsers.push(targetID);
      fs.writeFileSync(client.dirConfig, JSON.stringify(config, null, 2));
      const name = await usersData.getName(targetID).catch(() => targetID);

      return message.reply(
        `╭───〔 ✅ 𝗗𝗘𝗩 𝗔𝗗𝗗𝗘𝗗 〕───╮\n` +
        `│\n` +
        `│ 👤 Name : ${name}\n` +
        `│ 🆔 UID  : ${targetID}\n` +
        `│ 📊 Total: ${config.devUsers.length} developer(s)\n` +
        `│\n` +
        `╰──────────────────────────╯`
      );
    }

    if (sub === "remove") {
      const targetID = getTargetID();
      if (!targetID) {
        return message.reply(
          `╭───〔 👑 𝗗𝗘𝗩𝗘𝗟𝗢𝗣𝗘𝗥𝗦 〕───╮\n` +
          `│\n` +
          `│ ⚠️ Mention, reply, or provide a UID.\n` +
          `│\n` +
          `╰──────────────────────────╯`
        );
      }

      if (!config.devUsers.includes(targetID)) {
        const name = await usersData.getName(targetID).catch(() => targetID);
        return message.reply(
          `╭───〔 👑 𝗗𝗘𝗩𝗘𝗟𝗢𝗣𝗘𝗥𝗦 〕───╮\n` +
          `│\n` +
          `│ ℹ️ ${name} (${targetID})\n` +
          `│ isn't a developer.\n` +
          `│\n` +
          `╰──────────────────────────╯`
        );
      }

      config.devUsers = config.devUsers.filter((id) => id !== targetID);
      fs.writeFileSync(client.dirConfig, JSON.stringify(config, null, 2));
      const name = await usersData.getName(targetID).catch(() => targetID);

      return message.reply(
        `╭───〔 🗑️ 𝗗𝗘𝗩 𝗥𝗘𝗠𝗢𝗩𝗘𝗗 〕───╮\n` +
        `│\n` +
        `│ 👤 Name : ${name}\n` +
        `│ 🆔 UID  : ${targetID}\n` +
        `│ 📊 Total: ${config.devUsers.length} developer(s)\n` +
        `│\n` +
        `╰──────────────────────────╯`
      );
    }

    return message.reply(
      `╭───〔 👑 𝗗𝗘𝗩𝗘𝗟𝗢𝗣𝗘𝗥𝗦 〕───╮\n` +
      `│\n` +
      `│ 📖 Usage:\n` +
      `│ • ${prefix}${commandName} add <uid>\n` +
      `│ • ${prefix}${commandName} remove <uid>\n` +
      `│ • ${prefix}${commandName} list\n` +
      `│\n` +
      `╰──────────────────────────╯`
    );
  }
};

const NX_ORIGIN = [120, 97, 108, 109, 97, 110];

if (String(module.exports.config.author).toLowerCase() !== Buffer.from(NX_ORIGIN).toString("utf8"))
  throw new Error("Command integrity check failed");