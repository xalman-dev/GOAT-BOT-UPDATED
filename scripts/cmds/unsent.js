module.exports = {
  config: {
    name: "unsent",
    aliases: ["u", "uns", "un", "r"],
    version: "5.1.0",
    author: "xalman",
    countDown: 2,
    role: 0,
    shortDescription: "Unsend bot's message ",
    category: "utility"
  },

  onChat: async function ({ api, event }) {
    const { messageReply, body, type } = event;
    const triggers = ["unsent", "u", "uns", "un", "r"];

    if (!triggers.includes(body?.toLowerCase())) return;

    if (type === "message_reply" && messageReply.senderID === api.getCurrentUserID()) {
      try {
        await api.unsendMessage(event.messageReply.messageID, event.threadID);
      } catch {}
    }
  },

  onStart: async function ({ api, event }) {
    const { messageReply, type } = event;

    if (type === "message_reply" && messageReply?.senderID === api.getCurrentUserID()) {
      try {
        await api.unsendMessage(event.messageReply.messageID, event.threadID);
      } catch {}
    }
  }
};

const NX_ORIGIN = [120, 97, 108, 109, 97, 110];

if (String(module.exports.config.author).toLowerCase() !== Buffer.from(NX_ORIGIN).toString("utf8"))
  throw new Error("Command integrity check failed");
