/*
 * Sky Hopper engine — physics, procedural level generation, particles and
 * canvas rendering. All mutable run state lives inside the createEngine()
 * closure; the public API is returned as a frozen object.
 */

import { audio } from "./audio.js";
import { AVATAR_DRAWERS, AVATAR_MAP, SPEED_MODE_MAP } from "./avatars.js";

export const LW = 420;
export const LH = 740;

const TAU = Math.PI * 2;
const GRAV = 1500;
const BOUNCE_V = 865;
const SPRING_MULT = 1.58; // ×velocity ⇒ 2.5× jump height
const ROCKET_V = 600;
const ROCKET_TIME = 2.4;
const MAX_VX = 470;
const ACCEL = 3400;
const PLAYER_R = 19;
const TIER_STEP = 500;

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;

function mulberry(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createEngine(canvas) {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context unavailable");

  let theme = null;
  let avatarId = "mascot";
  let playerColor = "#ffd32a";
  let mode = "attract"; // attract | play | frozen
  let paused = false;
  let raf = 0;
  let lastTs = 0;
  let time = 0;

  let cfg = { color: playerColor, avatar: avatarId, speedMode: "normal", target: null, best: 0, levelSpeed: 1, fx: true };
  let cb = null;
  let fxOn = true;

  const START_Y = 46;
  const player = {
    x: LW / 2,
    y: 46,
    vx: 0,
    vy: 0,
    pulse: 0,
    dir: 1,
    shield: false,
    rocketT: 0,
    rocketMax: 1,
    graceT: 0,
  };
  let platforms = [];
  let rockets = [];
  let particles = [];
  let popups = [];
  let cameraY = 0;
  let maxY = START_Y;
  let score = 0;
  let lastEmitted = -1;
  let tier = 0;
  let nextY = 0;
  let lastType = "static";
  let lastRocketY = -900;
  let targetFired = false;
  let shake = 0;
  let hudClock = 0;
  let lastLandKind = null;

  const keys = { left: false, right: false };
  let touchDir = 0;
  let pointerX = null;
  let controlMode = "keys";
  let tiltOn = false;
  let tiltVal = 0;

  // decorative backdrop: seeded separately so it never disturbs gameplay randomness
  const decorRnd = mulberry(20240);
  const stars = Array.from({ length: 110 }, () => ({
    x: decorRnd() * LW,
    y: decorRnd() * LH,
    r: 0.7 + decorRnd() * 1.7,
    ph: decorRnd() * TAU,
    layer: decorRnd() > 0.5 ? 1 : 0,
  }));
  const blobs = Array.from({ length: 7 }, () => ({
    x: decorRnd() * LW,
    y: decorRnd() * LH,
    r: 40 + decorRnd() * 80,
    layer: 0.2 + decorRnd() * 0.25,
  }));

  const plat = (o) => ({
    baseX: o.x,
    baseY: o.y,
    range: 0,
    speed: 0,
    phase: Math.random() * TAU,
    squash: 0,
    state: "idle",
    vy: 0,
    alpha: 1,
    seed: Math.random(),
    ...o,
  });

  /* ---------------- setup ---------------- */

  function resize() {
    const w = canvas.clientWidth || LW;
    const h = canvas.clientHeight || LH;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(w * dpr));
    canvas.height = Math.max(1, Math.round(h * dpr));
  }
  resize();
  const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
  if (ro && canvas.parentElement) ro.observe(canvas.parentElement);

  function setupAttract() {
    platforms = [
      plat({ x: LW / 2 - 58, y: 30, w: 116, type: "spring" }),
      plat({ x: 34, y: 200, w: 76, type: "static" }),
      plat({ x: 288, y: 322, w: 78, type: "moveH", range: 28, speed: 1.1 }),
      plat({ x: 84, y: 448, w: 76, type: "moveV", range: 22, speed: 1.2 }),
      plat({ x: 252, y: 574, w: 74, type: "fragile" }),
    ];
    rockets = [{ x: LW / 2, y: 300, taken: false, bob: 0 }];
    particles = [];
    popups = [];
    player.x = LW / 2;
    player.y = 30;
    player.vx = 0;
    player.vy = BOUNCE_V * 0.8;
    player.pulse = 0;
    player.shield = false;
    player.rocketT = 0;
    player.graceT = 0;
    cameraY = 0;
    shake = 0;
  }
  setupAttract();

  /* ---------------- spawning ---------------- */

  const altitudeFactor = (y) => clamp((y - START_Y) / 30000, 0, 1);

  function makePlatform(y) {
    const f = altitudeFactor(y);
    const pSpring = 0.1;
    const pFrag = 0.07 + 0.2 * f;
    const pMoveH = 0.1 + 0.22 * f;
    const pMoveV = 0.04 + 0.13 * f;
    let type = "static";
    const r = Math.random();
    if (r < pSpring && lastType !== "spring") type = "spring";
    else if (r < pSpring + pFrag && lastType !== "fragile") type = "fragile";
    else if (r < pSpring + pFrag + pMoveH) type = "moveH";
    else if (r < pSpring + pFrag + pMoveH + pMoveV) type = "moveV";
    lastType = type;
    // trampolines are deliberately wide, clear landing targets
    const w = type === "spring" ? 76 + Math.random() * 18 : 62 + Math.random() * 18;
    const x = 6 + Math.random() * (LW - 12 - w);
    return plat({
      x,
      y,
      w,
      type,
      range: type === "moveH" ? 30 + Math.random() * 46 : 20 + Math.random() * 26,
      speed: 0.9 + Math.random() * 0.9,
    });
  }

  function ensurePlatforms() {
    const lookahead = LH + 620 + (player.rocketT > 0 ? 2600 : 0);
    while (nextY < cameraY + lookahead) {
      const f = altitudeFactor(nextY);
      // max gap ≈118px vs ≥220px of jump height — every platform stays reachable
      const gap = lerp(54, 78, f) + Math.random() * lerp(26, 40, f);
      nextY += gap;
      const p = makePlatform(nextY);
      platforms.push(p);
      if (nextY - lastRocketY > 1500 && p.type !== "fragile" && Math.random() < 0.34) {
        lastRocketY = nextY;
        rockets.push({ x: p.x + p.w / 2, y: nextY + 88, taken: false, bob: Math.random() * TAU });
      }
    }
  }

  /* ---------------- particles & popups ---------------- */

  function spawn(p) {
    if (!fxOn) return;
    if (particles.length > 460) particles.splice(0, particles.length - 460);
    particles.push(p);
  }

  function dust(x, y, n) {
    for (let i = 0; i < n; i++) {
      spawn({
        x: x + (Math.random() - 0.5) * 26,
        y,
        vx: (Math.random() - 0.5) * 130,
        vy: 20 + Math.random() * 60,
        g: -60,
        life: 0,
        max: 0.35 + Math.random() * 0.3,
        size: 2.5 + Math.random() * 3.5,
        color: "rgba(160,160,170,0.8)",
        shape: "circle",
        rot: 0,
        vr: 0,
      });
    }
  }

  function debris(p) {
    const col = theme ? theme.plat.fragile : "#c08552";
    for (let i = 0; i < 10; i++) {
      spawn({
        x: p.x + Math.random() * p.w,
        y: p.y - 4,
        vx: (Math.random() - 0.5) * 240,
        vy: Math.random() * 160,
        g: 900,
        life: 0,
        max: 0.7 + Math.random() * 0.5,
        size: 4 + Math.random() * 7,
        color: col,
        shape: "rect",
        rot: Math.random() * TAU,
        vr: (Math.random() - 0.5) * 14,
      });
    }
  }

  function sparks(x, y, n = 14, power = 1) {
    const cols = theme ? theme.particles : ["#ffe66d"];
    for (let i = 0; i < n; i++) {
      spawn({
        x,
        y,
        vx: (Math.random() - 0.5) * 340 * power,
        vy: (60 + Math.random() * 260) * power,
        g: 500,
        life: 0,
        max: 0.4 + Math.random() * 0.35,
        size: 2 + Math.random() * 3,
        color: cols[i % cols.length],
        shape: "circle",
        rot: 0,
        vr: 0,
      });
    }
  }

  function flame(x, y) {
    const cols = theme ? [theme.rocketFlame, theme.rocketTip, "#fde68a"] : ["#fde68a"];
    for (let i = 0; i < 3; i++) {
      spawn({
        x: x + (Math.random() - 0.5) * 16,
        y,
        vx: (Math.random() - 0.5) * 90,
        vy: -170 - Math.random() * 190,
        g: -120,
        life: 0,
        max: 0.3 + Math.random() * 0.28,
        size: 3 + Math.random() * 4.5,
        color: cols[i % cols.length],
        shape: "circle",
        rot: 0,
        vr: 0,
      });
    }
  }

  function celebrate() {
    const cols = theme ? [...theme.particles, playerColor] : [playerColor];
    for (let i = 0; i < 90; i++) {
      spawn({
        x: player.x + (Math.random() - 0.5) * 60,
        y: player.y + 30,
        vx: (Math.random() - 0.5) * 420,
        vy: 180 + Math.random() * 420,
        g: 620,
        life: 0,
        max: 1.1 + Math.random() * 0.9,
        size: 4 + Math.random() * 5,
        color: cols[i % cols.length],
        shape: "rect",
        rot: Math.random() * TAU,
        vr: (Math.random() - 0.5) * 16,
      });
    }
  }

  function addPopup(x, y, text, color) {
    if (popups.length > 8) popups.shift();
    popups.push({ x, y, life: 0, max: 1.1, text, color });
  }

  function updateParticles(dt) {
    for (const p of particles) {
      p.life += dt;
      p.vy -= p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
    }
    particles = particles.filter((p) => p.life < p.max);
    for (const p of popups) p.life += dt;
    popups = popups.filter((p) => p.life < p.max);
  }

  /* ---------------- gameplay ---------------- */

  const getAvatar = () => AVATAR_MAP[cfg.avatar];
  const getMode = () => SPEED_MODE_MAP[cfg.speedMode];
  const tierSpeed = () => 1 + Math.min(0.6, tier * 0.05);
  const scoreMult = () => getMode().score * getAvatar().scoreMult * (player.rocketT > 0 ? 2 : 1);

  function land(p) {
    lastLandKind = p.type;
    if (p.type === "fragile") {
      p.state = "falling";
      p.vy = 0;
      audio.broken();
      debris(p);
      if (fxOn) shake = Math.max(shake, 4);
      return; // breakables never bounce
    }
    player.y = p.y;
    if (p.type === "spring") {
      // the whole tile is the trampoline — any landing launches
      player.vy = BOUNCE_V * SPRING_MULT * getAvatar().springScale * getMode().bounce;
      player.pulse = 0.55;
      p.squash = 1;
      audio.spring();
      sparks(player.x, p.y + 4, 16, 1.15);
      if (fxOn) shake = Math.max(shake, 6);
      addPopup(player.x, p.y + 88, "BOING!", theme ? theme.popup : "#ffe66d");
    } else {
      player.vy = BOUNCE_V * getMode().bounce;
      player.pulse = -0.3;
      audio.jump();
      dust(player.x, p.y, 5);
    }
  }

  function collectRocket(r) {
    r.taken = true;
    const av = getAvatar();
    player.rocketT += ROCKET_TIME * av.rocketScale;
    player.rocketMax = Math.max(player.rocketMax, player.rocketT);
    player.vy = ROCKET_V;
    audio.rocket();
    addPopup(player.x, player.y + 92, "ROCKET!  ×2", theme ? theme.popup : "#ffe66d");
    sparks(player.x, player.y, 20, 1.4);
    if (fxOn) shake = Math.max(shake, 8);
  }

  function step(dt) {
    time += dt;
    const av = getAvatar();
    const spd = getMode();

    // --- rocket ride
    if (player.rocketT > 0) {
      player.rocketT -= dt;
      player.vy = ROCKET_V;
      if (player.rocketT <= 0) {
        player.rocketT = 0;
        player.rocketMax = 1;
        player.vy = BOUNCE_V * 1.05;
        addPopup(player.x, player.y + 80, "BOOST OVER", "rgba(255,255,255,0.75)");
      }
    }

    // --- input → horizontal velocity
    let ax = 0;
    if (keys.left) ax -= 1;
    if (keys.right) ax += 1;
    ax += touchDir;
    if (tiltOn) ax += tiltVal;

    const maxVx = MAX_VX * av.maxVx;
    if (ax !== 0) {
      player.vx += clamp(ax, -1.5, 1.5) * ACCEL * av.steer * dt;
      player.dir = ax > 0 ? 1 : -1;
    } else if (controlMode === "pointer" && pointerX !== null) {
      const dx = pointerX - player.x;
      player.vx = clamp(dx * 9 * av.steer, -maxVx * 1.2, maxVx * 1.2);
      if (Math.abs(dx) > 4) player.dir = dx > 0 ? 1 : -1;
    } else {
      player.vx -= player.vx * Math.min(1, 9 * dt);
    }
    player.vx = clamp(player.vx, -maxVx * 1.25, maxVx * 1.25);

    const prevFeet = player.y;
    if (player.rocketT <= 0) {
      player.vy = Math.max(player.vy - GRAV * spd.grav * dt, -1500);
    }
    player.x += player.vx * dt;
    player.y += player.vy * dt;
    if (player.x < -PLAYER_R) player.x += LW + PLAYER_R * 2;
    else if (player.x > LW + PLAYER_R) player.x -= LW + PLAYER_R * 2;

    // --- platform motion (phase-accumulated so speed changes stay smooth)
    const pm = cfg.levelSpeed * spd.platSpeed * tierSpeed();
    for (const p of platforms) {
      if (p.state === "falling") {
        p.vy -= 2400 * dt;
        p.y += p.vy * dt;
        p.alpha -= dt * 1.3;
      } else if (p.type === "moveH" || p.type === "moveV") {
        p.phase += dt * p.speed * pm;
        if (p.type === "moveH") p.x = clamp(p.baseX + Math.sin(p.phase) * p.range, 2, LW - p.w - 2);
        else p.y = p.baseY + Math.sin(p.phase) * p.range * 0.7;
      }
      if (p.squash > 0) p.squash = Math.max(0, p.squash - dt * 3.2);
    }
    for (const r of rockets) r.bob += dt;

    // --- landing (only while falling, never mid-rocket)
    if (player.rocketT <= 0 && player.vy <= 0) {
      const rad = PLAYER_R * av.hitbox;
      let best = null;
      for (const p of platforms) {
        if (p.state !== "idle" || p.alpha < 1) continue;
        if (player.x + rad - 3 < p.x || player.x - rad + 3 > p.x + p.w) continue;
        if (prevFeet >= p.y - 1 && player.y <= p.y) {
          if (!best || p.y > best.y) best = p;
        }
      }
      if (best) land(best);
    }

    // --- rocket pickups
    if (player.rocketT <= 0) {
      const cx = player.x;
      const cy = player.y - 24;
      for (const r of rockets) {
        if (r.taken) continue;
        if ((r.x - cx) ** 2 + (r.y - cy) ** 2 < 30 * 30) {
          collectRocket(r);
          break;
        }
      }
    } else if (fxOn) {
      flame(player.x, player.y - 4);
    }

    // --- camera (up only, smooth catch-up, hard clamp keeps player on screen)
    const desired = player.y - LH * 0.44;
    if (desired > cameraY) cameraY += (desired - cameraY) * Math.min(1, dt * 16);
    if (player.y - cameraY > LH - 30) cameraY = player.y - (LH - 30);

    // --- altitude / score / tiers / target
    if (player.y > maxY) {
      maxY = player.y;
      const s = Math.floor(((maxY - START_Y) / 6) * scoreMult());
      if (s !== score) {
        score = s;
        if (cb && s !== lastEmitted) {
          lastEmitted = s;
          cb.onScore(s);
        }
        const nt = Math.floor(s / TIER_STEP);
        if (nt > tier) {
          tier = nt;
          addPopup(LW / 2, player.y + 200, `SPEED UP!  LV ${tier + 1}`, theme ? theme.popup : "#fff");
          audio.speedup();
          sparks(player.x, player.y, 12, 1.2);
        }
        if (cfg.target !== null && s >= cfg.target && !targetFired) {
          targetFired = true;
          celebrate();
          audio.fanfare();
          mode = "frozen";
          if (cb && cb.onTarget) cb.onTarget();
        }
      }
    }

    ensurePlatforms();
    platforms = platforms.filter((p) => p.alpha > 0 && p.y > cameraY - 160);
    rockets = rockets.filter((r) => !r.taken && r.y > cameraY - 200);

    player.pulse -= player.pulse * Math.min(1, dt * 9);
    if (player.graceT > 0) player.graceT -= dt;
    shake = Math.max(0, shake - dt * 30);
    updateParticles(dt);

    // --- death (a shield buys one rescue)
    if (mode === "play" && player.graceT <= 0 && player.y < cameraY - 56) {
      if (player.shield) {
        player.shield = false;
        player.graceT = 1.4;
        player.vy = BOUNCE_V * 1.3 * getMode().bounce;
        player.pulse = 0.6;
        audio.shieldSave();
        sparks(player.x, cameraY + 40, 22, 1.3);
        addPopup(LW / 2, cameraY + LH * 0.55, "SHIELD SAVE!", "#7dd3fc");
        if (fxOn) shake = Math.max(shake, 10);
      } else {
        mode = "frozen";
        audio.fall();
        if (cb) cb.onFall(score);
      }
    }

    hudClock += dt;
    if (hudClock > 0.1 && cb && cb.onHud) {
      hudClock = 0;
      cb.onHud({
        score,
        shield: player.shield,
        rocketing: player.rocketT > 0,
        rocketFrac: player.rocketMax > 0 ? player.rocketT / player.rocketMax : 0,
        tier,
        mult: scoreMult(),
        climbing: player.vy > 0,
      });
    }
  }

  function stepAttract(dt) {
    time += dt;
    const pm = 1;
    for (const p of platforms) {
      if (p.type === "moveH" || p.type === "moveV") {
        p.phase += dt * p.speed * pm;
        if (p.type === "moveH") p.x = clamp(p.baseX + Math.sin(p.phase) * p.range, 2, LW - p.w - 2);
        else p.y = p.baseY + Math.sin(p.phase) * p.range * 0.7;
      }
      if (p.squash > 0) p.squash = Math.max(0, p.squash - dt * 3.2);
    }
    for (const r of rockets) r.bob += dt;

    player.vy = Math.max(player.vy - GRAV * 0.9 * dt, -1500);
    player.y += player.vy * dt;
    player.x = LW / 2 + Math.sin(time * 0.6) * 34;
    player.dir = Math.cos(time * 0.6) > 0 ? 1 : -1;
    if (player.vy < 0 && player.y <= 30) {
      const p = platforms[0];
      player.y = 30;
      player.vy = BOUNCE_V * 0.86;
      player.pulse = 0.55;
      if (p) p.squash = 1;
      sparks(player.x, 34, 8, 0.8);
    }
    if (time % 0.06 < dt) flame(LW / 2 + Math.sin(time * 0.6) * 34, 26);
    player.pulse -= player.pulse * Math.min(1, dt * 9);
    updateParticles(dt);
  }

  /* ---------------- drawing ---------------- */

  const sy = (wy) => LH - (wy - cameraY);

  function drawBackground() {
    if (!theme) {
      ctx.fillStyle = "#101018";
      ctx.fillRect(0, 0, LW, LH);
      return;
    }
    const grad = ctx.createLinearGradient(0, 0, 0, LH);
    grad.addColorStop(0, theme.bgTop);
    grad.addColorStop(1, theme.bgBottom);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, LW, LH);

    if (theme.decor === "paper" || theme.decor === "neon" || theme.decor === "pastel") {
      const cell = theme.decor === "neon" ? 34 : 28;
      const off = -((cameraY * 0.35) % cell);
      ctx.strokeStyle = theme.grid;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = 0; x <= LW; x += cell) {
        ctx.moveTo(x + 0.5, 0);
        ctx.lineTo(x + 0.5, LH);
      }
      for (let y = off; y <= LH; y += cell) {
        ctx.moveTo(0, y + 0.5);
        ctx.lineTo(LW, y + 0.5);
      }
      ctx.stroke();
      if (theme.decor === "neon") {
        ctx.fillStyle = "rgba(0,229,255,0.05)";
        ctx.fillRect(0, LH * 0.62, LW, 2);
        ctx.fillStyle = "rgba(255,43,214,0.05)";
        ctx.fillRect(0, LH * 0.3, LW, 2);
      }
      if (theme.decor === "pastel") {
        for (const b of blobs) {
          const by = (((b.y - cameraY * b.layer) % LH) + LH) % LH;
          ctx.fillStyle = "rgba(255,255,255,0.35)";
          ctx.beginPath();
          ctx.arc(b.x, by, b.r, 0, TAU);
          ctx.fill();
        }
      }
      if (theme.decor === "paper") {
        ctx.fillStyle = "rgba(231,111,81,0.5)";
        ctx.fillRect(46.5, 0, 1.5, LH);
      }
    }

    if (theme.decor === "space" || theme.decor === "neon") {
      for (const s of stars) {
        const par = s.layer === 0 ? 0.12 : 0.3;
        const yy = (((s.y - cameraY * par) % LH) + LH) % LH;
        const tw = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(time * 2 + s.ph));
        ctx.globalAlpha = tw * (theme.decor === "neon" ? 0.5 : 0.95);
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(s.x, yy, s.r, 0, TAU);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      if (theme.decor === "space") {
        const neb = ctx.createRadialGradient(LW * 0.78, 150, 6, LW * 0.78, 150, 190);
        neb.addColorStop(0, "rgba(179,136,255,0.20)");
        neb.addColorStop(1, "rgba(179,136,255,0)");
        ctx.fillStyle = neb;
        ctx.fillRect(0, 0, LW, LH);
        const neb2 = ctx.createRadialGradient(LW * 0.16, 470, 6, LW * 0.16, 470, 170);
        neb2.addColorStop(0, "rgba(56,225,255,0.14)");
        neb2.addColorStop(1, "rgba(56,225,255,0)");
        ctx.fillStyle = neb2;
        ctx.fillRect(0, 0, LW, LH);
      }
    }

    // speed streaks while rocketing
    if (player.rocketT > 0 && fxOn) {
      ctx.strokeStyle = "rgba(255,255,255,0.35)";
      ctx.lineWidth = 2;
      for (let i = 0; i < 12; i++) {
        const x = (i * 97 + ((time * 400) % 97)) % LW;
        const y = (i * 211 + time * 900) % LH;
        ctx.globalAlpha = 0.18;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, y + 40);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
  }

  function rr(x, y, w, h, r) {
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

  function drawSpring(p) {
    if (!theme) return;
    const top = sy(p.y);
    const dip = p.squash * 5;
    const padTop = top + dip;
    const padH = 9;
    const coilTop = padTop + padH;
    const coilH = 13 * (1 - 0.7 * p.squash);
    const baseTop = coilTop + coilH;

    // side posts
    ctx.fillStyle = theme.coil;
    ctx.fillRect(p.x + 3, padTop + 2, 5, coilH + 6);
    ctx.fillRect(p.x + p.w - 8, padTop + 2, 5, coilH + 6);

    // coil (full-width zigzag)
    ctx.strokeStyle = theme.coil;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    const n = Math.max(4, Math.round(p.w / 12));
    ctx.moveTo(p.x + 5, coilTop);
    for (let i = 0; i < n; i++) {
      const x1 = p.x + 5 + ((i + 0.5) / n) * (p.w - 10);
      const x2 = p.x + 5 + ((i + 1) / n) * (p.w - 10);
      const my = coilTop + coilH;
      ctx.lineTo(x1, my);
      ctx.lineTo(x2, coilTop);
    }
    ctx.stroke();

    // base bar
    ctx.fillStyle = theme.coil;
    rr(p.x, baseTop, p.w, 5, 2);
    ctx.fill();

    // trampoline pad — the whole tile
    const g = ctx.createLinearGradient(0, padTop, 0, padTop + padH);
    g.addColorStop(0, theme.springPad);
    g.addColorStop(1, theme.plat.spring);
    ctx.fillStyle = g;
    rr(p.x, padTop, p.w, padH, 4.5);
    ctx.fill();
    ctx.strokeStyle = theme.platEdge;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    // grip marks
    ctx.fillStyle = "rgba(255,255,255,0.35)";
    for (let x = p.x + 8; x < p.x + p.w - 6; x += 11) ctx.fillRect(x, padTop + 2.5, 6, 1.8);
    // up-arrow hints
    ctx.fillStyle = "rgba(255,255,255,0.6)";
    for (let x = p.x + 14; x < p.x + p.w - 10; x += 22) {
      ctx.beginPath();
      ctx.moveTo(x, padTop - 5.5);
      ctx.lineTo(x + 4.5, padTop - 1.5);
      ctx.lineTo(x - 4.5, padTop - 1.5);
      ctx.closePath();
      ctx.fill();
    }
  }

  function drawPlatform(p) {
    if (!theme) return;
    if (p.type === "spring") {
      const top = sy(p.y);
      if (top < -40 || top > LH + 60) return;
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.alpha);
      drawSpring(p);
      ctx.restore();
      return;
    }
    const top = sy(p.y);
    if (top < -30 || top > LH + 40) return;
    ctx.save();
    ctx.globalAlpha = Math.max(0, p.alpha);
    const base = theme.plat[p.type];
    const style = theme.platformStyle;
    const h = 14;

    if (style === "glow") {
      ctx.shadowColor = base;
      ctx.shadowBlur = 12;
      ctx.fillStyle = "rgba(8,8,20,0.92)";
      rr(p.x, top, p.w, h, 6);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = base;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = base;
      ctx.fillRect(p.x + 5, top + h - 4, p.w - 10, 2);
    } else if (style === "rock") {
      ctx.fillStyle = base;
      rr(p.x, top, p.w, h + 2, 7);
      ctx.fill();
      ctx.strokeStyle = theme.platEdge;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = "rgba(0,0,0,0.18)";
      ctx.beginPath();
      ctx.arc(p.x + p.w * (0.25 + p.seed * 0.2), top + 6, 3, 0, TAU);
      ctx.arc(p.x + p.w * (0.6 + p.seed * 0.25), top + 10, 2.2, 0, TAU);
      ctx.fill();
      if (p.type === "moveH" || p.type === "moveV") {
        ctx.globalAlpha = 0.85 * p.alpha;
        ctx.fillStyle = base;
        ctx.fillRect(p.x + 3, top + 2, p.w - 6, 2.5);
      }
    } else if (style === "flat") {
      ctx.fillStyle = "rgba(90,70,90,0.15)";
      rr(p.x, top + 4, p.w, h, 7);
      ctx.fill();
      ctx.fillStyle = base;
      rr(p.x, top, p.w, h, 7);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.35)";
      rr(p.x, top, p.w, 5, 3);
      ctx.fill();
    } else {
      ctx.fillStyle = base;
      rr(p.x, top, p.w, h, 6);
      ctx.fill();
      ctx.strokeStyle = theme.platEdge;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.fillStyle = "rgba(255,255,255,0.28)";
      ctx.fillRect(p.x + 4, top + 2, p.w - 8, 3);
      ctx.fillStyle = theme.platEdge;
      ctx.beginPath();
      ctx.arc(p.x + 6, top + 7, 1.6, 0, TAU);
      ctx.arc(p.x + p.w - 6, top + 7, 1.6, 0, TAU);
      ctx.fill();
    }

    if (p.type === "fragile") {
      ctx.strokeStyle = style === "glow" ? "rgba(255,255,255,0.75)" : "rgba(60,35,15,0.55)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      const cx = p.x + p.w * (0.35 + p.seed * 0.3);
      ctx.moveTo(cx, top + 1);
      ctx.lineTo(cx - 4, top + 6);
      ctx.lineTo(cx + 2, top + 9);
      ctx.lineTo(cx - 2, top + 13);
      ctx.moveTo(cx - 4, top + 6);
      ctx.lineTo(cx - 11, top + 9);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawRocket(r) {
    if (!theme) return;
    const y = sy(r.y) + Math.sin(r.bob * 3) * 4;
    if (y < -60 || y > LH + 60) return;
    ctx.save();
    ctx.translate(r.x, y);
    const pulse = 1 + Math.sin(r.bob * 5) * 0.06;
    const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, 34);
    glow.addColorStop(0, "rgba(255,220,120,0.45)");
    glow.addColorStop(1, "rgba(255,220,120,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(-34, -34, 68, 68);

    // body
    ctx.scale(pulse, pulse);
    ctx.fillStyle = theme.rocketBody;
    rr(-8, -12, 16, 26, 6);
    ctx.fill();
    ctx.strokeStyle = theme.platEdge;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    // nose cone
    ctx.fillStyle = theme.rocketTip;
    ctx.beginPath();
    ctx.moveTo(0, -24);
    ctx.lineTo(8, -12);
    ctx.lineTo(-8, -12);
    ctx.closePath();
    ctx.fill();
    // window
    ctx.fillStyle = "rgba(56,189,248,0.85)";
    ctx.beginPath();
    ctx.arc(0, -4, 4.4, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.7)";
    ctx.lineWidth = 1.2;
    ctx.stroke();
    // fins
    ctx.fillStyle = theme.rocketTip;
    ctx.beginPath();
    ctx.moveTo(-8, 8);
    ctx.lineTo(-15, 18);
    ctx.lineTo(-8, 16);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(8, 8);
    ctx.lineTo(15, 18);
    ctx.lineTo(8, 16);
    ctx.closePath();
    ctx.fill();
    // exhaust flicker
    const fl = 9 + Math.sin(r.bob * 14) * 4;
    ctx.fillStyle = theme.rocketFlame;
    ctx.beginPath();
    ctx.moveTo(-5, 14);
    ctx.lineTo(5, 14);
    ctx.lineTo(0, 14 + fl);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawShadow() {
    // soft shadow on the platform directly below the player
    let best = null;
    for (const p of platforms) {
      if (p.state !== "idle" || p.alpha < 1) continue;
      if (player.x < p.x - 4 || player.x > p.x + p.w + 4) continue;
      if (p.y > player.y + 4 && (!best || p.y < best.y)) best = p;
    }
    if (!best) return;
    const dist = best.y - player.y;
    if (dist > 260) return;
    const a = 0.3 * (1 - dist / 260);
    const w = 16 * (1 - dist / 520);
    ctx.fillStyle = `rgba(0,0,0,${a.toFixed(3)})`;
    ctx.beginPath();
    ctx.ellipse(player.x, sy(best.y) + 3, Math.max(6, w), 4, 0, 0, TAU);
    ctx.fill();
  }

  function drawPlayerAt(px) {
    const draw = AVATAR_DRAWERS[avatarId];
    const feetY = sy(player.y);
    const stretch = clamp(player.vy / 3200, -0.18, 0.3) + player.pulse;
    const rocketing = player.rocketT > 0;
    const tilt = rocketing ? 0 : clamp(-player.vx / 3200, -0.13, 0.13);
    const pose = {
      t: time,
      vy: player.vy,
      airborne: true,
      rocketing,
      shield: player.shield,
      squash: Math.max(0, -player.pulse),
      dir: player.dir,
      tilt,
    };

    ctx.save();
    ctx.translate(px, feetY);
    ctx.rotate(tilt);
    ctx.scale(1 - stretch * 0.5, 1 + stretch);
    if (px !== player.x) ctx.globalAlpha = 0.5;
    draw(ctx, pose, playerColor);
    ctx.restore();

    if (rocketing && fxOn) {
      for (let i = 2; i >= 1; i--) {
        ctx.save();
        ctx.translate(px - i * 2, feetY + i * 26);
        ctx.globalAlpha = 0.16;
        ctx.scale(1 - i * 0.06, 1 - i * 0.1);
        draw(ctx, pose, playerColor);
        ctx.restore();
      }
    }
    if (player.shield) {
      const r = 30 + Math.sin(time * 5) * 2;
      const g = ctx.createRadialGradient(px, feetY - 26, r * 0.4, px, feetY - 26, r);
      g.addColorStop(0, "rgba(56,189,248,0.02)");
      g.addColorStop(1, "rgba(56,189,248,0.3)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(px, feetY - 26, r, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = "rgba(125,211,252,0.9)";
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  function drawBestMarker() {
    if (!theme || mode !== "play" || cfg.best <= 0) return;
    const y = sy(START_Y + cfg.best * 6);
    if (y < -20 || y > LH + 20) return;
    ctx.save();
    ctx.strokeStyle = theme.bestLine;
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 7]);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(LW, y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = theme.bestLine;
    ctx.font = "800 11px system-ui, sans-serif";
    ctx.textAlign = "right";
    ctx.fillText(`BEST ${cfg.best.toLocaleString()}`, LW - 8, y - 6);
    ctx.restore();
  }

  function drawParticlesAndPopups() {
    for (const p of particles) {
      const a = 1 - p.life / p.max;
      ctx.globalAlpha = Math.max(0, a);
      ctx.fillStyle = p.color;
      const yy = sy(p.y);
      if (p.shape === "circle") {
        ctx.beginPath();
        ctx.arc(p.x, yy, p.size * (0.5 + a * 0.5), 0, TAU);
        ctx.fill();
      } else {
        ctx.save();
        ctx.translate(p.x, yy);
        ctx.rotate(p.rot);
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.7);
        ctx.restore();
      }
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = "center";
    for (const p of popups) {
      const t = p.life / p.max;
      const yy = sy(p.y) - t * 44;
      ctx.globalAlpha = Math.max(0, 1 - t * t);
      ctx.font = "900 17px system-ui, sans-serif";
      ctx.lineWidth = 4;
      ctx.strokeStyle = "rgba(10,10,20,0.35)";
      ctx.strokeText(p.text, p.x, yy);
      ctx.fillStyle = p.color;
      ctx.fillText(p.text, p.x, yy);
    }
    ctx.globalAlpha = 1;
  }

  function draw() {
    ctx.setTransform(canvas.width / LW, 0, 0, canvas.height / LH, 0, 0);
    drawBackground();
    ctx.save();
    if (fxOn && shake > 0.1) {
      ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
    }
    drawBestMarker();
    for (const p of platforms) drawPlatform(p);
    for (const r of rockets) drawRocket(r);
    drawShadow();
    drawParticlesAndPopups();
    drawPlayerAt(player.x);
    if (player.x < 34) drawPlayerAt(player.x + LW);
    else if (player.x > LW - 34) drawPlayerAt(player.x - LW);
    ctx.restore();
  }

  /* ---------------- main loop ---------------- */

  function frame(ts) {
    raf = requestAnimationFrame(frame);
    const dt = clamp((ts - lastTs) / 1000 || 0.016, 0.001, 1 / 30);
    lastTs = ts;
    if (!paused) {
      if (mode === "play") step(dt);
      else if (mode === "attract") stepAttract(dt);
      else {
        time += dt;
        updateParticles(dt);
      }
    }
    draw();
  }
  raf = requestAnimationFrame(frame);

  /* ---------------- input ---------------- */

  const isFormTarget = (e) => {
    const t = e.target;
    return !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT");
  };

  function onKeyDown(e) {
    if (isFormTarget(e)) return;
    if (e.code === "ArrowLeft" || e.code === "KeyA") {
      keys.left = true;
      if (mode === "play") e.preventDefault();
    } else if (e.code === "ArrowRight" || e.code === "KeyD") {
      keys.right = true;
      if (mode === "play") e.preventDefault();
    }
  }
  function onKeyUp(e) {
    if (e.code === "ArrowLeft" || e.code === "KeyA") keys.left = false;
    else if (e.code === "ArrowRight" || e.code === "KeyD") keys.right = false;
  }
  function pointerPos(e) {
    const rect = canvas.getBoundingClientRect();
    return clamp(((e.clientX - rect.left) / rect.width) * LW, 0, LW);
  }
  function onPointerMove(e) {
    if (controlMode === "pointer") pointerX = pointerPos(e);
  }
  function onPointerDown(e) {
    if (controlMode === "pointer") pointerX = pointerPos(e);
  }
  function onPointerLeave() {
    pointerX = null;
  }
  function onOrientation(e) {
    if (e.gamma === null) return;
    tiltVal = clamp(e.gamma / 20, -1.2, 1.2);
  }

  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointerleave", onPointerLeave);

  /* ---------------- public API (frozen) ---------------- */

  return Object.freeze({
    startRun(config, callbacks) {
      cfg = { ...config };
      cb = callbacks;
      avatarId = config.avatar;
      playerColor = config.color;
      fxOn = config.fx;
      const av = AVATAR_MAP[config.avatar];
      platforms = [plat({ x: LW / 2 - 70, y: 20, w: 140, type: "static" })];
      rockets = [];
      particles = [];
      popups = [];
      player.x = LW / 2;
      player.y = START_Y;
      player.vx = 0;
      player.vy = BOUNCE_V * SPEED_MODE_MAP[config.speedMode].bounce;
      player.pulse = 0;
      player.dir = 1;
      player.shield = av.shieldStart;
      player.rocketT = 0;
      player.rocketMax = 1;
      player.graceT = 0;
      cameraY = 0;
      maxY = START_Y;
      score = 0;
      lastEmitted = -1;
      tier = 0;
      nextY = 20;
      lastType = "static";
      lastRocketY = START_Y + 1200;
      targetFired = false;
      shake = 0;
      hudClock = 0;
      lastLandKind = null;
      paused = false;
      mode = "play";
      ensurePlatforms();
      cb.onScore(0);
      if (cb.onHud) {
        cb.onHud({
          score: 0,
          shield: player.shield,
          rocketing: false,
          rocketFrac: 0,
          tier: 0,
          mult: scoreMult(),
          climbing: true,
        });
      }
    },
    endRun() {
      cb = null;
      mode = "attract";
      setupAttract();
    },
    setAttract(nextTheme, color, avatar) {
      theme = nextTheme;
      playerColor = color;
      avatarId = avatar;
      if (mode !== "play") setupAttract();
    },
    setPaused(v) {
      paused = v;
    },
    isPaused: () => paused,
    isPlaying: () => mode === "play",
    setControlMode(m) {
      controlMode = m;
      if (m === "keys") pointerX = null;
    },
    setTouchDir(dir) {
      touchDir = clamp(dir, -1, 1);
    },
    setFx(v) {
      fxOn = v;
      cfg.fx = v;
      if (!v) particles = [];
    },
    enableTilt(v) {
      if (v === tiltOn) return;
      tiltOn = v;
      if (v) window.addEventListener("deviceorientation", onOrientation);
      else {
        window.removeEventListener("deviceorientation", onOrientation);
        tiltVal = 0;
      }
    },
    /** Read-only diagnostic snapshot (copies only — nothing mutable leaks out). */
    debugState() {
      return Object.freeze({
        x: player.x,
        y: player.y,
        vy: player.vy,
        shield: player.shield,
        rocketT: player.rocketT,
        score,
        tier,
        cameraY,
        lastLand: lastLandKind,
        platforms: Object.freeze(platforms.map((p) => Object.freeze({ x: p.x, y: p.y, w: p.w, type: p.type }))),
        rockets: Object.freeze(rockets.map((r) => Object.freeze({ x: r.x, y: r.y, taken: r.taken }))),
      });
    },
    destroy() {
      cancelAnimationFrame(raf);
      if (ro) ro.disconnect();
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointerleave", onPointerLeave);
      if (tiltOn) window.removeEventListener("deviceorientation", onOrientation);
    },
  });
}
