#!/usr/bin/env python3
"""Draws the logo, banner and launch screen of every 4lii TV app and points appinfo.json at them.

Writes into each app folder:
  icon.png (80x80), largeIcon.png (130x130)  - launcher logo
  banner.jpg (1920x1080)                     - appinfo bgImage, the app's background banner
  splash.jpg (1920x1080)                     - appinfo splashBackground, shown while the app opens
Run from tv-apps/:  python3 tools/brand.py   (run it again after webapps/make.py)
"""
import json, math, os, sys
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
F = '/usr/share/fonts/truetype/inter-zorin-os/Inter-'
FONT_BLACK, FONT_BOLD, FONT_MED = F + 'Black.ttf', F + 'Bold.ttf', F + 'Medium.ttf'

def rgb(h):
    h = h.lstrip('#'); return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))

def mix(a, b, t):
    return tuple(int(round(a[i] + (b[i] - a[i]) * t)) for i in range(3))

def gradient(w, h, stops, angle=45):
    """Linear gradient across the box; stops = list of hex colours, evenly spaced."""
    cols = [rgb(s) for s in stops]
    a = math.radians(angle); dx, dy = math.cos(a), math.sin(a)
    # project corners to find the range
    ps = [x * dx + y * dy for x in (0, w) for y in (0, h)]
    lo, hi = min(ps), max(ps)
    small = Image.new('RGB', (64, 64))
    px = small.load()
    for j in range(64):
        for i in range(64):
            t = ((i / 63 * w) * dx + (j / 63 * h) * dy - lo) / (hi - lo)
            t = min(max(t, 0), 1) * (len(cols) - 1)
            k = min(int(t), len(cols) - 2)
            px[i, j] = mix(cols[k], cols[k + 1], t - k)
    return small.resize((w, h), Image.BICUBIC)

# ---------- glyphs: drawn white on a transparent layer, in a unit box scaled to s ----------

def G(s):
    im = Image.new('RGBA', (s, s), (0, 0, 0, 0)); return im, ImageDraw.Draw(im)

W = (255, 255, 255, 255)

def P(s, *pts):
    return [(x * s, y * s) for x, y in pts]

def g_home(s):
    im, d = G(s); lw = int(s * .065)
    d.rounded_rectangle([s * .17, s * .24, s * .83, s * .70], radius=s * .07, outline=W, width=lw)
    d.line(P(s, (.38, .80), (.62, .80)), fill=W, width=lw)
    d.line(P(s, (.5, .70), (.5, .80)), fill=W, width=lw)
    f = ImageFont.truetype(FONT_BLACK, int(s * .34))
    d.text((s * .5, s * .47), '4', font=f, fill=W, anchor='mm')
    return im

def g_files(s):
    im, d = G(s)
    d.polygon(P(s, (.16, .28), (.42, .28), (.50, .36), (.16, .36)), fill=W)
    d.rounded_rectangle([s * .16, s * .33, s * .84, s * .74], radius=s * .06, fill=W)
    d.rounded_rectangle([s * .16, s * .42, s * .84, s * .74], radius=s * .06, fill=(255, 255, 255, 200))
    return im

def g_player(s):
    im, d = G(s)
    d.ellipse([s * .17, s * .17, s * .83, s * .83], outline=W, width=int(s * .06))
    d.polygon(P(s, (.42, .34), (.68, .5), (.42, .66)), fill=W)
    return im

def g_web(s):
    im, d = G(s); lw = int(s * .045)
    d.ellipse([s * .18, s * .18, s * .82, s * .82], outline=W, width=lw)
    d.ellipse([s * .36, s * .18, s * .64, s * .82], outline=W, width=lw)
    d.line(P(s, (.5, .18), (.5, .82)), fill=W, width=lw)
    d.line(P(s, (.2, .4), (.8, .4)), fill=W, width=lw)
    d.line(P(s, (.2, .6), (.8, .6)), fill=W, width=lw)
    return im

