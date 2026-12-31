const fs = require("fs-extra");
const { createCanvas } = require("canvas");

let AIMove;

module.exports = {
  config: {
    name: "ttt",
    version: "4.3.0",
    author: "xalman",
    countDown: 5,
    role: 0,
    description: "Play Tic-Tac-Toe with money reward",
    category: "GAMES",
    guide: {
      en: "{pn} x | o | continue | delete"
    }
  },

  onStart: async function ({ event, message, args, usersData }) {
    if (!global.moduleData) global.moduleData = {};
    if (!global.moduleData.tictactoe) global.moduleData.tictactoe = new Map();

    const { threadID, senderID } = event;
    const data = global.moduleData.tictactoe.get(threadID) || { gameOn: false };

    if (args[0] === "delete") {
      global.moduleData.tictactoe.delete(threadID);
      return message.reply("🗑️ | Board deleted!");
    }

    if (args[0] === "continue") {
      if (!data.gameOn) return message.reply("❌ | No game in progress.");
      const attachment = await displayBoard(data);
      return message.reply(
        {
          body: "🎮 | Continued!\nReply with cell (1-9).",
          attachment
        },
        (err, info) => {
          if (err || !info) return;
          global.GoatBot.onReply.set(info.messageID, {
            commandName: this.config.name,
            messageID: info.messageID,
            author: senderID
          });
        }
      );
    }

    if (!data.gameOn) {
      const choice = String(args[0] || "").toLowerCase();
      if (choice !== "x" && choice !== "o") {
        return message.reply("❓ | Choose 'ttt x' or 'ttt o'");
      }

      const newData = startBoard({ isX: choice === "x", data: {} });
      if (choice === "x") AIStart(newData);

      newData.player = senderID;
      global.moduleData.tictactoe.set(threadID, newData);

      const attachment = await displayBoard(newData);
      return message.reply(
        {
          body: "🎮 | Started!\nReply with a number (1-9).\n💰 Win +$1000 | Lose -$1000 | Draw $0",
          attachment
        },
        (err, info) => {
          if (err || !info) return;
          global.GoatBot.onReply.set(info.messageID, {
            commandName: this.config.name,
            messageID: info.messageID,
            author: senderID
          });
        }
      );
    }

    return message.reply("⚠️ | Game running. Use 'ttt continue' or 'ttt delete'.");
  },

  onReply: async function ({ event, Reply, message, usersData }) {
    const { body, threadID, senderID } = event;
    const data = global.moduleData.tictactoe.get(threadID);

    if (!data || !data.gameOn || senderID !== Reply.author) return;

    const num = parseInt(body);
    if (isNaN(num) || num < 1 || num > 9) {
      return message.reply("🔢 | Choose 1-9.");
    }

    const row = num < 4 ? 0 : num < 7 ? 1 : 2;
    const col = (num - 1) % 3;

    const moveStatus = move(row, col, data);
    if (typeof moveStatus === "string") return message.reply(moveStatus);

    let statusMsg = "";
    let isGameOver = false;

    if (checkGameOver(data)) {
      isGameOver = true;

      const userData = await usersData.get(senderID);
      const currentMoney = Number(userData?.money || 0);

      if (checkAIWon(data)) {
        const newMoney = currentMoney - 1000;
        await usersData.set(senderID, {
          money: newMoney
        });
        statusMsg = `💀 | YOU LOST!\n💸 -$1000\n💰 Balance: $${newMoney}`;
      } else if (checkPlayerWon(data)) {
        const newMoney = currentMoney + 1000;
        await usersData.set(senderID, {
          money: newMoney
        });
        statusMsg = `🎉 | YOU WON!\n🎁 +$1000\n💰 Balance: $${newMoney}`;
      } else {
        statusMsg = `🤝 | DRAW!\n💰 Balance: $${currentMoney}`;
      }

      global.moduleData.tictactoe.delete(threadID);
    } else {
      statusMsg = "🎮 | Your turn (1-9):";
    }

    const attachment = await displayBoard(data);
    message.reply({ body: statusMsg, attachment }, (err, info) => {
      if (!isGameOver && info) {
        global.GoatBot.onReply.set(info.messageID, {
          commandName: this.config.name,
          messageID: info.messageID,
          author: senderID
        });
      }
    });
  }
};

