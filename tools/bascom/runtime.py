"""IBM BASIC Compiler 1.00 runtime (BASRUN.EXE) call table.

Derived by compiling test statements with the original compiler (BASCOM /A
listings) - see docs/decompiling.md. Compiled code calls the runtime with
software interrupts:

  INT 3Dh nn   functions returning a value     (nn = inline byte)
  INT 3Eh nn   statements
  INT 3Fh nn   more statements / functions
  INT 80h-EBh  one routine per vector (expression, I/O and flow helpers)

Registers carry the arguments: BX/DX/CX (integers, string descriptor
addresses), SI/DI (addresses of single/double values), FAC = the runtime's
floating-point accumulator, "slot n" = numbered temporaries (inline byte 81h..).
"""

# ---------------------------------------------------------------- INT 3Dh: functions
F3D = {
    0x01: 'FIX', 0x03: 'INT', 0x05: 'CHR$', 0x06: 'INKEY$', 0x07: 'INPUT$', 0x08: 'INSTR3',
    0x09: 'INSTR', 0x0A: 'MID$', 0x0B: 'LEFT$', 0x0C: 'RIGHT$', 0x0D: 'SPACE$', 0x0E: 'STRING$',
    0x0F: 'STRING$s', 0x10: 'STR$', 0x11: 'STR$!', 0x13: 'VAL', 0x14: 'HEX$', 0x16: 'OCT$',
    0x18: 'CVI', 0x19: 'CVS', 0x1A: 'CVD', 0x1B: 'MKI$', 0x1C: 'MKS$', 0x1D: 'MKD$', 0x1E: 'ERL',
    0x1F: 'ERR', 0x20: 'LPOS', 0x21: 'POS', 0x23: 'DATE$', 0x24: 'TIME$', 0x25: 'CSRLIN',
    0x26: 'PEN', 0x27: 'POINT', 0x28: 'SCREEN', 0x29: 'STICK', 0x2A: 'STRIG', 0x2B: 'EOF',
    0x2C: 'LOC', 0x2D: 'LOF', 0x2F: 'RND(x)', 0x30: 'RND', 0x31: 'SIN', 0x32: 'COS', 0x33: 'EXP',
    0x34: 'LOG', 0x35: 'TAN', 0x36: 'SQR', 0x37: 'ATN',
}
# ---------------------------------------------------------------- INT 3Eh: statements
S3E = {
    0x01: 'END', 0x02: 'end of program', 0x03: 'STOP', 0x04: 'WIDTH', 0x06: 'WRITE', 0x07: 'WRITE #',
    0x08: 'RANDOMIZE', 0x09: 'RANDOMIZE n', 0x0B: 'CLEAR ,n', 0x0C: 'CLEAR/RUN', 0x0D: 'RUN file',
    0x0E: 'CHAIN', 0x11: 'ERROR', 0x15: 'DEF SEG', 0x16: 'DEF SEG=', 0x17: 'RESET', 0x18: 'DATE$=',
    0x19: 'TIME$=', 0x1A: 'BLOAD', 0x1B: 'BLOAD ,offset', 0x1C: 'BSAVE', 0x1D: 'FILES spec', 0x1E: 'FILES',
    0x1F: 'OPEN', 0x20: 'OPEN mode,len', 0x21: 'OPEN FOR', 0x22: 'CLOSE #', 0x23: 'CLOSE', 0x24: 'NAME',
    0x25: 'KILL', 0x26: 'GET #', 0x27: 'GET #,rec', 0x29: 'PUT #,rec', 0x2C: 'BEEP', 0x2D: 'CIRCLE',
    0x31: 'CLS', 0x33: 'COLOR fg', 0x34: 'COLOR bg', 0x35: 'COLOR end', 0x37: 'ON TIMER',
    0x38: 'GET (x1,y1)', 0x39: 'GET -(x2,y2)', 0x3A: 'GET ,array', 0x3B: 'STEP', 0x3C: 'KEY ON/OFF',
    0x3D: 'KEY n,s', 0x3E: 'LINE (x1,y1)', 0x3F: 'LINE -(x2,y2)', 0x40: 'LINE ,B', 0x41: 'LINE ,BF',
    0x42: 'LOCATE row', 0x43: 'LOCATE skip', 0x44: 'LOCATE end', 0x47: 'PAINT', 0x4B: 'PLAY',
    0x4C: 'PRESET', 0x4D: 'PSET', 0x4E: 'PUT (x,y)', 0x4F: 'PUT ,array', 0x50: 'SCREEN arg',
    0x52: 'SCREEN end', 0x55: 'SOUND',
}
# ---------------------------------------------------------------- INT 3Fh
S3F = {
    0x02: 'FRE(0)', 0x03: 'FRE(s$)', 0x04: 'ON ERROR GOTO', 0x09: 'RESUME line', 0x0A: 'RSET',
    0x0D: 'READ !', 0x0F: 'READ %', 0x10: 'READ $', 0x13: 'SWAP %', 0x14: 'SWAP $', 0x17: 'VARPTR$',
    0x21: 'CLEAR', 0x23: '[SI]^[DI]', 0x25: 'FAC^[DI]', 0x27: '[SI]^FAC', 0x2B: 'ABS([SI])',
    0x2D: 'ABS(FAC)', 0x2F: 'SGN([SI])', 0x31: 'SGN(FAC)', 0x35: 'SPC', 0x37: 'TAB',
}

