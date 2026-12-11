/*
 * Tamper-resistant local storage.
 * Payload = base64(UTF-8 JSON) paired with a salted multi-round FNV-1a
 * checksum. On load the signature is re-verified; any mismatch (hand-edited
 * DevTools values, corruption) silently resets the save to defaults.
 */

const KEY = "sky-hopper.save.v1";
const SALT = "skyhopper::integrity::4c1b-91xz::pepper::v1";

const THEME_IDS = ["classic", "neon", "space", "pastel"];
const AVATAR_IDS = ["prism", "robot", "astro", "mascot"];
const SPEED_IDS = ["chill", "normal", "turbo", "ludicrous"];

export function defaultSave() {
  return {
    profile: { username: "Player 1" },
    settings: {
      sfx: true,
      fx: true,
      controlMode: "keys",
      tilt: false,
      theme: "classic",
      color: "#ffd32a",
      avatar: "mascot",
      speedMode: "normal",
    },
    scores: { endlessBest: 0, challengeBestLevel: 0, challengeWins: 0, bestByAvatar: {} },
  };
}

/** Salted multi-round FNV-1a with extra bitwise avalanche mixing. */
function checksum(payload) {
  const s = SALT + "|" + payload.length + "|" + payload + "|" + SALT;
  let h1 = 0x811c9dc5 >>> 0;
  let h2 = 0x9e3779b9 >>> 0;
  for (let round = 0; round < 3; round++) {
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i) + round * 131;
      h1 ^= c;
      h1 = Math.imul(h1, 0x01000193);
      h1 ^= h1 >>> 13;
      h2 = Math.imul(h2 ^ (c + (h1 & 0xff)), 0x85ebca6b);
      h2 ^= h2 >>> 11;
    }
    h1 = Math.imul(h1 ^ h2, 0x27d4eb2d);
    h2 = Math.imul(h2 ^ h1, 0x165667b1);
  }
  return (h1 >>> 0).toString(16).padStart(8, "0") + (h2 >>> 0).toString(16).padStart(8, "0");
}

function b64encode(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(bin);
}

function b64decode(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

const isRecord = (v) => typeof v === "object" && v !== null;
const cleanInt = (v, fallback) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.floor(v) : fallback);
const cleanBool = (v, fallback) => (typeof v === "boolean" ? v : fallback);
const cleanStr = (v, fallback, max = 24) =>
  typeof v === "string" && v.trim().length > 0 ? v.trim().slice(0, max) : fallback;

function sanitize(obj) {
  const d = defaultSave();
  if (!isRecord(obj)) return d;
  const profile = isRecord(obj.profile) ? obj.profile : {};
  const settings = isRecord(obj.settings) ? obj.settings : {};
  const scores = isRecord(obj.scores) ? obj.scores : {};
  const bestByAvatar = {};
  if (isRecord(scores.bestByAvatar)) {
    for (const id of AVATAR_IDS) {
      const v = scores.bestByAvatar[id];
      if (typeof v === "number" && Number.isFinite(v) && v >= 0) bestByAvatar[id] = Math.floor(v);
    }
  }
  return {
    profile: { username: cleanStr(profile.username, d.profile.username) },
    settings: {
      sfx: cleanBool(settings.sfx, d.settings.sfx),
      fx: cleanBool(settings.fx, d.settings.fx),
      controlMode: settings.controlMode === "pointer" ? "pointer" : "keys",
      tilt: cleanBool(settings.tilt, d.settings.tilt),
      theme: THEME_IDS.includes(settings.theme) ? settings.theme : d.settings.theme,
      color:
        typeof settings.color === "string" && /^#[0-9a-fA-F]{6}$/.test(settings.color) ? settings.color : d.settings.color,
      avatar: AVATAR_IDS.includes(settings.avatar) ? settings.avatar : d.settings.avatar,
      speedMode: SPEED_IDS.includes(settings.speedMode) ? settings.speedMode : d.settings.speedMode,
    },
    scores: {
      endlessBest: cleanInt(scores.endlessBest, 0),
      challengeBestLevel: Math.min(10, cleanInt(scores.challengeBestLevel, 0)),
      challengeWins: cleanInt(scores.challengeWins, 0),
      bestByAvatar,
    },
  };
}

export function loadSave() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaultSave();
    const dot = raw.lastIndexOf(".");
    if (dot <= 0) return defaultSave();
    const payload = raw.slice(0, dot);
    const sig = raw.slice(dot + 1);
    if (checksum(payload) !== sig) return defaultSave(); // tampered → silent clean reset
    return sanitize(JSON.parse(b64decode(payload)));
  } catch {
    return defaultSave();
  }
}

export function persistSave(data) {
  try {
    const payload = b64encode(JSON.stringify(data));
    localStorage.setItem(KEY, payload + "." + checksum(payload));
  } catch {
    /* storage unavailable (private mode) — the game keeps running without persistence */
  }
}

/** Deep-frozen copy; runtime state is never handed out mutably. */
export function frozenSnapshot(value) {
  return Object.freeze(JSON.parse(JSON.stringify(value)));
}
