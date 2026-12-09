"""Turn decompiler events into BASIC source text."""
import struct, collections
from decomp import plain, is_c, sval, split_const, lnot, add, C, COMMON_LO, COMMON_HI

SIZE = {'%': 2, '!': 4, '#': 8, '$': 4}
PREC = {'^': 13, '*': 11, '/': 11, '\\': 10, 'MOD': 9, '+': 8, '-': 8,
        '=': 7, '<>': 7, '<': 7, '>': 7, '<=': 7, '>=': 7, 'AND': 5, 'OR': 4, 'XOR': 3}


def mbf_single(b):
    if b[3] == 0:
        return 0.0
    m = ((b[2] | 0x80) << 16) | (b[1] << 8) | b[0]
    v = m / float(1 << 24) * 2.0 ** (b[3] - 128)
    return -v if b[2] & 0x80 else v


def mbf_double(b):
    if b[7] == 0:
        return 0.0
    m = ((b[6] | 0x80) << 48) | int.from_bytes(b[:6], 'little')
    v = m / float(1 << 56) * 2.0 ** (b[7] - 128)
    return -v if b[6] & 0x80 else v


def fmt_float(v, t):
    if v == int(v) and abs(v) < 1e7:
        s = str(int(v))
        return s + ('!' if t == '!' and abs(v) > 32767 else '#' if t == '#' else '')
    for p in range(1, 17 if t == '#' else 8):
        s = '%.*g' % (p, v)
        if t == '!' and abs(float(s) - v) <= abs(v) * 6e-8:
            break
        if t == '#' and float(s) == v:
            break
    if s.startswith('0.'):
        s = s[1:]
    elif s.startswith('-0.'):
        s = '-' + s[2:]
    return s + ('#' if t == '#' else '')


