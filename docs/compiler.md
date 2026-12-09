# Compiler identification

**Result:** IBM Personal Computer BASIC Compiler **1.00**, written by
Microsoft and dated 1982-05-07. Every game program is runtime-linked and
needs the shared runtime `BASRUN.EXE`.

## Evidence

### 1. Runtime-linked stubs

All seven game programs (`INCINT`, `IMPERIUM`, `IMPEVAL`, `IBATTLE`,
`SCRIBE`, `SCRIBE2`, `TRADES`) share a near-identical MZ header layout, and
each contains:

```
Cannot find A:BASRUN.EXE
BASRUN  EXE
```

Programs built with the IBM BASIC Compiler's runtime option behave this
way: the compiled code sits in a small EXE and the shared runtime is loaded
from the floppy in drive A:.

`INCINT.EXE` also contains `Copyright 1984, The Avalon Hill Game Co`.

### 2. The runtime is IBM's

`BASRUN.EXE` carries `Licensed Material - Program Property of IBM`, the
standard BASIC error-message table, and the `RANDOMIZE` prompt
`Random Number Seed (-32768 to 32767)`.

The runtime's file name sets the version family:

| Product | Runtime |
|---|---|
| IBM BASIC Compiler 1.00 (1982) | `BASRUN.EXE` |
| IBM BASIC Compiler 2.00 (1985) | `BASRUN20.EXE` |
| Microsoft QuickBASIC | `BRUNxx.EXE` |

### 3. Byte-for-byte match with the original disk

Reference: PCjs image of the original 160 KB **Disk 2** of IBM BASIC
Compiler 1.00. It is the file `pcx86/lang/ibm/basic/compiler/1.00/BASCOM100-DISK2.json`
in the GitHub repo [jeffpar/pcjs-miscdisks](https://github.com/jeffpar/pcjs-miscdisks).
The disk holds `BASCOM.LIB`, `BASRUN.EXE`, `BASRUN.LIB` and `IBMCOM.OBJ`.

Method, with `tools/pcjs_extract_basrun.py`:

1. Rebuild the raw 163,840-byte disk image from the PCjs sector data. Its
   MD5 `fb91f3c9437f01ef486bef7d7c2fce05` matches the hash PCjs records.
2. Read the FAT12 file system and extract `BASRUN.EXE`.
3. Compare it with `game/BASRUN.EXE` using `cmp`: no differences.

| | Reference (Disk 2) | Incunabula |
|---|---|---|
| Size | 31,744 | 31,744 |
| Date | 1982-05-07 12:00 | 1996-12-24 (repackaged) |
| MD5 | `a5385b7e49785a20c97e7958a5ad47c8` | same |
| SHA-256 | `4ddd0271236e833df320e513c8467d09cdd8121838c591bbc20a144e05854fcd` | same |

Reproduce:

```sh
curl -sL https://raw.githubusercontent.com/jeffpar/pcjs-miscdisks/master/pcx86/lang/ibm/basic/compiler/1.00/BASCOM100-DISK2.json -o /tmp/d2.json
python3 -I tools/pcjs_extract_basrun.py /tmp/d2.json /tmp/BASRUN_ref.EXE
cmp /tmp/BASRUN_ref.EXE game/BASRUN.EXE && echo IDENTICAL
```

## Caveat

The match proves which runtime shipped with the game. It does not by
itself prove that each game EXE was compiled with the same release. No
other 1.x release is documented, so this is very likely, but a full check
would compare the startup code in the game EXEs with `BASCOM.LIB` and
`BASRUN.LIB` from the same disk.

## Sources

- PCjs: IBM BASIC Compiler 1.00 — https://www.pcjs.org/software/pcx86/lang/ibm/basic/compiler/1.00
- WinWorld: IBM Personal Computer BASIC Compiler — https://winworldpc.com/product/ibm-personal-computer-basic-compiler
- IBM BASIC Compiler manual, March 1982 (bitsavers mirror) — https://kuiper.mirrorservice.org/sites/www.bitsavers.org/pdf/ibm/pc/languages/6172216_BASIC_Compiler_Mar82.pdf
