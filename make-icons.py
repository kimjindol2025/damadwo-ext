#!/usr/bin/env python3
"""담아둬 확장 아이콘 생성 — 파란 핀 + 한글 "담"을 이용한 북마크 아이콘"""
from PIL import Image, ImageDraw, ImageFont
import os, math

os.makedirs("icons", exist_ok=True)

FONT_PATH = "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc"
if not os.path.exists(FONT_PATH):
    FONT_PATH = "/usr/share/fonts/truetype/noto/NotoSansCJK-Bold.ttc"

BLUE  = (37, 99, 235, 255)
BLUEL = (59, 130, 246, 255)
WHITE = (255, 255, 255, 255)
GRAD1 = (59, 130, 246)
GRAD2 = (29, 78, 216)

def make_icon(size):
    img  = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    pad = max(2, size // 16)
    r   = size // 2 - pad

    # 배경 원 — 그라데이션 느낌 (2단 레이어)
    cx, cy = size // 2, size // 2
    draw.ellipse([cx-r, cy-r, cx+r, cy+r], fill=GRAD2)
    r2 = int(r * 0.88)
    draw.ellipse([cx-r2, cy-r2, cx+r2, cy+r2], fill=GRAD1)

    # 핀 아이콘 (삼각 핀 모양)
    pr  = int(r * 0.45)
    ph  = int(r * 0.22)
    py  = cy - int(r * 0.12)
    # 핀 원
    draw.ellipse([cx-pr, py-pr, cx+pr, py+pr], fill=WHITE)
    # 핀 꼬리 (삼각형)
    tx = cx
    ty = cy + int(r * 0.45)
    draw.polygon([
        (cx - int(pr * 0.45), py + int(pr * 0.7)),
        (cx + int(pr * 0.45), py + int(pr * 0.7)),
        (tx, ty),
    ], fill=WHITE)
    # 핀 내부 원 (파란색)
    ir = int(pr * 0.5)
    draw.ellipse([cx-ir, py-ir, cx+ir, py+ir], fill=GRAD1)

    # 한글 "담" 텍스트 — 핀 내부에
    if size >= 48:
        fs = max(8, int(pr * 0.72))
        try:
            font = ImageFont.truetype(FONT_PATH, fs, index=1)
        except Exception:
            font = ImageFont.load_default()
        bb = draw.textbbox((0,0), "담", font=font)
        tw = bb[2] - bb[0]
        th = bb[3] - bb[1]
        draw.text((cx - tw//2 - bb[0], py - th//2 - bb[1]), "담", font=font, fill=WHITE)

    return img

for sz in (16, 48, 128):
    icon = make_icon(sz)
    icon.save(f"icons/icon{sz}.png")
    print(f"✅ icon{sz}.png 생성")

print("\n완료! icons/ 폴더에 아이콘 3종 생성")