# ---------------------------------------------------------------- INT 80h..EBh
# Floating-point operator block: base + 2*form + (1 if double).
#   form 0: FAC = [SI] op [DI]     form 1: FAC = FAC op [DI]
#   form 2: FAC = [SI] op FAC      form 3: FAC = slot op FAC  (inline slot byte)
FP_OPS = {0xAA: '+', 0xB2: '/', 0xBA: '*', 0xC2: '-', 0xCA: 'CMP'}
VEC = {
    0x80: 'concat', 0x81: 'CDBL(BX)', 0x82: 'CSNG(BX)', 0x83: 'GOSUB', 0x85: 'LINE INPUT',
    0x86: 'LSET', 0x87: 'MID$=', 0x88: 'ON GOSUB', 0x89: 'ON GOTO', 0x8B: 'RETURN', 0x8C: 'let$',
    0x8D: 'cmp$', 0x8E: 'PRINT !,', 0x90: 'PRINT %,', 0x92: 'PRINT !;', 0x94: 'PRINT %;',
    0x95: 'PRINT $;', 0x96: 'PRINT !', 0x97: 'PRINT #', 0x98: 'PRINT %', 0x99: 'PRINT $',
    0x9A: 'FOR! init', 0x9C: 'push FAC', 0x9D: 'push FAC#', 0x9E: 'CDBL([SI])', 0x9F: 'CDBL(FAC)',
    0xA0: 'CINT([SI])', 0xA1: 'CINT([SI]#)', 0xA2: 'CINT(FAC)', 0xA3: 'CINT(FAC#)', 0xA4: 'CSNG([SI]#)',
    0xA5: 'CSNG(FAC#)', 0xA6: '[DI]=[SI]', 0xA7: '[DI]=[SI]#', 0xA8: '[DI]=FAC', 0xA9: '[DI]=FAC#',
    0xD2: 'test [SI]', 0xD3: 'test [SI]#', 0xD4: 'test FAC', 0xD5: 'test FAC#',
    0xD6: 'FAC=[SI]*2^n', 0xD7: 'FAC#=[SI]*2^n', 0xD8: 'FAC*=2^n', 0xD9: 'FAC#*=2^n',
    0xDA: 'FAC=-[SI]', 0xDB: 'FAC#=-[SI]', 0xDC: 'FAC=-FAC', 0xDD: 'FAC#=-FAC',
    0xDE: 'FIELD #', 0xDF: 'FIELD AS', 0xE0: 'INPUT prompt', 0xE1: 'INPUT #', 0xE2: 'INPUT types',
    0xE3: 'INPUT var', 0xE4: 'LEN', 0xE5: 'ASC', 0xE6: 'PRINT', 0xE7: 'PRINT USING', 0xE8: 'PRINT #',
    0xEA: 'LPRINT',
}
FORMS = ['[SI] {} [DI]', 'FAC {} [DI]', '[SI] {} FAC', 'slot {} FAC']
for base, op in FP_OPS.items():
    for form in range(4):
        for dbl in range(2):
            VEC[base + 2 * form + dbl] = ('FAC%s = ' % ('#' if dbl else '') + FORMS[form].format(op)) if op != 'CMP' \
                else 'compare ' + FORMS[form].format('?') + ('#' if dbl else '')

# Inline operand bytes after the INT instruction.
SLOT_OPS = {0x9C, 0x9D} | {b + 6 + d for b in FP_OPS for d in (0, 1)}   # form 3 takes a slot
ONE_BYTE = {0x3D, 0x3E, 0x3F, 0xD6, 0xD7, 0xD8, 0xD9, 0xE0} | SLOT_OPS


def inline_len(n, img, o):
    """Number of inline operand bytes after INT n at image offset o."""
    if n in ONE_BYTE:
        return 1
    if n == 0x83:
        return 2
    if n in (0x88, 0x89):
        return 1 + 2 * img[o]
    if n == 0xE2:
        return 1 + img[o]
    return 0


def name(n, img, o):
    if n == 0x3D:
        return 'fn ' + F3D.get(img[o], '?%02X' % img[o])
    if n == 0x3E:
        return S3E.get(img[o], '?%02X' % img[o])
    if n == 0x3F:
        return S3F.get(img[o], '?%02X' % img[o])
    return VEC.get(n, '?')
