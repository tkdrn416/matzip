#!/usr/bin/env python3
"""여행 일정 표지와 한눈에 보기에 쓰는 작은 사진을 만든다(폰 전용, 큰 화면은 원본).
표지 띠는 폰에서 폭 80px 남짓이라 원본 가운데를 세로로 잘라 s/에, 정사각 섬네일은 g/에 둔다. pillow 필요.
  python3 scripts/plan_thumbs.py
"""
import re
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "data" / "plan-photos"
heroes = re.findall(r'hero: "([^"]+)"', (ROOT / "data" / "itinerary.js").read_text("utf-8"))
for sub in ("s", "g"):
    (SRC / sub).mkdir(exist_ok=True)
for h in heroes:
    im = Image.open(SRC / f"{h}.webp").convert("RGB")
    w, ht = im.size
    cw = round(ht * 0.26)
    im.crop(((w - cw) // 2, 0, (w + cw) // 2, ht)).save(SRC / "s" / f"{h}.webp", quality=74, method=6)
    side = min(w, ht)
    x, y = (w - side) // 2, (ht - side) // 2
    im.crop((x, y, x + side, y + side)).resize((252, 252), Image.LANCZOS).save(SRC / "g" / f"{h}.webp", quality=74, method=6)
    print(h, *[(SRC / s / f"{h}.webp").stat().st_size // 1024 for s in ("s", "g")], "KB")
