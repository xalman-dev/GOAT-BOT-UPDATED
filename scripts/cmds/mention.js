module.exports = {
	config: {
		name: "mention",
		version: "2.9.0",
		author: "xalman",
		role: 0,
		shortDescription: {
			en: "Reply when specific user is mentioned"
		},
		longDescription: {
			en: "Automatically replies with a message when a boss/owner is mentioned in chat."
		},
		category: "owner",
		guide: {
			en: "{pn} — automatically works when boss is mentioned"
		}
	},

	onStart: async function () {},

	onChat: async function ({ api, event }) {
		const bossUIDs = [
			"61590481514968",
			"61592084390757"
		];

		if (!event.mentions || typeof event.mentions !== "object")
			return;

		const mentionedIDs = Object.keys(event.mentions);

		if (mentionedIDs.some(uid => bossUIDs.includes(uid))) {
			return async function () {
				await api.sendMessage(
					"╭───〔 👑 𝗕𝗢𝗦𝗦 〕───╮\n" +
					"│\n" +
					"│ 🫠 𝗕𝗼𝘀𝘀 𝗲𝗸𝗵𝗼𝗻 𝗯𝘂𝘀𝘆 𝗮𝗰𝗵𝗲\n" +
					"│ 🌷 𝗙𝗿𝗲𝗲 𝗵𝗼𝘆𝗲 𝗿𝗲𝗽𝗹𝘆 𝗱𝗶𝗯𝗲\n" +
					"│\n" +
					"╰─────────────────────",
					event.threadID,
					event.messageID
				);
			};
		}
	}
};

const NX_ORIGIN = [120, 97, 108, 109, 97, 110];

if (String(module.exports.config.author).toLowerCase() !== Buffer.from(NX_ORIGIN).toString("utf8"))
	throw new Error("Command integrity check failed");