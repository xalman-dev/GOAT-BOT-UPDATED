const fs = (() => {
    try {
        return require("fs-extra");
    }
    catch (_) {
        return require("fs");
    }
})();
const path = require("path");

const nullAndUndefined = [undefined, null];
const THREAD_INFO_TTL_MS = 20000;
const THREAD_INFO_ERROR_TTL_MS = 2000;
const LANG_CACHE_TTL_MS = 30000;
const COOLDOWN_PRUNE_AFTER_MS = 24 * 60 * 60 * 1000;
const MAX_COOLDOWN_KEYS = 800;
const MAX_THREAD_INFO_CACHE = 100;
const MAX_LANG_CACHE = 40;
const MAX_COMMAND_TOKEN = 64;
const MAX_LOG_TEXT = 500;

const threadInfoCache = new Map();
const customLangCache = new Map();
let analyticsChain = Promise.resolve();
let missingConfigWarned = false;

function getType(obj) {
    return Object.prototype.toString.call(obj).slice(8, -1);
}

function escapeRegExp(value) {
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function clipText(value, max) {
    const text = value == null ? "" : String(value);
    const limit = max || MAX_LOG_TEXT;
    if (text.length <= limit)
        return text;
    return text.slice(0, limit) + "...";
}

function trimMap(map, maxSize) {
    while (map.size > maxSize) {
        const first = map.keys().next().value;
        map.delete(first);
    }
}

function logInfo(tag, message) {
    try {
        const logger = global.utils && global.utils.log;
        if (logger && typeof logger.info === "function")
            logger.info(tag, message);
    }
    catch (_) { }
}

function logErr(tag, message, err) {
    try {
        const logger = global.utils && global.utils.log;
        if (logger && typeof logger.err === "function")
            logger.err(tag, message, err);
    }
    catch (_) { }
}

function safeReply(message, text) {
    try {
        if (!message || typeof message.reply !== "function")
            return null;
        const result = message.reply(text);
        if (result && typeof result.then === "function")
            result.catch(err => logErr("SAFE_REPLY", "Failed to send reply", err));
        return result;
    }
    catch (err) {
        logErr("SAFE_REPLY", "Failed to send reply", err);
        return null;
    }
}

function isCreatableID(id) {
    if (id == null || id === "" || typeof id === "boolean")
        return false;
    if (typeof id === "number")
        return Number.isFinite(id);
    if (typeof id !== "string")
        return false;
    return !isNaN(id);
}

function includesID(list, id) {
    if (!Array.isArray(list) || id == null || id === "")
        return false;
    const target = String(id);
    for (let i = 0; i < list.length; i++) {
        const item = list[i];
        if (item == null)
            continue;
        if (typeof item === "object") {
            if (item.id != null && String(item.id) === target)
                return true;
            if (item.userID != null && String(item.userID) === target)
                return true;
        }
        else if (String(item) === target) {
            return true;
        }
    }
    return false;
}

function findThreadData(threadID) {
    const list = global.db && Array.isArray(global.db.allThreadData) ? global.db.allThreadData : null;
    if (!list)
        return undefined;
    return list.find(t => t && t.threadID == threadID);
}

function findUserData(userID) {
    const list = global.db && Array.isArray(global.db.allUserData) ? global.db.allUserData : null;
    if (!list || userID == null)
        return undefined;
    return list.find(u => u && u.userID == userID);
}

function userLabel(userData) {
    return userData && userData.name ? userData.name : "Unknown";
}

function asIterable(collection) {
    if (!collection)
        return [];
    if (typeof collection[Symbol.iterator] === "function")
        return collection;
    return [];
}

function sanitizeLangCode(value, fallback) {
    const fb = typeof fallback === "string" && /^[A-Za-z0-9_-]{1,32}$/.test(fallback) ? fallback : "en";
    if (typeof value !== "string")
        return fb;
    const trimmed = value.trim();
    if (/^[A-Za-z0-9_-]{1,32}$/.test(trimmed))
        return trimmed;
    return fb;
}

function isExpiredTime(value) {
    // Falsy expire time (including 0) means permanent premium — original behavior.
    if (!value)
        return false;
    if (typeof value === "number")
        return Number.isFinite(value) && value < Date.now();
    if (typeof value === "string") {
        const trimmed = value.trim();
        if (!trimmed)
            return false;
        if (!isNaN(trimmed))
            return Number(trimmed) < Date.now();
        const parsed = Date.parse(trimmed);
        if (Number.isFinite(parsed))
            return parsed < Date.now();
        return false;
    }
    return value < Date.now();
}

function getRole(threadData, senderID) {
    const config = (global.GoatBot && global.GoatBot.config) || {};
    const adminBot = Array.isArray(config.adminBot) ? config.adminBot : [];
    const devUsers = Array.isArray(config.devUsers) ? config.devUsers : [];
    const premiumUsers = Array.isArray(config.premiumUsers) ? config.premiumUsers : [];
    if (senderID == null || senderID === "")
        return 0;
    const adminBox = threadData && Array.isArray(threadData.adminIDs) ? threadData.adminIDs : [];

    if (includesID(devUsers, senderID))
        return 4;
    if (includesID(premiumUsers, senderID)) {
        const list = global.db && Array.isArray(global.db.allUserData) ? global.db.allUserData : [];
        const userData = list.find(u => u && u.userID == senderID);
        const expireRaw = userData && userData.data && userData.data.premiumExpireTime;
        if (expireRaw && isExpiredTime(expireRaw)) {
            if (!global.temp || typeof global.temp !== "object")
                global.temp = {};
            if (!Array.isArray(global.temp.expiredPremiumUsers))
                global.temp.expiredPremiumUsers = [];
            if (!global.temp.expiredPremiumUsers.some(id => String(id) === String(senderID)))
                global.temp.expiredPremiumUsers.push(senderID);
            return includesID(adminBot, senderID) ? 2 : (includesID(adminBox, senderID) ? 1 : 0);
        }
        return 3;
    }
    if (includesID(adminBot, senderID))
        return 2;
    if (includesID(adminBox, senderID))
        return 1;
    return 0;
}

function userHasRequiredMoney(userData, requiredMoney) {
    if (!requiredMoney || requiredMoney <= 0)
        return true;
    const userMoney = userData && userData.money != null ? userData.money : 0;
    return userMoney >= requiredMoney;
}

async function checkMoneyRequirement(userData, requiredMoney) {
    return userHasRequiredMoney(userData, requiredMoney);
}

function isAdmin(senderID) {
    if (senderID == null || senderID === "")
        return false;
    const config = (global.GoatBot && global.GoatBot.config) || {};
    const adminBot = Array.isArray(config.adminBot) ? config.adminBot : [];
    return includesID(adminBot, senderID);
}

function getText(type, reason, time, targetID, lang) {
    try {
        const utils = global.utils;
        if (!utils || typeof utils.getText !== "function")
            return "";
        if (type == "userBanned")
            return utils.getText({ lang, head: "handlerEvents" }, "userBanned", reason, time, targetID);
        else if (type == "threadBanned")
            return utils.getText({ lang, head: "handlerEvents" }, "threadBanned", reason, time, targetID);
        else if (type == "onlyAdminBox")
            return utils.getText({ lang, head: "handlerEvents" }, "onlyAdminBox");
        else if (type == "onlyAdminBot")
            return utils.getText({ lang, head: "handlerEvents" }, "onlyAdminBot");
        return "";
    }
    catch (err) {
        logErr("LANG", `getText failed for ${type}`, err);
        return "";
    }
}

function replaceShortcutInLang(text, prefix, commandName) {
    const source = text == null ? "" : String(text);
    const safePrefix = prefix == null ? "" : String(prefix);
    const safeName = commandName == null ? "" : String(commandName);
    return source
        .replace(/\{(?:p|prefix)\}/g, safePrefix)
        .replace(/\{(?:n|name)\}/g, safeName)
        .replace(/\{pn\}/g, `${safePrefix}${safeName}`);
}

function levenshteinDistance(str1, str2, maxDistance) {
    str1 = typeof str1 === "string" ? str1 : String(str1 ?? "");
    str2 = typeof str2 === "string" ? str2 : String(str2 ?? "");
    const len1 = str1.length;
    const len2 = str2.length;
    if (maxDistance != null && Math.abs(len1 - len2) > maxDistance)
        return maxDistance + 1;
    if (len1 === 0)
        return len2;
    if (len2 === 0)
        return len1;

    let prev = new Array(len2 + 1);
    let curr = new Array(len2 + 1);
    for (let j = 0; j <= len2; j++)
        prev[j] = j;

    for (let i = 1; i <= len1; i++) {
        curr[0] = i;
        let rowMin = curr[0];
        const leftChar = str1.charCodeAt(i - 1);
        for (let j = 1; j <= len2; j++) {
            const cost = leftChar === str2.charCodeAt(j - 1) ? 0 : 1;
            const del = prev[j] + 1;
            const ins = curr[j - 1] + 1;
            const sub = prev[j - 1] + cost;
            let val = del < ins ? del : ins;
            if (sub < val)
                val = sub;
            curr[j] = val;
            if (val < rowMin)
                rowMin = val;
        }
        if (maxDistance != null && rowMin > maxDistance)
            return maxDistance + 1;
        const swap = prev;
        prev = curr;
        curr = swap;
    }
    return prev[len2];
}

function findSimilarCommands(commandName, limit = 1) {
    const maxDistance = 3;
    const commands = global.GoatBot && global.GoatBot.commands;
    const aliases = global.GoatBot && global.GoatBot.aliases;
    if (!commandName || !commands || typeof commands.keys !== "function")
        return [];
    const needle = String(commandName).toLowerCase();
    if (!needle || needle.length > MAX_COMMAND_TOKEN)
        return [];

    const names = [];
    const seen = new Set();
    const pushName = (name) => {
        if (typeof name !== "string" || !name)
            return;
        const key = name.toLowerCase();
        if (seen.has(key))
            return;
        seen.add(key);
        names.push(name);
    };
    try {
        for (const name of commands.keys())
            pushName(name);
        if (aliases && typeof aliases.keys === "function") {
            for (const name of aliases.keys())
                pushName(name);
        }
    }
    catch (err) {
        logErr("COMMAND", "Failed to list commands for suggestions", err);
        return [];
    }

    const ranked = [];
    for (let i = 0; i < names.length; i++) {
        const name = names[i];
        const hay = name.toLowerCase();
        if (hay === needle || hay.length > MAX_COMMAND_TOKEN)
            continue;
        if (Math.abs(hay.length - needle.length) > maxDistance)
            continue;
        const distance = levenshteinDistance(needle, hay, maxDistance);
        if (distance <= maxDistance)
            ranked.push({ name, distance, index: i });
    }
    ranked.sort((a, b) => a.distance - b.distance || a.index - b.index);

    const limitNum = Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : 1;
    const out = [];
    for (let i = 0; i < ranked.length && out.length < limitNum; i++)
        out.push(ranked[i].name);
    return out;
}

function getRoleConfig(utils, command, isGroup, threadData, commandName) {
    const cfg = command && command.config ? command.config : {};
    let roleConfig;
    const roleIsNumber = utils && typeof utils.isNumber === "function"
        ? utils.isNumber(cfg.role)
        : (typeof cfg.role === "number" && !isNaN(cfg.role));

    if (roleIsNumber) {
        roleConfig = {
            onStart: cfg.role
        };
    }
    else if (cfg.role && typeof cfg.role == "object" && !Array.isArray(cfg.role)) {
        if (!cfg.role.onStart)
            cfg.role.onStart = 0;
        roleConfig = cfg.role;
    }
    else {
        roleConfig = {
            onStart: 0
        };
    }

    if (isGroup && threadData && threadData.data && typeof threadData.data === "object") {
        const setRole = threadData.data.setRole;
        const override = setRole && typeof setRole === "object" ? setRole[commandName] : undefined;
        roleConfig.onStart = override ?? roleConfig.onStart;
    }

    for (const key of ["onChat", "onStart", "onReaction", "onReply"]) {
        if (roleConfig[key] == undefined)
            roleConfig[key] = roleConfig.onStart;
    }
    return roleConfig;
}

function isBannedOrOnlyAdmin(userData, threadData, senderID, threadID, isGroup, commandName, message, lang) {
    const config = (global.GoatBot && global.GoatBot.config) || {};
    const adminBot = Array.isArray(config.adminBot) ? config.adminBot : [];
    const hideNotiMessage = (config.hideNotiMessage && typeof config.hideNotiMessage === "object")
        ? config.hideNotiMessage
        : {};

    const infoBannedUser = (userData && userData.banned) || {};
    if (infoBannedUser.status == true) {
        const { reason, date } = infoBannedUser;
        if (hideNotiMessage.userBanned == false)
            safeReply(message, getText("userBanned", reason, date, senderID, lang));
        return true;
    }

    const adminOnly = (config.adminOnly && typeof config.adminOnly === "object") ? config.adminOnly : {};
    const ignoreCommand = Array.isArray(adminOnly.ignoreCommand) ? adminOnly.ignoreCommand : [];
    if (
        adminOnly.enable == true
        && !includesID(adminBot, senderID)
        && !ignoreCommand.includes(commandName)
    ) {
        if (hideNotiMessage.adminOnly == false)
            safeReply(message, getText("onlyAdminBot", null, null, null, lang));
        return true;
    }

    if (isGroup == true && threadData) {
        const data = (threadData.data && typeof threadData.data === "object") ? threadData.data : {};
        const adminIDs = Array.isArray(threadData.adminIDs) ? threadData.adminIDs : [];
        const ignoreOnlyAdmin = Array.isArray(data.ignoreCommanToOnlyAdminBox) ? data.ignoreCommanToOnlyAdminBox : [];
        if (
            data.onlyAdminBox === true
            && !includesID(adminIDs, senderID)
            && !ignoreOnlyAdmin.includes(commandName)
        ) {
            if (!data.hideNotiMessageOnlyAdminBox)
                safeReply(message, getText("onlyAdminBox", null, null, null, lang));
            return true;
        }

        const infoBannedThread = threadData.banned || {};
        if (infoBannedThread.status == true) {
            const { reason, date } = infoBannedThread;
            if (hideNotiMessage.threadBanned == false)
                safeReply(message, getText("threadBanned", reason, date, threadID, lang));
            return true;
        }
    }
    return false;
}

function languageFile(kind, langCode) {
    const root = path.resolve(process.cwd(), "languages", kind);
    const file = path.resolve(root, `${langCode}.js`);
    const rootPrefix = root.endsWith(path.sep) ? root : root + path.sep;
    if (!file.startsWith(rootPrefix))
        return null;
    return file;
}

function loadCustomLangModule(filePath) {
    if (!filePath)
        return null;
    const now = Date.now();
    const cached = customLangCache.get(filePath);
    if (cached && (cached.mod || (now - cached.at) < LANG_CACHE_TTL_MS))
        return cached.mod;
    let mod = null;
    try {
        if (fs.existsSync(filePath))
            mod = require(filePath);
    }
    catch (err) {
        logErr("LANG", `Failed to load language file ${filePath}`, err);
        mod = null;
    }
    customLangCache.set(filePath, { at: now, mod });
    trimMap(customLangCache, MAX_LANG_CACHE);
    return mod;
}

function createGetText2(langCode, pathCustomLang, prefix, command) {
    const commandType = command && command.config && command.config.countDown ? "command" : "command event";
    const commandName = command && command.config && command.config.name ? command.config.name : "unknown";
    let customLang = {};
    const langModule = loadCustomLangModule(pathCustomLang);
    if (langModule && typeof langModule === "object")
        customLang = langModule[commandName]?.text || {};

    const getText2 = function (key, ...args) {
        let template = "";
        if (command && command.langs && command.langs[langCode] && command.langs[langCode][key])
            template = command.langs[langCode][key];
        else if (customLang && customLang[key])
            template = customLang[key];
        let lang = replaceShortcutInLang(template, prefix, commandName);
        for (let i = args.length - 1; i >= 0; i--)
            lang = lang.split(`%${i + 1}`).join(args[i] == null ? "" : String(args[i]));
        return lang || `❌ Can't find text on language "${langCode}" for ${commandType} "${commandName}" with key "${key}"`;
    };
    return getText2;
}

function resolveCountDown(command) {
    let getCoolDown = command && command.config ? command.config.countDown : undefined;
    if ((!getCoolDown && getCoolDown != 0) || isNaN(getCoolDown))
        getCoolDown = 1;
    const ms = Number(getCoolDown) * 1000;
    if (!Number.isFinite(ms))
        return 1000;
    return ms;
}

//created by xalmanx210
function formatWaitSeconds(ms) {
    const seconds = Math.max(0, ms / 1000);
    if (!Number.isFinite(seconds))
        return "0";
    if (seconds >= 10)
        return String(Math.ceil(seconds));
    return (Math.ceil(seconds * 10) / 10).toFixed(1);
}

function cooldownBucket(client, commandName) {
    const store = (client && typeof client === "object")
        ? client
        : (global.client = global.client || {});
    if (!store.countDown || typeof store.countDown !== "object")
        store.countDown = {};
    if (!store.countDown[commandName] || typeof store.countDown[commandName] !== "object" || Array.isArray(store.countDown[commandName]))
        store.countDown[commandName] = {};
    const bucket = store.countDown[commandName];
    const keys = Object.keys(bucket);
    if (keys.length > MAX_COOLDOWN_KEYS) {
        const now = Date.now();
        for (let i = 0; i < keys.length; i++) {
            const stamp = bucket[keys[i]];
            if (typeof stamp !== "number" || now - stamp > COOLDOWN_PRUNE_AFTER_MS)
                delete bucket[keys[i]];
        }
    }
    return bucket;
}

function resolveGlobalCommand(GoatBot, commandName) {
    if (!commandName || !GoatBot || !GoatBot.commands || typeof GoatBot.commands.get !== "function")
        return null;
    const direct = GoatBot.commands.get(commandName);
    if (direct)
        return direct;
    if (!GoatBot.aliases || typeof GoatBot.aliases.get !== "function")
        return null;
    const target = GoatBot.aliases.get(commandName);
    if (target == null)
        return null;
    return GoatBot.commands.get(target) || null;
}

function resolveThreadAlias(GoatBot, aliasesData, commandName) {
    if (!aliasesData || typeof aliasesData !== "object" || Array.isArray(aliasesData) || !commandName)
        return null;
    if (!GoatBot || !GoatBot.commands || typeof GoatBot.commands.get !== "function")
        return null;
    const needle = String(commandName).toLowerCase();
    const keys = Object.keys(aliasesData);
    for (let i = 0; i < keys.length; i++) {
        const cmdName = keys[i];
        const aliases = aliasesData[cmdName];
        if (!Array.isArray(aliases))
            continue;
        let matched = false;
        for (let j = 0; j < aliases.length; j++) {
            if (aliases[j] != null && String(aliases[j]).toLowerCase() === needle) {
                matched = true;
                break;
            }
        }
        if (!matched)
            continue;
        const resolved = GoatBot.commands.get(cmdName) || GoatBot.commands.get(String(cmdName).toLowerCase());
        if (resolved)
            return resolved;
    }
    return null;
}

function resolveCommand(GoatBot, threadData, commandName) {
    const aliasesData = threadData && threadData.data && typeof threadData.data === "object"
        ? threadData.data.aliases
        : null;
    return resolveThreadAlias(GoatBot, aliasesData, commandName) || resolveGlobalCommand(GoatBot, commandName);
}

function withTimeout(promise, ms) {
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("analytics timeout")), ms);
        if (typeof timer.unref === "function")
            timer.unref();
        Promise.resolve(promise).then(
            (value) => {
                clearTimeout(timer);
                resolve(value);
            },
            (err) => {
                clearTimeout(timer);
                reject(err);
            }
        );
    });
}