def g_sat(s):
    im, d = G(s); lw = int(s * .05)
    dish = Image.new('RGBA', (s, s), (0, 0, 0, 0)); dd = ImageDraw.Draw(dish)
    dd.chord([s * .14, s * .22, s * .74, s * .82], 0, 180, fill=W)
    dish = dish.rotate(35, center=(s * .44, s * .52), resample=Image.BICUBIC)
    im.alpha_composite(dish); d = ImageDraw.Draw(im)
    d.line(P(s, (.46, .5), (.62, .34)), fill=W, width=lw)
    d.ellipse([s * .59, s * .29, s * .67, s * .37], fill=W)
    for r in (.12, .22):
        d.arc([s * (.63 - r), s * (.33 - r), s * (.63 + r), s * (.33 + r)], 270, 360, fill=W, width=lw)
    d.polygon(P(s, (.36, .70), (.52, .70), (.58, .84), (.30, .84)), fill=W)
    return im

def g_probe(s):
    im, d = G(s)
    for i, h in enumerate((.18, .34, .5, .3, .42, .22)):
        x = .2 + i * .11
        d.rounded_rectangle([s * x, s * (.5 - h / 2), s * (x + .06), s * (.5 + h / 2)], radius=s * .03, fill=W)
    return im

def g_aparat(s):
    im, d = G(s)
    d.rounded_rectangle([s * .16, s * .24, s * .84, s * .76], radius=s * .08, outline=W, width=int(s * .055))
    for x in (.25, .37, .49, .61, .73):
        d.rounded_rectangle([s * (x - .03), s * .29, s * (x + .03), s * .34], radius=s * .012, fill=W)
        d.rounded_rectangle([s * (x - .03), s * .66, s * (x + .03), s * .71], radius=s * .012, fill=W)
    d.polygon(P(s, (.43, .41), (.6, .5), (.43, .59)), fill=W)
    return im

def g_filimo(s):
    im, d = G(s)
    d.rounded_rectangle([s * .18, s * .42, s * .82, s * .80], radius=s * .05, fill=W)
    top = Image.new('RGBA', (s, s), (0, 0, 0, 0)); td = ImageDraw.Draw(top)
    td.rounded_rectangle([s * .18, s * .26, s * .82, s * .37], radius=s * .03, fill=W)
    for x in (.26, .42, .58, .74):
        td.polygon(P(s, (x, .26), (x + .08, .26), (x + .02, .37), (x - .06, .37)), fill=(0, 0, 0, 0))
    top = top.rotate(12, center=(s * .18, s * .37), resample=Image.BICUBIC)
    im.alpha_composite(top); d = ImageDraw.Draw(im)
    d.polygon(P(s, (.44, .52), (.6, .61), (.44, .70)), fill=(0, 0, 0, 0))
    return im

def g_instagram(s):
    im, d = G(s); lw = int(s * .065)
    d.rounded_rectangle([s * .2, s * .2, s * .8, s * .8], radius=s * .17, outline=W, width=lw)
    d.ellipse([s * .36, s * .36, s * .64, s * .64], outline=W, width=lw)
    d.ellipse([s * .655, s * .285, s * .715, s * .345], fill=W)
    return im

def note(s, col):
    im, d = G(s)
    lw = s * .085
    d.rounded_rectangle([s * .52 - lw / 2, s * .2, s * .52 + lw / 2, s * .66], radius=lw / 2, fill=col)
    d.ellipse([s * .27, s * .54, s * .52 + lw / 2, s * .8], outline=col, width=int(lw))
    d.arc([s * .52, s * .02, s * .78, s * .36], 90, 180, fill=col, width=int(lw))
    return im

def g_tiktok(s):
    im = Image.new('RGBA', (s, s), (0, 0, 0, 0))
    im.alpha_composite(note(s, (37, 244, 238, 255)), (-int(s * .025), -int(s * .02)))
    im.alpha_composite(note(s, (254, 44, 85, 255)), (int(s * .025), int(s * .02)))
    im.alpha_composite(note(s, W))
    return im

def g_spotify(s):
    im, d = G(s)
    d.ellipse([s * .16, s * .16, s * .84, s * .84], fill=W)
    hole = (0, 0, 0, 0)
    for y, r, w in ((.33, .32, .07), (.46, .25, .06), (.575, .18, .05)):
        d.arc([s * (.5 - r), s * (y - r * .02), s * (.5 + r), s * (y + r * 1.1)], 200, 340, fill=hole, width=int(s * w))
    return im

