# Incunabula (Avalon Hill, 1984): research notes

A gaming-history study of *Incunabula*, a 1984 strategy game for the IBM PC
by The Avalon Hill Game Company.

## Layout

| Path | Contents |
|---|---|
| `game/` | **Not included — bring your own.** Put your copy of the original game files here (the release studied was repackaged 1996-12-24, so all file dates show that day). Ignored by git. |
| `game.html`, `js/`, `css/` | Faithful JavaScript reimplementation of the whole game. It loads the original data files at runtime: from `game/` if present, otherwise it asks you to drop/pick them (loose, folder, or `.zip`) and remembers them in the browser |
| `docs/` | Research notes (this folder) |
| `tools/` | Scripts used for the analysis (`tools/bascom/`: decompiler and verifier) |
| `reconstruction/` | Reconstructed BASIC source of the seven programs, see [decompiling.md](decompiling.md) |
| `viewer.html`, `src/` | Asset viewer (npm + Vite), see [viewer.md](viewer.md) |

## Findings so far

- [compiler.md](compiler.md): the game was built with the **IBM Personal Computer
  BASIC Compiler 1.00** (1982). Its `BASRUN.EXE` is byte-identical to the
  copy on the original compiler disk. All seven programs recompile to identical
  code with that release (six with `/E`, IMPERIUM without switches).
- [files.md](files.md): list of the game's files, with notes.
- [formats.md](formats.md): every data format decoded: CGA `BSAVE` screens,
  `GET`-array map strips, the hex grid, the scenario file (its cells run
  column by column, checked against the map art), `PLAY` tunes, and the
  program chain / turn loop.
- [viewer.md](viewer.md): the browser asset viewer (`npm run dev`).
- [decompiling.md](decompiling.md): the BASIC source of all seven programs,
  rebuilt from the EXEs. Each file recompiles with the original compiler to
  **exactly the same code** as the shipped program. Variable names and comments
  are lost and use placeholders.

## Open questions

- What are the 10 cities called? (The A–Z names are not linked to them in `MAP2.VAL`.)
- Which sea colour goes with each of the eight in-game palettes?
- How is the `MAP2` base name passed between the chained programs?
- What does the second number in each `MAP2.VAL` cell mean? (It is 0 in every cell.)
