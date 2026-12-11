/*
 * Sky Hopper — hopper characters, speed modes and their procedural artwork.
 * Every character is drawn with Canvas 2D paths; nothing is loaded from disk.
 */

import { shade } from "./themes.js";

const TAU = Math.PI * 2;

/* ---------------- draw helpers ---------------- */

function rr(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function ci(ctx, x, y, r) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
}

function el(ctx, x, y, rx, ry) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
}

function tri(ctx, x, y, size, rot) {
  ctx.beginPath();
  for (let i = 0; i < 3; i++) {
    const a = rot + (i * TAU) / 3;
    const px = x + Math.cos(a) * size;
    const py = y + Math.sin(a) * size;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

/* ---------------- PRISM · geometric creature ---------------- */

function drawPrism(ctx, p, color) {
  const light = shade(color, 1.18);
  const dark = shade(color, 0.62);
  const kick = p.airborne ? Math.sin(p.t * 11) * 3.2 : Math.sin(p.t * 5) * 2;
  const cy = -27;

  // orbiting shards (back pair)
  for (let i = 0; i < 3; i++) {
    const a = p.t * 2.4 + (i * TAU) / 3;
    const sx = Math.cos(a) * 21;
    const syy = cy + Math.sin(a) * 8;
    if (Math.sin(a) > 0) continue;
    ctx.fillStyle = "rgba(255,255,255,0.55)";
    tri(ctx, sx, syy, 3.4, a * 2);
    ctx.fill();
  }

  // feet
  ctx.fillStyle = dark;
  for (const s of [-1, 1]) {
    const k = s > 0 ? kick : -kick;
    tri(ctx, s * 8, -3 - Math.abs(k) * 0.35, 5.4, s > 0 ? Math.PI : 0);
    ctx.fill();
  }

  // crystal body
  const g = ctx.createLinearGradient(0, cy - 20, 0, cy + 20);
  g.addColorStop(0, light);
  g.addColorStop(0.5, color);
  g.addColorStop(1, shade(color, 0.74));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(0, cy - 21);
  ctx.lineTo(16, cy);
  ctx.lineTo(0, cy + 21);
  ctx.lineTo(-16, cy);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.7)";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  // facets
  ctx.fillStyle = "rgba(255,255,255,0.28)";
  ctx.beginPath();
  ctx.moveTo(0, cy - 21);
  ctx.lineTo(16, cy);
  ctx.lineTo(0, cy);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "rgba(15,23,42,0.18)";
  ctx.beginPath();
  ctx.moveTo(0, cy);
  ctx.lineTo(0, cy + 21);
  ctx.lineTo(-16, cy);
  ctx.closePath();
  ctx.fill();

  // single eye
  const look = p.airborne ? (p.vy > 0 ? -1.6 : 1.8) : 0;
  ctx.fillStyle = "#fff";
  ci(ctx, 3, cy - 4, 6.6);
  ctx.fill();
  ctx.fillStyle = "#101828";
  ci(ctx, 4.6, cy - 4 + look, 3.4);
  ctx.fill();
  ctx.fillStyle = "#fff";
  ci(ctx, 6, cy - 6 + look, 1.3);
  ctx.fill();

  // front shards
  for (let i = 0; i < 3; i++) {
    const a = p.t * 2.4 + (i * TAU) / 3;
    if (Math.sin(a) <= 0) continue;
    ctx.fillStyle = light;
    tri(ctx, Math.cos(a) * 21, cy + Math.sin(a) * 8, 4, a * 2);
    ctx.fill();
  }
}

/* ---------------- BOLT-E · 90s robot ---------------- */

function drawRobot(ctx, p, color) {
  const steel = "#e2e8f0";
  const steelD = "#94a3b8";
  const dark = "#334155";
  const accent = color;
  const kick = p.airborne ? Math.sin(p.t * 10) * 2.4 : Math.sin(p.t * 4.5) * 1.4;

  // legs + feet
  for (const s of [-1, 1]) {
    const k = s > 0 ? kick : -kick;
    ctx.fillStyle = s > 0 ? "#3f4c63" : "#2c3850";
    rr(ctx, s * 7 - 3.5, -13, 7, 12 - Math.abs(k) * 0.3, 2);
    ctx.fill();
    ctx.fillStyle = dark;
    rr(ctx, s * 7 - 6, -3 - Math.abs(k) * 0.2, 12, 4, 2);
    ctx.fill();
    ctx.fillStyle = accent;
    ctx.fillRect(s * 7 - 5, -2.4, 10, 1.4);
  }

  // arms
  const arm = (s) => {
    const swing = p.airborne ? (p.vy > 0 ? -0.7 : 0.5) : Math.sin(p.t * 4.5 + (s > 0 ? 0 : Math.PI)) * 0.55;
    ctx.save();
    ctx.translate(s * 15, -30);
    ctx.rotate(s * swing);
    ctx.fillStyle = s > 0 ? steelD : "#64748b";
    rr(ctx, -2.6, 0, 5.2, 12, 2.4);
    ctx.fill();
    ctx.fillStyle = dark;
    ci(ctx, 0, 13, 3.2);
    ctx.fill();
    ctx.restore();
  };
  arm(-1);

  // torso
  const g = ctx.createLinearGradient(-14, -34, 14, -13);
  g.addColorStop(0, "#f1f5f9");
  g.addColorStop(1, steelD);
  ctx.fillStyle = g;
  rr(ctx, -14, -34, 28, 21, 4);
  ctx.fill();
  ctx.strokeStyle = dark;
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // chest CRT (oscilloscope)
  ctx.fillStyle = "#0f172a";
  rr(ctx, -10, -31, 20, 10, 2);
  ctx.fill();
  ctx.strokeStyle = "#4ade80";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  for (let x = -8; x <= 8; x += 1.4) {
    const y = -26 + Math.sin(x * 0.9 + p.t * (p.rocketing ? 22 : 8)) * (p.rocketing ? 2.8 : 1.8);
    if (x === -8) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  // accent buttons
  const btns = ["#ef4444", "#facc15", "#22c55e"];
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = i === 1 ? accent : btns[i];
    ci(ctx, -6 + i * 6, -17, 2.1);
    ctx.fill();
  }

  arm(1);

  // neck
  ctx.fillStyle = dark;
  ctx.fillRect(-3.5, -38, 7, 5);

  // head
  const hg = ctx.createLinearGradient(0, -52, 0, -37);
  hg.addColorStop(0, "#f8fafc");
  hg.addColorStop(1, steel);
  ctx.fillStyle = hg;
  rr(ctx, -13, -52, 26, 15, 5);
  ctx.fill();
  ctx.strokeStyle = dark;
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // visor + eyes
  ctx.fillStyle = "#0f172a";
  rr(ctx, -10, -49, 20, 7, 3);
  ctx.fill();
  const blink = p.t % 3.4 < 0.12 ? 0.15 : 1;
  for (const ex of [-4.5, 4.5]) {
    ctx.save();
    ctx.translate(ex, -45.5);
    ctx.scale(1, blink);
    ctx.fillStyle = "rgba(74,222,128,0.35)";
    ci(ctx, 0, 0, 3.6);
    ctx.fill();
    ctx.fillStyle = "#4ade80";
    ci(ctx, 0, 0, 2.3);
    ctx.fill();
    ctx.restore();
  }

  // mouth grille
  ctx.strokeStyle = dark;
  ctx.lineWidth = 1;
  ctx.strokeRect(-5.5, -40.5, 11, 3.2);
  ctx.beginPath();
  ctx.moveTo(-1.8, -40.5);
  ctx.lineTo(-1.8, -37.3);
  ctx.moveTo(1.8, -40.5);
  ctx.lineTo(1.8, -37.3);
  ctx.stroke();

  // ear bolts
  for (const ex of [-14, 14]) {
    ctx.fillStyle = accent;
    ci(ctx, ex, -45, 3);
    ctx.fill();
    ctx.strokeStyle = dark;
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // antenna
  ctx.strokeStyle = dark;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(0, -52);
  ctx.lineTo(0, -57);
  ctx.stroke();
  const on = p.rocketing || Math.sin(p.t * 5) > 0;
  if (on) {
    ctx.fillStyle = "rgba(239,68,68,0.32)";
    ci(ctx, 0, -58.5, 6);
    ctx.fill();
  }
  ctx.fillStyle = on ? "#ef4444" : "#7f1d1d";
  ci(ctx, 0, -58.5, 2.8);
  ctx.fill();
}

/* ---------------- NOVA · astronaut ---------------- */

function drawAstro(ctx, p, color) {
  const suit = "#f8fafc";
  const suitD = "#cbd5e1";
  const dark = "#475569";
  const flame = p.rocketing || (p.airborne && p.vy > 380);

  // jetpack
  ctx.fillStyle = dark;
  rr(ctx, -19, -33, 10, 20, 3);
  ctx.fill();
  ctx.strokeStyle = "#334155";
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.fillRect(-18, -27, 8, 2.4);

  // jetpack flame
  if (flame) {
    const len = p.rocketing ? 26 + Math.sin(p.t * 30) * 6 : 10 + Math.sin(p.t * 24) * 4;
    const fg = ctx.createLinearGradient(0, -13, 0, -13 + len);
    fg.addColorStop(0, "#fde68a");
    fg.addColorStop(0.5, color);
    fg.addColorStop(1, "rgba(239,68,68,0)");
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.moveTo(-17, -13);
    ctx.lineTo(-11, -13);
    ctx.lineTo(-14, -13 + len);
    ctx.closePath();
    ctx.fill();
  }

  // legs
  const kick = p.airborne ? Math.sin(p.t * 10) * 2.6 : Math.sin(p.t * 4.6) * 1.6;
  for (const s of [-1, 1]) {
    const k = s > 0 ? kick : -kick;
    ctx.strokeStyle = s > 0 ? suit : suitD;
    ctx.lineWidth = 7;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(s * 5, -12);
    ctx.lineTo(s * 6.5, -1.5 - Math.abs(k) * 0.25);
    ctx.stroke();
    ctx.fillStyle = dark;
    ci(ctx, s * 6.5, -1.5, 4.6);
    ctx.fill();
  }

  // arms
  const arm = (s) => {
    const swing = p.airborne ? (p.vy > 0 ? -0.9 : 0.55) : Math.sin(p.t * 4.6 + (s > 0 ? 0 : Math.PI)) * 0.5;
    ctx.save();
    ctx.translate(s * 11, -29);
    ctx.rotate(s * swing);
    ctx.strokeStyle = s > 0 ? suit : suitD;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, 10);
    ctx.stroke();
    ctx.fillStyle = color;
    ci(ctx, 0, 11, 3.4);
    ctx.fill();
    ctx.restore();
  };
  arm(-1);

  // torso (coloured suit)
  const g = ctx.createLinearGradient(-11, 0, 11, 0);
  g.addColorStop(0, shade(color, 1.1));
  g.addColorStop(1, shade(color, 0.86));
  ctx.fillStyle = g;
  rr(ctx, -11, -32, 22, 21, 7);
  ctx.fill();
  ctx.strokeStyle = shade(color, 0.62);
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // chest control panel
  ctx.fillStyle = "#1d4ed8";
  rr(ctx, -6, -29, 11, 8, 2);
  ctx.fill();
  const lights = ["#4ade80", color, "#ef4444"];
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = lights[i];
    ci(ctx, -3.6 + i * 3.6, -26, 1.2);
    ctx.fill();
  }

  arm(1);

  // neck ring
  ctx.fillStyle = dark;
  rr(ctx, -6, -35, 12, 4, 2);
  ctx.fill();

  // helmet
  ctx.fillStyle = suit;
  ci(ctx, 0, -44, 13.5);
  ctx.fill();
  ctx.strokeStyle = suitD;
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // gold visor
  const vg = ctx.createLinearGradient(0, -54, 0, -34);
  vg.addColorStop(0, "#fde68a");
  vg.addColorStop(0.55, "#d97706");
  vg.addColorStop(1, "#78350f");
  ctx.fillStyle = vg;
  ci(ctx, 2.5, -44, 10);
  ctx.fill();
  ctx.strokeStyle = suitD;
  ctx.lineWidth = 1.2;
  ctx.stroke();
  if (p.rocketing) {
    ctx.fillStyle = "rgba(56,189,248,0.35)";
    ci(ctx, 2.5, -44, 10);
    ctx.fill();
  }
  ctx.fillStyle = "rgba(255,255,255,0.55)";
  el(ctx, 5.5, -48.5, 3.4, 1.7);
  ctx.fill();
}