def g_github(s):
    im, d = G(s); lw = int(s * .07)
    d.line(P(s, (.34, .32), (.18, .5), (.34, .68)), fill=W, width=lw, joint='curve')
    d.line(P(s, (.66, .32), (.82, .5), (.66, .68)), fill=W, width=lw, joint='curve')
    d.line(P(s, (.56, .26), (.44, .74)), fill=W, width=lw)
    for x, y in ((.34, .32), (.34, .68), (.66, .32), (.66, .68), (.18, .5), (.82, .5), (.56, .26), (.44, .74)):
        d.ellipse([s * x - lw / 2, s * y - lw / 2, s * x + lw / 2, s * y + lw / 2], fill=W)
    return im

def g_telegram(s):
    im, d = G(s)
    d.polygon(P(s, (.17, .49), (.80, .24), (.70, .76), (.49, .62), (.42, .74), (.40, .58)), fill=W)
    d.line(P(s, (.40, .58), (.70, .34)), fill=(255, 255, 255, 150), width=int(s * .025))
    return im

def g_claude(s):
    im, d = G(s)
    c = s * .5
    for i in range(12):
        a = math.radians(i * 30 + 8)
        L = s * (.33 if i % 2 == 0 else .25)
        w = s * .075
        x2, y2 = c + math.cos(a) * L, c + math.sin(a) * L
        d.line([(c, c), (x2, y2)], fill=W, width=int(w))
        d.ellipse([x2 - w / 2, y2 - w / 2, x2 + w / 2, y2 + w / 2], fill=W)
    d.ellipse([c - s * .07, c - s * .07, c + s * .07, c + s * .07], fill=W)
    return im

def g_connect(s):
    im, d = G(s); lw = int(s * .05)
    d.rounded_rectangle([s * .2, s * .16, s * .56, s * .84], radius=s * .07, outline=W, width=lw)
    d.ellipse([s * .27, s * .45, s * .49, s * .67], outline=W, width=lw)
    d.ellipse([s * .345, s * .25, s * .415, s * .32], fill=W)
    for r in (.14, .24):
        d.arc([s * (.56 - r), s * (.5 - r), s * (.56 + r), s * (.5 + r)], 300, 60, fill=W, width=lw)
    return im

def g_reel(s):
    im, d = G(s)
    d.ellipse([s * .16, s * .16, s * .76, s * .76], fill=W)
    c, r = .46, .19
    for i in range(5):
        a = math.radians(i * 72 - 90)
        x, y = c + math.cos(a) * r, c + math.sin(a) * r
        d.ellipse([s * (x - .075), s * (y - .075), s * (x + .075), s * (y + .075)], fill=(0, 0, 0, 0))
    d.ellipse([s * (c - .035), s * (c - .035), s * (c + .035), s * (c + .035)], fill=(0, 0, 0, 0))
    d.line(P(s, (.6, .74), (.86, .74)), fill=W, width=int(s * .06))
    return im

def g_ytmusic(s):
    im, d = G(s)
    d.ellipse([s * .17, s * .17, s * .83, s * .83], outline=W, width=int(s * .05))
    d.ellipse([s * .29, s * .29, s * .71, s * .71], outline=W, width=int(s * .035))
    d.polygon(P(s, (.44, .39), (.6, .5), (.44, .61)), fill=W)
    return im

def g_soundcloud(s):
    im, d = G(s)
    d.ellipse([s * .42, s * .34, s * .76, s * .68], fill=W)
    d.ellipse([s * .62, s * .46, s * .84, s * .68], fill=W)
    d.rectangle([s * .5, s * .52, s * .74, s * .68], fill=W)
    for i, h in enumerate((.12, .18, .22, .26)):
        x = .17 + i * .065
        d.rounded_rectangle([s * x, s * (.68 - h), s * (x + .035), s * .68], radius=s * .017, fill=W)
    return im

def g_twitch(s):
    im, d = G(s)
    d.polygon(P(s, (.24, .18), (.8, .18), (.8, .56), (.64, .72), (.5, .72), (.4, .82), (.4, .72), (.24, .72)), fill=W)
    d.polygon(P(s, (.32, .26), (.72, .26), (.72, .53), (.61, .64), (.32, .64)), fill=(0, 0, 0, 0))
    for x in (.46, .6):
        d.rounded_rectangle([s * x, s * .34, s * (x + .055), s * .5], radius=s * .02, fill=W)
    return im

