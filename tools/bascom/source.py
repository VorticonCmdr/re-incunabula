"""Assemble a complete program text: rendered lines plus COMMON/DIM declarations.

BASCOM allocates variables in order of first appearance in the source text, and a
static DIM allocates its array at the point where the DIM statement appears (it
compiles to no code). The program's own arrays therefore have to be declared at the
right places between the statements to reproduce the original layout: each array
is DIMed just before the first statement mentioning a variable that lies above it.
COMMON arrays are laid out by the COMMON statement, so their DIMs go first.
"""
import re
from decomp import COMMON_LO, COMMON_HI

IDENT = re.compile(r'[A-Za-z][A-Za-z0-9.]*[%!#$]?')


def wrap(kw, items, width=240):
    out, cur = [], []
    for it in items:
        if cur and len(kw) + 1 + len(','.join(cur + [it])) > width:
            out.append(kw + ' ' + ','.join(cur))
            cur = []
        cur.append(it)
    if cur:
        out.append(kw + ' ' + ','.join(cur))
    return out


def common_decls(common):
    dims, com = [], []
    for a, k, info in common.layout(COMMON_LO, COMMON_HI - 8):
        if k == 'A':
            dims.append(common.dim_text(a))
            com.append(common.name(a, info['t']) + '()')
        else:
            com.append(common.name(a, info))
    return wrap('DIM', dims) + wrap('COMMON', com)


def split_stmts(text):
    """Start offsets of the statements of a line (after ':' / THEN / ELSE, outside strings)."""
    starts, q = [0], False
    for i, ch in enumerate(text):
        if ch == '"':
            q = not q
        elif not q:
            if ch == ':':
                starts.append(i + 1)
            elif text.startswith(' THEN ', i) or text.startswith(' ELSE ', i):
                starts.append(i + 6)
    return starts


def idents(text):
    """(position, identifier) outside string literals, DATA and REM."""
    out, i, n = [], 0, len(text)
    while i < n:
        ch = text[i]
        if ch == '"':
            j = text.find('"', i + 1)
            i = n if j < 0 else j + 1
            continue
        m = IDENT.match(text, i)
        if m and (i == 0 or not (text[i - 1].isalnum() or text[i - 1] == '.')):
            w = m.group(0)
            if w in ('DATA', 'REM'):
                break
            out.append((i, w))
            i = m.end()
            continue
        i += 1
    return out


def place_local_dims(local, lines):
    """Insert DIM statements for the program's own arrays (see module docstring)."""
    lo, S = COMMON_HI + 2, local.scalar_start
    addr = {}
    for b, info in local.arrays.items():
        addr[local.name(b, info['t'])] = b
    for a, t in local.scalars.items():
        addr[local.name(a, t)] = a
    pending = [a for a, k, _ in local.layout(lo, S) if k == 'A']
    seen = set()
    texts = [':'.join(st) if st else None for _, st in lines]
    inserts = {}                                   # (line index, pos) -> [dim texts]
    for li, t in enumerate(texts):
        if not t:
            continue
        starts = split_stmts(t)
        for pos, w in idents(t):
            if w not in addr or w in seen:
                continue
            seen.add(w)
            a = addr[w]
            need = [b for b in pending if b <= a]
            if not need:
                continue
            pending = [b for b in pending if b > a]
            at = max(s for s in starts if s <= pos)
            inserts.setdefault((li, at), []).extend(local.dim_text(b) for b in need)
    out = [list(st) if st else st for _, st in lines]
    first = next((n for n, t in enumerate(texts) if t), None)
    lead = inserts.pop((first, 0), [])              # before any code: joins the leading declarations
    for (li, at), dims in sorted(inserts.items(), reverse=True):
        t = texts[li]
        decl = ':'.join(wrap('DIM', dims))
        # a DIM in front of a line goes onto the preceding empty line if there is one
        if at == 0 and li > 0 and not out[li - 1] and len(decl) < 240:
            out[li - 1] = [decl]
            continue
        texts[li] = t[:at] + decl + ':' + t[at:]
        out[li] = [texts[li]]
    return [(ln, st) for (ln, _), st in zip(lines, out)], lead, pending


def program_text(common, local, lines):
    """Final (line number, statements) list with all declarations in place."""
    lines, lead, rest = place_local_dims(local, lines)
    lines = list(lines)
    if rest:                                       # unreferenced arrays above everything else
        k = max(n for n, (_, st) in enumerate(lines) if st)
        lines[k] = (lines[k][0], lines[k][1] + wrap('DIM', [local.dim_text(b) for b in rest]))
    decl = common_decls(common) + wrap('DIM', lead)
    empty = []
    for n, (ln, st) in enumerate(lines):
        if st:
            break
        empty.append(n)
    if len(empty) >= len(decl):
        # leading lines without code (REM/DIM/COMMON in the original too): the line table stays the same
        for k, t in zip(empty[len(empty) - len(decl):], decl):
            lines[k] = (lines[k][0], [t])
        return lines
    if len(decl) >= lines[0][0]:
        raise ValueError('no room for %d declaration lines before line %d' % (len(decl), lines[0][0]))
    return [(n, [t]) for n, t in enumerate(decl, 1)] + lines


def write_bas(path, lines):
    with open(path, 'w', newline='') as f:
        for ln, stmts in lines:
            f.write('%d %s\r\n' % (ln, ':'.join(stmts) if stmts else 'REM'))
        f.write('\x1a')                            # BASCOM reads 128-byte records: needs the CP/M EOF mark
