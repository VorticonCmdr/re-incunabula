# Reconstructing the BASIC source

The seven game programs (`IMPERIUM`, `IBATTLE`, `IMPEVAL`, `INCINT`, `TRADES`,
`SCRIBE`, `SCRIBE2`) were compiled with the IBM BASIC Compiler 1.00 (see
[compiler.md](compiler.md)). The source was not shipped. `reconstruction/`
holds BASIC source rebuilt from the EXEs. **Each file recompiles with the
original compiler to exactly the same machine code as the shipped program.**

| Program | Code bytes | Lines | Result |
|---|---:|---:|---|
| IMPERIUM | 15325 | 778 | identical code (no line table in the original; line numbers invented) |
| SCRIBE | 13403 | 570 | identical code, identical line table |
| SCRIBE2 | 12413 | 514 | identical code, identical line table |
| TRADES | 11096 | 506 | identical code, identical line table |
| IMPEVAL | 7971 | 322 | identical code, identical line table |
| INCINT | 6669 | 271 | identical code, identical line table |
| IBATTLE | 4627 | 232 | identical code, identical line table |

In the constant data, 56 bytes differ across all seven programs. Each one is
the fill byte the compiler puts after a string constant of odd length to keep
the next one on an even address. The compiler never sets that byte, so it holds
whatever was in its memory at the time. It carries no information.

## What is and isn't original

Recovered exactly, because the compiled code fixes them:

- Statements and expressions, with their operator order and every constant.
- Line numbers in the six programs compiled with `/E`, including empty
  (REM/DIM) lines and which of two lines at the same address a `GOTO` named.
- Every array's size and the order in which variables were first mentioned.

Lost, and invented here:

- **Variable names.** The compiler keeps addresses, not names. The `C1`…`C39`
  variables are the shared `COMMON` block. Their numbers are the same in all
  seven programs and follow address order. `V1`, `V2`… are each program's own
  variables, also numbered in address order. `FNX1`… are the `DEF FN` functions.
- **Comments.** `REM` text isn't compiled. An empty line in the original shows up
  as a line number with no code and is written as `REM`.
- **IMPERIUM's line numbers.** It was compiled without `/E`, so it has no line
  table. Lines are numbered 10, 20, 30… The breaks are placed where the code
  shows a line must start (see below).
- Where several spellings compile to the same code, one was picked: `PRINT`
  vs `?`, `AS #1` vs `AS 1`, `GOTO` vs `THEN` with a line number.

Meaningful names can be added without breaking the verification. Use
`bas.py --names names.json` with keys like `{"COMMON": {"0c40": "MAPNAME$"},
"SCRIBE": {"28aa": "PLAYER%", "fn:0030": "FNDIST%"}}` (hex addresses; names need their type suffix).

## Tools (`tools/bascom/`)

Python 3 with `capstone` (`pip install -r tools/bascom/requirements.txt`).

| Script | Purpose |
|---|---|
| `bas.py OUTDIR exe...` | Writes the `.BAS` files. Decompiles all programs together, so the shared COMMON block gets the same names everywhere |
| `verify.py --compiler DIR exe... --all exe...` | Builds the same sources, compiles and links them with the original `BASCOM.COM`, `LINK.EXE` and `BASRUN.LIB` under DOSBox (`$DOSBOX`), and compares the output with the shipped EXE. On a mismatch it prints the line and both disassemblies |
| `listing.py exe` | Annotated disassembly grouped by source line |
| `exe.py` | Parses a BASRUN-style EXE: header, line table, constants, DATA |
| `runtime.py` | Names of the BASRUN entry points |
| `decomp.py` | Symbolic execution of the compiled code into statements and expressions |
| `render.py` | Variable layout, naming, and BASIC text generation |
| `source.py` | Adds the `COMMON`/`DIM` declarations and writes the file |

To reproduce the check you need the three files from the compiler disks and a
DOSBox build. Then run:

```
python tools/bascom/bas.py reconstruction game/{IMPERIUM,IBATTLE,IMPEVAL,INCINT,TRADES,SCRIBE,SCRIBE2}.EXE
DOSBOX=/path/to/dosbox python tools/bascom/verify.py --compiler /path/to/compiler/files \
    game/{IMPERIUM,IBATTLE,IMPEVAL,INCINT,TRADES,SCRIBE,SCRIBE2}.EXE \
    --all game/{IMPERIUM,IBATTLE,IMPEVAL,INCINT,TRADES,SCRIBE,SCRIBE2}.EXE
```

## How the compiled code is read

### Runtime calls

The compiled code is plain 8086 code with runtime calls made as software
interrupts into `BASRUN.EXE`:

