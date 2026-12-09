# Incunabula (Avalon Hill, 1984): research notes

A gaming-history study of *Incunabula*, a 1984 strategy game for the IBM PC
by The Avalon Hill Game Company.

## Layout

| Path | Contents |
|---|---|
| `game/` | The game files as found (repackaged 1996-12-24, so all file dates show that day) |
| `docs/` | Research notes (this folder) |
| `tools/` | Scripts used for the analysis |

## Findings so far

- [compiler.md](compiler.md): the game was built with the **IBM Personal Computer
  BASIC Compiler 1.00** (1982). Its `BASRUN.EXE` is byte-identical to the
  copy on the original compiler disk.
- [files.md](files.md): list of the game's files, with notes.

## Open questions

- Was each program compiled with that same 1.00 release? To check, compare
  the startup code in the game EXEs with `BASCOM.LIB` / `BASRUN.LIB` from the
  compiler's Disk 2.
- What are the data formats (`.HEX`, `.GBL`, `.VAL`, `.SHP`, `.PIC`, `.BLD`)?
- How do the programs chain into each other?
