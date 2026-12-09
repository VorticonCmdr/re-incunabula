"""Decompile an IBM BASIC Compiler 1.00 EXE back to BASIC source.

    python decomp.py GAME.EXE [--names names.json] [--asm]

Works by symbolic execution of the compiled 8086 code: registers hold BASIC
expression trees, runtime calls (see runtime.py) become statements, and the
code patterns BASCOM 1.00 emits for IF/ELSE, FOR/NEXT, DEF FN and WHILE are
folded back into those statements. Original line numbers come from the /E
line table. See docs/decompiling.md.
"""
import re, sys, json, struct, argparse, collections
import capstone
from exe import BasExe
import runtime

md = capstone.Cs(capstone.CS_ARCH_X86, capstone.CS_MODE_16)
REGS16 = ('ax', 'bx', 'cx', 'dx', 'si', 'di', 'bp', 'sp')
COMMON_LO, COMMON_HI = 0x0C40, 0x25A0          # same layout in every program: shared variables
FAC_ADDR_MAX = 0x0C40                          # runtime's own DS area ($AC! etc.)

# ----------------------------------------------------------------------------- expressions
# ('c', n)                    integer constant / address
# ('m', addr, t)              memory: variable or array element of type t in '%!#$'
# ('b', op, a, b)             binary operator (BASIC spelling)
# ('u', op, a)                unary: '-' or 'NOT '
# ('f', name, [args])         function call
# ('fn', addr, [args])        DEF FN call
# ('s', addr)                 string/number reference by address (resolved at render time)
# ('raw', text)               already-rendered text


def C(n):
    return ('c', n & 0xFFFF)


def sval(n):
    n &= 0xFFFF
    return n - 0x10000 if n & 0x8000 else n


def is_c(e, v=None):
    return e is not None and e[0] == 'c' and (v is None or sval(e[1]) == v)


def add(a, b):
    if is_c(a) and is_c(b):
        return C(a[1] + b[1])
    if is_c(b, 0):
        return a
    if is_c(a, 0):
        return b
    if is_c(a):
        a, b = b, a
    if is_c(b) and a[0] == 'b' and a[1] == '+' and is_c(a[3]):
        return add(a[2], C(a[3][1] + b[1]))
    if is_c(b) and a[0] == 'b' and a[1] == '-' and is_c(a[3]):
        return add(a[2], C(b[1] - a[3][1]))
    if is_c(b) and sval(b[1]) < 0:
        return ('b', '-', a, C(-sval(b[1])))
    return ('b', '+', a, b)


def sub(a, b):
    if is_c(a) and is_c(b):
        return C(a[1] - b[1])
    if is_c(b):
        return add(a, C(-b[1]))
    return ('b', '-', a, b)


def mul(a, b):
    if is_c(a) and is_c(b):
        return C(a[1] * b[1])
    if is_c(a):
        a, b = b, a
    if is_c(b, 1):
        return a
    if is_c(b) and a[0] == 'b' and a[1] == '*' and is_c(a[3]):
        return mul(a[2], C(a[3][1] * b[1]))
    return ('b', '*', a, b)


def neg(a):
    if is_c(a):
        return C(-a[1])
    if a[0] == 'u' and a[1] == '-':
        return a[2]
    return ('u', '-', a)


CC = {'je': '=', 'jne': '<>', 'jl': '<', 'jge': '>=', 'jle': '<=', 'jg': '>',
      'jb': '<', 'jae': '>=', 'jbe': '<=', 'ja': '>'}
NEGOP = {'=': '<>', '<>': '=', '<': '>=', '>=': '<', '<=': '>', '>': '<='}
SWAPOP = {'=': '=', '<>': '<>', '<': '>', '>': '<', '<=': '>=', '>=': '<='}


def cond_from(flags, jcc):
    """Expression that is true when jcc is taken, given the flags source."""
    op = CC[jcc]
    if flags is None:
        return ('raw', '?flags?')
    if flags[0] == 'test':
        x = flags[1]
        return x if op == '<>' else lnot(x)
    if flags[0] == 'rcmp':
        return ('b', SWAPOP[op], flags[2], flags[1])
    _, a, b = flags
    return ('b', op, a, b)


def lnot(e):
    if e[0] == 'b' and e[1] in NEGOP:
        return ('b', NEGOP[e[1]], e[2], e[3])
    if e[0] == 'u' and e[1] == 'NOT ':
        return e[2]
    return ('u', 'NOT ', e)


# ----------------------------------------------------------------------------- operands
class Op:
    __slots__ = ('kind', 'reg', 'disp', 'base', 'size')

    def __init__(self, kind, reg=None, disp=0, base=None, size=2):
        self.kind, self.reg, self.disp, self.base, self.size = kind, reg, disp, base, size


def parse_op(s):
    s = s.strip()
    size = 2
    if s.startswith('byte ptr'):
        size = 1
    if '[' in s:
        inner = s[s.index('[') + 1:s.index(']')]
        m = re.match(r'^(?:(\w\w)\s*)?(?:([+-])\s*)?(0x[0-9a-f]+|\d+)?$', inner.replace(' ', ''))
        reg, sign, num = None, '+', None
        parts = re.match(r'^([a-z]{2})?([+-])?(0x[0-9a-f]+|\d+)?$', inner.replace(' ', ''))
        reg, sign, num = parts.group(1), parts.group(2) or '+', parts.group(3)
        d = int(num, 0) if num else 0
        if sign == '-':
            d = -d
        return Op('mem', reg=reg, disp=d & 0xFFFF if reg is None else d, size=size)
    if s in REGS16 or s in ('al', 'bl', 'bh', 'ah', 'ds', 'es'):
        return Op('reg', reg=s)
    return Op('imm', disp=int(s, 0) & 0xFFFF)


class Ins:
    __slots__ = ('addr', 'end', 'mn', 'ops', 'text', 'n', 'inl', 'target')

    def __init__(self, addr, end, mn, opstr, n=None, inl=b''):
        self.addr, self.end, self.mn, self.text = addr, end, mn, opstr
        self.ops = [parse_op(x) for x in opstr.split(', ')] if opstr and mn != 'int' else []
        self.n, self.inl = n, inl
        self.target = None
        if mn.startswith('j') or mn == 'call':
            self.target = int(opstr, 16)


def decode(e):
    out, img, o = [], e.img, e.code_start
    while o < e.code_end:
        ins = next(md.disasm(img[o:o + 16], o), None)
        if ins is None:
            out.append(Ins(o, o + 1, 'db', '0x%02x' % img[o]))
            o += 1
            continue
        o2 = o + ins.size
        if ins.mnemonic == 'int':
            n = int(ins.op_str, 16)
            k = runtime.inline_len(n, img, o2)
            out.append(Ins(o, o2 + k, 'int', ins.op_str, n, img[o2:o2 + k]))
            o = o2 + k
        else:
            out.append(Ins(o, o2, ins.mnemonic, ins.op_str))
            o = o2
    return out


