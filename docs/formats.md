# Data file formats

Every data file is decoded by `src/formats.js` and shown in the viewer
([viewer.md](viewer.md)). The file sizes are all multiples of 128 bytes:
the files were copied through a tool that padded them to whole 128-byte
records. Text files end with a DOS EOF byte (`0x1A`) followed by stale
padding.

## CGA screens: `INCU.PIC`, `MAP2.GBL` (BASIC `BSAVE`)

| Offset | Size | Meaning |
|---|---|---|
| 0 | 1 | `0xFD` (BSAVE signature) |
| 1 | 2 | segment `0xB800` (CGA video memory) |
| 3 | 2 | offset `0x0000` |
| 5 | 2 | length `0x4000` |
| 7 | 16,384 | CGA mode 4 framebuffer (320×200, 2 bits per pixel) |

The framebuffer is interlaced. Even lines start at 0, odd lines at
`0x2000`, and each line is 80 bytes with the leftmost pixel in the top bits.
Pixel (x, y) is at file offset `7 + (y&1)*0x2000 + (y>>1)*80 + x/4`.

- `INCU.PIC`: the title screen.
- `MAP2.GBL`: the global map. The world fills the top 144 lines and is
  exactly half the scale of the tactical map: the hex grid lines up at
  0.5× (checked in the viewer).

## Text screen: `WINNER.BLD` (BASIC `BSAVE`)

Same header with segment `0xB800` and length `0x07D0` (2,000 bytes): a
40×25 text page of character/attribute pairs (SCREEN 0, WIDTH 40). It is
drawn in CP437 box characters, mostly attribute `0x0C` (light red on black),
`0x4C` fill, `0x70` grey courtyard and an `0x03` cyan ▓ panel.
SCRIBE2.EXE loads it (string `winner.bld`).

## Tactical map quadrants: `MAP21.HEX` … `MAP24.HEX` (`GET` arrays)

Each file holds six BASIC `GET` buffers at a stride of **2,176 bytes**.
The arrays are larger than the image, so each buffer is followed by
slack. Each buffer:

| Offset | Size | Meaning |
|---|---|---|
| 0 | 2 | width in **bits** = 320 (160 pixels × 2 bpp) |
| 2 | 2 | height = 48 |
| 4 | 1,920 | 48 rows × 40 bytes, mode 4 pixel packing (not interlaced) |

Buffer *k* sits at `x = (k mod 2) × 160`, `y = (k div 2) × 48`, which makes
a 320×144 quadrant. The files are the NW, NE, SW and SE quadrants (21, 22,
23, 24) of a **640×288** world map. This was verified visually: all edges
join up.

IMPERIUM.EXE also holds a number list, `0,0,0,48,0,96,160,0,160,48,160,96`.
It is the same six strip positions, listed column by column. How the program
matches it to the stored order is not confirmed. The order above is the one
that makes the picture join up.

## Hex grid tile: `HEXGRID1.SHP` (`GET` array as text)

A `GET` buffer written with `PRINT #`, one signed 16-bit integer per line
(964 values: header `320`, `48`, then 960 data words). Reading it back as
little-endian words gives a 160×48 image. That image is the hex outline the
game `PUT`s over each strip: **pointy-top hexes, 32 px wide, with a 24 px
row pitch, odd rows shifted 16 px right** (counting rows from 1, the even
rows are shifted).

Hex centre for 1-based column *c* and row *r*:
`x = 16 + 32(c−1) + 16·((r−1) mod 2)`, `y = 16 + 24(r−1)`.

## Scenario: `MAP2.VAL` (text)

Written with BASIC `PRINT #`, so every number has a leading sign space.

| Lines | Content |
|---|---|
| 1 | scenario name: `ZAUMULOR` |
| 2 | map size `20 12`: columns × rows of hexes |
| 3–28 | 26 names, one per letter A–Z (Akesrin … Zagros) |
| 29–38 | 10 city hexes, as `col row` (1-based) |
| 39–278 | 240 hex cells, `terrain value`, **column by column** (12 per column) |