/* ---------------- ZIPPY · hyper mascot ---------------- */

function drawMascot(ctx, p, color) {
  const light = shade(color, 1.16);
  const dark = shade(color, 0.6);
  const belly = shade(color, 1.45);
  const red = "#f43f5e";
  const yellow = "#facc15";

  // trailing scarf
  const flutter = p.rocketing ? 17 : 10;
  ctx.strokeStyle = red;
  ctx.lineWidth = 5;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(-10, -34);
  for (let i = 1; i <= 4; i++) {
    const x = -10 - i * 4.5;
    const y = -34 + Math.sin(p.t * flutter - i * 0.9) * 2.4 + i * (p.rocketing ? 0.15 : 0.85);
    ctx.lineTo(x, y);
  }
  ctx.stroke();

  // tail
  const wag = Math.sin(p.t * 9) * 3;
  ctx.strokeStyle = shade(color, 0.9);
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(-11, -14);
  ctx.quadraticCurveTo(-20, -11, -23, -22 + wag);
  ctx.stroke();
  ctx.fillStyle = yellow;
  ci(ctx, -23, -22 + wag, 3.2);
  ctx.fill();

  // legs
  const kick = p.airborne ? Math.sin(p.t * 11) * 3 : Math.sin(p.t * 5) * 1.8;
  for (const s of [-1, 1]) {
    const k = s > 0 ? kick : -kick;
    ctx.strokeStyle = s > 0 ? dark : shade(color, 0.72);
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(s * 5, -13);
    ctx.lineTo(s * 6, -1.2 - Math.abs(k) * 0.28);
    ctx.stroke();
    ctx.fillStyle = s > 0 ? dark : shade(color, 0.72);
    ci(ctx, s * 6, -1.2, 3.8);
    ctx.fill();
  }

  // ears
  const earTilt = p.airborne ? 3.4 : Math.sin(p.t * 5) * 1.4;
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = dark;
  ctx.fillStyle = light;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(s * 14, -36);
    ctx.lineTo(s * 5, -39);
    ctx.lineTo(s * 11, -50 + earTilt);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#fda4af";
    ctx.beginPath();
    ctx.moveTo(s * 11.6, -38.4);
    ctx.lineTo(s * 7.6, -39.2);
    ctx.lineTo(s * 10.8, -46 + earTilt);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = light;
  }

  // arms
  const arm = (s) => {
    const swing = p.airborne ? (p.vy > 0 ? -1 : 0.6) : Math.sin(p.t * 5 + (s > 0 ? 0 : Math.PI)) * 0.6;
    ctx.save();
    ctx.translate(s * 12, -28);
    ctx.rotate(s * swing);
    ctx.strokeStyle = s > 0 ? light : dark;
    ctx.lineWidth = 5.4;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, 8.5);
    ctx.stroke();
    ctx.fillStyle = s > 0 ? light : dark;
    ci(ctx, 0, 9.5, 3.2);
    ctx.fill();
    ctx.restore();
  };
  arm(-1);

  // body
  const g = ctx.createLinearGradient(0, -42, 0, -8);
  g.addColorStop(0, light);
  g.addColorStop(0.45, color);
  g.addColorStop(1, shade(color, 0.88));
  ctx.fillStyle = g;
  el(ctx, 0, -25, 17, 19);
  ctx.fill();
  ctx.strokeStyle = dark;
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // belly + lightning bolt
  ctx.fillStyle = belly;
  el(ctx, 2, -19, 10.5, 11.5);
  ctx.fill();
  ctx.fillStyle = yellow;
  ctx.beginPath();
  ctx.moveTo(3.4, -27);
  ctx.lineTo(-2.6, -19);
  ctx.lineTo(0.8, -19);
  ctx.lineTo(-2, -11);
  ctx.lineTo(4.6, -19.6);
  ctx.lineTo(1.4, -19.6);
  ctx.lineTo(4, -27);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "#ca8a04";
  ctx.lineWidth = 0.9;
  ctx.stroke();

  arm(1);

  // eyes
  const look = p.airborne ? (p.vy > 0 ? -1.5 : 1.7) : 0;
  for (const ex of [-3.5, 8]) {
    ctx.fillStyle = "#fff";
    ci(ctx, ex, -30, 5.6);
    ctx.fill();
    ctx.strokeStyle = dark;
    ctx.lineWidth = 1.3;
    ctx.stroke();
    ctx.fillStyle = "#101828";
    ci(ctx, ex + 1.7, -30 + look, 3);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ci(ctx, ex + 2.9, -31.6 + look, 1.2);
    ctx.fill();
  }
  if (p.rocketing) {
    ctx.strokeStyle = dark;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-9, -38);
    ctx.lineTo(-2, -35.5);
    ctx.moveTo(4, -35.5);
    ctx.lineTo(13, -38);
    ctx.stroke();
  }

  // mouth + cheeks
  ctx.strokeStyle = dark;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(3, -23, 3.6, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();
  ctx.fillStyle = "#fff";
  ctx.fillRect(3.8, -22.2, 2.2, 2.6);
  ctx.fillStyle = "rgba(251,113,133,0.5)";
  ci(ctx, -10, -26, 2.4);
  ctx.fill();
  ci(ctx, 15, -26, 2.4);
  ctx.fill();
}

