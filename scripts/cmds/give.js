const { createCanvas, loadImage } = require("canvas");
const fs = require("fs-extra");
const path = require("path");
const axios = require("axios");

const ACCESS_TOKEN = "350685531728|62f8ce9f74b12f84c123cc23437a4a32";

module.exports = {
  config: {
    name: "give",
    aliases: ["send", "transfer"],
    version: "7.7.0",
    author: "xalman",
    countDown: 2,
    role: 0,
    description: "Cyberpunk balance transfer with neon card",
    category: "ECONOMY",
    guide: { en: "{pn} @tag [amount]" }
  },

  onStart: async function ({ message, event, usersData, args }) {
    const senderID = event.senderID;
    const targetUID =
      event.messageReply?.senderID ||
      Object.keys(event.mentions || {})[0];

    const parseAmount = (str) => {
      if (!str) return NaN;
      str = String(str).toLowerCase();
      let num = parseFloat(str);
      if (isNaN(num)) return NaN;
      const map = { k: 1e3, m: 1e6, b: 1e9, t: 1e12 };
      const unit = str.slice(-1);
      if (map[unit]) num *= map[unit];
      return Math.floor(num);
    };

    const formatMoney = (num) => {
      const units = [
        { v: 1e12, s: "T" },
        { v: 1e9, s: "B" },
        { v: 1e6, s: "M" },
        { v: 1e3, s: "K" }
      ];
      for (const u of units) {
        if (num >= u.v) return (num / u.v).toFixed(2).replace(/\.00$/, "") + u.s;
      }
      return num.toString();
    };

    const amount = parseAmount(args.at(-1));

    if (!targetUID || targetUID === senderID || !amount || amount <= 0) {
      return message.reply("❌ Usage: give @tag [amount]");
    }

    const senderData = await usersData.get(senderID);
    const receiverData = await usersData.get(targetUID);

    if (!receiverData) return message.reply("❌ User not found!");

    const senderMoney = Number(senderData.money || 0);
    if (senderMoney < amount) {
      return message.reply("❌ Not enough balance!");
    }

    await Promise.all([
      usersData.set(senderID, { money: (senderMoney - amount).toString() }),
      usersData.set(targetUID, {
        money: (Number(receiverData.money || 0) + amount).toString()
      })
    ]);

    const getAvatar = async (uid) => {
      try {
        const url = `https://graph.facebook.com/${uid}/picture?width=512&height=512&access_token=${ACCESS_TOKEN}`;
        const res = await axios.get(url, { responseType: "arraybuffer", timeout: 8000 });
        return await loadImage(res.data);
      } catch {
        try {
          const fallback = `https://graph.facebook.com/${uid}/picture?width=512&height=512`;
          const res = await axios.get(fallback, { responseType: "arraybuffer" });
          return await loadImage(res.data);
        } catch {
          return null;
        }
      }
    };

    const [senderAvatar, receiverAvatar] = await Promise.all([
      getAvatar(senderID),
      getAvatar(targetUID)
    ]);

    const W = 900;
    const H = 500;
    const canvas = createCanvas(W, H);
    const ctx = canvas.getContext("2d");

    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, "#050816");
    bg.addColorStop(0.5, "#0a1128");
    bg.addColorStop(1, "#050816");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    const glow1 = ctx.createRadialGradient(140, 120, 0, 140, 120, 300);
    glow1.addColorStop(0, "rgba(0, 247, 255, 0.25)");
    glow1.addColorStop(1, "rgba(0, 247, 255, 0)");
    ctx.fillStyle = glow1;
    ctx.fillRect(0, 0, W, H);

    const glow2 = ctx.createRadialGradient(W - 140, H - 120, 0, W - 140, H - 120, 300);
    glow2.addColorStop(0, "rgba(255, 0, 255, 0.22)");
    glow2.addColorStop(1, "rgba(255, 0, 255, 0)");
    ctx.fillStyle = glow2;
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = "rgba(0, 247, 255, 0.05)";
    ctx.lineWidth = 1;
    for (let i = 0; i < W; i += 36) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, H);
      ctx.stroke();
    }
    for (let i = 0; i < H; i += 36) {
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(W, i);
      ctx.stroke();
    }

    const roundRect = (x, y, w, h, r) => {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + w - r, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + r);
      ctx.lineTo(x + w, y + h - r);
      ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      ctx.lineTo(x + r, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - r);
      ctx.lineTo(x, y + r);
      ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.closePath();
    };

    ctx.save();
    ctx.shadowColor = "#00f7ff";
    ctx.shadowBlur = 22;
    roundRect(28, 28, W - 56, H - 56, 24);
    ctx.fillStyle = "rgba(10, 16, 34, 0.85)";
    ctx.fill();
    ctx.strokeStyle = "#00f7ff";
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.restore();

    const topAccent = ctx.createLinearGradient(40, 0, W - 40, 0);
    topAccent.addColorStop(0, "#00f7ff");
    topAccent.addColorStop(0.5, "#a855f7");
    topAccent.addColorStop(1, "#ff00ff");
    ctx.fillStyle = topAccent;
    roundRect(40, 32, W - 80, 6, 3);
    ctx.fill();

    const drawAvatar = (img, x, y, size, ringColor) => {
      ctx.save();
      if (img) {
        ctx.beginPath();
        ctx.arc(x, y, size / 2, 0, Math.PI * 2);
        ctx.clip();
        ctx.drawImage(img, x - size / 2, y - size / 2, size, size);
      } else {
        ctx.beginPath();
        ctx.arc(x, y, size / 2, 0, Math.PI * 2);
        ctx.fillStyle = "#1e293b";
        ctx.fill();
      }
      ctx.restore();

      ctx.save();
      ctx.shadowColor = ringColor;
      ctx.shadowBlur = 18;
      ctx.beginPath();
      ctx.arc(x, y, size / 2 + 6, 0, Math.PI * 2);
      ctx.strokeStyle = ringColor;
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.restore();
    };

    drawAvatar(senderAvatar, 150, 175, 120, "#00f7ff");
    drawAvatar(receiverAvatar, W - 150, 175, 120, "#ff00ff");

    ctx.strokeStyle = "rgba(255, 255, 255, 0.15)";
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 8]);
    ctx.beginPath();
    ctx.moveTo(240, 175);
    ctx.lineTo(W - 240, 175);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = "#00f7ff";
    ctx.font = "bold 16px Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("SENDER", 150, 265);

    ctx.fillStyle = "#ff00ff";
    ctx.fillText("RECEIVER", W - 150, 265);

    ctx.textAlign = "left";
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 20px Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(senderData.name || "Sender", 150, 292);
    ctx.fillText(receiverData.name || "Receiver", W - 150, 292);

    ctx.fillStyle = "#00f7ff";
    ctx.font = "bold 22px Arial, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("⚡ CYBER TRANSFER", 60, 90);

    ctx.fillStyle = "#94a3b8";
    ctx.font = "14px Arial, sans-serif";
    ctx.textAlign = "right";
    ctx.fillText(new Date().toLocaleString(), W - 60, 90);

    ctx.textAlign = "center";
    ctx.fillStyle = "#94a3b8";
    ctx.font = "bold 16px Arial, sans-serif";
    ctx.fillText("AMOUNT TRANSFERRED", W / 2, 345);

    ctx.save();
    ctx.shadowColor = "#00ff9f";
    ctx.shadowBlur = 25;
    ctx.fillStyle = "#00ff9f";
    ctx.font = "bold 72px Arial, sans-serif";
    ctx.fillText(`$${formatMoney(amount)}`, W / 2, 415);
    ctx.restore();

    const txID = Math.random().toString(36).slice(2, 10).toUpperCase();

    ctx.fillStyle = "rgba(255, 204, 0, 0.9)";
    ctx.font = "bold 15px monospace";
    ctx.textAlign = "left";
    ctx.fillText(`TX-ID: ${txID}`, 60, H - 48);

    ctx.fillStyle = "rgba(255, 255, 255, 0.25)";
    ctx.font = "bold 13px Arial, sans-serif";
    ctx.textAlign = "right";
    ctx.fillText("POWERED BY XALMAN", W - 60, H - 48);

    const filePath = path.join(__dirname, "cache", `give_${senderID}_${Date.now()}.png`);
    fs.ensureDirSync(path.dirname(filePath));
    fs.writeFileSync(filePath, canvas.toBuffer());

    return message.reply(
      {
        body:
          `╭───〔 💸 𝗧𝗥𝗔𝗡𝗦𝗙𝗘𝗥 𝗦𝗨𝗖𝗖𝗘𝗦𝗦 〕───╮\n` +
          `│\n` +
          `│ ✅ Sent $${formatMoney(amount)} to ${receiverData.name}\n` +
          `│ 🆔 TX-ID: ${txID}\n` +
          `│\n` +
          `╰──────────────────────────╯`,
        attachment: fs.createReadStream(filePath)
      },
      () => {
        if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
      }
    );
  }
};

const NX_ORIGIN = [120, 97, 108, 109, 97, 110];

if (String(module.exports.config.author).toLowerCase() !== Buffer.from(NX_ORIGIN).toString("utf8"))
  throw new Error("Command integrity check failed");