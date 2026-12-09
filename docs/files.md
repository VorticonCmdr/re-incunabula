# File list

All files are dated 1996-12-24, the date they were repackaged. The original
dates are lost.

## Programs (IBM BASIC Compiler 1.00, runtime-linked)

| File | Size | SHA-256 | Notes |
|---|---:|---|---|
| `BASRUN.EXE` | 31,744 | `4ddd0271236e833df320e513c8467d09cdd8121838c591bbc20a144e05854fcd` | IBM runtime, unmodified (see [compiler.md](compiler.md)) |
| `INCINT.EXE` | 10,752 | `6478ad377676b34de6bfb94b30bc38dfee5963a721058e3ef817a274989cedd4` | Entry point (run from `AUTOEXEC.BAT`); has the Avalon Hill 1984 copyright |
| `IMPERIUM.EXE` | 18,176 | `57dea8636bd6f3d39fc92d9a4fdbf361ee625020eaaff0c8aefde90999968740` | |
| `IMPEVAL.EXE` | 10,752 | `c9a2c436fdb1ea3c6e2f1c5e2e795efb7d11c4b9a287e909f16ba62accc8357d` | |
| `IBATTLE.EXE` | 7,168 | `f4f7de036dc36c7e109cf8a415af743b91951c04f5d080a0a327f44f30ce9028` | |
| `SCRIBE.EXE` | 18,432 | `5f2910bc7e25f48542835c4ab71c90ce9feade401e5ab3f681705184a4ec666c` | |
| `SCRIBE2.EXE` | 17,664 | `84580cae839bee42bdc117d419874222b1fd430b1c609578742d3058d02cacd5` | Has the prompts "(C)ontinue, (S)ave" and "(C)ontinue or (Q)uit?" |
| `TRADES.EXE` | 15,872 | `c1941e33fbcdd9373d88b282d14c3af79d7c62b97ad29646fb48fc34fbcf0fdb` | |

## Data (see [formats.md](formats.md))

| File | Size | Format |
|---|---:|---|
| `INCU.PIC` | 16,512 | BSAVE CGA screen: title picture |
| `MAP2.GBL` | 16,512 | BSAVE CGA screen: global map |
| `MAP21.HEX` … `MAP24.HEX` | 12,928 each | six 160×48 GET strips: one quadrant of the 640×288 tactical map |
| `HEXGRID1.SHP` | 5,632 | 160×48 GET array as decimal text: hex grid tile |
| `MAP2.VAL` | 2,304 | text: ZAUMULOR scenario (names, cities, 20×12 terrain) |
| `WINNER.BLD` | 2,048 | BSAVE 40×25 text screen |

## Other

- `AUTOEXEC.BAT`: `date`, `time`, `incint`
- `TRADES.PIF`: a Windows PIF file, added later
- `Incunabula (1984).ba1`: a launcher batch file from the 1996 repackaging
  (DOSBox); not part of the original release