/* ---------------- registry ---------------- */

export const AVATARS = [
  {
    id: "prism",
    name: "Prism",
    title: "Geometric Creature",
    glyph: "◆",
    perkIcon: "◆",
    perk: "Nimble — 14% smaller hitbox, sharper steering",
    accent: "#22d3ee",
    stats: { control: 5, power: 3, points: 2 },
    hitbox: 0.86,
    steer: 1.3,
    maxVx: 1.12,
    shieldStart: false,
    rocketScale: 1,
    springScale: 1,
    scoreMult: 1,
  },
  {
    id: "robot",
    name: "BOLT-E",
    title: "'90s Robot",
    glyph: "🤖",
    perkIcon: "🛡",
    perk: "Reinforced chassis — every run starts with a rescue shield",
    accent: "#f97316",
    stats: { control: 3, power: 4, points: 2 },
    hitbox: 1,
    steer: 1,
    maxVx: 1,
    shieldStart: true,
    rocketScale: 1,
    springScale: 1,
    scoreMult: 1,
  },
  {
    id: "astro",
    name: "Nova",
    title: "Astronaut",
    glyph: "🧑‍🚀",
    perkIcon: "🚀",
    perk: "Jetpack — rockets last 70% longer, springs launch 12% higher",
    accent: "#fb923c",
    stats: { control: 3, power: 5, points: 2 },
    hitbox: 1,
    steer: 1,
    maxVx: 1,
    shieldStart: false,
    rocketScale: 1.7,
    springScale: 1.12,
    scoreMult: 1,
  },
  {
    id: "mascot",
    name: "Zippy",
    title: "Sky Hopper Mascot",
    glyph: "⚡",
    perkIcon: "⚡",
    perk: "Overcharged — 40% more points, but a chunkier hitbox",
    accent: "#2dd4bf",
    stats: { control: 2, power: 3, points: 5 },
    hitbox: 1.14,
    steer: 0.88,
    maxVx: 1,
    shieldStart: false,
    rocketScale: 1,
    springScale: 1.05,
    scoreMult: 1.4,
  },
];

