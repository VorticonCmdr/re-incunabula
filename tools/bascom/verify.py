"""Recompile reconstructed BASIC with the original IBM BASIC Compiler 1.00 and
compare the generated code with the original EXE.

    python verify.py --compiler DIR GAME.EXE [GAME2.EXE ...] [--keep WORKDIR]

DIR must hold BASCOM.COM, LINK.EXE and BASRUN.LIB from the compiler disks.
The DOSBox binary comes from $DOSBOX (default: dosbox); it runs headless.

The reconstruction is first given the declarations the decompiler cannot see
as code (COMMON and DIM, which compile to nothing): they go on new lines 1-9.
Equal code bytes mean the reconstruction is exactly what the original source
compiled to, statement for statement, down to variable allocation order.
"""
import os, re, sys, shutil, subprocess, argparse, tempfile, struct
import capstone
from exe import BasExe
from decomp import Decompiler, COMMON_LO, COMMON_HI
from source import program_text, write_bas
from render import Symbols, ProgramRenderer, synthesize_lines, SIZE

md = capstone.Cs(capstone.CS_ARCH_X86, capstone.CS_MODE_16)


def compile_link(work, name, switches, dosbox):
    with open(os.path.join(work, 'R.TXT'), 'w', newline='') as f:
        f.write('%s\r\n%s\r\nNUL\r\nBASRUN\r\n' % (name, name))
    with open(os.path.join(work, 'GO.BAT'), 'w', newline='') as f:
        f.write('BASCOM %s,%s,%s%s;\r\nLINK < R.TXT\r\nEXIT\r\n' % (name, name, name, switches))
    conf = os.path.join(work, 'hl.conf')
    with open(conf, 'w') as f:
        f.write('[sdl]\nfullscreen=false\n[cpu]\ncycles=max\n[mixer]\nnosound=true\n'
                '[dosbox]\nstartup_verbosity=quiet\n')
    env = dict(os.environ, SDL_VIDEODRIVER='dummy', SDL_AUDIODRIVER='dummy')
    subprocess.run([dosbox, '--noprimaryconf', '--nolocalconf', '-conf', conf, '-c', 'mount c "%s"' % work,
                    '-c', 'c:', '-c', 'GO.BAT > OUT.TXT', '-c', 'exit'], env=env, timeout=600,
                   capture_output=True)
    lst = open(os.path.join(work, name + '.LST'), encoding='latin1').read()
    errs = [l for l in lst.replace('\r', '').split('\n') if l.strip().startswith('^')]
    exe = os.path.join(work, name + '.EXE')
    return (BasExe(exe) if os.path.exists(exe) else None), lst, errs


def compare(orig, new, d):
    """First difference in code bytes, located by original line. A line whose size
    differs shifts every later address, so lines whose start offsets disagree are
    checked first: the culprit is the line before the first shifted one."""
    if orig.lines and new.lines:
        no = dict((l, o) for o, l in new.lines)
        for o, l in sorted(orig.lines):
            if l in no and no[l] != o:
                prev = max((x for x in orig.lines if x[0] < o), default=None)
                if prev is not None:
                    return prev[0], prev[1]
                break
    if not new.lines:
        # no line table: walk both in step, ignoring jump/call targets (they shift with any size change)
        A = dis(orig, orig.code_start, 100000, orig.code_end).split('\n')
        B = dis(new, new.code_start, 100000, new.code_end).split('\n')
        norm = lambda t: re.sub(r'(ON GO\w+) ([0-9a-f]{2})[0-9a-f]*', r'\1 \2', re.sub(r'(j\w+|call) 0x[0-9a-f]+', r'\1', t[8:]))
        for x, y in zip(A, B):
            if norm(x) != norm(y):
                off = int(x.split()[0], 16)
                ln = max((o, l) for o, l in orig.lines if o <= off)[1] if orig.lines else None
                return off, ln
        if len(A) == len(B):
            return None
    a = orig.img[orig.code_start:orig.code_end]
    b = new.img[new.code_start:new.code_end]
    n = next((k for k in range(min(len(a), len(b))) if a[k] != b[k]), None)
    if n is None and len(a) == len(b):
        return None
    if n is None:
        n = min(len(a), len(b))
    off = orig.code_start + n
    ln = max((o, l) for o, l in orig.lines if o <= off)[1] if orig.lines else None
    return off, ln