function bumpAnalytics(globalData, commandName) {
    if (!commandName || !globalData || typeof globalData.get !== "function" || typeof globalData.set !== "function")
        return;
    analyticsChain = analyticsChain.then(async () => {
        const analytics = await withTimeout(globalData.get("analytics", "data", {}), 8000);
        if (!analytics || typeof analytics !== "object" || Array.isArray(analytics))
            return;
        analytics[commandName] = (Number(analytics[commandName]) || 0) + 1;
        await withTimeout(globalData.set("analytics", analytics, "data"), 8000);
    }).catch(err => {
        logErr("ANALYTICS", `Failed to update analytics for ${commandName}`, err);
    });
}

function scoreName(value, needle) {
    if (!value || typeof value !== "string" || !needle)
        return 0;
    const v = value.toLowerCase().trim();
    if (!v)
        return 0;
    if (v === needle)
        return 100;
    const first = v.split(/\s+/)[0];
    if (first === needle)
        return 90;
    if (needle.length >= 2 && (first.startsWith(needle) || v.startsWith(needle + " ")))
        return 70;
    if (needle.length >= 3 && v.includes(needle))
        return 40;
    return 0;
}

function findUserIdByTag(info, tagName) {
    if (!info || !tagName)
        return null;
    const needle = String(tagName).toLowerCase();
    const userInfo = Array.isArray(info.userInfo) ? info.userInfo : [];
    const nicknames = info.nicknames && typeof info.nicknames === "object" ? info.nicknames : {};
    let bestId = null;
    let bestScore = 0;

    const nickKeys = Object.keys(nicknames);
    for (let i = 0; i < nickKeys.length; i++) {
        const score = scoreName(nicknames[nickKeys[i]], needle);
        if (score > bestScore) {
            bestScore = score;
            bestId = nickKeys[i];
        }
    }
    for (let i = 0; i < userInfo.length; i++) {
        const user = userInfo[i] || {};
        const score = Math.max(
            scoreName(user.name, needle),
            scoreName(user.firstName, needle),
            scoreName(user.vanity, needle)
        );
        const uid = user.id != null ? user.id : (user.userID != null ? user.userID : user.uid);
        if (score > bestScore && uid != null) {
            bestScore = score;
            bestId = uid;
        }
    }
    return bestScore > 0 ? bestId : null;
}

