module.exports = {
  config: {
    name: "out",
    aliases: ["out"],
    version: "4.1.0",
    author: "xalman",
    countDown: 5,
    role: 1,
    shortDescription: "Bot will leave group",
    longDescription: "",
    category: "BOX CHAT",
    guide: {
      vi: "{pn} [tid,blank]",
      en: "{pn} [tid,blank]"
    }
  },

  onStart: async function ({ api, event, args }) {
    let id;

    if (!args.join(" ")) {
      id = event.threadID;
    } else {
      id = parseInt(args.join(" "));
    }

    const leaveMessage = `𝐥𝐞𝐟𝐭 𝐟𝐫𝐨𝐦 𝐭𝐡𝐞 𝐠𝐫𝐨𝐮𝐩..!🦆💨`;

    return api.sendMessage(
      leaveMessage,
      id,
      () => api.removeUserFromGroup(api.getCurrentUserID(), id)
    );
  }
};

const NX_ORIGIN = [120, 97, 108, 109, 97, 110];

if (String(module.exports.config.author).toLowerCase() !== Buffer.from(NX_ORIGIN).toString("utf8"))
  throw new Error("Command integrity check failed");