- `INT 3Dh nn`: functions. The byte after the instruction selects one
  (`0Bh` = `LEFT$`, `13h` = `VAL`, `30h` = `RND`, …).
- `INT 3Eh nn` and `INT 3Fh nn`: statements and more functions.
- `INT 80h`–`EBh`: one routine per vector.
  - Strings: `80h` concat, `8Ch` assign, `8Dh` compare.
  - Integer → float: `82h`. Float → integer: `A2h`.
  - `9Ch`/`9Dh` save the float accumulator into a numbered slot.
  - Float operations are a block of eight vectors per operator (`AAh` +, `B2h` /,
    `BAh` *, `C2h` −, `CAh` compare). Within a block, single or double precision
    times four operand forms (memory/memory, accumulator/memory,
    memory/accumulator, slot/accumulator).
  - `83h` is GOSUB, `8Bh` RETURN (with `/E`); `88h`/`89h` are ON GOSUB/GOTO,
    followed by a count byte and a target list.

Integer arithmetic is compiled inline (`ADD`, `IMUL`, `IDIV`, …).
Comparisons produce −1/0 truth values via `MOV r,0 / Jcc +1 / DEC r`. `AND`/`OR` of
truth values are plain `AND`/`OR` instructions.

### Program layout

- The header words point to the line table (with `/E`), the COMMON block
  (`0C40h`, `1958h` bytes, the same in all seven programs), the end of the
  variables, and the constants.
- With `/E` the line table lists `(code offset, line number)` in the order the
  compiler first saw each line number. That is either where the line is defined
  or an earlier forward `GOTO`/`GOSUB` to it. Replaying this order shows which
  of several lines at one address a jump named.
- `DATA` lines compile to a `NOP`. Their text is stored verbatim in the data
  area as `[code offset of the NOP][text]\0` records, ending with `FFFFh`.

### Variable allocation

Variables are allocated in the order they first appear in the source text. A
static `DIM` allocates its array where the `DIM` statement appears, and
compiles to no code. To reproduce the layout, `source.py` puts each `DIM` just
before the first statement that mentions a variable above that array in
memory. When that is the program's first line of code, the `DIM` goes into
the leading empty lines with the `COMMON` declaration.

In IMPERIUM, twelve 8-byte slots lie between its double-precision arrays.
They are one-element arrays (`V23#(0)` …), read with constant subscripts.
Constant subscripts are folded into a fixed address, so such an element looks
like a plain variable in the code.

### Operand order

Many commutative expressions compile to different code depending on how they
were written. These rules were measured by compiling test programs:

- Two plain integer variables: the right operand is loaded first (`X%+Y%` →
  `MOV AX,Y% / ADD AX,X%`, the same for `IMUL` and comparisons).
- Two subexpressions in registers: the one computed earlier is the left operand.
- `P+Q-S` with a simple `Q` is rearranged to `(P-S)+Q`. A different order
  needs the complex operand on the right (`V77%+C39%(I,J)-V76%`) or parentheses.
- In a multi-dimensional subscript, the terms of the lower subscripts are added
  last-to-first: `A%(I%+J%,K%)` adds `J%` before `I%`.
- A float operation with two integer operands means one was converted
  explicitly (`CSNG(A%)*B%`). Otherwise `A%*B%` is an integer multiply.
- A whole-number constant next to an integer operand keeps its `!`
  (`X%*35!`), because `X%*35` would compile as an integer multiply.

### IF, FOR, WHILE, DEF FN

- `IF c THEN statements` compiles to `Jcc(c) +3 / JMP else`. `IF x THEN
  line` with a bare truth value compiles to `AND r,r / JE +3 / JMP line`. With
  `NOT` there is an explicit `NOT` instruction.
- `FOR` jumps forward to the limit check, which sits before `NEXT`'s
  increment. A variable `STEP` keeps limit and step in hidden temporaries and
  checks both directions.
- `WHILE` is an `IF` whose else-target is the instruction right after the jump back.
- `DEF FN` bodies are jumped over. Parameters are variables assigned just before the `CALL`.

### Line breaks without a line table (IMPERIUM)

The compiler forgets all register contents at the start of every source line,
even without `/E`. Line breaks can therefore be placed from the code:

- A line starts at every jump or GOSUB target. Exceptions are labels internal
  to one statement: the IF skip, a truth value, a FOR limit check.
- Two statements share a line if the second uses a value the first left in
  a register. Examples: two `READ`s sharing a computed index, `LOCATE r,1`
  followed by `LEFT$(s$,1)`, which reuses the 1.
- A statement that recomputes a value still held in a register starts a new
  line somewhere between the two computations.
- An IF stays on one line with its THEN/ELSE part unless one of these rules
  forces a line start inside it.
