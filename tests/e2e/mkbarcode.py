#!/usr/bin/env python3
"""EAN-13 のバーコード画像(PNG)と、偽カメラ用の動画(y4m)を作る(検査用)。

  python3 mkbarcode.py png  OUT.png  4901234567894
  python3 mkbarcode.py video OUT.y4m "blank:1,4901234567894:5,blank:2,4909876543210:4"   # 名前:秒 の並び(blank=何も映らない)
番号は12桁を渡すとチェックディジットを足す。13桁はそのまま使う(わざと不正な番号を作ることもできる)。
"""
import subprocess, sys, os, tempfile
from PIL import Image, ImageDraw

L = ['0001101','0011001','0010011','0111101','0100011','0110001','0101111','0111011','0110111','0001011']
G = ['0100111','0110011','0011011','0100001','0011101','0111001','0000101','0010001','0001001','0010111']
R = ['1110010','1100110','1101100','1000010','1011100','1001110','1010000','1000100','1001000','1110100']
PAR = ['LLLLLL','LLGLGG','LLGGLG','LLGGGL','LGLLGG','LGGLLG','LGGGLL','LGLGLG','LGLGGL','LGGLGL']

def check(d12):
    s = sum(int(c) * (3 if i % 2 else 1) for i, c in enumerate(d12))
    return str((10 - s % 10) % 10)

def ean13(code):
    if len(code) == 12: code += check(code)
    assert len(code) == 13 and code.isdigit()
    bits = '101'
    p = PAR[int(code[0])]
    for i, c in enumerate(code[1:7]): bits += (L if p[i] == 'L' else G)[int(c)]
    bits += '01010'
    for c in code[7:]: bits += R[int(c)]
    return bits + '101', code

def png(path, code, mod=4, h=120, W=640, H=480):
    bits, code = ean13(code)
    im = Image.new('RGB', (W, H), 'white'); dr = ImageDraw.Draw(im)
    w = len(bits) * mod; x0 = (W - w) // 2; y0 = (H - h) // 2
    for i, b in enumerate(bits):
        if b == '1': dr.rectangle([x0 + i * mod, y0, x0 + (i + 1) * mod - 1, y0 + h], fill='black')
    im.save(path); return code

def video(path, spec, mod=4):
    tmp = tempfile.mkdtemp(); parts = []
    for i, it in enumerate(spec.split(',')):
        name, sec = it.split(':'); f = os.path.join(tmp, f'{i}.png')
        if name == 'blank': Image.new('RGB', (640, 480), 'white').save(f)
        else: png(f, name, mod)
        parts.append((f, sec))
    cmd = ['ffmpeg', '-y', '-loglevel', 'error']
    for f, sec in parts: cmd += ['-loop', '1', '-t', sec, '-r', '15', '-i', f]
    cmd += ['-filter_complex', ''.join(f'[{i}:v]' for i in range(len(parts))) + f'concat=n={len(parts)}:v=1[v]', '-map', '[v]', '-r', '15', '-pix_fmt', 'yuv420p', path]
    subprocess.check_call(cmd)

if __name__ == '__main__':
    k = sys.argv[1]
    if k == 'png': print(png(sys.argv[2], sys.argv[3]))
    elif k == 'video': video(sys.argv[2], sys.argv[3])
    elif k == 'check': print(ean13(sys.argv[2])[1])