def g_namava(s):
    im, d = G(s)
    d.rounded_rectangle([s * .18, s * .26, s * .82, s * .74], radius=s * .1, outline=W, width=int(s * .05))
    d.polygon(P(s, (.43, .38), (.62, .5), (.43, .62)), fill=W)
    d.ellipse([s * .7, s * .14, s * .86, s * .3], fill=W)
    return im

def g_telewebion(s):
    im, d = G(s); lw = int(s * .05)
    d.rounded_rectangle([s * .16, s * .34, s * .84, s * .78], radius=s * .07, outline=W, width=lw)
    d.line(P(s, (.38, .18), (.5, .32), (.64, .16)), fill=W, width=lw, joint='curve')
    d.ellipse([s * .3, s * .46, s * .7, s * .68], fill=None)
    d.text((s * .5, s * .565), 'LIVE', font=ImageFont.truetype(FONT_BLACK, int(s * .13)), fill=W, anchor='mm')
    return im

def g_digikala(s):
    im, d = G(s)
    d.rounded_rectangle([s * .2, s * .34, s * .8, s * .82], radius=s * .07, fill=W)
    d.arc([s * .34, s * .16, s * .66, s * .5], 180, 360, fill=W, width=int(s * .05))
    d.ellipse([s * .36, s * .42, s * .42, s * .48], fill=(0, 0, 0, 0))
    d.ellipse([s * .58, s * .42, s * .64, s * .48], fill=(0, 0, 0, 0))
    return im

def g_calendar(s):
    im, d = G(s); C0 = (0, 0, 0, 0)
    d.rounded_rectangle([s * .18, s * .22, s * .82, s * .8], radius=s * .08, fill=W)
    d.rectangle([s * .18, s * .36, s * .82, s * .4], fill=C0)
    for x in (.33, .67):
        d.rounded_rectangle([s * (x - .03), s * .14, s * (x + .03), s * .3], radius=s * .03, fill=W)
    # crescent moon cut into the page
    d.ellipse([s * .36, s * .46, s * .64, s * .74], fill=C0)
    d.ellipse([s * .44, s * .43, s * .7, s * .69], fill=W)
    return im

def g_weather(s):
    im, d = G(s)
    d.ellipse([s * .46, s * .16, s * .8, s * .5], fill=(255, 213, 79, 255))
    d.ellipse([s * .3, s * .38, s * .58, s * .66], fill=W)
    d.ellipse([s * .48, s * .32, s * .78, s * .62], fill=W)
    d.ellipse([s * .16, s * .5, s * .38, s * .72], fill=W)
    d.ellipse([s * .66, s * .5, s * .86, s * .72], fill=W)
    d.rectangle([s * .27, s * .56, s * .76, s * .72], fill=W)
    return im

def g_photos(s):
    im, d = G(s); lw = int(s * .05)
    d.rounded_rectangle([s * .16, s * .22, s * .84, s * .78], radius=s * .06, outline=W, width=lw)
    d.polygon(P(s, (.22, .72), (.42, .46), (.56, .62), (.64, .54), (.78, .72)), fill=W)
    d.ellipse([s * .62, s * .3, s * .74, s * .42], fill=W)
    return im

def g_gamepad(s):
    im, d = G(s); C0 = (0, 0, 0, 0)
    d.rounded_rectangle([s * .14, s * .32, s * .86, s * .68], radius=s * .18, fill=W)
    d.ellipse([s * .14, s * .44, s * .4, s * .8], fill=W)
    d.ellipse([s * .6, s * .44, s * .86, s * .8], fill=W)
    d.rectangle([s * .26, s * .46, s * .38, s * .5], fill=C0)
    d.rectangle([s * .3, s * .42, s * .34, s * .54], fill=C0)
    for cx, cy in ((.66, .43), (.72, .5), (.6, .5), (.66, .57)):
        d.ellipse([s * (cx - .025), s * (cy - .025), s * (cx + .025), s * (cy + .025)], fill=C0)
    return im