async function getThreadInfoCached(api, threadID) {
    if (!api || typeof api.getThreadInfo !== "function" || threadID == null)
        return null;
    const key = String(threadID);
    const now = Date.now();
    const cached = threadInfoCache.get(key);
    if (cached && cached.expires > now)
        return cached.value;
    try {
        const info = await api.getThreadInfo(threadID);
        threadInfoCache.set(key, { value: info || null, expires: now + THREAD_INFO_TTL_MS });
        trimMap(threadInfoCache, MAX_THREAD_INFO_CACHE);
        return info || null;
    }
    catch (err) {
        threadInfoCache.set(key, { value: null, expires: now + THREAD_INFO_ERROR_TTL_MS });
        trimMap(threadInfoCache, MAX_THREAD_INFO_CACHE);
        logErr("MENTION_RESOLVE", `getThreadInfo failed for ${threadID}`, err);
        return null;
    }
}

function createNoopHandlers() {
    const make = () => async function () { };
    return {
        onAnyEvent: make(),
        onFirstChat: make(),
        onChat: make(),
        onStart: make(),
        onReaction: make(),
        onReply: make(),
        onEvent: make(),
        handlerEvent: make(),
        presence: make(),
        read_receipt: make(),
        typ: make()
    };
}

function denyRoleMessage(needRole, commandName, langCode, callText, replyKeys) {
    if (needRole == 1)
        return callText(replyKeys[1], commandName);
    if (needRole == 2)
        return callText(replyKeys[2], commandName);
    if (needRole == 3)
        return replyKeys.premium;
    if (needRole == 4)
        return replyKeys.developer;
    return callText(replyKeys[2], commandName);
}

