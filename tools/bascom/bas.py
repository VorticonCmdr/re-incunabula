"""Reconstruct BASIC source for all programs of a BASCOM 1.00 game.

    python bas.py OUTDIR GAME1.EXE GAME2.EXE ... [--names names.json]

The programs are decompiled together so that variables in the shared COMMON
block get the same names everywhere.
"""
import sys, os, json, argparse
from exe import BasExe
from decomp import Decompiler, COMMON_LO, COMMON_HI
from source import program_text, write_bas
from render import Symbols, ProgramRenderer, synthesize_lines


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('outdir')
    ap.add_argument('exes', nargs='+')
    ap.add_argument('--names')
    a = ap.parse_args()
    names = json.load(open(a.names)) if a.names else {}
    decs = []
    for p in a.exes:
        d = Decompiler(BasExe(p))
        d.run()
        if not d.e.lines:
            d.e.lines = synthesize_lines(d)
            d.synthetic = True
        decs.append(d)
    common = Symbols.build(decs, names.get('COMMON', {}), COMMON_LO, COMMON_HI)
    os.makedirs(a.outdir, exist_ok=True)
    for p, d in zip(a.exes, decs):
        base = os.path.splitext(os.path.basename(p))[0].upper()
        pn = names.get(base, {})
        local = Symbols.build([d], pn, COMMON_HI, d.e.ds_const, d.e.hdr[10])
        r = ProgramRenderer(d, common, local, {**names.get('COMMON', {}), **pn})
        lines = program_text(common, local, r.render())
        write_bas(os.path.join(a.outdir, base + '.BAS'), lines)
        unk = sum(1 for ln, s in lines if s for x in s if '?' in x and '"' not in x)
        print('%-10s %4d lines  %3d with unresolved parts' % (base, len(lines), unk))


if __name__ == '__main__':
    main()