def g_today(s):
    # a dashboard: one wide tile with a sun, three small tiles
    im, d = G(s)
    d.rounded_rectangle([s * .16, s * .18, s * .84, s * .46], radius=s * .06, fill=W)
    d.ellipse([s * .24, s * .24, s * .4, s * .40], fill=(255, 193, 7, 255))
    for x0 in (.16, .39, .62):
        d.rounded_rectangle([s * x0, s * .54, s * (x0 + .22), s * .82], radius=s * .05, fill=W)
    return im

def g_ambient(s):
    # crescent moon over three soft waves
    im, d = G(s); C0 = (0, 0, 0, 0); lw = int(s * .055)
    d.ellipse([s * .3, s * .14, s * .62, s * .46], fill=W)
    d.ellipse([s * .4, s * .1, s * .7, s * .4], fill=C0)
    for i, y in enumerate((.56, .68, .8)):
        pts = [(s * (.16 + .68 * t / 40), s * y + s * .035 * math.sin(t / 40 * 2 * math.pi * 2 + i)) for t in range(41)]
        d.line(pts, fill=W, width=lw, joint='curve')
    return im

def g_screentime(s):
    # an hourglass
    im, d = G(s); lw = int(s * .05)
    d.rounded_rectangle([s * .28, s * .14, s * .72, s * .2], radius=s * .03, fill=W)
    d.rounded_rectangle([s * .28, s * .8, s * .72, s * .86], radius=s * .03, fill=W)
    d.line([(s * .34, s * .2), (s * .5, s * .5), (s * .34, s * .8)], fill=W, width=lw, joint='curve')
    d.line([(s * .66, s * .2), (s * .5, s * .5), (s * .66, s * .8)], fill=W, width=lw, joint='curve')
    d.polygon(P(s, (.42, .8), (.5, .64), (.58, .8)), fill=W)
    d.polygon(P(s, (.43, .32), (.57, .32), (.5, .44)), fill=W)
    return im