# ----------------------------------------------------------------------------- the decompiler
class Stmt:
    """One BASIC-level event at a code offset."""

    def __init__(self, addr, kind, *args):
        self.addr, self.kind, self.args = addr, kind, args
        self.start = addr

    def __repr__(self):
        return '%04x %s %r' % (self.addr, self.kind, self.args)


class Decompiler:
    def __init__(self, exe, names=None):
        self.e = exe
        self.names = names or {}
        self.ins = decode(exe)
        self.at = {i.addr: k for k, i in enumerate(self.ins)}
        self.line_at = {}
        for off, ln in exe.lines:
            self.line_at.setdefault(off, []).append(ln)
        for v in self.line_at.values():
            v.sort()
        self.line_offs = sorted(self.line_at)
        self.targets = collections.Counter()
        self.back_targets = set()
        for i in self.ins:
            if i.target is not None:
                self.targets[i.target] += 1
                if i.target <= i.addr:
                    self.back_targets.add(i.target)
            if i.mn == 'int' and i.n == 0x83:
                self.targets[struct.unpack('<H', i.inl)[0]] += 1
        self.types = collections.defaultdict(collections.Counter)   # addr -> type votes
        self.indexed = []                                          # (const, index, type)
        self.fns = {}                                              # addr -> dict
        self.tmp_writes = collections.Counter()
        self.stmts = []

    # ------------------------------------------------------------------ analysis helpers
    def find_patterns(self):
        """Mark FOR, DEF FN and WHILE code shapes before symbolic execution."""
        self.for_init, self.for_check, self.fn_skip, self.while_end = {}, {}, {}, {}
        ins, at = self.ins, self.at
        # labels inside an expression (truth values, inline ABS/SGN) are not statement boundaries
        self.expr_labels = set()
        for k, i in enumerate(ins[:-3]):
            if i.mn in CC:
                n1 = ins[k + 1]
                if n1.mn in ('dec', 'neg') and i.target == n1.end:
                    self.expr_labels.add(i.target)
                if i.mn == 'je' and ins[k + 1].mn == 'mov' and ins[k + 2].mn == 'jge' and ins[k + 3].mn == 'neg' \
                        and i.target == ins[k + 3].end:
                    self.expr_labels.add(i.target)
                    self.expr_labels.add(ins[k + 2].target)
        for k, i in enumerate(ins):
            if i.mn != 'jmp' or i.target <= i.addr or i.target not in at:
                continue
            j = at[i.target]
            prev = ins[j - 1]
            if prev.mn == 'ret' and self.is_fn_body(k + 1, j - 1):   # DEF FN body: jmp over it
                self.fn_skip[i.addr] = i.target
                continue
            # FOR v = start TO lim: jmp CHECK; BODY: ... ; CHECK: mov [v],ax ; cmp ; jcc BODY
            a, b, c = ins[j], ins[j + 1] if j + 1 < len(ins) else None, ins[j + 2] if j + 2 < len(ins) else None
            if a.mn == 'mov' and a.ops and a.ops[0].kind == 'mem' and a.ops[1].kind == 'reg' and a.ops[1].reg == 'ax':
                b1 = ins[j + 1]
                if b1.mn == 'cmp' and b1.ops[0].kind == 'mem' and b1.ops[1].kind == 'imm' and b1.ops[1].disp == 0 \
                        and ins[j + 2].mn in CC:
                    # variable STEP: test the sign of the step temp, then two limit checks
                    hits, lim = [], None
                    for x in ins[j + 2:j + 20]:
                        if x.mn == 'mov' and x.ops[0].kind == 'reg' and x.ops[0].reg == 'ax' and lim is None:
                            lim = x.ops[1]
                        if x.target == i.end:
                            hits.append(x)
                            if len(hits) == 2:
                                break
                    if len(hits) == 2:
                        last = hits[1]
                        nx = ins[self.at[last.addr] + 1] if last.mn in CC else None
                        self.for_init[i.addr] = (i.target, hits[0])
                        self.for_check[i.target] = (i.addr, hits[0], last, 'var', (b1.ops[0], lim))
                    continue
                seq = ins[j + 1:j + 7]
                for n, x in enumerate(seq):
                    if x.mn in CC:
                        # short form: jcc BODY ; long form: jcc +3 ; jmp BODY
                        if x.target == i.end:
                            jt, last = x, x
                        elif n + 1 < len(seq) and seq[n + 1].mn == 'jmp' and x.target == seq[n + 1].end \
                                and seq[n + 1].target == i.end:
                            jt, last = x, seq[n + 1]
                        else:
                            break
                        self.for_init[i.addr] = (i.target, jt)
                        self.for_check[i.target] = (i.addr, jt, last, 'const', None)
                        break

    STMT_INTS = {0x3E, 0x83, 0x85, 0x86, 0x87, 0x88, 0x89, 0x8B, 0x8C, 0xA6, 0xA7, 0xA8, 0xA9,
                 0xE0, 0xE1, 0xE2, 0xE3, 0xE6, 0xE7, 0xE8, 0xE9, 0xEA}

    def is_fn_body(self, k0, k1):
        """An expression only: no stores, statements or flow out (else it's a GOSUB target)."""
        for x in self.ins[k0:k1]:
            if x.mn == 'int' and (x.n in self.STMT_INTS or (x.n == 0x3F and x.inl[0] not in (0x23, 0x25, 0x27, 0x2B, 0x2D, 0x2F, 0x31, 0x17, 0x2E))):
                return False
            if x.mn == 'mov' and x.ops[0].kind == 'mem' and x.ops[0].reg != 'bp':
                return False
            if x.mn in ('ret', 'call') or (x.mn == 'jmp' and not (x.addr < x.target <= self.ins[k1].addr)):
                return False
        return True

    # ------------------------------------------------------------------ execution
    def run(self):
        self.find_patterns()
        self.for_info = {}
        self.first = {}
        self.st = None
        self.line_start = 0
        self.tick = 0
        self.births, self.birth_addr = {}, {}
        self.addr_tick = {}
        self.recomputed = set()
        self.keep = []
        self.stmt_start = None
        st = State()
        pending = {}                     # label -> list of states from forward branches
        skip_until = None
        ins = self.ins
        k = 0
        self.fn_cur = None
        while k < len(ins):
            i = ins[k]
            a = i.addr
            # ---- merge state at labels
            if a in self.for_check:
                self.next_incr = None if st.dead else st.r.get('ax')
            if a in self.expr_labels and self.targets[a] <= 2 and a not in self.line_at:
                pending.pop(a, None)
            elif a in self.targets or a in self.line_at:
                self.flush_print(st, a)
                incoming = pending.pop(a, [])
                if a in self.back_targets:
                    st = State(tmp=st.tmp) if not st.dead else State(tmp=st.tmp)
                elif st.dead:
                    st = incoming[0].copy() if len(incoming) == 1 else State(tmp=st.tmp)
                    if len(incoming) > 1:
                        st = merge(incoming, st.tmp)
                elif incoming:
                    st = merge([st] + incoming, st.tmp)
                st.dead = False
            if a in self.line_at:
                self.flush_print(st, a)
                self.line_start = a
            if a in self.for_check:
                k = self.do_next(st, k)
                continue
            k += 1
            self.tick += 1
            self.addr_tick[a] = self.tick
            for v in st.r.values():
                self.born(v)
            if self.stmt_start is None or (a in self.targets and a not in self.expr_labels):
                self.stmt_start = a
                self.stmt_tick = self.tick
                self.stmt_regs = {r: v for r, v in st.r.items() if v is not None}
            self.cur = a
            self.st = st
            self.skip_next = False
            plen = (id(st.print), len(st.print)) if st.print is not None else None
            try:
                self.step(st, i, pending)
            except Exception as ex:                  # keep going, mark the spot
                self.emit(a, 'raw', "' ?? %s %s (%s)" % (i.mn, i.text, ex))
            if self.skip_next:
                k += int(self.skip_next)
            # recomputing a value that was already in a register when the statement began:
            # the compiler had forgotten it, so a source line started there
            sr = getattr(self, 'stmt_regs', None)
            if sr and self.stmt_start is not None and i.ops and i.ops[0].kind == 'reg':
                rg = i.ops[0].reg
                old, new = sr.get(rg), st.r.get(rg)
                if old is not None and new is not None and old is not new and old == new \
                        and old[0] not in ('c', 'raw'):
                    # some line starts after the old value was computed, at or before this statement
                    y = self.birth_addr.get(id(old))
                    if y is not None:
                        self.recomputed.add((y, self.stmt_start))
            if st.print is not None and plen != (id(st.print), len(st.print)):
                self.print_end, self.print_end_tick = i.end, self.tick                   # code after this belongs to the next statement
        self.flush_print(st, self.e.code_end)
        self.stmts.sort(key=lambda s: s.addr)

    def reg_swap(self, x, y):
        """Operand order for OP dest,src with both in registers: x = dest value, y = src.
        Plain variables may just be cached in a register (no evaluation-order meaning):
        the sub-expression goes first; two plain ones follow the scalar rule (right
        operand loaded first); two sub-expressions are ordered by when they were computed."""
        px, py = plain(x), plain(y)
        if px or py:
            return px
        return self.born(x) > self.born(y)

    def born(self, v):
        """Instruction counter at which a register value was first seen (operand order)."""
        if v is None:
            return 0
        k = id(v)
        if k not in self.births:
            self.births[k] = self.tick
            self.birth_addr[k] = self.cur
            self.keep.append(v)
        return self.births[k]

    def emit(self, addr, kind, *args):
        st = getattr(self, 'st', None)
        if kind != 'print' and st is not None and st.print is not None and st.print_addr < addr:
            self.flush_print(st, addr)                   # a pending PRINT ...; comes first
        s = Stmt(addr, kind, *args)
        s.start = min(self.stmt_start, addr) if self.stmt_start is not None else addr
        # a value that was already in a register before this statement began: the compiler
        # kept it from the previous statement, so both were on the same source line
        t0 = getattr(self, 'stmt_tick', 0) if self.stmt_start is not None else self.tick
        if kind == 'print':                              # emitted late (when flushed): use its own start
            t0 = self.addr_tick.get(addr, t0)
        self.carry_from = None
        self.last_stmt_tick = t0
        s.carried = self.uses_older(list(args), t0)
        s.carry_from = self.carry_from
        self.stmts.append(s)
        self.stmt_start = None

    def uses_older(self, x, t0, depth=0):
        if depth > 12:
            return False
        if isinstance(x, tuple):
            b = self.births.get(id(x))
            if b is not None and b <= t0:
                ba = self.birth_addr.get(id(x))
                if ba is not None and (self.carry_from is None or ba < self.carry_from):
                    self.carry_from = ba
                return True
            r = False
            for y in x:
                if isinstance(y, (tuple, list)):
                    r = self.uses_older(y, t0, depth + 1) or r
            return r
        if isinstance(x, list):
            r = False
            for y in x:
                r = self.uses_older(y, t0, depth + 1) or r
            return r
        return False

    def flush_print(self, st, addr):
        if st.print is not None:
            self.emit(st.print_addr, 'print', st.print, False)
            st.print = None
            pe = getattr(self, 'print_end', None)
            if pe is not None:
                self.stmts[-1].end = pe
            if pe is not None and pe < addr:
                self.stmt_start = pe
                self.stmt_tick = self.print_end_tick

    # ---- typed references
    def ref(self, addrexpr, t):
        """Variable / array element of type t at the address held in a register."""
        if self.fn_cur is not None:
            c0 = split_const(addrexpr)[0]
            if c0 is not None:
                self.fn_cur['reads'].add(c0)
        if addrexpr[0] == 'c':
            self.types[addrexpr[1]][t] += 1
            self.first.setdefault(addrexpr[1], self.cur)
        else:
            c, rest = split_const(addrexpr)
            self.indexed.append((c, rest, t))
            if c is not None:
                self.types[c][t + '()'] += 1
                self.first.setdefault(c, self.cur)
        return ('m', addrexpr, t)

    def memop(self, st, op, t='%'):
        """Integer memory operand -> expression."""
        if op.reg == 'bp':
            return st.tmp.get(op.disp, ('raw', 'TMP%d' % -op.disp))
        if op.reg is None:
            addr = C(op.disp)
        else:
            addr = add(st.r[op.reg] if st.r.get(op.reg) is not None else ('raw', op.reg.upper()), C(op.disp))
        return self.ref(addr, t)

    def val(self, st, op):
        if op.kind == 'imm':
            return C(op.disp)
        if op.kind == 'reg':
            v = st.r.get(op.reg)
            return v if v is not None else ('raw', '?' + op.reg)
        return self.memop(st, op)

    def store(self, st, i, op, v):
        if op.kind == 'reg':
            st.r[op.reg] = v
            return
        if op.reg == 'bp':
            st.tmp[op.disp] = v
            self.tmp_writes[op.disp] += 1
            return
        tgt = self.memop(st, op)
        self.flush_print(st, i.addr)
        self.emit(i.addr, 'let', tgt, v)

    def step(self, st, i, pending):
        mn, ops, r = i.mn, i.ops, st.r
        if mn == 'mov':
            d, s = ops
            if d.kind == 'reg' and d.reg == 'ds':
                st.peekseg = True
                return
            if d.kind == 'mem' and d.size == 1:           # POKE
                self.emit(i.addr, 'stmt', 'POKE', [r.get('bx'), r.get('ax')])
                return
            if s.kind == 'mem' and s.size == 1:           # PEEK
                r['bx'] = ('f', 'PEEK', [r.get('bx')])
                return
            v = self.val(st, s)
            self.store(st, i, d, v)
        elif mn == 'xchg':
            a, b = ops[0].reg, ops[1].reg
            r[a], r[b] = r.get(b), r.get(a)
        elif mn in ('add', 'sub', 'and', 'or', 'xor', 'imul') and len(ops) == 2:
            d, s = ops
            x, y = self.val(st, d), self.val(st, s)
            # the compiler evaluates the left operand first into one register, the right one
            # into another and combines into the second: reg,reg ops read src OP dest
            # operand order, measured on BASCOM: scalar+scalar loads the RIGHT operand first
            # (X%+Y% -> MOV AX,Y% / ADD AX,X%); with array elements or sub-expressions the
            # left/complex one is loaded first; register,register combines into the right operand
            if mn in ('add', 'and', 'or', 'xor', 'imul'):
                if d.kind == 'reg' and (s.kind == 'reg' and d.reg != s.reg or s.kind == 'mem' and s.reg == 'bp'):
                    if self.reg_swap(x, y):
                        x, y = y, x
                elif swap_order(d, s, x, y):
                    x, y = y, x
            if mn == 'add':
                v = add(x, y)
            elif mn == 'sub':
                v = sub(x, y)
            elif mn == 'xor' and d.kind == 'reg' and s.kind == 'reg' and d.reg == s.reg:
                v = C(0)
            elif mn in ('and', 'or') and d.kind == 'reg' and s.kind == 'reg' and d.reg == s.reg:
                # AND r,r tests a truth value (IF X THEN); OR r,r compares with 0 (IF X>0 THEN)
                st.flags = ('test', x) if mn == 'and' else ('cmp', x, C(0))
                return
            else:
                v = ('b', {'and': 'AND', 'or': 'OR', 'xor': 'XOR', 'imul': '*'}[mn], x, y)
            self.store(st, i, d, v)
            st.flags = ('test', v)
        elif mn == 'imul':                                   # ax = ax * op
            x, y = r.get('ax'), self.val(st, ops[0])
            if plain(x) and plain(y):                       # X%*Y% -> MOV AX,Y% / IMUL X%
                x, y = y, x
            r['ax'] = mul(x, y)
        elif mn == 'cdq':                                    # cwd
            st.cwd = r.get('ax')
        elif mn == 'idiv':
            x, y = st.cwd if st.cwd is not None else r.get('ax'), self.val(st, ops[0])
            r['ax'], r['dx'] = ('b', '\\', x, y), ('b', 'MOD', x, y)
        elif mn in ('inc', 'dec', 'neg', 'not'):
            d = ops[0]
            x = self.val(st, d)
            v = {'inc': lambda: add(x, C(1)), 'dec': lambda: add(x, C(-1)), 'neg': lambda: neg(x),
                 'not': lambda: lnot(x)}[mn]()
            self.store(st, i, d, v)
            st.flags = ('test', v)
        elif mn in ('shl', 'sal'):
            d = ops[0]
            self.store(st, i, d, mul(self.val(st, d), C(2)))
        elif mn == 'cmp':
            a_, b_ = self.val(st, ops[0]), self.val(st, ops[1])
            if ops[0].kind == 'reg' and (ops[1].kind == 'reg' or ops[1].kind == 'mem' and ops[1].reg == 'bp'):
                rev = self.reg_swap(a_, b_)
            else:
                rev = swap_order(ops[0], ops[1], a_, b_)
            if rev:
                st.flags = ('rcmp', a_, b_)          # X%<Y% compiles to MOV AX,Y% / CMP AX,X%
            else:
                st.flags = ('cmp', a_, b_)
        elif mn in CC:
            self.branch(st, i, pending)
        elif mn == 'jmp':
            self.jump(st, i, pending)
        elif mn == 'call':
            self.call(st, i)
        elif mn == 'ret':
            self.fn_return(st, i)
        elif mn == 'int':
            self.rt(st, i, pending)
        elif mn == 'nop':
            self.emit(i.addr, 'data')
        elif mn in ('push', 'pop'):
            pass                                             # PEEK/POKE segment restore
        elif mn == 'out':
            self.emit(i.addr, 'stmt', 'OUT', [r.get('dx'), r.get('ax')])
        elif mn == 'xor' or mn == 'mov':
            pass
        else:
            self.emit(i.addr, 'raw', "' ?? %s %s" % (mn, i.text))

    # ---- control flow
    def branch(self, st, i, pending):
        k = self.at[i.addr]
        nxt = self.ins[k + 1]
        ins = self.ins
        # inline ABS: and r,r ; jge +2 ; neg r
        if nxt.mn == 'neg' and i.target == nxt.end and i.mn in ('jge', 'jns') and st.flags and st.flags[0] == 'test':
            reg = nxt.ops[0].reg
            st.r[reg] = ('f', 'ABS', [st.r.get(reg)])
            self.skip_next = 1
            return
        # inline SGN: and r,r ; je X ; mov r,1 ; jge X ; neg r ; X:
        if i.mn == 'je' and k + 3 < len(ins) and ins[k + 1].mn == 'mov' and ins[k + 2].mn == 'jge' \
                and ins[k + 3].mn == 'neg' and i.target == ins[k + 3].end and st.flags and st.flags[0] == 'test':
            reg = ins[k + 3].ops[0].reg
            st.r[reg] = ('f', 'SGN', [st.r.get(reg)])
            self.skip_next = 3
            return
        # boolean value: mov reg,0 ; jcc +1 ; dec reg   ->  reg = NOT cond
        if nxt.mn == 'dec' and i.target == nxt.end:
            reg = nxt.ops[0].reg
            c = cond_from(st.flags, i.mn)
            st.r[reg] = lnot(c)
            self.skip_next = True
            pending.setdefault(i.target, []).append(st.copy())
            return
        c = cond_from(st.flags, i.mn)
        if nxt.mn == 'jmp' and i.target == nxt.end:          # IF cond THEN ... : jcc +3 ; jmp ELSE
            self.flush_print(st, i.addr)
            self.emit(i.addr, 'if', c, nxt.target, i.target)
            # a truth test is compiled AND r,r / JNE for IF x THEN stmts, but AND r,r / JE +3 /
            # JMP line for IF x THEN line (NOT x has an explicit NOT instruction)
            if st.flags and st.flags[0] == 'test' and i.mn == 'je':
                self.stmts[-1].goto_form = True
        else:
            self.flush_print(st, i.addr)
            self.emit(i.addr, 'ifgoto', c, i.target)
        pending.setdefault(i.target, []).append(st.copy())

    def jump(self, st, i, pending):
        self.flush_print(st, i.addr)
        if i.addr in self.fn_skip:
            self.fn_cur = {'start': i.end, 'end': self.fn_skip[i.addr], 'reads': set()}
            self.fns[i.end] = self.fn_cur
            self.emit(i.addr, 'deffn', i.end)
            st.dead = True
            return
        if i.addr in self.for_init:
            chk, jt = self.for_init[i.addr]
            self.emit(i.addr, 'for', chk, st.r.get('ax'), self.last_lets())
            pending.setdefault(i.target, []).append(st.copy())
            st.dead = True
            return
        prev = self.ins[self.at[i.addr] - 1]
        if prev.mn in CC and prev.target == i.end:
            pass                                             # part of an IF, already emitted
        else:
            self.emit(i.addr, 'goto', i.target)
        pending.setdefault(i.target, []).append(st.copy())
        st.dead = True

    def last_lets(self):
        out = {}
        for s in reversed(self.stmts):
            if s.kind != 'let' or s.addr < self.line_start:
                break
            out[id(s)] = s
        return out

    def do_next(self, st, k):
        """At the FOR check: mov [v],ax ; [mov ax,lim] ; cmp ; jcc BODY  (or jcc +3 ; jmp BODY)."""
        i = self.ins[k]
        init_addr, jt, last, kind, extra = self.for_check[i.addr]
        var = self.memop(st, i.ops[0])
        self.emit(i.addr, 'next', var, self.next_incr, init_addr)
        if kind == 'var':
            stepop, limop = extra
            sub_st = State(tmp=st.tmp)
            self.for_info[init_addr] = (var, ('cmp', var, self.memop(sub_st, limop)), 'var',
                                        self.memop(sub_st, stepop))
        else:
            seq = self.ins[self.at[i.addr] + 1:self.at[jt.addr]]
            sub_st = State(tmp=st.tmp)
            sub_st.r['ax'] = var
            for x in seq:
                self.step(sub_st, x, {})
            self.for_info[init_addr] = (var, sub_st.flags, jt.mn if last is jt else 'not ' + jt.mn, None)
        st.dead = False
        st.r = {}
        if last.mn in CC and last.target == self.ins[self.at[last.addr] + 1].end:
            return self.at[last.addr] + 2
        return self.at[last.addr] + 1

    def call(self, st, i):
        fn = self.fns.get(i.target)
        if fn is None:                                       # GOSUB without /E
            self.flush_print(st, i.addr)
            self.emit(i.addr, 'gosub', i.target)
            st.r, st.fac = {}, None
            return
        args = []
        if fn is not None:
            # parameters: assignments to variables the FN reads, emitted just before the call
            while self.stmts and self.stmts[-1].kind == 'let' and self.stmts[-1].args[0][0] == 'm' \
                    and is_c(self.stmts[-1].args[0][1]) and self.stmts[-1].args[0][1][1] in fn['reads']:
                s = self.stmts.pop()
                args.insert(0, (s.args[0][1][1], s.args[1]))
            fn.setdefault('params', [a for a, _ in args])
        call = ('fn', i.target, [v for _, v in args])
        res = fn.get('result', 'ax') if fn else 'ax'
        if res == 'fac':
            st.fac = call
        else:
            st.r['ax'] = st.r['bx'] = call

    def fn_return(self, st, i):
        fn = self.fn_cur
        if fn is None:                                       # RETURN without /E
            self.flush_print(st, i.addr)
            self.emit(i.addr, 'return')
            st.dead = True
            return
        prev = self.ins[self.at[i.addr] - 1]
        if prev.mn == 'xchg':
            fn['result'], fn['expr'] = 'ax', st.r.get('ax')
            # string fn: result descriptor in ax after xchg ax,bx
        elif st.fac is not None:
            fn['result'], fn['expr'] = 'fac', st.fac
        else:
            fn['result'], fn['expr'] = 'ax', st.r.get('bx')
        fn['type'] = '!' if fn['result'] == 'fac' else '%'
        self.emit(i.addr, 'fnbody', fn['start'])
        self.fn_cur = None
        st.dead = True

    # ---- runtime
    def rt(self, st, i, pending):
        n, b, r = i.n, i.inl, st.r
        bx, dx, cx, ax, si, di = (r.get(x) for x in ('bx', 'dx', 'cx', 'ax', 'si', 'di'))
        a = i.addr
        S = lambda e: self.sref(e)
        F = lambda e: self.fref(e)
        if n in (0x3D, 0x3E, 0x3F):
            f = b[0]
            if n == 0x3D:
                return self.rt3d(st, f, a)
            if n == 0x3E:
                return self.rt3e(st, f, a)
            return self.rt3f(st, f, a)
        if n == 0xE6:
            self.flush_print(st, a)
            st.print, st.print_addr = ['PRINT'], a
        elif n == 0xE8:
            self.flush_print(st, a)
            st.print, st.print_addr = ['PRINT #', bx], a
        elif n == 0xEA:
            self.flush_print(st, a)
            st.print, st.print_addr = ['LPRINT'], a
        elif n == 0xE7:
            self.flush_print(st, a)
            st.print, st.print_addr = ['PRINT USING', S(bx)], a
        elif n == 0xE9:
            self.flush_print(st, a)
            st.print, st.print_addr = ['PRINT # USING', dx, S(bx)], a
        elif n in PRINT_ITEMS:
            t, sep = PRINT_ITEMS[n]
            v = bx if t == '%' else (S(bx) if t == '$' else (F(bx) if t == '!' else self.ref(bx, '#')))
            if st.print is None:
                st.print, st.print_addr = ['PRINT?'], a
            st.print.append((v, sep))
            if sep == '':
                self.emit(st.print_addr, 'print', st.print, True)
                self.stmts[-1].end = i.end
                st.print = None
        elif n == 0x8C:
            self.emit(a, 'let', self.sref(dx, lhs=True), S(bx))
        elif n == 0x8D:
            st.flags = ('cmp', S(ax), S(bx))
        elif n == 0x80:
            r['bx'] = ('cat', S(ax), S(bx))
        elif n == 0x83:
            self.emit(a, 'gosub', struct.unpack('<H', b)[0])
        elif n == 0x8B:
            self.emit(a, 'return')
            st.dead = True
        elif n in (0x88, 0x89):
            tg = list(struct.unpack('<%dH' % b[0], b[1:]))
            self.emit(a, 'on', bx, 'GOSUB' if n == 0x88 else 'GOTO', tg)
        elif n == 0x82:
            st.fac = bx
        elif n == 0x81:
            st.fac = bx
        elif n in (0xA0, 0xA1):
            r['bx'] = ('f', 'CINT', [F(si)]) if n == 0xA0 else ('f', 'CINT', [self.ref(si, '#')])
        elif n in (0xA2, 0xA3):
            r['bx'] = cint(st.fac)
        elif n in (0xA4,):
            st.fac = ('f', 'CSNG', [self.ref(si, '#')])
        elif n == 0xA5:
            pass                                             # CSNG(FAC#)
        elif n in (0x9E,):
            st.fac = self.ref(si, '#')
        elif n == 0x9F:
            pass
        elif n in (0xA6, 0xA7):
            t = '!' if n == 0xA6 else '#'
            self.emit(a, 'let', self.fref(di, t, lhs=True), self.fref(si, t))
        elif n in (0xA8, 0xA9):
            t = '!' if n == 0xA8 else '#'
            self.emit(a, 'let', self.fref(di, t, lhs=True), st.fac)
        elif n in (0x9C, 0x9D):
            st.slots[b[0]] = st.fac
        elif 0xAA <= n <= 0xD1:
            base = 0xAA + (n - 0xAA) // 8 * 8
            form, dbl = (n - base) // 2, (n - base) % 2
            t = '#' if dbl else '!'
            op = runtime.FP_OPS[base]
            L, R = [(lambda: (self.fref(si, t), self.fref(di, t))),
                    (lambda: (st.fac, self.fref(di, t))),
                    (lambda: (self.fref(si, t), st.fac)),
                    (lambda: (st.slots.get(b[0], ('raw', 'SLOT')), st.fac))][form]()
            # a floating operation on two integer operands means the source converted one
            # explicitly (X%*Y% alone compiles to IMUL): CSNG(A%)*B%
            from render import etype
            if etype(L) == '%' and etype(R) == '%':
                L = ('f', 'CSNG' if t == '!' else 'CDBL', [L])
            if op == 'CMP':
                st.flags = ('cmp', L, R)
            else:
                st.fac = fop(op, L, R)
        elif n in (0xD2, 0xD3):                     # sign test: comparison with 0
            st.flags = ('cmp', self.fref(si, '!' if n == 0xD2 else '#'), C(0))
        elif n in (0xD4, 0xD5):
            st.flags = ('cmp', st.fac, C(0))
        elif n in (0xD6, 0xD7):
            st.fac = fop('*', self.fref(si), pow2(b[0]))
        elif n in (0xD8, 0xD9):
            st.fac = fop('*', st.fac, pow2(b[0]))
        elif n in (0xDA, 0xDB):
            st.fac = neg(self.fref(si))
        elif n in (0xDC, 0xDD):
            st.fac = neg(st.fac)
        elif n == 0xE4:
            r['bx'] = ('f', 'LEN', [S(bx)])
        elif n == 0xE5:
            r['bx'] = ('f', 'ASC', [S(bx)])
        elif n == 0xE0:
            st.input = {'prompt': S(bx), 'mode': b[0], 'vars': [], 'chan': None, 'addr': a}
        elif n == 0xE1:
            st.input = {'prompt': None, 'mode': 0, 'vars': [], 'chan': bx, 'addr': a}
        elif n == 0xE2:
            st.input['types'] = list(b[1:])
        elif n == 0xE3:
            t = {4: '%', 5: '!', 6: '#', 7: '$'}[st.input['types'][len(st.input['vars'])]]
            st.input['vars'].append(self.ref(bx, t))
            if len(st.input['vars']) == len(st.input['types']):
                self.emit(st.input['addr'], 'input', st.input)
                st.input = None
        elif n == 0x85:
            self.emit(st.input['addr'] if st.input else a, 'lineinput', st.input, self.ref(bx, '$'))
            st.input = None
        elif n == 0xDE:                                  # FIELD #n: items follow (INT DFh each)
            st.field = (bx, [])
            self.emit(a, 'field', st.field[0], st.field[1])
        elif n == 0xDF:
            st.field[1].append((dx, self.ref(bx, '$')))
        else:
            self.emit(a, 'raw', "' ?? INT %02Xh" % n)

    def rt3d(self, st, f, a):
        r = st.r
        bx, dx, cx = r.get('bx'), r.get('dx'), r.get('cx')
        S, F = self.sref, self.fref
        nm = runtime.F3D.get(f, '?%02X' % f)
        if f in (0x01, 0x03):                         # FIX/INT(x) -> FAC
            st.fac = ('f', nm, [F(bx)])
        elif f in (0x31, 0x32, 0x33, 0x34, 0x35, 0x36, 0x37):
            st.fac = ('f', nm, [F(bx)])
        elif f == 0x30:
            st.fac = ('f', 'RND', [])
        elif f == 0x2F:
            st.fac = ('f', 'RND', [F(bx)])
        elif f == 0x13:
            st.fac = ('f', 'VAL', [S(bx)])
        elif f == 0x05:
            r['bx'] = ('f', 'CHR$', [bx])
        elif f == 0x06:
            r['bx'] = ('f', 'INKEY$', None)
        elif f == 0x07:
            r['bx'] = ('f', 'INPUT$', [bx] if is_c(dx, 0x7FFF) else [bx, ('raw', '#'), dx])
        elif f == 0x0A:
            r['bx'] = ('f', 'MID$', [S(bx), dx] + ([] if is_c(cx, 0x7FFF) else [cx]))
        elif f in (0x0B, 0x0C):
            r['bx'] = ('f', nm, [S(bx), dx])
        elif f == 0x0D:
            r['bx'] = ('f', 'SPACE$', [bx])
        elif f == 0x0E:
            r['bx'] = ('f', 'STRING$', [bx, dx])
        elif f == 0x0F:
            r['bx'] = ('f', 'STRING$', [bx, S(dx)])
        elif f == 0x10:
            r['bx'] = ('f', 'STR$', [bx])
        elif f == 0x11:
            r['bx'] = ('f', 'STR$', [F(bx)])
        elif f == 0x09:
            r['bx'] = ('f', 'INSTR', [S(bx), S(dx)])
        elif f == 0x08:
            r['bx'] = ('f', 'INSTR', [bx, S(dx), S(cx)])
        elif f in (0x14, 0x16, 0x1B):
            r['bx'] = ('f', nm, [bx])
        elif f in (0x18, 0x19, 0x1A):
            st.fac = ('f', nm, [S(bx)])
            if f == 0x18:
                r['bx'] = st.fac
        elif f in (0x1E,):
            st.fac = ('f', 'ERL', None)
        elif f in (0x1F, 0x25):
            r['bx'] = ('f', nm, None)
        elif f in (0x23, 0x24):
            r['bx'] = ('f', nm, None)
        elif f == 0x21:
            r['bx'] = ('f', 'POS', [C(0)])
        elif f == 0x27:
            r['bx'] = ('f', 'POINT', [bx, dx])
        elif f == 0x28:
            r['bx'] = ('f', 'SCREEN', [bx, dx] + ([] if is_c(cx, 0x7FFF) else [cx]))
        elif f in (0x2B, 0x2C):
            r['bx'] = ('f', nm, [bx])
        elif f == 0x2D:
            st.fac = ('f', 'LOF', [bx])
        else:
            r['bx'] = ('f', nm, [bx])
            self.emit(a, 'raw', "' ?? function 3D.%02X" % f)

    STMT3E = {0x01: 'END', 0x03: 'STOP', 0x08: 'RANDOMIZE', 0x0C: 'RUN', 0x12: 'ON ERROR GOTO 0',
              0x13: 'RESUME NEXT', 0x14: 'RESUME', 0x15: 'DEF SEG', 0x23: 'CLOSE', 0x2C: 'BEEP',
              0x31: 'CLS', 0x1E: 'FILES'}
    ACC3E = {0x33: 'COLOR', 0x34: 'COLOR', 0x42: 'LOCATE', 0x43: 'LOCATE', 0x50: 'SCREEN'}
    END3E = {0x35: 'COLOR', 0x44: 'LOCATE', 0x52: 'SCREEN'}

    def rt3e(self, st, f, a):
        r = st.r
        bx, dx, cx, ax = r.get('bx'), r.get('dx'), r.get('cx'), r.get('ax')
        S, F = self.sref, self.fref
        self.flush_print(st, a)
        if f == 0x02:
            self.emit(a, 'eop')
            st.dead = True
        elif f in self.STMT3E:
            self.emit(a, 'stmt', self.STMT3E[f], [])
            if f in (0x01, 0x03):
                pass
        elif f in self.ACC3E:
            if st.acc is None:
                st.acc = (a, [])
            st.acc[1].append(None if f in (0x34, 0x43) else bx)
        elif f in self.END3E:
            start, args = st.acc if st.acc else (a, [])
            self.emit(start, 'stmt', self.END3E[f], args + [bx])
            st.acc = None
        elif f in (0x04, 0x09, 0x16, 0x22, 0x3C, 0x11):
            nm = {0x04: 'WIDTH', 0x09: 'RANDOMIZE', 0x16: 'DEF SEG=', 0x22: 'CLOSE #', 0x3C: 'KEY',
                  0x11: 'ERROR'}[f]
            arg = bx
            if f == 0x3C:
                arg = ('raw', 'ON' if is_c(bx, 1) else 'OFF' if is_c(bx, 0) else '?')
            self.emit(a, 'stmt', nm, [arg])
        elif f in (0x0E, 0x0D, 0x1A, 0x4B, 0x25, 0x1D, 0x18, 0x19):
            nm = {0x0E: 'CHAIN', 0x0D: 'RUN', 0x1A: 'BLOAD', 0x4B: 'PLAY', 0x25: 'KILL', 0x1D: 'FILES',
                  0x18: 'DATE$ =', 0x19: 'TIME$ ='}[f]
            self.emit(a, 'stmt', nm, [S(bx)])
        elif f == 0x1B:
            self.emit(a, 'stmt', 'BLOAD', [S(bx), dx])
        elif f == 0x1C:
            self.emit(a, 'stmt', 'BSAVE', [S(bx), dx, cx])
        elif f == 0x3D:
            self.emit(a, 'stmt', 'KEY', [bx, S(dx)])
        elif f == 0x55:
            self.emit(a, 'stmt', 'SOUND', [bx, F(dx)])
        elif f in (0x06, 0x07):
            st.print, st.print_addr = (['WRITE'] if f == 0x06 else ['WRITE #', bx]), a
        elif f in (0x20, 0x21):
            st.open = (a, f, S(bx) if f == 0x20 else bx)
            if f == 0x21:
                st.r['bx'] = None                            # returns the default record length
        elif f == 0x1F:
            start, kind, mode = st.open if st.open else (a, None, None)
            self.emit(start, 'open', kind, mode, bx, S(dx), cx)
            st.open = None
        elif f in (0x26, 0x27, 0x29, 0x28):
            nm = 'GET #' if f in (0x26, 0x27) else 'PUT #'
            self.emit(a, 'stmt', nm, [bx] + ([dx] if f in (0x27, 0x29) else []))
        elif f in (0x38, 0x3E, 0x4E):                    # first point of GET/LINE/PUT
            st.gfx = (a, [(bx, dx)], False)
        elif f == 0x3B:
            st.gfx = (st.gfx[0], st.gfx[1], True)
        elif f == 0x39:
            st.gfx[1].append((bx, dx))
        elif f == 0x3A:
            start, pts, _ = st.gfx
            self.emit(start, 'gfx', 'GET', pts, self.aref(bx, dx), None)
        elif f in (0x3F, 0x40, 0x41):
            start, pts, stp = st.gfx if st.gfx else (a, [], False)
            self.emit(start, 'gfx', 'LINE', pts + [(bx, dx)], cx, {0x3F: None, 0x40: 'B', 0x41: 'BF'}[f], stp)
            st.gfx = None
        elif f == 0x4F:
            start, pts, _ = st.gfx
            mode = {0xFFFF: None, 0: 'PSET', 1: 'PRESET', 2: 'OR', 3: 'AND'}.get(dx[1] if is_c(dx) else -1, '?')
            self.emit(start, 'gfx', 'PUT', pts, self.aref(bx, None), mode)
        elif f in (0x4C, 0x4D):
            self.emit(a, 'stmt', 'PRESET' if f == 0x4C else 'PSET', [('raw', '(%s)' % '?'), bx, dx, cx])
        elif f == 0x47:
            self.emit(a, 'gfx', 'PAINT', [(bx, dx)], cx, ax)
        else:
            self.emit(a, 'raw', "' ?? statement 3E.%02X" % f)

    def rt3f(self, st, f, a):
        r = st.r
        bx, dx, si, di = r.get('bx'), r.get('dx'), r.get('si'), r.get('di')
        S, F = self.sref, self.fref
        if f in (0x37, 0x35):
            if st.print is None:
                st.print, st.print_addr = ['PRINT?'], a
            st.print.append((('f', 'TAB' if f == 0x37 else 'SPC', [bx]), 'tab'))
        elif f in (0x0F, 0x0D, 0x10, 0x0E):
            t = {0x0F: '%', 0x0D: '!', 0x10: '$', 0x0E: '#'}[f]
            self.flush_print(st, a)
            self.emit(a, 'read', self.ref(bx, t))
        elif f == 0x04:
            self.emit(a, 'onerror', bx)
        elif f == 0x09:
            self.emit(a, 'resume', bx)
        elif f in (0x33,):
            self.emit(a, 'stmt', 'RESTORE', [])
        elif f == 0x34:
            self.emit(a, 'restore', bx)
        elif f in (0x13, 0x14, 0x11, 0x12):
            t = {0x13: '%', 0x14: '$', 0x11: '!', 0x12: '#'}[f]
            self.emit(a, 'stmt', 'SWAP', [self.ref(di, t), self.ref(si, t)])
        elif f == 0x17:
            r['bx'] = ('f', 'VARPTR$', [self.ref(bx, '%')])
        elif f in (0x02, 0x03):
            st.fac = ('f', 'FRE', [C(0)] if f == 2 else [('raw', '""')])
        elif f in (0x2C, 0x30):
            st.fac = ('f', 'ABS' if f == 0x2C else 'SGN', [self.ref(si, '#')])
        elif f in (0x2E, 0x32):
            st.fac = ('f', 'ABS' if f == 0x2E else 'SGN', [st.fac])
        elif f == 0x2B:
            st.fac = ('f', 'ABS', [F(si)])
        elif f == 0x2D:
            st.fac = ('f', 'ABS', [st.fac])
        elif f == 0x2F:
            st.fac = ('f', 'SGN', [F(si)])
        elif f == 0x31:
            st.fac = ('f', 'SGN', [st.fac])
        elif f == 0x23:
            st.fac = ('b', '^', F(si), F(di))
        elif f == 0x25:
            st.fac = ('b', '^', st.fac, F(di))
        elif f == 0x27:
            st.fac = ('b', '^', F(si), st.fac)
        elif f == 0x0A:
            self.emit(a, 'stmt', 'RSET', [S(dx), S(bx)])
        else:
            self.emit(a, 'raw', "' ?? 3F.%02X" % f)

    # ---- typed address references
    def sref(self, e, lhs=False):
        if e is None:
            return ('raw', '?$')
        if e[0] == 'c':
            if self.e.ds_to_img(e[1]) is not None:
                return ('str', e[1])
            self.types[e[1]]['$'] += 1
            self.first.setdefault(e[1], self.cur)
            return ('m', e, '$')
        if e[0] in ('f', 'str', 'm', 'fn', 'cat', 'raw'):
            return e
        return self.ref(e, '$')

    def slot_at(self, a):
        """Expression temporaries (pushed FAC values) live after the variables, 8 bytes each;
        the compiler reuses them for common subexpressions (IF X%<Y! THEN Y!=X%)."""
        lo = self.e.hdr[10]
        if self.st is not None and lo <= a < self.e.ds_const:
            return self.st.slots.get(0x81 + (a - lo) // 8)
        return None

    def fref(self, e, t='!', lhs=False):
        if e is None:
            return ('raw', '?!')
        if e[0] == 'c' and not lhs and self.slot_at(e[1]) is not None:
            return self.slot_at(e[1])
        if e[0] == 'c':
            if e[1] < FAC_ADDR_MAX:
                return self.st.fac if self.st is not None and self.st.fac is not None else ('raw', 'FAC')
            if self.e.ds_to_img(e[1]) is not None:
                return ('num', e[1], t)
            self.types[e[1]][t] += 1
            self.first.setdefault(e[1], self.cur)
            return ('m', e, t)
        if e[0] in ('raw',):
            return e
        return self.ref(e, t)

    def aref(self, bx, size):
        if is_c(bx):
            self.types[bx[1]]['%()'] += 1
            self.first.setdefault(bx[1], self.cur)
            if size is not None and is_c(size):
                self.arr_size = getattr(self, 'arr_size', {})
                self.arr_size[bx[1]] = size[1]
        return ('arr', bx)


PRINT_ITEMS = {0x98: ('%', ''), 0x94: ('%', ';'), 0x90: ('%', ','),
               0x96: ('!', ''), 0x92: ('!', ';'), 0x8E: ('!', ','),
               0x97: ('#', ''), 0x93: ('#', ';'), 0x8F: ('#', ','),
               0x99: ('$', ''), 0x95: ('$', ';'), 0x91: ('$', ',')}


def plain(e):
    return e is not None and e[0] == 'm' and e[1][0] == 'c'


def swap_order(d, s, x, y):
    if s.kind == 'imm' or d.kind != 'reg':
        return False
    if s.kind == 'reg':
        return d.reg != s.reg
    return plain(x) and plain(y)


def pow2(n):
    n = n - 256 if n > 127 else n
    return ('raw', '%d!' % (1 << n)) if n >= 0 else ('raw', fmt_pow(n))


def fmt_pow(n):
    s = repr(2.0 ** n)
    return s[1:] if s.startswith('0.') else s


def fop(op, a, b):
    return ('b', op, a, b)


def cint(e):
    return e


def split_const(e):
    """Split a linear address expression into (constant, rest)."""
    if e[0] == 'c':
        return e[1], None
    if e[0] == 'b' and e[1] == '+':
        if is_c(e[3]):
            c, rest = split_const(e[2])
            return ((c or 0) + e[3][1]) & 0xFFFF, rest
        if is_c(e[2]):
            c, rest = split_const(e[3])
            return ((c or 0) + e[2][1]) & 0xFFFF, rest
    if e[0] == 'b' and e[1] == '-' and is_c(e[3]):
        c, rest = split_const(e[2])
        return ((c or 0) - e[3][1]) & 0xFFFF, rest
    return None, e


class State:
    def __init__(self, tmp=None):
        self.r = {}
        self.fac = None
        self.slots = {}
        self.flags = None
        self.cwd = None
        self.tmp = tmp if tmp is not None else {}
        self.dead = False
        self.print = None
        self.print_addr = None
        self.acc = None
        self.input = None
        self.gfx = None
        self.open = None
        self.field = None
        self.skip = set()
        self.peekseg = False

    def copy(self):
        s = State(self.tmp)
        s.r = dict(self.r)
        s.fac, s.slots, s.flags, s.cwd = self.fac, dict(self.slots), self.flags, self.cwd
        return s


def merge(states, tmp):
    s = State(tmp)
    first = states[0]
    for k, v in first.r.items():
        if all(x.r.get(k) == v for x in states[1:]):
            s.r[k] = v
    if all(x.fac == first.fac for x in states):
        s.fac = first.fac
    return s
