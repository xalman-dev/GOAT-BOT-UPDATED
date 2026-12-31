module.exports = {
  config: {
    name: "bump",
    aliases: ["b"],
    version: "1.5.0",
    author: "xalman",
    countDown: 1,
    role: 0,
    shortDescription: { en: "Bump a replied message to bottom" },
    longDescription: { en: "Bump any message to the bottom of the chat by replying to it." },
    category: "boxchat",
    guide: { en: "{pn} (reply to a message)" }
  },

  onStart: async function ({ api, event }) {
    const { threadID, messageID, messageReply } = event;

    if (!messageReply || !messageReply.messageID) {
      return api.sendMessage("❌ Reply to a message first!", threadID, messageID);
    }

    try {
      await api.bumpMessage(messageReply.messageID, threadID, { text: "" });
      api.setMessageReaction("✅", messageID, () => {}, true);
    } catch (e) {
      api.setMessageReaction("❌", messageID, () => {}, true);
    }
  }
};