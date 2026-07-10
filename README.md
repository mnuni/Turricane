# TURRICANE

A fan-made, browser-based tribute to **Turrican** (Rainbow Arts, 1990 — Amiga 500 / C64),
built from scratch: original code, procedurally drawn pixel art, and an original
WebAudio chiptune soundtrack. No assets from the original game are used.

## Run it

Open `index.html` in any modern browser — no build step, no server needed.

## Controls

| Key | Action |
| --- | --- |
| Arrow keys / A D | Move |
| Up / W | Aim up |
| Z / Space | Jump |
| X (hold) | Fire (autofire) |
| C (hold) | Plasma beam — rotate with Up/Down |
| V | Morph into the wheel (invulnerable, drops mines with X) |
| B | Power lines (screen-clearing smart bomb) |
| M | Toggle sound |
| P / Enter | Pause |

## Features

- Run-and-gun platforming across a hand-authored sector: rolling terrain, a mesa,
  a cave, spike gauntlets, and a boss arena
- Signature Turrican mechanics: the 360° rotating plasma beam, the morph-wheel
  with mines, and screen-clearing "power lines"
- Three weapons (multi / spread / laser) with three power levels, shield,
  energy, extra lives, and gem collecting
- Shootable item pods, a mid-level checkpoint, and a two-orb guardian boss
- Parallax alien skyline, chiptune music, synthesized sound effects, high-score
  saving

## Tech

Plain HTML5 canvas + vanilla JS at a 384×216 internal resolution (integer-scaled,
nearest-neighbour). Fixed 60 Hz logic step. Audio is synthesized live with the
Web Audio API — a 4-channel tracker-style loop (bass, arpeggio, lead, drums).

Files:

- `index.html` — shell
- `js/audio.js` — music + sound effects
- `js/level.js` — tile map and spawn tables
- `js/game.js` — engine, entities, rendering, UI