APPS = [
    # folder, glyph, gradient stops, title, subtitle
    ('today/app', g_today, ['#ffca28', '#ff7043', '#c2185b'], 'Today', 'Your day at a glance: weather, prayers, events, clocks'),
    ('ambient/app', g_ambient, ['#4db6ac', '#26667a', '#1a2a5e'], 'Ambient', 'Rain, sea and fire sounds for sleep or study'),
    ('screentime/app', g_screentime, ['#9fa8ff', '#5c6bc0', '#283593'], 'Screen Time', 'Daily TV limits and bedtime, kept by your phone'),
    ('calendar/app', g_calendar, ['#7986cb', '#3949ab', '#1a237e'], 'Calendar', 'Persian calendar, holidays and prayer times'),
    ('weather/app', g_weather, ['#4fc3f7', '#1e88e5', '#0d47a1'], 'Weather', 'Forecast and air quality for your city'),
    ('photos/app', g_photos, ['#ffb74d', '#f06292', '#7b1fa2'], 'Photo Frame', 'A slideshow of your USB photos with the clock'),
    ('gamepad/app', g_gamepad, ['#9ccc65', '#43a047', '#1b5e20'], 'Controller Check', 'See if a gamepad and cloud gaming work on this TV'),
    ('home/app', g_home, ['#5c6bc0', '#1e88e5', '#00acc1'], '4lii TV', 'Your apps, the phone browser and Claude in one place'),
    ('files/app', g_files, ['#ffca28', '#fb8c00', '#f4511e'], 'Files', 'Browse the USB stick: videos, music and pictures'),
    ('player/app', g_player, ['#ec407a', '#e53935', '#8e24aa'], 'Player', 'Play videos and music from USB or the web'),
    ('web/app', g_web, ['#26a69a', '#00897b', '#1e88e5'], 'Web', 'Your favourite sites, one click away'),
    ('sat/app', g_sat, ['#26c6da', '#0f8ca3', '#0b4f6c'], 'Persian Satellite', 'Free Persian channels, live over the internet'),
    ('spotify/app', g_connect, ['#1ed760', '#14833b', '#0b3d1f'], 'Spotify Connect', 'Choose "4lii TV" in Spotify on your phone'),
    ('spotify-test/app', g_probe, ['#78909c', '#455a64', '#263238'], 'Spotify test', 'Checks what this TV can run'),
    ('webapps/aparat/app', g_aparat, ['#ff4f7f', '#ed145b', '#a3003a'], 'Aparat', 'Opens on the phone browser'),
    ('webapps/filimo/app', g_filimo, ['#ffd54f', '#ffb300', '#f57c00'], 'Filimo', 'Opens on the phone browser'),
    ('webapps/instagram/app', g_instagram, ['#feda75', '#fa7e1e', '#d62976', '#962fbf', '#4f5bd5'], 'Instagram', 'Opens on the phone browser'),
    ('webapps/tiktok/app', g_tiktok, ['#2a2a2e', '#111114', '#000000'], 'TikTok', 'Opens on the phone browser'),
    ('webapps/spotify/app', g_spotify, ['#3be477', '#1ed760', '#128c3f'], 'Spotify', 'Opens on the phone browser'),
    ('webapps/github/app', g_github, ['#3d444d', '#24292f', '#0d1117'], 'GitHub', 'Opens on the phone browser'),
    ('webapps/telegram/app', g_telegram, ['#5ec5f0', '#2aabee', '#1d8fcf'], 'Telegram', 'Opens on the phone browser'),
    ('webapps/ytmusic/app', g_ytmusic, ['#ff4e45', '#e00000', '#9c0000'], 'YouTube Music', 'Opens on the phone browser'),
    ('webapps/soundcloud/app', g_soundcloud, ['#ff8a3d', '#ff5500', '#d93d00'], 'SoundCloud', 'Opens on the phone browser'),
    ('webapps/twitch/app', g_twitch, ['#a970ff', '#9146ff', '#5c16c5'], 'Twitch', 'Opens on the phone browser'),
    ('webapps/namava/app', g_namava, ['#ff4f86', '#e4185d', '#a10d40'], 'Namava', 'Opens on the phone browser'),
    ('webapps/telewebion/app', g_telewebion, ['#42a5f5', '#1565c0', '#0d3c7a'], 'Telewebion', 'Opens on the phone browser'),
    ('webapps/digikala/app', g_digikala, ['#ff6170', '#ef394e', '#b81d30'], 'Digikala', 'Opens on the phone browser'),
    ('webapps/claudeai/app', g_claude, ['#e8957a', '#d97757', '#b4542f'], 'Claude', 'Opens claude.ai on the phone browser'),
]

def logo(glyph, stops, size, ss=4):
    S = size * ss
    tile = gradient(S, S, stops).convert('RGBA')
    # soft light from the top
    hl = Image.new('RGBA', (S, S), (0, 0, 0, 0)); hd = ImageDraw.Draw(hl)
    hd.ellipse([-S * .3, -S * .9, S * 1.3, S * .45], fill=(255, 255, 255, 38))
    tile.alpha_composite(hl)
    g = glyph(S)
    sh = Image.new('RGBA', (S, S), (0, 0, 0, 0)); sh.putalpha(g.getchannel('A').point(lambda a: a * 0.35))
    sh = sh.filter(ImageFilter.GaussianBlur(S * .02))
    tile.alpha_composite(sh, (0, int(S * .02)))
    tile.alpha_composite(g)
    mask = Image.new('L', (S, S), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, S - 1, S - 1], radius=S * .22, fill=255)
    out = Image.new('RGBA', (S, S), (0, 0, 0, 0)); out.paste(tile, (0, 0), mask)
    return out.resize((size, size), Image.LANCZOS)

