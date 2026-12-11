/*
 * Sky Hopper — application controller.
 * Owns the screen state machine, menus, HUD, challenge / multiplayer flows and
 * persistence. The markup lives in index.html and the styling in css/style.css.
 */

import { audio } from "./audio.js";
import { AVATARS, AVATAR_MAP, SPEED_MODES, SPEED_MODE_MAP, startAvatarPreview } from "./avatars.js";
import { createEngine } from "./engine.js";
import { loadSave, persistSave } from "./save.js";
import { levelSpeedMult, minTargetFor, ROULETTE_VALUES, solveTargets } from "./targets.js";
import { PLAYER_COLORS, THEME_MAP, THEMES } from "./themes.js";

const fmt = (n) => n.toLocaleString("en-US");
const clampInt = (v, a, b) => Math.min(b, Math.max(a, Math.floor(v)));

function pips(value) {
  return [1, 2, 3, 4, 5].map((i) => `<i class="${i <= value ? "on" : ""}"></i>`).join("");
}

function escapeHtml(s) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

export function init() {
  const save = loadSave();
  const root = document.querySelector(".dj-root");
  const $ = (sel) => root.querySelector(sel);
  const $$ = (sel) => Array.from(root.querySelectorAll(sel));
  const canvas = $(".dj-canvas");
  const engine = createEngine(canvas);

  let screen = "MENU";
  let runKind = "endless";
  let pendingTimer = null;
  const previewStops = [];

  const persist = () => persistSave(save);

  const stopPreviews = () => {
    while (previewStops.length) previewStops.pop()();
  };

  /* ---------------- theme / preferences ---------------- */

  function applyTheme() {
    const t = THEME_MAP[save.settings.theme];
    const style = root.style;
    style.setProperty("--page", t.ui.page);
    style.setProperty("--ink", t.ui.ink);
    style.setProperty("--sub", t.ui.sub);
    style.setProperty("--panel", t.ui.panel);
    style.setProperty("--line", t.ui.line);
    style.setProperty("--accent", t.ui.accent);
    style.setProperty("--accent2", t.ui.accent2);
    style.setProperty("--onaccent", t.ui.onAccent);
    engine.setAttract(t, save.settings.color, save.settings.avatar);
  }

  function toast(msg) {
    const el = $(".dj-toast");
    el.textContent = msg;
    el.classList.remove("hidden");
    window.setTimeout(() => el.classList.add("hidden"), 2300);
  }

  /* ---------------- screen manager ---------------- */

  const screenEls = new Map();
  $$(".dj-screen").forEach((el) => screenEls.set(el.dataset.screen ?? "", el));

  function show(next) {
    screen = next;
    if (next !== "MENU") stopPreviews();
    screenEls.forEach((el, name) => el.classList.toggle("active", name === next));
    const hudVisible = next === "PLAYING" || next === "PAUSED";
    $(".dj-hud").classList.toggle("hidden", !hudVisible);
    updateTouchVisibility();
    if (next === "MENU") refreshMenu();
  }

  function updateTouchVisibility() {
    const showTouch = screen === "PLAYING" && save.settings.controlMode === "keys";
    $(".dj-touch").classList.toggle("hidden", !showTouch);
  }

  /* ---------------- roster / speed UI ---------------- */

  function renderRoster() {
    stopPreviews();
    const grid = $(".dj-avatar-grid");
    grid.innerHTML = AVATARS.map((a) => {
      const sel = a.id === save.settings.avatar;
      return `<button type="button" class="dj-avcard ${sel ? "sel" : ""}" data-avatar="${a.id}">
        <span class="tick">${sel ? "✔" : ""}</span>
        <canvas data-av="${a.id}"></canvas>
        <div class="nm">${a.name}</div>
        <div class="tt">${a.title}</div>
        <div class="pk"><span style="color:${a.accent}">${a.perkIcon}</span> ${a.perk}</div>
        <div class="pips" title="Control">${pips(a.stats.control)}</div>
        <div class="pips" title="Power">${pips(a.stats.power)}</div>
        <div class="pips" title="Points">${pips(a.stats.points)}</div>
        <div class="best">best ${(save.scores.bestByAvatar[a.id] ?? 0).toLocaleString()}</div>
      </button>`;
    }).join("");
    grid.querySelectorAll("canvas[data-av]").forEach((c) => {
      previewStops.push(startAvatarPreview(c, c.dataset.av, save.settings.color, 62));
    });
    $$(".dj-avatar-grid .dj-avcard").forEach((btn) => {
      btn.addEventListener("click", () => {
        save.settings.avatar = btn.dataset.avatar;
        persist();
        applyTheme();
        audio.click();
        renderRoster();
      });
    });
  }

  function renderSpeedModes() {
    const list = $(".dj-mode-list");
    list.innerHTML = SPEED_MODES.map((m) => {
      const sel = m.id === save.settings.speedMode;
      return `<button type="button" class="dj-mode ${sel ? "sel" : ""}" data-speed="${m.id}">
        <div class="g">${m.glyph}</div><div class="l">${m.label}</div><div class="m">×${m.score}</div></button>`;
    }).join("");
    $$(".dj-mode-list .dj-mode").forEach((btn) => {
      btn.addEventListener("click", () => {
        save.settings.speedMode = btn.dataset.speed;
        persist();
        audio.click();
        renderSpeedModes();
      });
    });
    $(".dj-mode-desc").textContent = `${SPEED_MODE_MAP[save.settings.speedMode].desc} · points ×${SPEED_MODE_MAP[save.settings.speedMode].score}`;
  }

  function refreshMenu() {
    $(".dj-menu-name").textContent = save.profile.username;
    $(".dj-menu-dot").style.background = save.settings.color;
    $(".dj-menu-best").textContent = fmt(save.scores.endlessBest);
    $(".dj-menu-chal").textContent =
      save.scores.challengeBestLevel > 0 ? `Level ${save.scores.challengeBestLevel} cleared` : "—";
    $(".dj-set-name").value = save.profile.username;
    renderRoster();
    renderSpeedModes();
  }

  /* ---------------- HUD ---------------- */

  function setHudPlayer(name, color, modeLabel) {
    $(".dj-hud-name").textContent = name;
    $(".dj-dot").style.background = color;
    $(".dj-hud-mode").textContent = modeLabel;
  }

  function setHudSub(text, passed = false) {
    const el = $(".dj-hud-sub");
    el.textContent = text;
    el.classList.toggle("best-passed", passed);
  }

  function updateHud(h) {
    if (screen !== "PLAYING" && screen !== "PAUSED") return;
    $(".dj-hud-score").textContent = fmt(h.score);
    const mult = $(".dj-hud-mult");
    if (h.mult !== 1) {
      mult.classList.remove("hidden");
      const m = Math.round(h.mult * 100) / 100;
      mult.textContent = `×${Number.isInteger(m) ? m : String(m)}`;
    } else {
      mult.classList.add("hidden");
    }
    $(".dj-badge-shield").classList.toggle("on", h.shield);
    $(".dj-badge-rocket").classList.toggle("on", h.rocketing);
    $(".dj-badge-tier").textContent = `LV ${h.tier + 1}`;
    if (h.rocketing) {
      const bar = $(".dj-hud-bar");
      bar.classList.remove("hidden");
      bar.classList.add("rocket");
      bar.firstElementChild.style.width = `${Math.round(h.rocketFrac * 100)}%`;
    } else if (runKind !== "challenge") {
      $(".dj-hud-bar").classList.add("hidden");
    }
  }

  function setHudBar(frac) {
    const bar = $(".dj-hud-bar");
    bar.classList.toggle("hidden", frac === null);
    bar.classList.remove("rocket");
    if (frac !== null) bar.firstElementChild.style.width = `${Math.min(100, Math.max(0, frac * 100))}%`;
  }

  function configureHudButtons() {
    const mp = runKind === "mp";
    // STRICT multiplayer rule: no restart / pause during a match — only Exit Match.
    $(".dj-hud-pause").classList.toggle("hidden", mp);
    $(".dj-hud-restart").classList.toggle("hidden", mp);
    $(".dj-hud-exit").classList.toggle("hidden", !mp);
  }

  /* ---------------- run control ---------------- */

  function clearPending() {
    if (pendingTimer !== null) {
      window.clearTimeout(pendingTimer);
      pendingTimer = null;
    }
  }

  function later(ms, fn) {
    clearPending();
    pendingTimer = window.setTimeout(() => {
      pendingTimer = null;
      fn();
    }, ms);
  }

  function beginRun(config) {
    clearPending();
    applyTheme();
    engine.startRun(config, {
      onScore: handleScore,
      onFall: handleFall,
      onTarget: handleTarget,
      onHud: updateHud,
    });
    $(".dj-hud-score").textContent = "0";
    configureHudButtons();
    show("PLAYING");
    // prime the HUD synchronously so badges are correct on the very first frame
    const av = AVATAR_MAP[config.avatar];
    updateHud({
      score: 0,
      shield: av.shieldStart,
      rocketing: false,
      rocketFrac: 0,
      tier: 0,
      mult: SPEED_MODE_MAP[config.speedMode].score * av.scoreMult,
      climbing: true,
    });
  }

  function handleScore(s) {
    $(".dj-hud-score").textContent = fmt(s);
    if (runKind === "endless") {
      const best = save.scores.bestByAvatar[save.settings.avatar] ?? 0;
      if (s > best && best > 0) setHudSub("★ NEW BEST!", true);
      else setHudSub(`BEST ${fmt(Math.max(best, save.scores.endlessBest))}`);
      setHudBar(null);
    } else if (runKind === "challenge") {
      const target = challenge.targets[challenge.level - 1];
      setHudSub(`LEVEL ${challenge.level}/${challenge.n} · TARGET ${fmt(target)}`);
      setHudBar(target > 0 ? s / target : 1);
    } else if (match) {
      setHudSub(`ROUND ${match.round}/3 · ${match.players[match.turn].name.toUpperCase()}`);
      setHudBar(null);
    }
  }

  function handleFall(finalScore) {
    if (runKind === "endless") {
      const avId = save.settings.avatar;
      const prevAv = save.scores.bestByAvatar[avId] ?? 0;
      const isBest = finalScore > save.scores.endlessBest;
      if (finalScore > prevAv) save.scores.bestByAvatar[avId] = finalScore;
      if (isBest) save.scores.endlessBest = finalScore;
      persist();
      later(650, () => showEndlessGameOver(finalScore, isBest));
    } else if (runKind === "challenge") {
      later(650, () => showChallengeFail(finalScore));
    } else if (match) {
      match.scores[match.round - 1][match.turn] = finalScore;
      const finishedRound = match.round;
      const finishedTurn = match.turn;
      later(700, () => advanceMatch(finishedRound, finishedTurn));
    }
  }

  function handleTarget() {
    audio.fanfare();
    const cleared = challenge.level;
    if (cleared >= challenge.n) {
      save.scores.challengeWins += 1;
      save.scores.challengeBestLevel = Math.max(save.scores.challengeBestLevel, challenge.n);
      persist();
      later(850, () => showChallengeComplete());
    } else {
      save.scores.challengeBestLevel = Math.max(save.scores.challengeBestLevel, cleared);
      persist();
      later(850, () => {
        $(".dj-lc-title").textContent = `🎉 LEVEL ${cleared} COMPLETE!`;
        $(".dj-lc-score").textContent = fmt(challenge.targets[cleared - 1]);
        $(".dj-lc-target").textContent = fmt(challenge.targets[cleared - 1]);
        $(".dj-lc-next").innerHTML =
          `Next: <b>Level ${cleared + 1}</b> — reach <b>${fmt(challenge.targets[cleared])} pts</b> ` +
          `with platform speed <b>×${levelSpeedMult(cleared + 1).toFixed(2)}</b>.`;
        show("LEVEL_CLEAR");
      });
    }
  }

  function showEndlessGameOver(scoreVal, isBest) {
    engine.endRun();
    applyTheme();
    const av = AVATAR_MAP[save.settings.avatar];
    $(".dj-go-title").textContent = "GAME OVER";
    $(".dj-go-newbest").classList.toggle("hidden", !isBest);
    $(".dj-go-label").textContent = "FINAL SCORE";
    $(".dj-go-score").textContent = fmt(scoreVal);
    $(".dj-go-dot").style.background = save.settings.color;
    $(".dj-go-avatar").textContent = `${av.glyph} ${av.name} · ${SPEED_MODE_MAP[save.settings.speedMode].label}`;
    $(".dj-go-k1").textContent = "Endless Best";
    $(".dj-go-v1").textContent = fmt(save.scores.endlessBest);
    $(".dj-go-k2").textContent = "Hopper Best";
    $(".dj-go-v2").textContent = fmt(save.scores.bestByAvatar[save.settings.avatar] ?? 0);
    $(".dj-go-retry").textContent = "↻ PLAY AGAIN";
    show("GAME_OVER");
  }

  function showChallengeFail(scoreVal) {
    engine.endRun();
    applyTheme();
    const target = challenge.targets[challenge.level - 1];
    const av = AVATAR_MAP[save.settings.avatar];
    $(".dj-go-title").textContent = "LEVEL FAILED";
    $(".dj-go-newbest").classList.add("hidden");
    $(".dj-go-label").textContent = `LEVEL ${challenge.level} SCORE`;
    $(".dj-go-score").textContent = fmt(scoreVal);
    $(".dj-go-dot").style.background = save.settings.color;
    $(".dj-go-avatar").textContent = `${av.glyph} ${av.name} · ${SPEED_MODE_MAP[save.settings.speedMode].label}`;
    $(".dj-go-k1").textContent = "Target";
    $(".dj-go-v1").textContent = fmt(target);
    $(".dj-go-k2").textContent = "Short by";
    $(".dj-go-v2").textContent = fmt(Math.max(0, target - scoreVal));
    $(".dj-go-retry").textContent = `↻ RETRY LEVEL ${challenge.level}`;
    show("GAME_OVER");
  }

  function showChallengeComplete() {
    engine.endRun();
    applyTheme();
    const av = AVATAR_MAP[save.settings.avatar];
    $(".dj-cc-summary").innerHTML =
      `You conquered all <b>${challenge.n} levels</b> up to a <b>${fmt(challenge.smax)}</b> point finale with ` +
      `<b>${av.name}</b> (${SPEED_MODE_MAP[save.settings.speedMode].label}).<br/>Challenge victories saved: <b>${save.scores.challengeWins}</b>.`;
    $(".dj-cc-list").innerHTML = challenge.targets
      .map(
        (t, i) =>
          `<li><span class="lv">LV ${i + 1}</span><span>Target reached</span><span class="sp">speed ×${levelSpeedMult(i + 1).toFixed(2)}</span><span class="tg2">${fmt(t)} ✓</span></li>`,
      )
      .join("");
    show("CHALLENGE_COMPLETE");
  }

  /* ---------------- endless ---------------- */

  function startEndless() {
    runKind = "endless";
    const av = AVATAR_MAP[save.settings.avatar];
    setHudPlayer(save.profile.username, save.settings.color, `· ${av.name}`);
    setHudSub(`BEST ${fmt(save.scores.endlessBest)}`);
    setHudBar(null);
    beginRun({
      color: save.settings.color,
      avatar: save.settings.avatar,
      speedMode: save.settings.speedMode,
      target: null,
      best: save.scores.bestByAvatar[save.settings.avatar] ?? 0,
      levelSpeed: 1,
      fx: save.settings.fx,
    });
  }

  /* ---------------- challenge ---------------- */

  const challenge = {
    n: 5,
    targetMode: "manual",
    rouletteValue: null,
    targets: [],
    smax: 0,
    level: 1,
  };

  function currentRequestedTarget() {
    if (challenge.targetMode === "roulette") return challenge.rouletteValue ?? 5000;
    const raw = $(".dj-manual-input").valueAsNumber;
    return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : minTargetFor(challenge.n);
  }

  function refreshRoadmap() {
    const solved = solveTargets(challenge.n, currentRequestedTarget());
    challenge.targets = solved.targets;
    challenge.smax = solved.smax;
    $(".dj-lvl-count").textContent = String(challenge.n);
    $(".dj-manual-hint").textContent =
      `Minimum valid finale for ${challenge.n} level${challenge.n > 1 ? "s" : ""}: ${fmt(minTargetFor(challenge.n))} pts (keeps Level 1 ≥ 100, no duplicates).`;
    const note = $(".dj-road-note");
    if (solved.adjusted) {
      note.classList.remove("hidden");
      note.innerHTML = `⚙️ Target auto-adjusted <b>${fmt(solved.requested)} → ${fmt(solved.smax)}</b> so every level target stays a strict, increasing integer with Level 1 ≥ 100.`;
    } else {
      note.classList.add("hidden");
    }
    $(".dj-road-list").innerHTML = solved.targets
      .map(
        (t, i) =>
          `<li><span class="lv">LV ${i + 1}</span><span>${i === solved.targets.length - 1 ? "Finale target" : "Reach"}</span><span class="sp">speed ×${levelSpeedMult(i + 1).toFixed(2)}</span><span class="tg2">${fmt(t)} pts</span></li>`,
      )
      .join("");
    $$(".dj-target-mode button").forEach((b) => b.classList.toggle("on", b.dataset.tmode === challenge.targetMode));
    $(".dj-manual-pane").classList.toggle("hidden", challenge.targetMode !== "manual");
    $(".dj-roulette-pane").classList.toggle("hidden", challenge.targetMode !== "roulette");
    $(".dj-roulette-val").textContent = challenge.rouletteValue !== null ? fmt(challenge.rouletteValue) : "— spin!";
    const av = AVATAR_MAP[save.settings.avatar];
    $(".dj-chal-dot").style.background = save.settings.color;
    $(".dj-chal-avatar").textContent = `${av.glyph} ${av.name} · ${SPEED_MODE_MAP[save.settings.speedMode].label} (×${SPEED_MODE_MAP[save.settings.speedMode].score} points)`;
    $("#dj-chal-perk").textContent = `${av.perkIcon} ${av.perk}`;
  }

  function startChallengeLevel(level) {
    challenge.level = clampInt(level, 1, challenge.n);
    runKind = "challenge";
    const av = AVATAR_MAP[save.settings.avatar];
    setHudPlayer(save.profile.username, save.settings.color, `· ${av.name}`);
    setHudBar(0);
    beginRun({
      color: save.settings.color,
      avatar: save.settings.avatar,
      speedMode: save.settings.speedMode,
      target: challenge.targets[challenge.level - 1],
      best: 0,
      levelSpeed: levelSpeedMult(challenge.level),
      fx: save.settings.fx,
    });
    handleScore(0);
  }

  /* ---------------- roulette ---------------- */

  let rouletteSpinning = false;
  let tickTimer = null;

  function openRoulette() {
    $(".dj-roulette-result").textContent = "";
    $(".dj-use-roulette").classList.add("hidden");
    $(".dj-spin-btn").disabled = false;
    $(".dj-spin-btn").textContent = "SPIN";
    const col = $(".dj-wheel-col");
    col.style.transition = "none";
    col.style.transform = "translateY(0px)";
    col.innerHTML = ROULETTE_VALUES.map((v, i) => `<div class="dj-wheel-item ${i % 2 ? "dim" : ""}">${fmt(v)}</div>`).join("");
    $('[data-overlay="roulette"]').classList.remove("hidden");
    show("ROULETTE");
  }

  function closeRoulette() {
    if (tickTimer !== null) {
      window.clearInterval(tickTimer);
      tickTimer = null;
    }
    rouletteSpinning = false;
    $('[data-overlay="roulette"]').classList.add("hidden");
    show("CHALLENGE_SETUP");
    refreshRoadmap();
  }

  function spinRoulette() {
    if (rouletteSpinning) return;
    audio.unlock();
    rouletteSpinning = true;
    $(".dj-roulette-result").textContent = "";
    $(".dj-use-roulette").classList.add("hidden");
    $(".dj-spin-btn").disabled = true;

    const itemH = 56;
    const resultIdx = Math.floor(Math.random() * ROULETTE_VALUES.length);
    const seq = [];
    for (let r = 0; r < 4; r++) seq.push(...ROULETTE_VALUES);
    seq.push(...ROULETTE_VALUES.slice(0, resultIdx + 1));
    const col = $(".dj-wheel-col");
    col.innerHTML = seq.map((v, i) => `<div class="dj-wheel-item ${i % 2 ? "dim" : ""}">${fmt(v)}</div>`).join("");
    const finalY = -((seq.length - 1) * itemH);

    col.style.transition = "none";
    col.style.transform = "translateY(0px)";
    void col.offsetWidth;
    // easeOutQuart as a cubic-bezier — fast launch, long smooth deceleration
    col.style.transition = "transform 4.8s cubic-bezier(0.165, 0.84, 0.44, 1)";
    col.style.transform = `translateY(${finalY}px)`;

    let lastIdx = -1;
    tickTimer = window.setInterval(() => {
      const m = /matrix\([^)]*\)/.exec(getComputedStyle(col).transform);
      let ty = 0;
      if (m) {
        const parts = m[0].slice(7, -1).split(",").map((x) => parseFloat(x));
        ty = parts.length === 6 ? parts[5] : 0;
      }
      const idx = Math.round(-ty / itemH);
      if (idx !== lastIdx) {
        lastIdx = idx;
        audio.tick();
      }
    }, 50);

    window.setTimeout(() => {
      if (tickTimer !== null) {
        window.clearInterval(tickTimer);
        tickTimer = null;
      }
      rouletteSpinning = false;
      const drawn = ROULETTE_VALUES[resultIdx];
      challenge.rouletteValue = drawn;
      $(".dj-roulette-result").innerHTML = `🎯 Target drawn: <span style="color:var(--accent)">${fmt(drawn)}</span>`;
      $(".dj-use-roulette").classList.remove("hidden");
      $(".dj-spin-btn").disabled = false;
      $(".dj-spin-btn").textContent = "SPIN AGAIN";
      audio.levelup();
    }, 4950);
  }

  /* ---------------- multiplayer ---------------- */

  let mpCount = 2;
  const mpDraft = AVATARS.map((a, i) => ({
    name: `Player ${i + 1}`,
    color: PLAYER_COLORS[i].hex,
    avatar: a.id,
  }));
  let match = null;

  function renderMpRows() {
    stopPreviews();
    $$(".dj-mp-count button").forEach((b) => b.classList.toggle("on", Number(b.dataset.count) === mpCount));
    $(".dj-mp-mode").textContent = SPEED_MODE_MAP[save.settings.speedMode].label;
    const active = mpDraft.slice(0, mpCount);
    const usedBy = (idx) => new Set(active.filter((_, j) => j !== idx).map((p) => p.color));
    $(".dj-mp-rows").innerHTML = active
      .map((p, i) => {
        const used = usedBy(i);
        const swatches = PLAYER_COLORS.map((c) => {
          const cls = ["dj-sw", c.hex === p.color ? "sel" : "", used.has(c.hex) ? "used" : ""].join(" ");
          return `<button type="button" class="${cls}" data-player="${i}" data-color="${c.hex}" style="background:${c.hex}" title="${c.name}" aria-label="${c.name}"></button>`;
        }).join("");
        const avs = AVATARS.map((a) => {
          const sel = a.id === p.avatar ? "sel" : "";
          return `<button type="button" class="${sel}" data-player="${i}" data-av="${a.id}"><canvas data-avp="${a.id}" data-color="${p.color}"></canvas><div class="g">${a.name}</div></button>`;
        }).join("");
        return `<div class="dj-card">
          <span class="dj-label">Player ${i + 1}</span>
          <input class="dj-input dj-mp-name" data-player="${i}" type="text" maxlength="14" value="${p.name.replace(/"/g, "&quot;")}" placeholder="Player ${i + 1}" />
          <div class="dj-avpick">${avs}</div>
          <div class="dj-swatches" style="margin-top:8px">${swatches}</div>
        </div>`;
      })
      .join("");
    $$(".dj-mp-rows canvas[data-avp]").forEach((c) => {
      previewStops.push(startAvatarPreview(c, c.dataset.avp, c.dataset.color, 34));
    });
    $$(".dj-mp-name").forEach((input) => {
      input.addEventListener("input", () => {
        mpDraft[Number(input.dataset.player)].name = input.value;
      });
    });
    $$(".dj-mp-rows .dj-sw").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.player);
        const color = btn.dataset.color;
        // duplicate colours are forbidden — taken swatches stay inert
        if (active.some((p, j) => j !== idx && p.color === color)) return;
        mpDraft[idx].color = color;
        audio.click();
        renderMpRows();
      });
    });
    $$(".dj-avpick button").forEach((btn) => {
      btn.addEventListener("click", () => {
        mpDraft[Number(btn.dataset.player)].avatar = btn.dataset.av;
        audio.click();
        renderMpRows();
      });
    });
  }

  function startMatch() {
    const players = mpDraft.slice(0, mpCount).map((p, i) => ({
      name: p.name.trim() || `Player ${i + 1}`,
      color: p.color,
      avatar: p.avatar,
    }));
    match = { players, round: 1, turn: 0, scores: Array.from({ length: 3 }, () => Array(players.length).fill(null)) };
    showInterstitial();
  }

  function roundsWon(m, uptoRound) {
    const wins = m.players.map(() => 0);
    for (let r = 0; r < uptoRound; r++) {
      const row = m.scores[r];
      if (row.some((s) => s === null)) continue;
      const best = Math.max(...row.map((s) => s ?? -1));
      row.forEach((s, i) => {
        if (s === best) wins[i] += 1;
      });
    }
    return wins;
  }

  const cumulative = (m, pi) => m.scores.reduce((sum, row) => sum + (row[pi] ?? 0), 0);

  function standingsRows(m, completedRounds) {
    const wins = roundsWon(m, completedRounds);
    return m.players
      .map((p, i) => ({ p, i, total: cumulative(m, i), wins: wins[i] }))
      .sort((a, b) => b.wins - a.wins || b.total - a.total)
      .map(
        (r, rank) =>
          `<div class="dj-row" style="padding:4px 0;border-bottom:1px dashed var(--line)">
            <span>${["🥇", "🥈", "🥉", "4️⃣"][rank] ?? ""}</span><span class="dj-dot" style="background:${r.p.color}"></span>
            <b class="dj-grow">${escapeHtml(r.p.name)}</b>
            <span class="dj-muted">🏆 ${r.wins} · ${fmt(r.total)} pts</span></div>`,
      )
      .join("");
  }

  function showInterstitial() {
    if (!match) return;
    const p = match.players[match.turn];
    const av = AVATAR_MAP[p.avatar];
    $(".dj-tt-round").textContent = `ROUND ${match.round} OF 3 · TURN ${match.turn + 1} OF ${match.players.length}`;
    $(".dj-tt-banner").style.background = `linear-gradient(135deg, ${p.color}, ${p.color}cc)`;
    $(".dj-tt-name").textContent = p.name;
    $(".dj-tt-btn").textContent = `I'M ${p.name.toUpperCase()} — START TURN ▶`;
    const anyPlayed = match.scores.some((row) => row.some((s) => s !== null));
    $(".dj-tt-standings").innerHTML = anyPlayed
      ? `<h3>Standings so far</h3>${standingsRows(match, 3)}`
      : `<h3>Match format</h3><p class="dj-muted" style="margin:0">3 rounds · one climb each per round.<br/>Running as <b>${av.glyph} ${av.name}</b> on <b>${SPEED_MODE_MAP[save.settings.speedMode].label}</b>.<br/>Win rounds, stack points, take the crown.</p>`;
    show("TURN_TRANSITION");
  }

  function beginTurn() {
    if (!match) return;
    const p = match.players[match.turn];
    const av = AVATAR_MAP[p.avatar];
    runKind = "mp";
    setHudPlayer(p.name, p.color, `· ${av.name}`);
    setHudSub(`ROUND ${match.round}/3 · ${p.name.toUpperCase()}`);
    setHudBar(null);
    beginRun({
      color: p.color,
      avatar: p.avatar,
      speedMode: save.settings.speedMode,
      target: null,
      best: 0,
      levelSpeed: 1,
      fx: save.settings.fx,
    });
  }

  function advanceMatch(finishedRound, finishedTurn) {
    if (!match) return;
    engine.endRun();
    applyTheme();
    if (finishedTurn + 1 < match.players.length) {
      match.turn = finishedTurn + 1;
      showInterstitial();
    } else {
      match.turn = 0;
      showRoundSummary(finishedRound);
    }
  }

  function showRoundSummary(round) {
    if (!match) return;
    const row = match.scores[round - 1];
    const best = Math.max(...row.map((s) => s ?? -1));
    const winnerNames = match.players.filter((_, i) => row[i] === best).map((p) => p.name);
    const wins = roundsWon(match, round);
    $(".dj-rs-title").textContent = `ROUND ${round} COMPLETE`;
    $(".dj-rs-banner").style.background = `linear-gradient(135deg, ${match.players[row.indexOf(best)].color}, var(--accent2))`;
    $(".dj-rs-winner").textContent = winnerNames.join(" & ");
    $(".dj-rs-table").innerHTML =
      `<table class="dj-table"><thead><tr><th>Player</th><th>Round</th><th>Total</th><th>🏆 Won</th></tr></thead><tbody>` +
      match.players
        .map(
          (p, i) =>
            `<tr class="${row[i] === best ? "win" : ""}"><td><span class="dj-dot" style="background:${p.color};display:inline-block;vertical-align:-1px"></span> ${escapeHtml(p.name)}${row[i] === best ? " 👑" : ""}</td><td>${fmt(row[i] ?? 0)}</td><td>${fmt(cumulative(match, i))}</td><td>${wins[i]}</td></tr>`,
        )
        .join("") +
      `</tbody></table>`;
    $(".dj-rs-btn").textContent = round < 3 ? `START ROUND ${round + 1} ▶` : "SEE FINAL RESULTS 🏆";
    show("ROUND_SUMMARY");
  }

  function showPodium() {
    if (!match) return;
    const wins = roundsWon(match, 3);
    const ranked = match.players
      .map((p, i) => ({ p, wins: wins[i], total: cumulative(match, i) }))
      .sort((a, b) => b.wins - a.wins || b.total - a.total);
    const champ = ranked[0];
    const tieBroken = ranked.length > 1 && ranked[1].wins === champ.wins;
    $(".dj-pd-banner").style.background = `linear-gradient(135deg, #f5b301, ${champ.p.color})`;
    $(".dj-pd-name").textContent = champ.p.name;
    $(".dj-pd-why").textContent = tieBroken
      ? `${champ.wins} round win${champ.wins === 1 ? "" : "s"} · tie broken by total points (${fmt(champ.total)})`
      : `${champ.wins} round win${champ.wins === 1 ? "" : "s"} · ${fmt(champ.total)} total points`;
    const medals = ["🥇", "🥈", "🥉", "🎖️"];
    $(".dj-pd-list").innerHTML = ranked
      .map(
        (r, i) =>
          `<div class="dj-podium-row ${i === 0 ? "first" : ""}"><span class="dj-medal">${medals[i]}</span><span class="dj-dot" style="background:${r.p.color}"></span><b class="dj-grow">${escapeHtml(r.p.name)} · ${AVATAR_MAP[r.p.avatar].name}</b><span class="dj-muted">🏆 ${r.wins} · ${fmt(r.total)} pts</span></div>`,
      )
      .join("");
    match = null;
    show("PODIUM");
  }

  /* ---------------- confirm modal ---------------- */

  let confirmResolve = null;
  function askConfirm(title, msg, yesLabel) {
    $(".dj-confirm-title").textContent = title;
    $(".dj-confirm-msg").textContent = msg;
    $(".dj-confirm-yes").textContent = yesLabel;
    $('[data-overlay="confirm"]').classList.remove("hidden");
    return new Promise((resolve) => {
      confirmResolve = resolve;
    });
  }
  function settleConfirm(v) {
    $('[data-overlay="confirm"]').classList.add("hidden");
    if (confirmResolve) confirmResolve(v);
    confirmResolve = null;
  }

  async function exitMatch() {
    if (screen === "PLAYING" || screen === "PAUSED") engine.setPaused(true);
    const ok = await askConfirm("Exit match?", "The current match and all its scores will be discarded.", "Exit Match");
    if (!ok) {
      if (screen === "PLAYING") engine.setPaused(false);
      return;
    }
    match = null;
    clearPending();
    engine.endRun();
    applyTheme();
    show("MENU");
  }

  /* ---------------- pause ---------------- */

  function openPause() {
    if (screen !== "PLAYING") return;
    engine.setPaused(true);
    const mp = runKind === "mp";
    $(".dj-pause-restart").classList.toggle("hidden", mp);
    $(".dj-pause-quit").classList.toggle("hidden", mp);
    $(".dj-pause-exitmp").classList.toggle("hidden", !mp);
    show("PAUSED");
  }

  function closePause() {
    engine.setPaused(false);
    show("PLAYING");
  }

  function restartCurrentRun() {
    if (runKind === "endless") startEndless();
    else if (runKind === "challenge") startChallengeLevel(challenge.level);
  }

  function quitToMenu() {
    clearPending();
    engine.endRun();
    applyTheme();
    show("MENU");
  }

  /* ---------------- customize UI ---------------- */

  function renderCustomize() {
    $(".dj-theme-list").innerHTML = THEMES.map((t) => {
      const sel = t.id === save.settings.theme ? "sel" : "";
      return `<button type="button" class="dj-theme ${sel}" data-theme="${t.id}">
        <span class="preview" style="background:linear-gradient(180deg,${t.bgTop},${t.bgBottom});--tp:${t.plat.spring};--tp2:${t.plat.moveH}"></span>
        <span class="nm">${t.name}</span><br/><span class="tg">${t.tagline}</span></button>`;
    }).join("");
    $$(".dj-theme").forEach((btn) => {
      btn.addEventListener("click", () => {
        save.settings.theme = btn.dataset.theme;
        persist();
        applyTheme();
        renderCustomize();
      });
    });
    $(".dj-color-list").innerHTML = PLAYER_COLORS.map((c) => {
      const sel = c.hex === save.settings.color ? "sel" : "";
      return `<button type="button" class="dj-sw ${sel}" data-color="${c.hex}" style="background:${c.hex}" title="${c.name}" aria-label="${c.name}"></button>`;
    }).join("");
    $$(".dj-color-list .dj-sw").forEach((btn) => {
      btn.addEventListener("click", () => {
        save.settings.color = btn.dataset.color;
        persist();
        applyTheme();
        renderCustomize();
      });
    });
    $(".dj-set-sfx").checked = save.settings.sfx;
    $(".dj-set-fx").checked = save.settings.fx;
    $$(".dj-set-control button").forEach((b) => b.classList.toggle("on", b.dataset.control === save.settings.controlMode));
    updateTiltUi();
  }

  function updateTiltUi() {
    const status = $("[data-tilt-status]");
    const btn = $('[data-act="toggle-tilt"]');
    if (save.settings.tilt) {
      status.textContent = "Tilt steering is ON";
      btn.textContent = "Disable";
    } else {
      status.textContent = "Steer by tilting your device";
      btn.textContent = "Enable";
    }
  }

  async function toggleTilt() {
    if (save.settings.tilt) {
      save.settings.tilt = false;
      engine.enableTilt(false);
      persist();
      updateTiltUi();
      return;
    }
    try {
      const DOE = window.DeviceOrientationEvent;
      if (DOE && typeof DOE.requestPermission === "function") {
        const res = await DOE.requestPermission();
        if (res !== "granted") {
          toast("Tilt permission was denied");
          return;
        }
      }
      save.settings.tilt = true;
      engine.enableTilt(true);
      persist();
      updateTiltUi();
      toast("Tilt steering enabled — tilt to steer!");
    } catch {
      toast("Tilt is not available on this device");
    }
  }

  /* ---------------- global wiring ---------------- */

  function onAction(act) {
    switch (act) {
      case "play-endless":
        startEndless();
        break;
      case "goto-challenge":
        refreshRoadmap();
        show("CHALLENGE_SETUP");
        break;
      case "goto-mp":
        renderMpRows();
        show("MP_SETUP");
        break;
      case "goto-customize":
        renderCustomize();
        show("CUSTOMIZE");
        break;
      case "back-menu":
        quitToMenu();
        break;
      case "lvl-minus":
        challenge.n = clampInt(challenge.n - 1, 1, 10);
        refreshRoadmap();
        break;
      case "lvl-plus":
        challenge.n = clampInt(challenge.n + 1, 1, 10);
        refreshRoadmap();
        break;
      case "open-roulette":
        openRoulette();
        break;
      case "spin":
        spinRoulette();
        break;
      case "use-roulette":
        challenge.targetMode = "roulette";
        closeRoulette();
        break;
      case "close-roulette":
        if (!rouletteSpinning) closeRoulette();
        break;
      case "start-challenge":
        challenge.level = 1;
        startChallengeLevel(1);
        break;
      case "next-level":
        startChallengeLevel(challenge.level + 1);
        break;
      case "quit-challenge":
        quitToMenu();
        break;
      case "replay-challenge":
        startChallengeLevel(1);
        break;
      case "retry":
        if (runKind === "challenge") startChallengeLevel(challenge.level);
        else startEndless();
        break;
      case "gameover-menu":
        quitToMenu();
        break;
      case "start-match":
        startMatch();
        break;
      case "begin-turn":
        beginTurn();
        break;
      case "summary-next":
        if (!match) break;
        if (match.round < 3) {
          match.round += 1;
          match.turn = 0;
          showInterstitial();
        } else {
          showPodium();
        }
        break;
      case "exit-match":
        void exitMatch();
        break;
      case "resume":
        closePause();
        break;
      case "pause-restart":
        engine.setPaused(false);
        restartCurrentRun();
        break;
      case "pause-quit":
        engine.setPaused(false);
        quitToMenu();
        break;
      case "toggle-tilt":
        void toggleTilt();
        break;
    }
  }

  root.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-act]");
    audio.unlock();
    if (btn) {
      audio.click();
      onAction(btn.dataset.act);
    }
  });
  root.addEventListener("pointerdown", () => audio.unlock(), { passive: true });

  $(".dj-set-name").addEventListener("input", (e) => {
    const v = e.target.value.trim();
    save.profile.username = v || "Player 1";
    persist();
  });
  $(".dj-set-sfx").addEventListener("change", (e) => {
    save.settings.sfx = e.target.checked;
    audio.setEnabled(save.settings.sfx);
    persist();
  });
  $(".dj-set-fx").addEventListener("change", (e) => {
    save.settings.fx = e.target.checked;
    engine.setFx(save.settings.fx);
    persist();
  });
  $$(".dj-set-control button").forEach((b) => {
    b.addEventListener("click", () => {
      save.settings.controlMode = b.dataset.control === "pointer" ? "pointer" : "keys";
      engine.setControlMode(save.settings.controlMode);
      persist();
      renderCustomize();
      updateTouchVisibility();
    });
  });
  $$(".dj-target-mode button").forEach((b) => {
    b.addEventListener("click", () => {
      challenge.targetMode = b.dataset.tmode === "roulette" ? "roulette" : "manual";
      refreshRoadmap();
    });
  });
  $(".dj-manual-input").addEventListener("input", refreshRoadmap);
  $$(".dj-mp-count button").forEach((b) => {
    b.addEventListener("click", () => {
      mpCount = Number(b.dataset.count) || 2;
      renderMpRows();
    });
  });

  $(".dj-hud-sound").addEventListener("click", () => toggleMute());
  $(".dj-hud-pause").addEventListener("click", () => openPause());
  $(".dj-hud-restart").addEventListener("click", () => {
    if (runKind !== "mp") restartCurrentRun();
  });
  $(".dj-hud-exit").addEventListener("click", () => void exitMatch());
  $(".dj-confirm-yes").addEventListener("click", () => settleConfirm(true));
  $(".dj-confirm-no").addEventListener("click", () => settleConfirm(false));

  const touchState = { left: false, right: false };
  const applyTouch = () => engine.setTouchDir((touchState.right ? 1 : 0) - (touchState.left ? 1 : 0));
  const bindTouch = (sel, key) => {
    const el = $(sel);
    const on = (e) => {
      e.preventDefault();
      touchState[key] = true;
      applyTouch();
    };
    const off = () => {
      touchState[key] = false;
      applyTouch();
    };
    el.addEventListener("pointerdown", on);
    el.addEventListener("pointerup", off);
    el.addEventListener("pointercancel", off);
    el.addEventListener("pointerleave", off);
    el.addEventListener("contextmenu", (e) => e.preventDefault());
  };
  bindTouch(".dj-touch-left", "left");
  bindTouch(".dj-touch-right", "right");

  function toggleMute() {
    save.settings.sfx = !save.settings.sfx;
    audio.setEnabled(save.settings.sfx);
    persist();
    syncMuteUi();
  }
  function syncMuteUi() {
    $(".dj-hud-sound").textContent = save.settings.sfx ? "🔊" : "🔇";
    $(".dj-set-sfx").checked = save.settings.sfx;
  }

  function onKeyDown(e) {
    const target = e.target;
    const typing = !!target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA");
    if (e.code === "KeyM" && !typing && !e.repeat) {
      audio.unlock();
      toggleMute();
      return;
    }
    if (typing) return;
    if (e.code === "Escape") {
      if (screen === "PLAYING") openPause();
      else if (screen === "PAUSED") closePause();
    } else if (e.code === "Enter") {
      const primary = root.querySelector(".dj-screen.active .dj-btn.primary");
      if (primary && screen !== "PLAYING") primary.click();
    }
  }
  window.addEventListener("keydown", onKeyDown);

  document.addEventListener("visibilitychange", () => {
    if (document.hidden && screen === "PLAYING") openPause();
  });

  /* ---------------- boot ---------------- */

  audio.setEnabled(save.settings.sfx);
  engine.setControlMode(save.settings.controlMode);
  engine.setFx(save.settings.fx);
  if (save.settings.tilt) engine.enableTilt(true);
  applyTheme();
  renderCustomize();
  syncMuteUi();
  show("MENU");
}
