const axios = require("axios");

module.exports = {
  config: {
    name: "namaz",
    aliases: ["prayer", "namaj"],
    version: "2.7.0",
    author: "xalman",
    countDown: 5,
    role: 0,
    shortDescription: { en: "Get prayer times based on city" },
    longDescription: { en: "Get real-time Islamic prayer times (Fajr, Dhuhr, Asr, Maghrib, Isha) for any city." },
    category: "Islamic",
    guide: { en: "{pn} [city_name]" }
  },

  onStart: async ({ api, event, args }) => {
    const { threadID, messageID } = event;
    const city = args.join(" ").trim() || "Dhaka";

    try {
      const res = await axios.get("http://api.aladhan.com/v1/timingsByCity", {
        params: {
          city: city,
          country: "Bangladesh",
          method: 1
        },
        timeout: 15000
      });

      const { timings, date } = res.data.data;

      const infoMsg =
        `╭───〔 🕌 𝗡𝗔𝗠𝗔𝗭 𝗧𝗜𝗠𝗘𝗦 〕───╮\n` +
        `│\n` +
        `│ 📍 𝗖𝗶𝘁𝘆   : ${city.toUpperCase()}\n` +
        `│ 📅 𝗗𝗮𝘁𝗲   : ${date.readable}\n` +
        `│ 🕋 𝗛𝗶𝗷𝗿𝗶  : ${date.hijri.date}\n` +
        `│\n` +
        `├──────────────────────────\n` +
        `│ ✨ 𝗙𝗮𝗷𝗿    : ${timings.Fajr}\n` +
        `│ ☀️ 𝗦𝘂𝗻𝗿𝗶𝘀𝗲 : ${timings.Sunrise}\n` +
        `│ 🕌 𝗗𝗵𝘂𝗵𝗿   : ${timings.Dhuhr}\n` +
        `│ ☁️ 𝗔𝘀𝗿     : ${timings.Asr}\n` +
        `│ 🌅 𝗠𝗮𝗴𝗵𝗿𝗶𝗯 : ${timings.Maghrib}\n` +
        `│ 🌙 𝗜𝘀𝗵𝗮    : ${timings.Isha}\n` +
        `│\n` +
        `├──────────────────────────\n` +
        `│ 🤲 "Perform prayer, for it\n` +
        `│ restrains from shameful and\n` +
        `│ unjust deeds."\n` +
        `│\n` +
        `╰──────────────────────────╯`;

      return api.sendMessage(infoMsg, threadID, messageID);

    } catch (error) {
      return api.sendMessage(
        `╭───〔 🕌 𝗡𝗔𝗠𝗔𝗭 𝗧𝗜𝗠𝗘𝗦 〕───╮\n` +
        `│\n` +
        `│ ❌ Information for "${city}" not found.\n` +
        `│ 💡 Please type the city name correctly in English.\n` +
        `│ Example: !prayer Dhaka\n` +
        `│\n` +
        `╰──────────────────────────╯`,
        threadID,
        messageID
      );
    }
  }
};

const NX_ORIGIN = [120, 97, 108, 109, 97, 110];

if (String(module.exports.config.author).toLowerCase() !== Buffer.from(NX_ORIGIN).toString("utf8"))
  throw new Error("Command integrity check failed");