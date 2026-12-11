/*
 * Procedural Web Audio sound effects — no audio assets.
 * The AudioContext is created lazily on the first user gesture (unlock()).
 */

function createAudio() {
  let ctx = null;
  let master = null;
  let enabled = true;

  function unlock() {
    if (!ctx) {
      try {
        const Ctor = window.AudioContext || window.webkitAudioContext;
        if (!Ctor) return;
        ctx = new Ctor();
        master = ctx.createGain();
        master.gain.value = 0.55;
        master.connect(ctx.destination);
      } catch {
        ctx = null;
        master = null;
      }
    }
    if (ctx && ctx.state === "suspended") void ctx.resume();
  }

  function tone({ from, to, dur, type = "square", vol = 0.16, delay = 0 }) {
    if (!ctx || !master || !enabled) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(30, from), t0);
    if (to) osc.frequency.exponentialRampToValueAtTime(Math.max(30, to), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
  }

  function noise(dur, vol = 0.22, freq = 1400, delay = 0) {
    if (!ctx || !master || !enabled) return;
    const t0 = ctx.currentTime + delay;
    const len = Math.max(1, Math.ceil(ctx.sampleRate * dur));
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(freq, t0);
    filter.frequency.exponentialRampToValueAtTime(90, t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(master);
    src.start(t0);
  }

  return Object.freeze({
    unlock,
    setEnabled(v) {
      enabled = v;
    },
    isEnabled: () => enabled,
    jump() {
      tone({ from: 280, to: 640, dur: 0.13, type: "square", vol: 0.1 });
    },
    spring() {
      tone({ from: 180, to: 980, dur: 0.26, type: "sine", vol: 0.2 });
      tone({ from: 360, to: 1500, dur: 0.22, type: "triangle", vol: 0.1, delay: 0.02 });
    },
    broken() {
      noise(0.22, 0.25, 1600);
      tone({ from: 220, to: 70, dur: 0.2, type: "sawtooth", vol: 0.08 });
    },
    pop() {
      tone({ from: 700, to: 1050, dur: 0.08, type: "triangle", vol: 0.12 });
    },
    tick() {
      tone({ from: 1250, dur: 0.03, type: "square", vol: 0.07 });
    },
    click() {
      tone({ from: 620, dur: 0.05, type: "square", vol: 0.07 });
    },
    fall() {
      tone({ from: 640, to: 70, dur: 0.65, type: "sawtooth", vol: 0.13 });
      noise(0.4, 0.06, 900, 0.05);
    },
    rocket() {
      tone({ from: 130, to: 900, dur: 0.6, type: "sawtooth", vol: 0.16 });
      tone({ from: 200, to: 1400, dur: 0.55, type: "square", vol: 0.07, delay: 0.04 });
      noise(0.7, 0.16, 2600);
    },
    shieldSave() {
      tone({ from: 300, to: 900, dur: 0.3, type: "triangle", vol: 0.16 });
      tone({ from: 600, to: 1500, dur: 0.35, type: "sine", vol: 0.1, delay: 0.1 });
      noise(0.25, 0.1, 1800);
    },
    speedup() {
      [523, 659, 784, 1046].forEach((n, i) => tone({ from: n, dur: 0.11, type: "square", vol: 0.1, delay: i * 0.055 }));
      tone({ from: 1046, to: 1568, dur: 0.28, type: "triangle", vol: 0.09, delay: 0.24 });
    },
    fanfare() {
      const notes = [523, 659, 784, 1046, 1318];
      notes.forEach((n, i) => tone({ from: n, dur: 0.16, type: "triangle", vol: 0.14, delay: i * 0.09 }));
      tone({ from: 1568, dur: 0.4, type: "triangle", vol: 0.1, delay: notes.length * 0.09 });
    },
    levelup() {
      const notes = [392, 523, 659, 784];
      notes.forEach((n, i) => tone({ from: n, dur: 0.12, type: "square", vol: 0.09, delay: i * 0.07 }));
    },
  });
}

export const audio = createAudio();
