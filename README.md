# Sky Hopper

An HTML5 Canvas vertical climber. Pure HTML, CSS and JavaScript — no React, no TypeScript, no UI framework, and no image or sound files (everything is drawn on Canvas and synthesised with the Web Audio API).

## Project layout

```
index.html          Markup for every screen, HUD and overlay
css/style.css       All styling (theme colours are CSS variables set at runtime)
js/
  main.js           Entry point (loaded as an ES module by index.html)
  app.js            Screens, menus, HUD, challenge / multiplayer flows, persistence
  engine.js         Physics, level generation, particles and canvas rendering
  avatars.js        The four hoppers (procedural artwork) and speed modes
  themes.js         Visual themes and player colours
  targets.js        Challenge-level target maths (roadmap solver)
  save.js           Tamper-checked local save (localStorage)
  audio.js          Procedural sound effects (Web Audio)
```

## Running it

Requires Node.js (for the Vite dev server and production build only — the game itself has no dependencies).

```bash
npm install
npm run dev       # open the printed local URL
npm run build     # writes dist/index.html, a single self-contained file
```

The source uses ES modules, so open it through a local server (`npm run dev`) rather than double-clicking `index.html`. The built `dist/index.html` has all CSS and JavaScript inlined and can be opened directly in any modern browser.

## Controls

| Action | Keyboard | Touch / pointer |
| --- | --- | --- |
| Steer | ← → or A / D | On-screen ◀ ▶ buttons, or pointer follow in Settings |
| Pause | Esc | ⏸ button |
| Mute | M | 🔊 button |
| Tilt steering | — | Enable in Settings → Motion Tilt |

## Game modes

- **Endless** — climb as high as you can; your best score per hopper is saved.
- **Challenge Levels** — pick 1–10 levels and a final target (typed or drawn on the roulette); each level is harder than the last.
- **Turn & Over** — local pass-and-play for 2–4 players over three rounds.

Progress is stored in the browser's `localStorage`, sealed with a checksum so hand-edited values are rejected and reset.