export const AVATAR_MAP = Object.fromEntries(AVATARS.map((a) => [a.id, a]));

export const AVATAR_DRAWERS = {
  prism: drawPrism,
  robot: drawRobot,
  astro: drawAstro,
  mascot: drawMascot,
};

export const SPEED_MODES = [
  {
    id: "chill",
    label: "Chill",
    glyph: "🌿",
    desc: "Floaty gravity, slower platforms",
    grav: 0.86,
    bounce: 0.96,
    platSpeed: 0.85,
    score: 0.8,
  },
  {
    id: "normal",
    label: "Normal",
    glyph: "🎯",
    desc: "The classic climb",
    grav: 1,
    bounce: 1,
    platSpeed: 1,
    score: 1,
  },
  {
    id: "turbo",
    label: "Turbo",
    glyph: "🔥",
    desc: "Faster cycle, 35% more points",
    grav: 1.14,
    bounce: 1.03,
    platSpeed: 1.3,
    score: 1.35,
  },
  {
    id: "ludicrous",
    label: "Ludicrous",
    glyph: "💥",
    desc: "Brutal pace, double points",
    grav: 1.34,
    bounce: 1.07,
    platSpeed: 1.6,
    score: 1.9,
  },
];

export const SPEED_MODE_MAP = Object.fromEntries(SPEED_MODES.map((m) => [m.id, m]));