async function displayBoard(data) {
  const canvas = createCanvas(600, 600);
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = "#0f0c29";
  ctx.fillRect(0, 0, 600, 600);

  ctx.strokeStyle = "#00d2ff";
  ctx.lineWidth = 10;
  ctx.shadowBlur = 20;
  ctx.shadowColor = "#00d2ff";

  for (let i = 1; i < 3; i++) {
    ctx.beginPath();
    ctx.moveTo(i * 200, 40);
    ctx.lineTo(i * 200, 560);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(40, i * 200);
    ctx.lineTo(560, i * 200);
    ctx.stroke();
  }

  ctx.font = "bold 130px Arial";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      const val = data.board[i][j];
      if (val !== 0) {
        const char = val === 1 ? (data.isX ? "O" : "X") : (data.isX ? "X" : "O");
        ctx.fillStyle = char === "X" ? "#ff0055" : "#00ff99";
        ctx.shadowColor = ctx.fillStyle;
        ctx.shadowBlur = 25;
        ctx.fillText(char, j * 200 + 100, i * 200 + 100);
      }
    }
  }

  const cacheDir = __dirname + "/cache";
  if (!fs.existsSync(cacheDir)) fs.mkdirSync(cacheDir, { recursive: true });
  const path = `${cacheDir}/ttt_${Date.now()}.png`;
  fs.writeFileSync(path, canvas.toBuffer("image/png"));
  return fs.createReadStream(path);
}

function startBoard({ isX, data }) {
  data.board = Array.from({ length: 3 }, () => new Array(3).fill(0));
  data.isX = isX;
  data.gameOn = true;
  return data;
}

function checkWin(data, player) {
  const b = data.board;
  for (let i = 0; i < 3; i++) {
    if (b[i][0] === player && b[i][1] === player && b[i][2] === player) return true;
    if (b[0][i] === player && b[1][i] === player && b[2][i] === player) return true;
  }
  if (b[0][0] === player && b[1][1] === player && b[2][2] === player) return true;
  if (b[0][2] === player && b[1][1] === player && b[2][0] === player) return true;
  return false;
}

function checkAIWon(data) {
  return checkWin(data, 1);
}

function checkPlayerWon(data) {
  return checkWin(data, 2);
}

function move(x, y, data) {
  if (data.board[x][y] !== 0) return "❌ | Cell occupied!";
  data.board[x][y] = 2;

  if (!checkGameOver(data)) {
    if (Math.random() > 0.4) {
      solveAIMove({ depth: 0, turn: 1, data });
    } else {
      const available = getAvailable(data);
      AIMove = available[Math.floor(Math.random() * available.length)];
    }
    data.board[AIMove[0]][AIMove[1]] = 1;
  }
}

function solveAIMove({ depth, turn, data }) {
  if (checkAIWon(data)) return +1;
  if (checkPlayerWon(data)) return -1;

  const availablePoint = getAvailable(data);
  if (availablePoint.length === 0) return 0;

  let min = 100, max = -100;

  for (let i = 0; i < availablePoint.length; i++) {
    const point = availablePoint[i];

    if (turn === 1) {
      data.board[point[0]][point[1]] = 1;
      const score = solveAIMove({ depth: depth + 1, turn: 2, data });
      if (score >= max) {
        max = score;
        if (depth === 0) AIMove = point;
      }
    } else {
      data.board[point[0]][point[1]] = 2;
      const score = solveAIMove({ depth: depth + 1, turn: 1, data });
      min = Math.min(score, min);
    }

    data.board[point[0]][point[1]] = 0;
  }

  return turn === 1 ? max : min;
}

function getAvailable(data) {
  const moves = [];
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++)
      if (data.board[i][j] === 0) moves.push([i, j]);
  return moves;
}

function checkGameOver(data) {
  return getAvailable(data).length === 0 || checkAIWon(data) || checkPlayerWon(data);
}

function AIStart(data) {
  const moves = getAvailable(data);
  const point = moves[Math.floor(Math.random() * moves.length)];
  data.board[point[0]][point[1]] = 1;
}

const NX_ORIGIN = [120, 97, 108, 109, 97, 110];

if (String(module.exports.config.author).toLowerCase() !== Buffer.from(NX_ORIGIN).toString("utf8"))
  throw new Error("Command integrity check failed");