def backdrop(stops, w=1920, h=1080):
    c = [rgb(x) for x in stops]
    base = gradient(w, h, ['#%02x%02x%02x' % mix(c[0], (8, 10, 16), .55), '#%02x%02x%02x' % mix(c[-1], (5, 6, 10), .8), '#07080c'], angle=25).convert('RGBA')
    glow = Image.new('RGBA', (w // 4, h // 4), (0, 0, 0, 0)); gd = ImageDraw.Draw(glow)
    for (x, y, r, col, a) in ((.18, .25, .38, c[0], 120), (.85, .9, .45, c[-1], 90), (.62, .1, .22, c[len(c) // 2], 60)):
        gd.ellipse([w / 4 * x - w / 4 * r, h / 4 * y - w / 4 * r, w / 4 * x + w / 4 * r, h / 4 * y + w / 4 * r], fill=col + (a,))
    glow = glow.filter(ImageFilter.GaussianBlur(w / 4 * .09)).resize((w, h), Image.BICUBIC)
    base.alpha_composite(glow)
    # thin diagonal lines for texture
    ln = Image.new('RGBA', (w, h), (0, 0, 0, 0)); ld = ImageDraw.Draw(ln)
    for i in range(-h, w, 48):
        ld.line([(i, h), (i + h, 0)], fill=(255, 255, 255, 7), width=2)
    base.alpha_composite(ln)
    return base

def shadow_paste(base, im, x, y, blur=28, off=18, alpha=0.55):
    sh = Image.new('RGBA', im.size, (0, 0, 0, 0)); sh.putalpha(im.getchannel('A').point(lambda a: int(a * alpha)))
    pad = blur * 3
    big = Image.new('RGBA', (im.width + pad * 2, im.height + pad * 2), (0, 0, 0, 0)); big.alpha_composite(sh, (pad, pad))
    big = big.filter(ImageFilter.GaussianBlur(blur))
    base.alpha_composite(big, (x - pad, y - pad + off))
    base.alpha_composite(im, (x, y))

def fit_font(path, text, size, maxw):
    while size > 20:
        f = ImageFont.truetype(path, size)
        if f.getlength(text) <= maxw: return f
        size -= 4
    return ImageFont.truetype(path, size)

def banner(glyph, stops, title, sub):
    b = backdrop(stops); d = ImageDraw.Draw(b)
    lg = logo(glyph, stops, 420)
    shadow_paste(b, lg, 200, 330)
    ft = fit_font(FONT_BLACK, title, 150, 1920 - 760 - 140)
    d.text((760, 470), title, font=ft, fill=(255, 255, 255), anchor='ls')
    fs = fit_font(FONT_MED, sub, 50, 1920 - 760 - 140)
    d.text((764, 560), sub, font=fs, fill=(255, 255, 255, 190), anchor='ls')
    acc = rgb(stops[0])
    d.rounded_rectangle([764, 620, 884, 630], radius=5, fill=acc + (255,))
    d.text((1840, 1020), '4lii TV', font=ImageFont.truetype(FONT_BOLD, 34), fill=(255, 255, 255, 110), anchor='rs')
    return b.convert('RGB')

def splash(glyph, stops, title):
    b = backdrop(stops); d = ImageDraw.Draw(b)
    lg = logo(glyph, stops, 300)
    shadow_paste(b, lg, (1920 - 300) // 2, 300)
    d.text((960, 735), title, font=fit_font(FONT_BLACK, title, 96, 1500), fill=(255, 255, 255), anchor='ms')
    d.text((960, 1020), '4lii TV', font=ImageFont.truetype(FONT_BOLD, 30), fill=(255, 255, 255, 100), anchor='ms')
    return b.convert('RGB')

def main(only=None):
    for folder, glyph, stops, title, sub in APPS:
        if only and only not in folder: continue
        d = os.path.join(ROOT, folder)
        if not os.path.isdir(d): print('skip', folder); continue
        logo(glyph, stops, 80).save(os.path.join(d, 'icon.png'), optimize=True)
        logo(glyph, stops, 130).save(os.path.join(d, 'largeIcon.png'), optimize=True)
        banner(glyph, stops, title, sub).save(os.path.join(d, 'banner.jpg'), quality=86, optimize=True, progressive=True)
        splash(glyph, stops, title).save(os.path.join(d, 'splash.jpg'), quality=86, optimize=True, progressive=True)
        p = os.path.join(d, 'appinfo.json'); a = json.load(open(p, encoding='utf-8'))
        a.update(icon='icon.png', largeIcon='largeIcon.png', bgImage='banner.jpg', splashBackground='splash.jpg', bgColor=stops[len(stops) // 2])
        json.dump(a, open(p, 'w', encoding='utf-8'), indent=2, ensure_ascii=False)
        print('ok', folder)

if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else None)
