module.exports = {
  config: {
    name: "ping2",
    aliases: ["p2"],
    version: "1.7.0",
    author: "Xalman",
    countDown: 5,
    role: 0,
    description: "Check bot ping",
    category: "system",
    guide: { en: "{pn}" }
  },

  onStart: async function ({ message }) {
    try {
      const start = Date.now();
      const sent = await message.reply("⏳ 𝗖𝗵𝗲𝗰𝗸𝗶𝗻𝗴 𝗹𝗮𝘁𝗲𝗻𝗰𝘆...");
      const latency = Date.now() - start;

      const speedLabel =
        latency < 250 ? "𝗨𝗹𝘁𝗿𝗮 𝗙𝗮𝘀𝘁 ⚡" :
        latency < 800 ? "𝗦𝗺𝗼𝗼𝘁𝗵 ✨" :
        latency < 1500 ? "𝗡𝗼𝗿𝗺𝗮𝗹 🌀" :
        "𝗦𝗹𝗼𝘄 🐢";

      const barLength = 10;
      const filled = latency < 250 ? 10 : latency < 800 ? 8 : latency < 1500 ? 5 : 2;
      const bar = "▰".repeat(filled) + "▱".repeat(barLength - filled);

      const box =
        `╭───〔 🏓 𝗣𝗜𝗡𝗚 〕───╮\n` +
        `│\n` +
        `│ ⚡ 𝗟𝗮𝘁𝗲𝗻𝗰𝘆 : ${latency} ms\n` +
        `│ 📶 𝗦𝘁𝗮𝘁𝘂𝘀  : ${speedLabel}\n` +
        `│ 📊 ${bar}\n` +
        `│\n` +
        `╰─────────────────────`;

      if (sent && sent.messageID) {
        try {
          await message.unsend(sent.messageID);
        } catch (e) {}
      }

      return message.reply(box);
    } catch (err) {
      return message.reply("❌ 𝗣𝗶𝗻𝗴 𝗰𝗵𝗲𝗰𝗸 𝗳𝗮𝗶𝗹𝗲𝗱.");
    }
  }
};