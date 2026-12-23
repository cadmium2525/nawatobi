"""ゲーム内で使う文字だけを抜き出して軽い woff2 を作る。文言を変えたら `npm run fonts` を実行する。
必要: pip install fonttools brotli"""
import pathlib, subprocess, urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / '.fonts-src'
BASE = 'https://raw.githubusercontent.com/google/fonts/main/ofl/'
FONTS = {'dela': 'delagothicone/DelaGothicOne-Regular.ttf', 'mplus': 'mplusrounded1c/MPLUSRounded1c-ExtraBold.ttf'}

text = ''.join(p.read_text('utf8') for p in [ROOT / 'index.html', *sorted((ROOT / 'js').glob('*.js'))])
chars = {c for c in text if ord(c) > 0x7f} | {chr(c) for c in range(0x20, 0x7f)} | {chr(c) for c in range(0x3041, 0x30ff)}
SRC.mkdir(exist_ok=True)
(SRC / 'chars.txt').write_text(''.join(sorted(chars)), 'utf8')
for name, path in FONTS.items():
    ttf = SRC / f'{name}.ttf'
    if not ttf.exists():
        urllib.request.urlretrieve(BASE + path, ttf)
    out = ROOT / 'assets/fonts' / f'{name}.woff2'
    subprocess.run(['pyftsubset', str(ttf), f'--text-file={SRC / "chars.txt"}', '--flavor=woff2', f'--output-file={out}', '--layout-features=kern,palt'], check=True)
    print(out.name, out.stat().st_size // 1024, 'KB')
