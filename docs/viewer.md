# Asset viewer

An npm + Vite web app that shows and plays every asset of the game.

```sh
npm install
npm run dev      # opens http://localhost:5173/viewer.html
npm run build    # static build in dist/ (game files are bundled)
```

## What it shows

| Group | Assets | Views |
|---|---|---|
| Graphics | title screen, global map, hex grid tile | image (CGA palettes, 4:3, CRT), tiled, source, hex |
| Maps | assembled 640×288 tactical map, 4 quadrants, `MAP2.VAL` | map with authentic hex grid, terrain and city overlays; GET strip outlines; vector hex map; tables; raw |
| Screens | `WINNER.BLD` | 40×25 text page in the real IBM 8×8 font; character dump |
| Music | 10 `PLAY` tunes found in the EXEs | playback as PC-speaker square waves, synced note highlighting, piano roll; "Play all" jukebox |
| Programs | 7 game modules, `BASRUN.EXE`, program graph | string constants (filterable, playable, cross-linked), MZ header, loads / loaded-by, hex |
| Other | `AUTOEXEC.BAT`, launcher, `TRADES.PIF` | text, PIF fields, hex |

Research tools available everywhere:

- **Pixel inspector.** Hover any pixel to see its colour index, its role
  (sea, plain, …), the source file and the exact byte offset. Press `H` to
  jump to that byte in the hex view.
- **Hex view** with colour-coded structure: BSAVE header, interlace banks,
  GET headers and array slack, string constants.
- **Search** (`⌘K`): assets, every string constant in every program, and
  the A–Z names.
- **Palettes:** the game's two families plus BIOS defaults, any of the 16
  sea colours, CGA palette 0/1 at low or high intensity.
- **Export PNG** at 4× (with 4:3 correction if it's on).
- Deep links (`viewer.html#MAP2.VAL/table`) and settings saved in
  localStorage.

Press `?` in the app for the keyboard shortcuts.

## Code

| File | Role |
|---|---|
| `viewer.html` | page shell |
| `src/formats.js` | parsers for every format (see [formats.md](formats.md)) |
| `src/cga.js` | CGA colours, indexed and text-mode rendering |
| `src/play.js` | BASIC `PLAY` interpreter and Web Audio square-wave voice |
| `src/font.js` | IBM 8×8 CP437 font, read from the DOSBox video BIOS (INT 43h → `C000:01F5`) |
| `src/main.js` | app: catalogue, views, inspector, search, keyboard |
| `src/style.css` | UI |
