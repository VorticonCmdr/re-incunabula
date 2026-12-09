"""Layout of an IBM BASIC Compiler 1.00 runtime-module EXE (linked with BASRUN.LIB)."""
import struct

class BasExe:
    def __init__(self, path):
        d = open(path, 'rb').read()
        self.path = path
        self.img = img = d[struct.unpack_from('<H', d, 8)[0] * 16:]
        if img[:2] != b'bm':
            raise ValueError('not a BASCOM 1.00 runtime-module EXE')
        self.hdr = struct.unpack_from('<13H', img, 0)
        h = self.hdr
        # Entry 0x1A: CALL FAR to the BASRUN loader stub; compiled code starts at 0x1F
        # with PUSH BP / MOV BP,SP / SUB SP,n / CALL FAR init ($531).
        self.code_start = 0x2B
        self.linetab = h[1] or None                  # /E or /X: (offset, line) pairs
        self.data_para = h[2]
        self.ds_const = h[11]                        # DS offset of the first byte in the image's data area
        self.ds_end = h[12]
        self.ds_vars = (h[5], h[10])                 # variable area in DS (not in the file)
        if self.linetab:
            self.code_end = self.linetab
        else:
            seg, off = struct.unpack_from('<HH', img, 0x27)[::-1]
            self.code_end = img.rfind(b'\xcd\x3e\x02', 0, seg * 16 + off) + 3
        self.lines = self._lines()

    def _lines(self):
        out = []
        if not self.linetab:
            return out
        o = self.linetab
        while True:
            off, line = struct.unpack_from('<HH', self.img, o)
            if off == 0:
                break
            out.append((off, line))
            o += 4
        self.linetab_end = o + 2
        return out

    def ds_to_img(self, ds):
        if self.ds_const <= ds < self.ds_end:
            return self.data_para * 16 + ds - self.ds_const
        return None

    def u16(self, o):
        return struct.unpack_from('<H', self.img, o)[0]

    def string_at(self, ds):
        """String descriptor at DS offset -> text (constants only)."""
        o = self.ds_to_img(ds)
        if o is None:
            return None
        n, p = struct.unpack_from('<HH', self.img, o)
        q = self.ds_to_img(p)
        if q is None or n > 255:
            return None
        return self.img[q:q + n].decode('latin1')