The terrain codes come from a string in IMPERIUM.EXE,
`"coast","plain","desert","mountain","sea"`: 1 coast, 2 plain, 3 desert,
4 mountain, 5 sea, 0 off-map. The second number is 0 in every cell.

**Checking the cell order.** For each hex, the most common pixel colour
around its centre was compared with the terrain code:

| Order | Codes that match the art |
|---|---|
| row by row (20 per row) | 129 / 240 (no better than chance) |
| **column by column (12 per column)** | **199 / 240** |

With the column order, sea falls on the background colour 43/43 times,
plain on colour 1 76/76 times, desert on colour 3 31/33 times, and mountain
mostly on colour 2. Coast hexes are a mix, as you'd expect.

So the pixel colours mean: 0 = sea (the background, which the player
chooses), 1 = plain, 2 = mountain, 3 = desert. INCINT.EXE's palette menu
heading is "Palette sea plains mountains". Palettes 1–4 use CGA palette 0
(green/red/brown) and palettes 5–8 use CGA palette 1 (cyan/magenta/white).
The sea colours for each palette are not stored as strings.

What the 10 cities are called is still unknown. Nothing in the file links
the 26 names to the cities. INCINT asks that each player's name start with
a different letter ("Another's name starts with …"), so the A–Z list may be
about players or nations rather than cities.

## Music: `PLAY` strings inside the EXEs

Compiled BASIC keeps string constants in the data segment as
`[length:u16][pointer:u16][bytes]`. Every real descriptor gives the same
value for `file offset + 4 − pointer`, the start of the data segment. The
viewer uses that value to drop false matches. Ten constants are `PLAY`
music strings:

| Program | Tune |
|---|---|
| IBATTLE | `L16dP16dL8bp32`, `L16dP16dL8ap32`, `o1t180  l16 efg l8 a.a16 ae`, `t140l16 o2 g o3c4 o2c8.eg8. o3ce4` |
| IMPERIUM | `t180l8 d.   o1b16 o2c d4` |
| SCRIBE2 | `o4 l8dl16deb`, `t200o3 l4 a2 o2aa p8 o3 a8a8g8 fd `, `t200o3  l8aaaa l4gf8d o2abb`, `t200o3  l8p8aagag4f  d2 ` |
| TRADES | `t180l16 mb o2fdea` |

IBATTLE also has `t200 O=>`, a fragment whose octave is set at run time
(`O=` + `VARPTR$`), so it can't be played as it stands. Any sound made with
`SOUND` statements is compiled into code and cannot be extracted as data.

## Program chain

Built from the file names in the string constants (see the Program graph
in the viewer). Each program `RUN`s the next:

| Program | Strings naming files |
|---|---|
| INCINT | `scribe2`, `trades`, `incu.pic`, `MAP2` + `.VAL`, `:save` + `.dat` |
| TRADES | `scribe` |
| SCRIBE | `scribe2`, `.GBL` |
| SCRIBE2 | `IMPEval`, `winner.bld`, `:save` + `.dat`, `.GBL` |
| IMPEVAL | `imperium` |
| IMPERIUM | `ibattle`, `hexgrid1.shp`, `.HEX`, `.GBL` |
| IBATTLE | `impeval`, `trades`, `scribe` |

This gives a turn loop of
**TRADES → SCRIBE → SCRIBE2 → IMPEVAL → IMPERIUM → IBATTLE → (TRADES | SCRIBE | IMPEVAL)**,
which INCINT enters at TRADES (new game) or SCRIBE2 (restored game, by
inference). The base name `MAP2` is only in INCINT, so it must be passed to
the later programs at run time (probably through a file or `COMMON`).

## Other files

- `TRADES.PIF`: a Windows PIF file for `C:\download\incunabula\TRADES.EXE`,
  added by a later owner.
- `Incunabula (1984).ba1`: a DOSBox launcher from the 1996 repackaging.
