"""Rebuild a PCjs 160K diskette JSON image and extract BASRUN.EXE.
Usage: python3 -I pcjs_extract_basrun.py DISK.json OUT.EXE"""
import json,struct,sys,hashlib
d=json.load(open(sys.argv[1]))
img=bytearray(163840)
for cyl in d["diskData"]:
  for head in cyl:
    for s in head:
      w=s.get("d",[]); n=s["l"]//4
      w=w+[w[-1] if w else 0]*(n-len(w))
      off=((s["c"]*1+s["h"])*8+s["s"]-1)*512
      img[off:off+512]=struct.pack("<%di"%n,*w[:n])
fat=img[512:512+1024]  # FAT1 at sector 1; root dir at sector 3; data at sector 7
def nxt(c):
  v=struct.unpack_from("<H",fat,c*3//2)[0]; return v>>4 if c&1 else v&0xfff
for i in range(64):
  e=img[3*512+i*32:3*512+i*32+32]
  if e[0] in (0,0xe5): continue
  name=e[:8].decode().strip()+"."+e[8:11].decode().strip()
  if name!="BASRUN.EXE": continue
  c=struct.unpack_from("<H",e,26)[0]; size=struct.unpack_from("<I",e,28)[0]; out=b""
  while c<0xff8: out+=img[(7+c-2)*512:(7+c-1)*512]; c=nxt(c)
  out=out[:size]; open(sys.argv[2],"wb").write(out)
  print(name,size,hashlib.md5(out).hexdigest(),hashlib.sha256(out).hexdigest())
print("image md5",hashlib.md5(img).hexdigest())
