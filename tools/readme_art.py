"""Draws the project's own artwork for GitHub: docs/logo.png, docs/banner.png (social preview) and docs/apps.png.
Run: python3 -I tools/readme_art.py
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import brand
from brand import Image, ImageDraw, ImageFont, logo, backdrop, shadow_paste, fit_font, FONT_BLACK, FONT_BOLD, FONT_MED

OUT = os.path.join(brand.ROOT, 'docs')
HOME = [a for a in brand.APPS if a[0] == 'home/app'][0]
STOPS = HOME[2]


def banner():
    w, h = 1280, 640
    b = backdrop(STOPS, w, h); d = ImageDraw.Draw(b)
    lg = logo(brand.g_home, STOPS, 260)
    shadow_paste(b, lg, 110, 190, blur=20, off=12)
    d.text((430, 300), '4lii TV', font=ImageFont.truetype(FONT_BLACK, 120), fill=(255, 255, 255), anchor='ls')
    d.text((434, 370), 'Apps for older LG webOS TVs', font=fit_font(FONT_MED, 'Apps for older LG webOS TVs', 46, 780), fill=(255, 255, 255, 225), anchor='ls')
    d.text((434, 424), 'with an old Android phone as the helper', font=fit_font(FONT_MED, 'with an old Android phone as the helper', 34, 780), fill=(255, 255, 255, 160), anchor='ls')
    d.rounded_rectangle([434, 456, 534, 464], radius=4, fill=brand.rgb(STOPS[-1]) + (255,))
    # a row of the apps' own icons along the bottom
    pick = [a for a in brand.APPS if not a[0].startswith('webapps/') and a[0] not in ('home/app', 'spotify/app', 'spotify-test/app')]
    x = 434
    for a in pick[:11]:
        ic = logo(a[1], a[2], 56)
        b.alpha_composite(ic, (x, 520)); x += 70
    return b.convert('RGB')


def apps_sheet():
    pick = [a for a in brand.APPS if a[0] not in ('spotify/app', 'spotify-test/app') and os.path.isdir(os.path.join(brand.ROOT, a[0]))]
    cols, cw, ch = 6, 210, 200
    rows = (len(pick) + cols - 1) // cols
    w, h = cols * cw + 60, rows * ch + 60
    b = backdrop(STOPS, w, h); d = ImageDraw.Draw(b)
    f = ImageFont.truetype(FONT_BOLD, 22)
    for i, a in enumerate(pick):
        cx, cy = 30 + (i % cols) * cw + cw // 2, 30 + (i // cols) * ch
        ic = logo(a[1], a[2], 120)
        shadow_paste(b, ic, cx - 60, cy + 12, blur=10, off=6, alpha=.5)
        d.text((cx, cy + 168), a[3], font=fit_font(FONT_BOLD, a[3], 22, cw - 16), fill=(255, 255, 255, 235), anchor='ms')
    return b.convert('RGB')


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    logo(brand.g_home, STOPS, 512).save(os.path.join(OUT, 'logo.png'), optimize=True)
    banner().save(os.path.join(OUT, 'banner.png'), optimize=True)
    apps_sheet().save(os.path.join(OUT, 'apps.png'), optimize=True)
    print('docs/logo.png, docs/banner.png, docs/apps.png')
