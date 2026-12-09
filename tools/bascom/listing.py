"""Annotated disassembly of a BASCOM 1.00 EXE, grouped by original BASIC line."""
import sys, struct, capstone
from exe import BasExe
import runtime

md = capstone.Cs(capstone.CS_ARCH_X86, capstone.CS_MODE_16)


def disasm(e):
    """Yield (offset, mnemonic, op_str, bytes, extra) for the compiled code."""
    img, o = e.img, e.code_start
    while o < e.code_end:
        ins = next(md.disasm(img[o:o + 16], o), None)
        if ins is None:
            yield o, 'db', '0x%02x' % img[o], img[o:o + 1], None
            o += 1
            continue
        o += ins.size
        extra = None
        if ins.mnemonic == 'int':
            n = int(ins.op_str, 16)
            k = runtime.inline_len(n, img, o)
            extra = (n, img[o:o + k], runtime.name(n, img, o))
            o += k
        yield ins.address, ins.mnemonic, ins.op_str, bytes(ins.bytes), extra


def line_starts(e):
    by = {}
    for off, ln in e.lines:
        by.setdefault(off, []).append(ln)
    return {k: sorted(v) for k, v in by.items()}


def main(path):
    e = BasExe(path)
    starts = line_starts(e)
    for off, mn, ops, b, extra in disasm(e):
        if off in starts:
            print('\n' + ' '.join('%d' % l for l in starts[off]) + ':')
        c = ''
        if extra:
            n, inl, nm = extra
            c = '; %s %s' % (nm, inl.hex())
        print('  %04x  %-6s %-28s %s' % (off, mn, ops, c))


if __name__ == '__main__':
    main(sys.argv[1])