module.exports = function (api, threadModel, userModel, dashBoardModel, globalModel, usersData, threadsData, dashBoardData, globalData) {
    return async function (event, message) {
        try {
            if (!event || typeof event !== "object" || !event.threadID)
                return createNoopHandlers();

            const utils = global.utils || {};
            const { getPrefix, removeHomeDir, getTime } = utils;
            const client = global.client;
            const GoatBot = global.GoatBot || {};
            const config = (GoatBot.config && typeof GoatBot.config === "object") ? GoatBot.config : {};
            const configCommands = (GoatBot.configCommands && typeof GoatBot.configCommands === "object")
                ? GoatBot.configCommands
                : {};
            if ((!global.GoatBot || !global.GoatBot.configCommands) && !missingConfigWarned) {
                missingConfigWarned = true;
                logErr("CONFIG", "GoatBot.config or configCommands is missing. Handler will keep running with safe defaults.", null);
            }
            const { envGlobal, envCommands, envEvents } = configCommands;
            const autoRefreshThreadInfoFirstTime = !!(config.database && config.database.autoRefreshThreadInfoFirstTime);

            const { messageID, threadID, isGroup } = event;
            const body = typeof event.body === "string" ? event.body : "";
            const senderID = event.userID || event.senderID || event.author;

            if (!global.temp || typeof global.temp !== "object")
                global.temp = {};
            if (!Array.isArray(global.temp.createThreadDataError))
                global.temp.createThreadDataError = [];

            let threadData = findThreadData(threadID);
            if (!threadData && isCreatableID(threadID)) {
                if (global.temp.createThreadDataError.some(id => id == threadID))
                    return createNoopHandlers();
                try {
                    if (threadsData && typeof threadsData.create === "function") {
                        const created = await threadsData.create(threadID);
                        if (created && typeof created === "object")
                            threadData = created;
                    }
                }
                catch (err) {
                    logErr("DATABASE", `Failed to create thread data for ${threadID}`, err);
                    if (!global.temp.createThreadDataError.some(id => id == threadID))
                        global.temp.createThreadDataError.push(threadID);
                    return createNoopHandlers();
                }
                if (!threadData)
                    threadData = findThreadData(threadID);
                if (global.db) {
                    if (!global.db.receivedTheFirstMessage || typeof global.db.receivedTheFirstMessage !== "object")
                        global.db.receivedTheFirstMessage = {};
                    global.db.receivedTheFirstMessage[threadID] = true;
                }
                if (!threadData) {
                    if (!global.temp.createThreadDataError.some(id => id == threadID))
                        global.temp.createThreadDataError.push(threadID);
                    return createNoopHandlers();
                }
            }
            else if (threadData && autoRefreshThreadInfoFirstTime === true && global.db) {
                if (!global.db.receivedTheFirstMessage || typeof global.db.receivedTheFirstMessage !== "object")
                    global.db.receivedTheFirstMessage = {};
                if (!global.db.receivedTheFirstMessage[threadID]) {
                    global.db.receivedTheFirstMessage[threadID] = true;
                    try {
                        if (threadsData && typeof threadsData.refreshInfo === "function")
                            await threadsData.refreshInfo(threadID);
                        const refreshed = findThreadData(threadID);
                        if (refreshed)
                            threadData = refreshed;
                    }
                    catch (err) {
                        logErr("DATABASE", `Failed to refresh thread info for ${threadID}`, err);
                    }
                }
            }

            if (!threadData)
                return createNoopHandlers();

            let userData = findUserData(senderID);
            if (!userData && isCreatableID(senderID)) {
                try {
                    if (usersData && typeof usersData.create === "function") {
                        const created = await usersData.create(senderID);
                        if (created && typeof created === "object")
                            userData = created;
                    }
                }
                catch (err) {
                    logErr("DATABASE", `Failed to create user data for ${senderID}`, err);
                }
                if (!userData)
                    userData = findUserData(senderID);
            }
            if (!userData) {
                userData = {
                    userID: senderID,
                    name: "Unknown",
                    money: 0,
                    data: {},
                    banned: { status: false },
                    _ephemeral: !!isCreatableID(senderID)
                };
            }

            let hideNotiMessage = (config.hideNotiMessage && typeof config.hideNotiMessage === "object" && !Array.isArray(config.hideNotiMessage))
                ? config.hideNotiMessage
                : {};
            const threadHide = threadData.settings && threadData.settings.hideNotiMessage;
            if (threadHide && typeof threadHide === "object" && !Array.isArray(threadHide))
                hideNotiMessage = threadHide;

            let prefix = "";
            try {
                if (typeof getPrefix === "function")
                    prefix = getPrefix(threadID);
            }
            catch (err) {
                logErr("PREFIX", `getPrefix failed for ${threadID}`, err);
                prefix = typeof config.prefix === "string" ? config.prefix : "!";
            }
            if (typeof prefix !== "string")
                prefix = prefix == null ? "" : String(prefix);

            const role = getRole(threadData, senderID);
            const parameters = {
                api, usersData, threadsData, message, event,
                userModel, threadModel, prefix, dashBoardModel,
                globalModel, dashBoardData, globalData, envCommands,
                envEvents, envGlobal, role,
                removeCommandNameFromBody: function removeCommandNameFromBody(body_, prefix_, commandName_) {
                    if ([body_, prefix_, commandName_].every(x => nullAndUndefined.includes(x)))
                        throw new Error("Please provide body, prefix and commandName to use this function, this function without parameters only support for onStart");
                    for (let i = 0; i < arguments.length; i++)
                        if (typeof arguments[i] != "string")
                            throw new Error(`The parameter "${i + 1}" must be a string, but got "${getType(arguments[i])}"`);
                    return String(body_).replace(new RegExp(`^${escapeRegExp(prefix_)}(\\s+|)${escapeRegExp(commandName_)}`, "i"), "").trim();
                }
            };

            const fallbackLang = sanitizeLangCode(config.language, "en");
            const langCode = sanitizeLangCode(threadData.data && threadData.data.lang, fallbackLang);

            function timeNow() {
                try {
                    if (typeof getTime === "function")
                        return getTime("DD/MM/YYYY HH:mm:ss");
                }
                catch (err) {
                    logErr("TIME", "getTime failed", err);
                }
                return "";
            }

            function sanitizeError(err) {
                let raw;
                try {
                    raw = err && err.stack
                        ? err.stack.split("\n").slice(0, 5).join("\n")
                        : JSON.stringify(err, null, 2);
                }
                catch (_) {
                    raw = err ? String(err) : "Unknown error";
                }
                try {
                    if (typeof removeHomeDir === "function")
                        return removeHomeDir(raw);
                }
                catch (_) { }
                return raw;
            }

            function callText(key, ...args) {
                try {
                    if (typeof utils.getText === "function")
                        return utils.getText({ lang: langCode, head: "handlerEvents" }, key, ...args);
                }
                catch (err) {
                    logErr("LANG", `getText failed for ${key}`, err);
                }
                return `❌ ${key}`;
            }

            function langPath(kind) {
                return languageFile(kind, langCode);
            }

            function createMessageSyntaxError(commandName) {
                if (!message || typeof message !== "object")
                    return;
                message.SyntaxError = async function () {
                    return safeReply(message, callText("commandSyntaxError", prefix, commandName));
                };
            }

            let isUserCallCommand = false;
            const ran = {
                onStart: false,
                onChat: false,
                onAnyEvent: false,
                onFirstChat: false,
                onReply: false,
                onReaction: false,
                onEvent: false,
                handlerEvent: false,
                reactionMirror: false
            };

            const hasUsePrefix = config.usePrefix && typeof config.usePrefix === "object";
            const usePrefixCfg = hasUsePrefix
                ? config.usePrefix
                : { enable: true, adminUsePrefix: { enable: true, specificUids: [] } };
            const adminUsePrefixCfg = (usePrefixCfg.adminUsePrefix && typeof usePrefixCfg.adminUsePrefix === "object")
                ? usePrefixCfg.adminUsePrefix
                : { enable: true, specificUids: [] };

            function commandAllowedWithoutPrefix(command, isAdminBot, isSpecificUid) {
                let prefixRequired = prefix.length === 0 ? false : true;
                if (usePrefixCfg.enable === false)
                    prefixRequired = false;
                if ((isAdminBot || isSpecificUid) && adminUsePrefixCfg.enable === false)
                    prefixRequired = false;
                if (
                    command
                    && command.config
                    && command.config.usePrefix !== undefined
                    && usePrefixCfg.enable
                    && prefix
                )
                    prefixRequired = command.config.usePrefix;
                if (!prefix)
                    prefixRequired = false;
                return !prefixRequired;
            }

            async function applyMentionFallback() {
                try {
                    const mentions = event.mentions && typeof event.mentions === "object" && !Array.isArray(event.mentions)
                        ? event.mentions
                        : null;
                    if (mentions && Object.keys(mentions).length > 0) {
                        event.mentions = mentions;
                        return;
                    }

                    const tagMatch = typeof body === "string" ? body.match(/@([^ ]+)/) : null;
                    if (tagMatch) {
                        const tagName = tagMatch[1].replace(/[.,!?;:]+$/g, "");
                        if (tagName && tagName.length <= MAX_COMMAND_TOKEN) {
                            const info = await getThreadInfoCached(api, threadID);
                            const foundID = info ? findUserIdByTag(info, tagName) : null;
                            if (foundID != null) {
                                event.mentions = { [foundID]: "" };
                                return;
                            }
                        }
                    }

                    if (event.messageReply && event.messageReply.senderID != null && event.messageReply.senderID !== "")
                        event.mentions = { [event.messageReply.senderID]: "" };
                }
                catch (err) {
                    logErr("MENTION_RESOLVE", "Failed to resolve mention", err);
                }
            }

            function floatCall(methodName, command, payload, options) {
                Promise.resolve()
                    .then(() => {
                        createMessageSyntaxError(options.commandName);
                        if (!command || typeof command[methodName] !== "function")
                            return undefined;
                        return command[methodName](payload);
                    })
                    .then(async (handler) => {
                        if (typeof handler !== "function")
                            return;
                        if (options.enforceBan) {
                            if (isBannedOrOnlyAdmin(userData, threadData, senderID, threadID, isGroup, options.commandName, message, langCode))
                                return;
                            if (userData && userData._ephemeral)
                                return;
                        }
                        try {
                            await handler();
                            logInfo(methodName, options.successLog);
                        }
                        catch (err) {
                            const time = timeNow();
                            await safeReply(message, callText(options.errorKey, time, options.commandName, sanitizeError(err)));
                            if (options.logInnerError)
                                logErr(methodName, `An error occurred when calling the command ${methodName} ${options.commandName}`, err);
                        }
                    })
                    .catch(err => {
                        logErr(methodName, `An error occurred when calling the command ${methodName} ${options.commandName}`, err);
                    });
            }

            async function onStart() {
                if (ran.onStart)
                    return;
                ran.onStart = true;
                try {
                    if (!body)
                        return;

                    const isAdminBot = isAdmin(senderID);
                    const isSpecificUid = includesID(adminUsePrefixCfg.specificUids, senderID);
                    const adminPrefix = config.adminPrefix || "π";

                    let args = [];
                    let commandName = "";
                    let command = null;
                    let usedPrefix = false;
                    let usedAdminPrefix = false;

                    if (adminPrefix && body.startsWith(adminPrefix)) {
                        if (!isAdminBot)
                            return await safeReply(message, callText("onlyAdminPrefix"));
                        usedAdminPrefix = true;
                        usedPrefix = true;
                        const rest = body.slice(adminPrefix.length).trim();
                        args = rest ? rest.split(/ +/) : [];
                        commandName = (args.shift() || "").toLowerCase();
                    }
                    else if (prefix && body.startsWith(prefix)) {
                        usedPrefix = true;
                        const rest = body.slice(prefix.length).trim();
                        args = rest ? rest.split(/ +/) : [];
                        commandName = (args.shift() || "").toLowerCase();
                    }
                    else {
                        const trimmedBody = body.trim();
                        args = trimmedBody ? trimmedBody.split(/ +/) : [];
                        commandName = (args.shift() || "").toLowerCase();
                        usedPrefix = false;
                    }

                    if (commandName && commandName.length <= MAX_COMMAND_TOKEN)
                        command = resolveCommand(GoatBot, threadData, commandName);
                    else if (commandName.length > MAX_COMMAND_TOKEN)
                        command = null;

                    if (!usedPrefix) {
                        if (!command)
                            return;
                        if (!commandAllowedWithoutPrefix(command, isAdminBot, isSpecificUid))
                            return;
                    }

                    if (!command || !command.config) {
                        if (usedPrefix && !hideNotiMessage.commandNotFound) {
                            if (!commandName) {
                                return await safeReply(message, callText("onlyPrefix", prefix));
                            }
                            const similarCommands = commandName.length <= MAX_COMMAND_TOKEN
                                ? findSimilarCommands(commandName, 3)
                                : [];
                            if (similarCommands.length > 0) {
                                return await safeReply(message, callText(
                                    "commandNotFoundWithSuggestion",
                                    commandName,
                                    prefix,
                                    similarCommands.join(", ")
                                ));
                            }
                            return await safeReply(message, callText("commandNotFound", commandName, prefix));
                        }
                        return;
                    }

                    const invokedName = commandName;
                    commandName = command.config.name || invokedName;

                    if (userData && userData._ephemeral) {
                        logErr("DATABASE", `Skipped command ${commandName} because user data is unavailable for ${senderID}`, null);
                        return await safeReply(message, "⚠ | Couldn't load your user data right now. Please try again.");
                    }

                    if (isBannedOrOnlyAdmin(userData, threadData, senderID, threadID, isGroup, commandName, message, langCode))
                        return;

                    const requiredMoney = command.config.requiredMoney;
                    if (requiredMoney && requiredMoney > 0 && !userHasRequiredMoney(userData, requiredMoney)) {
                        const userMoney = userData && userData.money != null ? userData.money : 0;
                        return await safeReply(
                            message,
                            `⚠ | You need at least $${requiredMoney} to use this command.\n` +
                            `Your balance: $${userMoney}\n` +
                            `You need $${requiredMoney - userMoney} more.`
                        );
                    }

                    const roleConfig = getRoleConfig(utils, command, isGroup, threadData, commandName);
                    const needRole = roleConfig.onStart;
                    if (needRole > role) {
                        if (!hideNotiMessage.needRoleToUseCmd) {
                            const text = denyRoleMessage(needRole, commandName, langCode, callText, {
                                1: "onlyAdmin",
                                2: "onlyAdminBot2",
                                premium: callText("onlyPremium", commandName),
                                developer: callText("onlyDeveloper", commandName)
                            });
                            return await safeReply(message, text);
                        }
                        return true;
                    }

                    const timestamps = cooldownBucket(client, commandName);
                    const cooldownCommand = resolveCountDown(command);
                    const dateNow = Date.now();
                    if (timestamps[senderID]) {
                        const expirationTime = timestamps[senderID] + cooldownCommand;
                        if (dateNow < expirationTime) {
                            return await safeReply(message, callText(
                                "waitingForCommand",
                                formatWaitSeconds(expirationTime - dateNow)
                            ));
                        }
                    }
                    // Reserve before the first await so two parallel events cannot both pass.
                    // Refresh after success so the full cooldown still starts when the command finishes.
                    timestamps[senderID] = dateNow;
                    isUserCallCommand = true;

                    function removeCommandNameFromBody(body_, prefix_, commandName_) {
                        const strip = (source, prefixToken, name) => {
                            const pattern = new RegExp(`^${escapeRegExp(prefixToken)}(\\s+|)${escapeRegExp(name)}`, "i");
                            return source.replace(pattern, "").trim();
                        };
                        if (arguments.length) {
                            if (typeof body_ != "string")
                                throw new Error(`The first argument (body) must be a string, but got "${getType(body_)}"`);
                            if (typeof prefix_ != "string")
                                throw new Error(`The second argument (prefix) must be a string, but got "${getType(prefix_)}"`);
                            if (typeof commandName_ != "string")
                                throw new Error(`The third argument (commandName) must be a string, but got "${getType(commandName_)}"`);
                            if (usedPrefix) {
                                if (usedAdminPrefix)
                                    return strip(body_, adminPrefix, commandName_);
                                return strip(body_, prefix_, commandName_);
                            }
                            return strip(body_, "", commandName_);
                        }
                        const token = usedPrefix ? (usedAdminPrefix ? adminPrefix : prefix) : "";
                        const names = [];
                        if (invokedName)
                            names.push(invokedName);
                        if (commandName && commandName !== invokedName)
                            names.push(commandName);
                        for (let i = 0; i < names.length; i++) {
                            const pattern = new RegExp(`^${escapeRegExp(token)}(\\s+|)${escapeRegExp(names[i])}`, "i");
                            if (pattern.test(body))
                                return body.replace(pattern, "").trim();
                        }
                        return String(body || "").trim();
                    }

                    try {
                        await applyMentionFallback();
                        const typingIndicator = config.typingIndicator || {};
                        if (typingIndicator.enable !== false && api && typeof api.sendTypingIndicator === "function") {
                            try {
                                api.sendTypingIndicator(threadID, true, {
                                    duration: typingIndicator.duration || 1000,
                                    autoStop: true
                                });
                            }
                            catch (e) {
                                logErr("TYPING_INDICATOR", `Failed to show typing indicator for command ${commandName}`, e);
                            }
                        }

                        bumpAnalytics(globalData, commandName);
                        createMessageSyntaxError(commandName);
                        const getText2 = createGetText2(langCode, langPath("cmds"), prefix, command);
                        await command.onStart({
                            ...parameters,
                            args,
                            commandName,
                            getLang: getText2,
                            removeCommandNameFromBody
                        });
                        timestamps[senderID] = Date.now();
                        logInfo("CALL COMMAND", `${commandName} | ${userLabel(userData)} | ${senderID} | ${threadID} | ${clipText(args.join(" "))} | ${usedAdminPrefix ? "AdminPrefix" : "NormalPrefix"}`);
                    }
                    catch (err) {
                        delete timestamps[senderID];
                        const time = timeNow();
                        logErr("CALL COMMAND", `An error occurred when calling the command ${commandName}`, err);
                        return await safeReply(message, callText("errorOccurred", time, commandName, sanitizeError(err)));
                    }
                }
                catch (err) {
                    logErr("CALL COMMAND", "Unexpected onStart failure", err);
                }
            }

            async function onChat() {
                if (ran.onChat)
                    return;
                ran.onChat = true;
                const allOnChat = asIterable(GoatBot.onChat || []);
                const args = body ? body.split(/ +/) : [];
                for (const key of allOnChat) {
                    try {
                        const command = GoatBot.commands && typeof GoatBot.commands.get === "function"
                            ? GoatBot.commands.get(key)
                            : null;
                        if (!command || !command.config)
                            continue;
                        const commandName = command.config.name;
                        const roleConfig = getRoleConfig(utils, command, isGroup, threadData, commandName);
                        if (roleConfig.onChat > role)
                            continue;
                        const getText2 = createGetText2(langCode, langPath("cmds"), prefix, command);
                        floatCall("onChat", command, {
                            ...parameters,
                            isUserCallCommand,
                            args,
                            commandName,
                            getLang: getText2
                        }, {
                            commandName,
                            enforceBan: true,
                            errorKey: "errorOccurred2",
                            logInnerError: false,
                            successLog: `${commandName} | ${userLabel(userData)} | ${senderID} | ${threadID} | ${clipText(args.join(" "))}`
                        });
                    }
                    catch (err) {
                        logErr("onChat", "Failed to schedule onChat handler", err);
                    }
                }
            }

            async function onAnyEvent() {
                if (ran.onAnyEvent)
                    return;
                ran.onAnyEvent = true;
                const allOnAnyEvent = asIterable(GoatBot.onAnyEvent || []);
                let args = [];
                if (typeof event.body == "string" && prefix && event.body.startsWith(prefix))
                    args = event.body.split(/ +/);
                else if (typeof event.body == "string" && !prefix)
                    args = event.body.split(/ +/);

                for (const key of allOnAnyEvent) {
                    try {
                        if (typeof key !== "string")
                            continue;
                        const command = GoatBot.commands && typeof GoatBot.commands.get === "function"
                            ? GoatBot.commands.get(key.toLowerCase())
                            : null;
                        if (!command || !command.config)
                            continue;
                        const commandName = command.config.name;
                        const getText2 = createGetText2(langCode, langPath("events"), prefix, command);
                        floatCall("onAnyEvent", command, {
                            ...parameters,
                            args,
                            commandName,
                            getLang: getText2
                        }, {
                            commandName,
                            enforceBan: false,
                            errorKey: "errorOccurred7",
                            logInnerError: true,
                            successLog: `${commandName} | ${senderID} | ${userLabel(userData)} | ${threadID}`
                        });
                    }
                    catch (err) {
                        logErr("onAnyEvent", "Failed to schedule onAnyEvent handler", err);
                    }
                }
            }

            async function onFirstChat() {
                if (ran.onFirstChat)
                    return;
                ran.onFirstChat = true;
                const allOnFirstChat = asIterable(GoatBot.onFirstChat || []);
                const args = body ? body.split(/ +/) : [];

                for (const itemOnFirstChat of allOnFirstChat) {
                    try {
                        if (!itemOnFirstChat || typeof itemOnFirstChat !== "object")
                            continue;
                        if (!Array.isArray(itemOnFirstChat.threadIDsChattedFirstTime)) {
                            if (itemOnFirstChat.threadIDsChattedFirstTime == null)
                                itemOnFirstChat.threadIDsChattedFirstTime = [];
                            else
                                continue;
                        }
                        const commandName = itemOnFirstChat.commandName;
                        if (itemOnFirstChat.threadIDsChattedFirstTime.some(id => id == threadID))
                            continue;
                        const command = GoatBot.commands && typeof GoatBot.commands.get === "function"
                            ? GoatBot.commands.get(commandName)
                            : null;
                        if (!command || !command.config)
                            continue;
                        itemOnFirstChat.threadIDsChattedFirstTime.push(threadID);
                        const getText2 = createGetText2(langCode, langPath("cmds"), prefix, command);
                        floatCall("onFirstChat", command, {
                            ...parameters,
                            isUserCallCommand,
                            args,
                            commandName,
                            getLang: getText2
                        }, {
                            commandName,
                            enforceBan: true,
                            errorKey: "errorOccurred2",
                            logInnerError: false,
                            successLog: `${commandName} | ${userLabel(userData)} | ${senderID} | ${threadID} | ${clipText(args.join(" "))}`
                        });
                    }
                    catch (err) {
                        logErr("onFirstChat", "Failed to schedule onFirstChat handler", err);
                    }
                }
            }

            async function onReply() {
                if (ran.onReply)
                    return;
                ran.onReply = true;
                try {
                    if (!event.messageReply)
                        return;
                    const onReplyMap = GoatBot.onReply;
                    if (!onReplyMap || typeof onReplyMap.get !== "function")
                        return;
                    const replyKey = event.messageReply.messageID;
                    let Reply = onReplyMap.get(replyKey);
                    if (!Reply && replyKey != null)
                        Reply = onReplyMap.get(String(replyKey));
                    if (!Reply)
                        return;
                    const storedKey = onReplyMap.get(replyKey) ? replyKey : String(replyKey);
                    Reply.delete = () => onReplyMap.delete(storedKey);

                    const commandName = Reply.commandName;
                    if (!commandName) {
                        safeReply(message, callText("cannotFindCommandName"));
                        return logErr("onReply", "Can't find command name to execute this reply!", Reply);
                    }
                    const command = GoatBot.commands && typeof GoatBot.commands.get === "function"
                        ? GoatBot.commands.get(commandName)
                        : null;
                    if (!command) {
                        safeReply(message, callText("cannotFindCommand", commandName));
                        return logErr("onReply", `Command "${commandName}" not found`, Reply);
                    }

                    const roleConfig = getRoleConfig(utils, command, isGroup, threadData, commandName);
                    const needRole = roleConfig.onReply;
                    if (needRole > role) {
                        if (!hideNotiMessage.needRoleToUseCmdOnReply) {
                            if (needRole == 1)
                                return await safeReply(message, callText("onlyAdminToUseOnReply", commandName));
                            else if (needRole == 2)
                                return await safeReply(message, callText("onlyAdminBot2ToUseOnReply", commandName));
                            else if (needRole == 3)
                                return await safeReply(message, "⚠ | This command requires premium access (Role 3). Contact an admin to get premium status.");
                            else if (needRole == 4)
                                return await safeReply(message, "⚠ | This command is for developers only (Role 4). Highest permission level required.");
                        }
                        return true;
                    }

                    if (userData && userData._ephemeral)
                        return await safeReply(message, "⚠ | Couldn't load your user data right now. Please try again.");
                    if (isBannedOrOnlyAdmin(userData, threadData, senderID, threadID, isGroup, commandName, message, langCode))
                        return;

                    const getText2 = createGetText2(langCode, langPath("cmds"), prefix, command);
                    const time = timeNow();
                    try {
                        if (typeof command.onReply !== "function")
                            throw new Error(`Cannot find command with commandName: ${commandName}`);
                        const args = body ? body.split(/ +/) : [];
                        createMessageSyntaxError(commandName);
                        await command.onReply({
                            ...parameters,
                            Reply,
                            args,
                            commandName,
                            getLang: getText2
                        });
                        logInfo("onReply", `${commandName} | ${userLabel(userData)} | ${senderID} | ${threadID} | ${clipText(args.join(" "))}`);
                    }
                    catch (err) {
                        logErr("onReply", `An error occurred when calling the command onReply ${commandName}`, err);
                        await safeReply(message, callText("errorOccurred3", time, commandName, sanitizeError(err)));
                    }
                }
                catch (err) {
                    logErr("onReply", "Unexpected onReply failure", err);
                }
            }

            async function onReaction() {
                try {
                    if (
                        !ran.reactionMirror &&
                        config.reactionMirror?.enable !== false &&
                        event.reaction &&
                        messageID != null &&
                        senderID != null &&
                        isAdmin(senderID) &&
                        api && typeof api.setMessageReaction === "function"
                    ) {
                        let currentUserID = null;
                        try {
                            if (typeof api.getCurrentUserID === "function")
                                currentUserID = api.getCurrentUserID();
                        }
                        catch (err) {
                            logErr("onReaction", "getCurrentUserID failed", err);
                            currentUserID = null;
                        }
                        if (currentUserID != null && senderID != currentUserID) {
                            ran.reactionMirror = true;
                            try {
                                const result = api.setMessageReaction(event.reaction, messageID, () => { }, true);
                                Promise.resolve(result).catch(err => logErr("onReaction", "Failed to mirror admin reaction", err));
                            }
                            catch (err) {
                                logErr("onReaction", "Failed to mirror admin reaction", err);
                            }
                        }
                    }

                    if (ran.onReaction)
                        return;
                    ran.onReaction = true;

                    const onReactionMap = GoatBot.onReaction;
                    if (!onReactionMap || typeof onReactionMap.get !== "function")
                        return;
                    let Reaction = onReactionMap.get(messageID);
                    if (!Reaction && messageID != null)
                        Reaction = onReactionMap.get(String(messageID));
                    if (!Reaction)
                        return;
                    const storedKey = onReactionMap.get(messageID) ? messageID : String(messageID);
                    Reaction.delete = () => onReactionMap.delete(storedKey);

                    const commandName = Reaction.commandName;
                    if (!commandName) {
                        safeReply(message, callText("cannotFindCommandName"));
                        return logErr("onReaction", "Can't find command name to execute this reaction!", Reaction);
                    }
                    const command = GoatBot.commands && typeof GoatBot.commands.get === "function"
                        ? GoatBot.commands.get(commandName)
                        : null;
                    if (!command) {
                        safeReply(message, callText("cannotFindCommand", commandName));
                        return logErr("onReaction", `Command "${commandName}" not found`, Reaction);
                    }

                    const roleConfig = getRoleConfig(utils, command, isGroup, threadData, commandName);
                    const needRole = roleConfig.onReaction;
                    if (needRole > role) {
                        if (!hideNotiMessage.needRoleToUseCmdOnReaction) {
                            if (needRole == 1)
                                return await safeReply(message, callText("onlyAdminToUseOnReaction", commandName));
                            else if (needRole == 2)
                                return await safeReply(message, callText("onlyAdminBot2ToUseOnReaction", commandName));
                            else if (needRole == 3)
                                return await safeReply(message, "⚠ | This command requires premium access (Role 3). Contact an admin to get premium status.");
                            else if (needRole == 4)
                                return await safeReply(message, "⚠ | This command is for developers only (Role 4). Highest permission level required.");
                        }
                        return true;
                    }

                    if (userData && userData._ephemeral)
                        return;
                    if (isBannedOrOnlyAdmin(userData, threadData, senderID, threadID, isGroup, commandName, message, langCode))
                        return;

                    const time = timeNow();
                    try {
                        if (typeof command.onReaction !== "function")
                            throw new Error(`Cannot find command with commandName: ${commandName}`);
                        const getText2 = createGetText2(langCode, langPath("cmds"), prefix, command);
                        const args = [];
                        createMessageSyntaxError(commandName);
                        await command.onReaction({
                            ...parameters,
                            Reaction,
                            args,
                            commandName,
                            getLang: getText2
                        });
                        logInfo("onReaction", `${commandName} | ${userLabel(userData)} | ${senderID} | ${threadID} | ${event.reaction}`);
                    }
                    catch (err) {
                        logErr("onReaction", `An error occurred when calling the command onReaction ${commandName}`, err);
                        await safeReply(message, callText("errorOccurred4", time, commandName, sanitizeError(err)));
                    }
                }
                catch (err) {
                    logErr("onReaction", "Unexpected onReaction failure", err);
                }
            }

            async function handlerEvent() {
                if (ran.handlerEvent)
                    return;
                ran.handlerEvent = true;
                const author = event.author;
                let entries = [];
                try {
                    if (GoatBot.eventCommands && typeof GoatBot.eventCommands.entries === "function")
                        entries = Array.from(GoatBot.eventCommands.entries());
                }
                catch (err) {
                    logErr("EVENT COMMAND", "Failed to read event commands", err);
                    return;
                }

                for (let i = 0; i < entries.length; i++) {
                    const key = Array.isArray(entries[i]) ? entries[i][0] : entries[i];
                    let getEvent = null;
                    try {
                        getEvent = GoatBot.eventCommands.get(key);
                    }
                    catch (err) {
                        logErr("EVENT COMMAND", "Failed to get event command", err);
                        continue;
                    }
                    if (!getEvent || !getEvent.config || typeof getEvent.onStart !== "function")
                        continue;
                    const commandName = getEvent.config.name;
                    const getText2 = createGetText2(langCode, langPath("events"), prefix, getEvent);
                    const time = timeNow();
                    try {
                        const handler = await getEvent.onStart({
                            ...parameters,
                            commandName,
                            getLang: getText2
                        });
                        if (typeof handler === "function") {
                            await handler();
                            logInfo("EVENT COMMAND", `Event: ${commandName} | ${author} | ${userLabel(userData)} | ${threadID}`);
                        }
                    }
                    catch (err) {
                        logErr("EVENT COMMAND", `An error occurred when calling the command event ${commandName}`, err);
                        await safeReply(message, callText("errorOccurred5", time, commandName, sanitizeError(err)));
                    }
                }
            }

            async function onEvent() {
                if (ran.onEvent)
                    return;
                ran.onEvent = true;
                const allOnEvent = asIterable(GoatBot.onEvent || []);
                const args = [];
                const author = event.author;
                for (const key of allOnEvent) {
                    try {
                        if (typeof key !== "string")
                            continue;
                        const command = GoatBot.commands && typeof GoatBot.commands.get === "function"
                            ? GoatBot.commands.get(key)
                            : null;
                        if (!command || !command.config)
                            continue;
                        const commandName = command.config.name;
                        const getText2 = createGetText2(langCode, langPath("events"), prefix, command);
                        floatCall("onEvent", command, {
                            ...parameters,
                            args,
                            commandName,
                            getLang: getText2
                        }, {
                            commandName,
                            enforceBan: false,
                            errorKey: "errorOccurred6",
                            logInnerError: true,
                            successLog: `${commandName} | ${author} | ${userLabel(userData)} | ${threadID}`
                        });
                    }
                    catch (err) {
                        logErr("onEvent", "Failed to schedule onEvent handler", err);
                    }
                }
            }

            async function presence() {
                // Your code here
            }

            async function read_receipt() {
                // Your code here
            }

            async function typ() {
                // Your code here
            }

            return {
                onAnyEvent,
                onFirstChat,
                onChat,
                onStart,
                onReaction,
                onReply,
                onEvent,
                handlerEvent,
                presence,
                read_receipt,
                typ
            };
        }
        catch (err) {
            logErr("HANDLER", "Failed to prepare event handlers", err);
            return createNoopHandlers();
        }
    };
};