# ----------------------------------------------------------------------------- symbols
class Symbols:
    """Variable names for one address space region (COMMON is shared by all programs)."""

    def __init__(self, names=None):
        self.names = names or {}
        self.scalars = {}       # addr -> type
        self.arrays = {}        # base -> {'t':, 'dims': [..] or None, 'end':}
        self.fn_names = {}

    @staticmethod
    def build(decs, names, lo, hi, var_end=None):
        """Collect evidence from Decompiler objects for addresses in [lo, hi).

        Layout facts used (verified with test programs): BASCOM 1.00 allocates
        variables in order of first appearance in the source, so in a program's
        own area the scalars after the leading DIMs have strictly increasing
        first-reference offsets; constant subscripts are folded into the address.
        """
        sy = Symbols(names)
        votes = collections.defaultdict(collections.Counter)
        bases = collections.defaultdict(collections.Counter)
        mults = collections.defaultdict(set)
        sizes, first = {}, {}
        for d in decs:
            for a, c in d.types.items():
                if lo <= a < hi:
                    votes[a].update(c)
            for a, f in d.first.items():
                if lo <= a < hi and a not in first:
                    first[a] = f
            for c, rest, t in d.indexed:
                if c is not None and lo <= c < hi:
                    bases[c][t] += 1
                    m = find_mults(rest, SIZE[t])
                    if m:
                        mults[c].add(tuple(m))
            for a, sz in getattr(d, 'arr_size', {}).items():
                if lo <= a < hi:
                    sizes[a] = sz
        for a, c in votes.items():
            for k, v in c.items():
                if k.endswith('()'):
                    bases[a][k[0]] += v
        directs = sorted(a for a, c in votes.items() if a not in bases)
        dtype = {a: votes[a].most_common(1)[0][0][0] for a in directs}
        # scalar region: from the top down, first references keep decreasing
        top = var_end or hi
        S = top
        if len(decs) == 1:
            run = [a for a in directs if a < top][::-1]
            last = None
            for n, a in enumerate(run):
                f = first.get(a, 0)
                if last is None or f < last:
                    S, last = a, f
                    continue
                # tolerate one stray address if the run continues below it
                nxt = run[n + 1:n + 3]
                if nxt and all(first.get(x, 0) < last for x in nxt):
                    continue
                break
        sy.scalar_start = S
        # group array bases; fold A(I+1)-style offsets and constant slices of N-D arrays
        groups = []
        for b in sorted(bases):
            t = bases[b].most_common(1)[0][0]
            if groups:
                g = groups[-1]
                slab = SIZE[t]
                for m in g['dims'] or ():
                    slab *= m
                near = b - g['hi'] <= 2 * SIZE[t]
                between = [x for x in directs if g['hi'] < x < b]
                far = b - g['hi'] > 2 * slab
                slice_ = g['dims'] and folds(b - g['base'], SIZE[t], g['dims'], exact=bool(between) or far) \
                    and not any(dtype[x] != t for x in between)
                if g['t'] == t and b not in sizes and (near or slice_) and not (g['base'] < S <= b):
                    g['hi'] = b
                    if mults[b] and not g['dims']:
                        g['dims'] = list(max(mults[b], key=len))
                    continue
            dims = list(max(mults[b], key=len)) if mults[b] else None
            groups.append({'base': b, 'hi': b, 't': t, 'dims': dims})
        for n, g in enumerate(groups):
            b, t = g['base'], g['t']
            nb = groups[n + 1]['base'] if n + 1 < len(groups) else top
            if b < S <= nb:
                nb = S
            inside = [x for x in directs if g['hi'] < x < nb]
            end = nb
            if b >= S or len(decs) > 1:
                # shared/scalar area: a direct address ends the array unless that would leave it tiny
                slab = SIZE[t]
                for m in g['dims'] or ():
                    slab *= m
                if inside and not (g['dims'] and (nb - b) % slab == 0):
                    cut = inside[0]
                    if (cut - b) // SIZE[t] >= 2 or dtype[cut] != t:
                        end = cut
                    else:
                        diff = [x for x in inside if dtype[x] != t]
                        end = diff[0] if diff else nb
            if b in sizes and t == '%':
                end = b + sizes[b]                       # GET passes the array's byte size
            n_el = max(1, (end - b) // SIZE[t])
            dims = None
            if g['dims']:
                dims = [m - 1 for m in g['dims']]
                prod = 1
                for m in g['dims']:
                    prod *= m
                dims.append(max(0, n_el // prod - 1))
                n_el = prod * (dims[-1] + 1)             # any remainder is a separate (unreferenced) array
            sy.arrays[b] = {'t': t, 'n': n_el, 'end': b + n_el * SIZE[t], 'dims': dims}
        for a in directs:
            if sy.array_of(a) is None:
                if len(decs) == 1 and lo < a < S:
                    # a program's own scalars all lie above its arrays (allocated after the DIMs);
                    # a lone direct address between arrays is an array used with constant subscripts
                    t = dtype[a]
                    sy.arrays[a] = {'t': t, 'n': 1, 'end': a + SIZE[t], 'dims': None}
                else:
                    sy.scalars[a] = dtype[a]
        # unreferenced storage between known items becomes placeholder arrays (keeps the layout)
        if len(decs) > 1:
            items = sorted(list(sy.arrays) + list(sy.scalars))
            sy.fill_gaps(lo, max([sy.arrays[a]['end'] if a in sy.arrays else a + SIZE[sy.scalars[a]] for a in items] or [lo]))
        else:
            sy.fill_gaps(lo + 2, S if S < top else max(list(sy.arrays) + [lo + 2]))
        return sy

    def fill_gaps(self, lo, hi):
        pos = lo
        for a in sorted(set(self.arrays) | set(self.scalars)):
            if a < lo or a >= hi:
                continue
            if a > pos:
                self.arrays[pos] = {'t': '%', 'n': (a - pos) // 2, 'end': a, 'dims': None, 'gap': True}
            pos = self.arrays[a]['end'] if a in self.arrays else a + SIZE[self.scalars[a]]

    def layout(self, lo, hi):
        """Address-ordered (addr, kind, info) in [lo, hi)."""
        items = sorted([(b, 'A', i) for b, i in self.arrays.items()] +
                       [(a, 'S', t) for a, t in self.scalars.items()])
        return [x for x in items if lo <= x[0] < hi]

    def array_of(self, a):
        for b, info in self.arrays.items():
            if b <= a < info['end']:
                return b
        return None

    def prefix(self, a):
        return 'C' if COMMON_LO <= a < COMMON_HI else 'V'

    def name(self, a, t):
        key = '%04x' % a
        if key in self.names:
            return self.names[key]
        if not hasattr(self, 'seq'):
            self.number()
        n = self.seq.get(a)
        if n is None:
            return '%s%04X%s' % (self.prefix(a), a, t)
        return '%s%d%s' % (self.prefix(a), n, t)

    def number(self):
        """Short default names: C1, C2... (COMMON) / V1, V2... (program's own), in address order."""
        self.seq = {a: k + 1 for k, a in enumerate(sorted(set(self.arrays) | set(self.scalars)))}

    def dim_text(self, b):
        info = self.arrays[b]
        if info['dims']:
            return '%s(%s)' % (self.name(b, info['t']), ','.join(map(str, info['dims'])))
        return '%s(%d)' % (self.name(b, info['t']), info['n'] - 1)


def folds(off, size, dims, exact=False):
    """Is byte offset off a constant-subscript shift (each lower subscript within +-3) of an N-D array?"""
    if off % size:
        return False
    off //= size
    for d in dims:
        r = off % d
        if not (r <= 3 or r >= d - 3) or (exact and r):
            return False
        off = (off + 3) // d
    return 0 <= off <= 63


def find_mults(rest, size):
    """Dimension multipliers of an N-D subscript: (((K*d2)+J)*d1+I)*size -> [d1, d2]."""
    if rest is None:
        return None
    from render import divide
    idx = divide(rest, size)
    out = []
    while idx is not None:
        m = None
        for s_, t in flat_terms(idx):
            if t[0] == 'b' and t[1] == '*' and is_c(t[3]) and t[3][1] > 1 and s_ > 0:
                m = (t[3][1], t[2])
                break
        if m is None:
            break
        out.append(m[0])
        idx = m[1]
    return out or None


def flat_terms(e, sign=1, out=None):
    out = [] if out is None else out
    if e[0] == 'b' and e[1] == '+':
        flat_terms(e[2], sign, out)
        flat_terms(e[3], sign, out)
    elif e[0] == 'b' and e[1] == '-':
        flat_terms(e[2], sign, out)
        flat_terms(e[3], -sign, out)
    else:
        out.append((sign, e))
    return out


# ----------------------------------------------------------------------------- expressions
class Renderer:
    def __init__(self, dec, common, local, names):
        self.d, self.e = dec, dec.e
        self.common, self.local = common, local
        self.names = names or {}
        self.labels = self.line_labels()

    def sym(self, a):
        return self.common if COMMON_LO <= a < COMMON_HI else self.local

    def line_labels(self):
        """Code offset -> line number used for jumps to it."""
        seen, fwd = set(), set()
        order = [ln for off, ln in self.e.lines]
        mx = 0
        for ln in order:
            if ln < mx:
                pass
            mx = max(mx, ln)
        # a line entered in the table before a smaller-numbered line was forward-referenced
        best = {}
        srt = sorted(order)
        pos = {ln: k for k, ln in enumerate(order)}
        for k, ln in enumerate(order):
            if any(pos[m] > k for m in srt if m < ln):
                fwd.add(ln)
        groups = collections.defaultdict(list)
        for off, ln in self.e.lines:
            groups[off].append(ln)
        self.line_groups = groups
        out = {}
        for off, lns in groups.items():
            lns.sort()
            f = [l for l in lns if l in fwd]
            out[off] = f[0] if f else lns[0]
        return out

    def target(self, off):
        """Line number for a jump to off. Several lines can share an address (empty lines);
        the line table lists labels in creation order (definition or first forward
        reference), so replaying that order tells which one each reference named."""
        if off not in self.labels:
            return '?%04X' % off
        lt = getattr(self, 'lt', None)
        cands = self.line_groups.get(off, ())
        if lt is not None and len(cands) > 1:
            created, order = lt['created'], lt['order']
            nxt = order[lt['idx']] if lt['idx'] < len(order) else None
            if nxt in cands and nxt not in created:
                self.lt_create(nxt)
                return str(nxt)
            if self.labels[off] not in created:
                done = [c for c in cands if c in created]
                if done:
                    return str(done[0])
        if lt is not None and self.labels[off] not in lt['created']:
            self.lt_create(self.labels[off])
        return str(self.labels[off])

    def lt_create(self, ln):
        lt = self.lt
        lt['created'].add(ln)
        while lt['idx'] < len(lt['order']) and lt['order'][lt['idx']] in lt['created']:
            lt['idx'] += 1

    def x(self, e, prec=0):
        s, p = self._x(e)
        return '(%s)' % s if p < prec else s

    def num(self, n):
        v = sval(n)
        if v < 0 and v < -4096 or (n >= 0x8000 and (n & 0xFF) == 0):
            return '&H%X' % n
        return str(v)

    def _x(self, e):
        if e is None:
            return '?', 99
        k = e[0]
        if k == 'c':
            v = sval(e[1])
            return self.num(e[1]), (12 if v < 0 else 99)
        if k == 'raw':
            return e[1], 99
        if k == 'str':
            return self.strlit(e[1]), 99
        if k == 'num':
            return self.numlit(e[1], e[2]), 99
        if k == 'numx':
            t = self.numlit(e[1], e[2])
            return (t + '!' if t.lstrip('-').isdigit() else t), 99
        if k == 'm':
            return self.var(e[1], e[2]), 99
        if k == 'arr':
            a = e[1]
            if is_c(a):
                sy = self.sym(a[1])
                b = sy.array_of(a[1])
                if b is not None:
                    info = sy.arrays[b]
                    idx = (a[1] - b) // SIZE[info['t']]
                    return sy.name(b, info['t']) + ('(%d)' % idx if idx else ''), 99
                return sy.name(a[1], '%'), 99
            return '?ARR', 99
        if k == 'f':
            name, args = e[1], e[2]
            if args is None:
                return name, 99
            if not args:
                return name, 99
            return '%s(%s)' % (name, ','.join(self.x(a) for a in args)), 99
        if k == 'fn':
            fn = self.d.fns.get(e[1], {})
            nm = self.fn_name(e[1])
            if e[2]:
                return '%s(%s)' % (nm, ','.join(self.x(a) for a in e[2])), 99
            return nm, 99
        if k == 'cat':
            return '%s+%s' % (self.x(e[1], 8), self.x(e[2], 9)), 8
        if k == 'u':
            if e[1] == '-':
                return '-' + self.x(e[2], 12), 12
            return 'NOT ' + self.x(e[2], 6), 6
        if k == 'b':
            op, a, b = e[1], e[2], e[3]
            p = PREC[op]
            # a whole-number single constant next to an integer operand needs its '!' (35! vs 35:
            # X%*35 is an integer multiply, X%*35! a floating one)
            if op not in ('AND', 'OR', 'XOR'):
                if a[0] == 'num' and etype(b) == '%':
                    a = ('numx',) + a[1:]
                if b[0] == 'num' and etype(a) == '%':
                    b = ('numx',) + b[1:]
            if op == '+' and is_c(b) and sval(b[1]) < 0:
                op, b = '-', C(-sval(b[1]))
            sep = ' ' if op in ('MOD', 'AND', 'OR', 'XOR') else ''
            # integer P+Q-S with a simple Q is reassociated by the compiler to (P-S)+Q;
            # keep the evaluated order by putting a complex operand on the right, or by
            # parenthesizing the sum
            if op == '-' and a[0] == 'b' and a[1] == '+' and etype(a) == '%':
                simple = lambda t: plain(t) or is_c(t)
                if simple(a[3]):
                    if not simple(a[2]):
                        a = ('b', '+', a[3], a[2])
                    else:
                        return '(%s)-%s' % (self.x(a), self.x(b, p + 1)), p
            return '%s%s%s%s%s' % (self.x(a, p), sep, op, sep, self.x(b, p + 1)), p
        return '?%r' % (e,), 99

    def fn_name(self, addr):
        key = 'fn:%04x' % addr
        if key in self.names:
            return self.names[key]
        fn = self.d.fns.get(addr, {})
        k = sorted(self.d.fns).index(addr) + 1 if addr in self.d.fns else addr
        return 'FN%d%s' % (k, fn.get('type', '%')) if False else 'FNX%d%s' % (k, fn.get('type', '%'))

    def strlit(self, a):
        s = self.e.string_at(a)
        if s is None:
            return '?STR%04X' % a
        out, cur = [], ''
        for ch in s:
            if ch == '"' or ord(ch) < 32 or ord(ch) > 126:
                if cur:
                    out.append('"%s"' % cur)
                cur = ''
                out.append('CHR$(%d)' % ord(ch))
            else:
                cur += ch
        if cur or not out:
            out.append('"%s"' % cur)
        return '+'.join(out)

    def numlit(self, a, t):
        o = self.e.ds_to_img(a)
        if t == '#':
            return fmt_float(mbf_double(self.e.img[o:o + 8]), '#')
        return fmt_float(mbf_single(self.e.img[o:o + 4]), '!')

    def var(self, addr, t):
        c, rest = split_const(addr)
        if c is None:
            return '?VAR(%s)' % self.x(addr)
        sy = self.sym(c)
        if rest is None:
            b = sy.array_of(c)
            if b is None:
                return sy.name(c, t)
            info = sy.arrays[b]
            idx = (c - b) // SIZE[info['t']]
            subs = []
            for d in (info['dims'] or [None])[:-1]:
                subs.append(idx % (d + 1))
                idx //= d + 1
            subs.append(idx)
            return '%s(%s)' % (sy.name(b, info['t']), ','.join(map(str, subs)))
        b = sy.array_of(c)
        if b is None:
            b = c
            info = {'t': t, 'dims': None}
        else:
            info = sy.arrays[b]
        size = SIZE[t]
        off = (c - b)
        sub = self.subscript(rest, size, off, info)
        return '%s(%s)' % (sy.name(b, info['t']), sub)

    def subscript(self, rest, size, off, info):
        """rest = index*size (index possibly 2-D: J*k+I); off = folded constant bytes."""
        idx = divide(rest, size)
        if idx is None:
            return '?(%s)/%d' % (self.x(rest), size)
        if off:
            idx = add(idx, C(off // size))
        if info.get('dims'):
            subs = []
            for d in info['dims'][:-1]:
                i, j = split2d(idx, d + 1)
                if i is None:
                    return '?' + self.x(idx)
                subs.append(i)
                idx = j
            subs.append(idx)
            return ','.join(self.x(v) for v in subs)
        return self.x(idx)


INT_FN = {'LEN', 'ASC', 'INSTR', 'PEEK', 'CINT', 'POINT', 'SCREEN', 'POS', 'CSRLIN', 'ERR', 'EOF', 'LOC', 'CVI'}


def etype(e):
    """Rough BASIC type of an expression: '%', '!', '#' or '$'."""
    k = e[0]
    if k == 'c':
        return '%'
    if k in ('m', 'num'):
        return e[2] if k == 'm' else e[2]
    if k in ('str', 'cat'):
        return '$'
    if k == 'f':
        if e[1].endswith('$'):
            return '$'
        if e[1] in INT_FN:
            return '%'
        if e[1] in ('ABS', 'SGN') and e[2]:
            return etype(e[2][0])
        return '!'
    if k == 'fn':
        return '%'
    if k == 'u':
        return '%' if e[1] == 'NOT ' else etype(e[2])
    if k == 'b':
        if e[1] in ('=', '<>', '<', '>', '<=', '>=', 'AND', 'OR', 'XOR', '\\', 'MOD'):
            return '%'
        ta, tb = etype(e[2]), etype(e[3])
        if e[1] == '/' or e[1] == '^':
            return '#' if '#' in (ta, tb) else '!'
        for t in ('#', '!', '%'):
            if t in (ta, tb):
                return t
    if k == 'raw':
        return '!' if e[1].endswith('!') or '.' in e[1] else '%'
    return '%'


def divide(e, n):
    """e / n for an index expression built by the compiler (shifts / multiplies)."""
    if n == 1:
        return e
    if is_c(e):
        return C(sval(e[1]) // n) if sval(e[1]) % n == 0 else None
    if e[0] == 'b' and e[1] == '*' and is_c(e[3]):
        f = e[3][1]
        if f % n == 0:
            return e[2] if f == n else ('b', '*', e[2], C(f // n))
        if n % f == 0:
            r = divide(e[2], n // f)
            return r
    if e[0] == 'b' and e[1] in '+-':
        a, b = divide(e[2], n), divide(e[3], n)
        if a is not None and b is not None:
            return (add if e[1] == '+' else lambda x, y: ('b', '-', x, y))(a, b)
    return None


def split2d(idx, k):
    """idx = J*k + I + c  ->  (I + c%k..., J)."""
    terms = []

    def flat(e, sign=1):
        if e[0] == 'b' and e[1] == '+':
            flat(e[2], sign)
            flat(e[3], sign)
        elif e[0] == 'b' and e[1] == '-':
            flat(e[2], sign)
            flat(e[3], -sign)
        else:
            terms.append((sign, e))
    flat(idx)
    J, I, c = None, [], 0
    for s, t in terms:
        if t[0] == 'b' and t[1] == '*' and is_c(t[3]) and t[3][1] % k == 0 and J is None and s == 1:
            J = t[2] if t[3][1] == k else ('b', '*', t[2], C(t[3][1] // k))
        elif is_c(t):
            c += s * sval(t[1])
        else:
            I.append((s, t))
    if J is not None and all(s > 0 for s, _ in I):
        I.reverse()                  # J*k computed first, then the lower terms added last-to-first
    if J is None:
        if not I:
            return C(c % k), C(c // k)
        J = C(0)
        if c < 0:
            jc = 0
        else:
            jc = c // k
    else:
        jc = c // k
    ic = c - jc * k
    if jc:
        J = add(J, C(jc))
    ie = C(ic)
    for s, t in I:
        ie = add(ie, t) if s > 0 else ('b', '-', ie, t)
    return ie, J


# ----------------------------------------------------------------------------- statements
class ProgramRenderer(Renderer):
    def data_text(self, off):
        """DATA records: [code offset of the DATA line's NOP][text]\\0 in the data area."""
        img = self.e.img
        key = struct.pack('<H', off)
        start = self.e.data_para * 16
        i = img.find(key, start)
        while i >= 0:
            j = img.find(b'\x00', i + 2)
            t = img[i + 2:j]
            if t and all(32 <= c < 127 for c in t):
                return t.decode('latin1')
            i = img.find(key, i + 1)
        return None

    def render(self):
        d = self.d
        evs = d.stmts
        offs = sorted(set(off for off, _ in self.e.lines))
        groups = collections.defaultdict(list)
        for off, ln in self.e.lines:
            groups[off].append(ln)
        # FOR steps from NEXT events
        self.steps = {}
        for s in evs:
            if s.kind == 'next':
                var, incr, init = s.args
                self.steps[init] = step_of(var, incr)
        # WHILE: a jmp back to the start of a line whose first event is an IF jumping past it
        self.wend, self.whiles = set(), set()
        first_ev = {}
        for s in evs:
            first_ev.setdefault(s.addr, s)
        for s in evs:
            if s.kind == 'goto' and s.args[0] < s.addr:
                f = next((x for x in evs if x.addr >= s.args[0]), None)
                jend = self.d.ins[self.d.at[s.addr]].end
                if f is not None and f.kind == 'if' and f.addr <= s.addr and f.args[1] == jend \
                        and s.args[0] in groups:
                    self.wend.add(s.addr)
                    self.whiles.add(f.addr)
        out = []
        ei = 0
        self.dropped = set()
        self.lt = {'created': set(), 'order': [ln for _, ln in self.e.lines], 'idx': 0}
        for n, off in enumerate(offs):
            end = offs[n + 1] if n + 1 < len(offs) else self.e.code_end
            lns = sorted(groups[off])
            for ln in lns[:-1]:
                out.append((ln, None))
            items = []
            while ei < len(evs) and evs[ei].addr < end:
                items.append(evs[ei])
                ei += 1
            self.line_end = end
            self.line_start = off
            saved, self.lt = self.lt, None
            self.block(items, 0, end)                    # first pass: find FOR temps
            self.lt = saved
            for ln in lns:
                self.lt_create(ln)
            items = [x for x in items if id(x) not in self.dropped]
            stmts = self.block(items, 0, end)[0]
            out.append((lns[-1], stmts))
        return out

    def block(self, items, i, stop):
        out = []
        while i < len(items) and items[i].addr < stop:
            s = items[i]
            k = s.kind
            if k == 'if' and s.addr in self.whiles:
                out.append('WHILE ' + self.x(s.args[0]))
                i += 1
                continue
            if k == 'if':
                c, els, thn = s.args
                goto_form = getattr(s, 'goto_form', False)
                if not goto_form and (els <= self.line_end and els not in self.labels or els == self.line_end):
                    j = i + 1
                    while j < len(items) and items[j].addr < els:
                        j += 1
                    body = items[i + 1:j]
                    else_part = None
                    if els < self.line_end and body and body[-1].kind == 'goto':
                        # THEN part jumps away; the rest of the line is the ELSE part
                        e_end = body[-1].args[0] if els < body[-1].args[0] <= self.line_end else self.line_end
                        if e_end == body[-1].args[0]:
                            body = body[:-1]
                        k2 = j
                        while k2 < len(items) and items[k2].addr < e_end:
                            k2 += 1
                        else_part = self.block(items, j, e_end)[0]
                        j = k2
                    tb = self.block(body, 0, els)[0]
                    txt = 'IF %s THEN %s' % (self.x(c), self.thenpart(tb))
                    if else_part is not None:
                        txt += ' ELSE ' + self.thenpart(else_part)
                    out.append(txt)
                    i = j
                    continue
                # IF NOT c THEN line [ELSE rest-of-line]
                rest = self.block(items, i + 1, stop)[0]
                txt = 'IF %s THEN %s' % (self.x(lnot(c)), self.target(els))
                if rest:
                    txt += ' ELSE ' + self.thenpart(rest)
                out.append(txt)
                return out, len(items)
            if k == 'ifgoto':
                # direct conditional jump (short backward target); the rest of the line is ELSE
                txt = 'IF %s THEN %s' % (self.x(s.args[0]), self.target(s.args[1]))
                rest = self.block(items, i + 1, stop)[0]
                if rest:
                    txt += ' ELSE ' + self.thenpart(rest)
                out.append(txt)
                return out, len(items)
            elif k == 'goto':
                out.append('WEND' if s.addr in self.wend else 'GOTO ' + self.target(s.args[0]))
            elif k == 'deffn':
                j = i + 1
                while j < len(items) and items[j].kind != 'fnbody':
                    j += 1
                fn = self.d.fns[s.args[0]]
                params = fn.get('params') or []
                ps = '(%s)' % ','.join(self.sym(p).name(p, '%') for p in params) if params else ''
                expr = fn.get('expr')
                out.append('DEF %s%s = %s' % (self.fn_name(s.args[0]), ps, self.x(expr) if expr else '?'))
                i = j + 1
                continue
            elif k == 'read':
                vs = [self.x(s.args[0])]
                while i + 1 < len(items) and items[i + 1].kind == 'read':
                    i += 1
                    vs.append(self.x(items[i].args[0]))
                out.append('READ ' + ','.join(vs))
            elif k == 'next':
                vs = [self.x(s.args[0])]
                while i + 1 < len(items) and items[i + 1].kind == 'next':
                    i += 1
                    vs.append(self.x(items[i].args[0]))
                out.append('NEXT ' + ','.join(vs))
            else:
                t = self.stmt(s)
                if t is not None:
                    out.append(t)
            i += 1
        return out, i

    def thenpart(self, stmts):
        if len(stmts) == 1 and stmts[0].startswith('GOTO ') and stmts[0][5:].isdigit():
            return stmts[0][5:]
        return ':'.join(stmts) if stmts else 'REM'

    def stmt(self, s):
        k, a = s.kind, s.args
        X = self.x
        if k == 'let':
            return '%s = %s' % (X(a[0]), X(a[1]))
        if k == 'print':
            return self.print_(a[0], a[1])
        if k == 'stmt':
            name, args = a
            args = list(args)
            while args and args[-1] is None:
                args.pop()
            if name in ('DEF SEG=',):
                return 'DEF SEG=' + X(args[0])
            if name in ('CLOSE #',):
                return 'CLOSE #' + X(args[0])
            if name in ('DATE$ =', 'TIME$ ='):
                return name + ' ' + X(args[0])
            if name == 'POKE':
                return 'POKE %s,%s' % (X(args[0]), X(args[1]))
            if name == 'OUT':
                return 'OUT %s,%s' % (X(args[0]), X(args[1]))
            if not args:
                return name
            return name + ' ' + ','.join('' if v is None else X(v) for v in args)
        if k == 'field':
            return 'FIELD #%s,%s' % (X(a[0]), ','.join('%s AS %s' % (X(w), X(v)) for w, v in a[1]))
        if k == 'gosub':
            return 'GOSUB ' + self.target(a[0])
        if k == 'return':
            return 'RETURN'
        if k == 'on':
            return 'ON %s %s %s' % (X(a[0]), a[1], ','.join(self.target(t) for t in a[2]))
        if k == 'for':
            chk, start, lets = a
            var, flags, jcc, stepv = self.d.for_info.get(s.addr, (None, None, None, None))
            if var is None:
                return "FOR ?"
            lim = None
            if flags and flags[0] in ('cmp', 'rcmp'):
                lim = flags[2] if flags[1] == var else flags[1]
            lim = self.untemp(lim, lets)
            if stepv is not None:
                st = self.x(self.untemp(stepv, lets))
            else:
                st = self.steps.get(s.addr)
            txt = 'FOR %s = %s TO %s' % (X(var), X(start) if start else '?', X(lim) if lim else '?')
            if st is not None and st != '1':
                txt += ' STEP ' + st
            return txt
        if k == 'data':
            t = self.data_text(s.addr)
            return 'DATA' + (t if t is not None else ' ?')
        if k == 'gfx':
            return self.gfx(*a)
        if k == 'open':
            kind, mode, num, name, ln = a
            if kind == 0x21:
                m = {0: 'INPUT', 1: 'OUTPUT', 2: 'RANDOM', 3: 'APPEND'}.get(mode[1] if is_c(mode) else -1, '?')
                if m == 'RANDOM':                         # BASCOM 1.00: random is the mode without FOR
                    txt = 'OPEN %s AS #%s' % (X(name), X(num))
                else:
                    txt = 'OPEN %s FOR %s AS #%s' % (X(name), m, X(num))
                if ln is not None and ln[0] != 'raw' and not is_c(ln, 0):
                    txt += ' LEN=' + X(ln)
                return txt
            txt = 'OPEN %s,#%s,%s' % (X(mode), X(num), X(name))
            if ln is not None and not is_c(ln, 0):
                txt += ',' + X(ln)
            return txt
        if k in ('input', 'lineinput'):
            return self.input_(k, a)
        if k == 'onerror':
            return 'ON ERROR GOTO ' + (self.target(a[0][1]) if is_c(a[0]) else '?')
        if k == 'resume':
            return 'RESUME ' + (self.target(a[0][1]) if is_c(a[0]) else '?')
        if k == 'restore':
            return 'RESTORE ' + (self.target(a[0][1]) if is_c(a[0]) else '?')
        if k == 'eop':
            return None
        if k == 'raw':
            return a[0]
        if k == 'fnbody':
            return None
        return "' ?? %s" % k

    def untemp(self, e, lets):
        """FOR limit/step kept in a compiler temp: use the expression stored into it."""
        if e is None or e[0] != 'm' or not is_c(e[1]):
            return e
        a = e[1][1]
        for sid, st in lets.items():
            tgt = st.args[0]
            if tgt[0] == 'm' and is_c(tgt[1]) and tgt[1][1] == a and sum(self.d.types[a].values()) <= 4:
                self.dropped.add(id(st))
                return st.args[1]
        return e

    def print_(self, items, closed):
        head = items[0]
        X = self.x
        if head == 'PRINT #':
            txt, items = 'PRINT #%s,' % X(items[1]), items[2:]
        elif head == 'WRITE #':
            txt, items = 'WRITE #%s,' % X(items[1]), items[2:]
        elif head == 'PRINT USING':
            txt, items = 'PRINT USING %s;' % X(items[1]), items[2:]
        elif head == 'PRINT # USING':
            txt, items = 'PRINT #%s,USING %s;' % (X(items[1]), X(items[2])), items[3:]
        else:
            txt, items = ('PRINT' if head == 'PRINT?' else head) + ' ', items[1:]
        parts = []
        skip = False
        for n, (v, sep) in enumerate(items):
            if skip and v[0] == 'str' and self.e.string_at(v[1]) == '' and sep == ';':
                skip = False
                parts.append(';')
                continue
            skip = False
            if sep == 'tab':
                parts.append(X(v))
                skip = True
                continue
            if v[0] == 'str' and self.e.string_at(v[1]) == '' and sep == '' and n == len(items) - 1:
                continue                          # bare PRINT / trailing newline
            parts.append(X(v) + sep)
        body = ''.join(parts)
        return (txt + body).rstrip()

    def input_(self, k, a):
        X = self.x
        if k == 'lineinput':
            inp, var = a
            if inp is None:
                return 'LINE INPUT ' + X(var)
            if inp['chan'] is not None:
                return 'LINE INPUT #%s,%s' % (X(inp['chan']), X(var))
            p = inp['prompt']
            pt = X(p) if p and not (p[0] == 'str' and self.e.string_at(p[1]) == '') else ''
            return 'LINE INPUT %s%s' % (pt + ';' if pt else '', X(var))
        inp = a[0]
        vs = ','.join(X(v) for v in inp['vars'])
        if inp['chan'] is not None:
            return 'INPUT #%s,%s' % (X(inp['chan']), vs)
        p = inp['prompt']
        pt = X(p) if p and not (p[0] == 'str' and self.e.string_at(p[1]) == '') else ''
        semi = ';' if inp['mode'] == 1 else ''
        if pt:
            return 'INPUT %s%s%s%s' % (semi, pt, ',' if inp['mode'] == 2 else ';', vs)
        return 'INPUT %s%s' % (semi, vs)

    def gfx(self, name, pts, *rest):
        X = self.x
        P = lambda p: '(%s,%s)' % (X(p[0]), X(p[1]))
        if name == 'GET':
            return 'GET %s-%s,%s' % (P(pts[0]), P(pts[1]), X(rest[0]))
        if name == 'PUT':
            arr, mode = rest
            return 'PUT %s,%s%s' % (P(pts[0]), X(arr), ',' + mode if mode else '')
        if name == 'LINE':
            col, box, stp = rest
            t = 'LINE '
            if len(pts) == 2:
                t += P(pts[0]) + '-' + ('STEP' if stp else '') + P(pts[1])
            else:
                t += '-' + P(pts[0])
            c = '' if col is None or is_c(col, -1) else X(col)
            if box:
                t += ',%s,%s' % (c, box)
            elif c:
                t += ',' + c
            return t
        if name == 'PAINT':
            col, border = rest
            t = 'PAINT %s,%s' % (P(pts[0]), X(col))
            if border is not None and not is_c(border, -1):
                t += ',' + X(border)
            return t
        return "' ?? " + name


def step_of(var, incr):
    if incr is None:
        return '?'
    if incr[0] == 'b' and incr[1] in '+-' and incr[2] == var and is_c(incr[3]):
        v = sval(incr[3][1])
        return str(v if incr[1] == '+' else -v)
    if incr[0] == 'b' and incr[1] == '+' and incr[3] == var:
        return '?'
    return '?'


# ----------------------------------------------------------------------------- programs without a line table
def synthesize_lines(d, step=10):
    """Invent line boundaries for a program compiled without /E (IMPERIUM).

    A line must start at every jump/GOSUB target; an IF that jumps over a few
    statements with no outside jump into them is kept on one line; every other
    statement gets its own line. Returns [(offset, line_number)].
    """
    origins = collections.defaultdict(set)
    ins = d.ins
    for k, i in enumerate(ins):
        if i.target is not None:
            # 'jcc +3 / jmp ELSE' (IF) skips just the jmp: an internal label, not a line start
            if i.mn.startswith('j') and i.mn != 'jmp' and k + 1 < len(ins) and ins[k + 1].mn == 'jmp' \
                    and i.target == ins[k + 1].end:
                continue
            origins[i.target].add(i.addr)
    evs = d.stmts
    for s in evs:
        if s.kind == 'gosub':
            origins[s.args[0]].add(s.addr)
        elif s.kind == 'on':
            for t in s.args[2]:
                origins[t].add(s.addr)
        elif s.kind in ('onerror', 'resume', 'restore') and is_c(s.args[0]):
            origins[s.args[0][1]].add(s.addr)
    fn_ranges = [(f['start'], f['end']) for f in d.fns.values()]

    def outside_target(lo, hi):
        for t, srcs in origins.items():
            if lo < t < hi and any(not (lo <= x < hi) for x in srcs):
                return True
        return False

    starts = {d.e.code_start}
    for t, srcs in origins.items():
        # the FOR loop's limit check is reached from the FOR statement: not a line start
        if t in d.for_check and srcs <= {d.for_check[t][0]} | {s.addr for s in evs if s.kind == 'next'}:
            continue
        if t in getattr(d, 'expr_labels', ()):
            continue
        if not any(a <= t < b for a, b in fn_ranges):
            starts.add(t)
    covered = []                                         # ranges kept on one line
    for n, s in enumerate(evs):
        if s.kind == 'if':
            c, T, thn = s.args
            body = [e for e in evs if s.addr < e.addr < T]
            ends = [T]
            if body and body[-1].kind == 'goto' and body[-1].args[0] > T:
                ends.insert(0, body[-1].args[0])         # IF ... THEN ...:GOTO x ELSE ... (x ends the line)

            def fits(end):
                return T > s.addr and len([e for e in evs if s.addr < e.addr < end]) <= 6 \
                    and not outside_target(s.addr, end) \
                    and not any(s.start <= y and s.start < x < end for y, x in d.recomputed) \
                    and not any(s.addr < t < end and t not in d.for_check for t in origins if t != T)
            end = next((x for x in ends if fits(x)), None)
            if end is not None:
                covered.append((s.start, end))
                starts.add(end)
            else:
                starts.add(T)
        if s.kind == 'for':
            # keep the FOR temps' assignments on the FOR line
            lets = [e for e in s.args[2].values()]
            if lets:
                covered.append((min(e.start for e in lets), s.addr + 1))
    by_addr = {i.addr: k for k, i in enumerate(d.ins)}

    def carried(s):
        """Does the statement read a register it has not set (a common subexpression
        kept from the previous statement)? Register contents never survive a line start."""
        k = by_addr.get(s.start)
        if k is None:
            return False
        written = set()
        last = max(s.addr, getattr(s, 'end', 0) - 1)
        while k < len(d.ins) and d.ins[k].addr <= last:
            i = d.ins[k]
            ops = i.ops
            if i.mn in ('xor', 'sub') and len(ops) == 2 and ops[0].kind == ops[1].kind == 'reg' \
                    and ops[0].reg == ops[1].reg:                # zeroing: a pure write
                written.add(ops[0].reg)
                k += 1
                continue
            reads = [o.reg for o in ops[1:] if o.reg]
            reads += [o.reg for o in ops[:1] if o.kind == 'mem' and o.reg]
            if i.mn == 'xchg':                           # the old values only move
                reads = []
            elif ops and ops[0].kind == 'reg' and i.mn not in ('mov', 'pop') and \
                    not (i.mn == 'xor' and len(ops) == 2 and ops[1].kind == 'reg' and ops[1].reg == ops[0].reg):
                reads.append(ops[0].reg)
            if i.mn in ('imul', 'idiv', 'cwd', 'cdq'):
                reads.append('ax')
            if any(r not in written and r in ('ax', 'bx', 'cx', 'dx', 'si', 'di') for r in reads):
                return True
            if ops and ops[0].kind == 'reg':
                written.add(ops[0].reg)
            if i.mn == 'xchg' and len(ops) == 2 and ops[1].kind == 'reg':
                written.add(ops[1].reg)
            if i.mn in ('imul', 'idiv'):
                written.update(('ax', 'dx'))
            k += 1
        return False

    for s in evs:
        if s.kind in ('fnbody',):
            continue
        if any(a < s.start < b for a, b in covered) or any(a <= s.start < b for a, b in fn_ranges):
            continue
        if s.start not in origins and (carried(s) or getattr(s, 'carried', False)):
            continue
        starts.add(s.start)
    for a, b in covered:
        for x in list(starts):
            if a < x < b and not any(a2 <= x < b2 for a2, b2 in covered if (a2, b2) != (a, b) and x == a2):
                if not origins.get(x):
                    starts.discard(x)
    # a value recomputed although it was in a register: a line started in between
    for y, x in sorted(d.recomputed):
        if not any(y < t <= x for t in starts):
            starts.add(x)
    # a value kept in a register from an earlier statement: everything in between is one line
    for s in evs:
        cf = getattr(s, 'carry_from', None)
        if cf is not None:
            for x in list(starts):
                if cf < x <= s.start and not origins.get(x):
                    starts.discard(x)
    starts = sorted(x for x in starts if x < d.e.code_end)
    return [(off, (k + 1) * step) for k, off in enumerate(starts)]