/* ---------------- animated preview (menu cards) ---------------- */

/** Runs a small idle-hop animation of the given hopper. Returns a stop function. */
export function startAvatarPreview(canvas, id, color, size = 64) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return () => {};
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(size * dpr);
  canvas.height = Math.round(size * dpr);
  const draw = AVATAR_DRAWERS[id];
  let raf = 0;
  let last = performance.now();
  let t = Math.random() * 8;
  let y = 0;
  let vy = 0;
  let hop = 0.9 + Math.random() * 1.4;
  let stopped = false;

  const frame = (now) => {
    if (stopped) return;
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    t += dt;
    hop -= dt;
    if (hop <= 0 && y === 0) {
      vy = -210;
      hop = 1.6 + Math.random() * 1.6;
    }
    if (y < 0 || vy < 0) {
      vy += 640 * dt;
      y += vy * dt;
      if (y >= 0) {
        y = 0;
        vy = 0;
      }
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);
    const feet = size * 0.9;
    const scale = (size / 76) * 1.05;
    ctx.fillStyle = "rgba(0,0,0,0.22)";
    ctx.beginPath();
    ctx.ellipse(size / 2, feet + 2, 15 * scale, 3.6 * scale, 0, 0, TAU);
    ctx.fill();
    ctx.save();
    ctx.translate(size / 2, feet + y);
    ctx.scale(scale, scale);
    draw(ctx, { t, vy: -vy, airborne: y < 0, rocketing: false, shield: false, squash: 0, dir: 1, tilt: 0 }, color);
    ctx.restore();
  };
  raf = requestAnimationFrame(frame);
  return () => {
    stopped = true;
    cancelAnimationFrame(raf);
  };
}