def dis(e, off, count=10, stop=None):
    """Inline-operand aware disassembly (runtime INT calls carry data bytes)."""
    import runtime
    out, o = [], off
    while len(out) < count and o < (stop or len(e.img)):
        ins = next(md.disasm(e.img[o:o + 16], o), None)
        if ins is None:
            out.append('  %04x  db %02x' % (o, e.img[o]))
            o += 1
            continue
        o += ins.size
        txt = '%s %s' % (ins.mnemonic, ins.op_str)
        if ins.mnemonic == 'int':
            n = int(ins.op_str, 16)
            k = runtime.inline_len(n, e.img, o)
            txt += '  ; %s %s' % (runtime.name(n, e.img, o), e.img[o:o + k].hex())
            o += k
        out.append('  %04x  %s' % (ins.address, txt))
    return '\n'.join(out)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--compiler', required=True)
    ap.add_argument('--keep')
    ap.add_argument('--switches', default='/E')
    ap.add_argument('exes', nargs='+')
    ap.add_argument('--all', nargs='*', default=None, help='all programs (for the shared COMMON layout)')
    a = ap.parse_args()
    dosbox = os.environ.get('DOSBOX', 'dosbox')
    allp = a.all or a.exes
    decs = {}
    for p in sorted(set(allp) | set(a.exes)):
        d = Decompiler(BasExe(p))
        d.run()
        if not d.e.lines:
            d.e.lines = synthesize_lines(d)
            d.synthetic = True
        decs[p] = d
    common = Symbols.build(list(decs.values()), {}, COMMON_LO, COMMON_HI)
    ok = True
    for p in a.exes:
        d = decs[p]
        name = os.path.splitext(os.path.basename(p))[0].upper()
        local = Symbols.build([d], {}, COMMON_HI, d.e.ds_const, d.e.hdr[10])
        lines = program_text(common, local, ProgramRenderer(d, common, local, {}).render())
        work = a.keep or tempfile.mkdtemp(prefix='bascom')
        os.makedirs(work, exist_ok=True)
        for f in ('BASCOM.COM', 'LINK.EXE', 'BASRUN.LIB'):
            shutil.copy(os.path.join(a.compiler, f), work)
        write_bas(os.path.join(work, name + '.BAS'), lines)
        sw = a.switches if not getattr(d, 'synthetic', False) else ''
        new, lst, errs = compile_link(work, name, sw, dosbox)
        if errs or new is None:
            ok = False
            print('%-10s compile errors: %d' % (name, len(errs)))
            for l in lst.replace('\r', '').split('\n'):
                if l.strip().startswith('^'):
                    print('   ', l.strip())
            continue
        diff = compare(d.e, new, d)
        same_lt = [l for _, l in d.e.lines] == [l for _, l in new.lines] if not getattr(d, 'synthetic', False) else True
        ca = d.e.img[d.e.data_para * 16:][:d.e.ds_end - d.e.ds_const]
        cb = new.img[new.data_para * 16:][:new.ds_end - new.ds_const]
        nconst = sum(1 for x, y in zip(ca, cb) if x != y) + abs(len(ca) - len(cb))
        if diff is None:
            notes = []
            if not same_lt:
                notes.append('line table differs')
            notes.append('constants identical' if nconst == 0 else 'constants: %d bytes differ' % nconst)
            print('%-10s IDENTICAL code (%d bytes), %s' % (name, d.e.code_end - d.e.code_start, ', '.join(notes)))
        else:
            ok = False
            off, ln = diff
            start = max(o for o, l in d.e.lines if o <= off)
            src = next((':'.join(st) for l, st in lines if l == ln and st), '')
            print('%-10s differs at %04x, line %s: %s' % (name, off, ln, src[:200]))
            A = dis(d.e, start, 60).split('\n')
            B = dis(new, start, 60).split('\n')
            norm = lambda t: re.sub(r'(ON GO\w+) ([0-9a-f]{2})[0-9a-f]*', r'\1 \2', re.sub(r'(j\w+|call) 0x[0-9a-f]+', r'\1', t[8:]))
            k = next((i for i, (x, y) in enumerate(zip(A, B)) if norm(x) != norm(y)), 0)
            print(' original:\n' + '\n'.join(A[max(0, k - 4):k + 8]))
            print(' recompiled:\n' + '\n'.join(B[max(0, k - 4):k + 8]))
    sys.exit(0 if ok else 1)


if __name__ == '__main__':
    main()
