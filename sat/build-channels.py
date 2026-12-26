# Builds sat/app/channels.js from your satellite list (xlsx) and the free iptv-org Persian lists.
# Run: python3 -I sat/build-channels.py <xlsx> <fas.m3u> <ir.m3u>
import sys, re, html, json, zipfile
xlsx, m3us = sys.argv[1], sys.argv[2:]

def norm(s):
    s = html.unescape(s).lower()
    s = re.sub(r'\(.*?\)|\[.*?\]', ' ', s)
    s = re.sub(r'\b(tv|hd|sd|channel|network|persian|farsi|fa)\b', ' ', s)
    return re.sub(r'[^a-z0-9\u0600-\u06ff]+', '', s)

z = zipfile.ZipFile(xlsx)
sh = z.read('xl/worksheets/sheet1.xml').decode()
rows = []
for r in re.findall(r'<row[^>]*>(.*?)</row>', sh, re.S):
    cells = []
    for attrs, body in re.findall(r'<c ([^>]*?)(?:/>|>(.*?)</c>)', r, re.S):
        v = re.search(r'<v>(.*?)</v>', body or '')
        cells.append(html.unescape(v.group(1) if v else re.sub('<[^>]+>', '', body or '')))
    rows.append(cells)
head, rows = rows[0], rows[1:]

online = {}
for f in m3us:
    lines = open(f, encoding='utf-8').read().splitlines()
    for i, l in enumerate(lines):
        if not l.startswith('#EXTINF'): continue
        name = l.rsplit(',', 1)[-1].strip()
        logo = re.search(r'tvg-logo="([^"]*)"', l)
        j = i + 1
        while j < len(lines) and lines[j].startswith('#'): j += 1
        if j >= len(lines): continue
        e = online.setdefault(norm(name), {'name': name, 'urls': [], 'logo': ''})
        u = lines[j].strip()
        # The TV can't play DASH (.mpd) streams.
        if '.mpd' not in u.lower() and u not in e['urls']: e['urls'].append(u)
        if logo and not e['logo']: e['logo'] = logo.group(1)

def find(name):
    n = norm(name)
    if n in online: return n
    c = [k for k in online if k and (k.startswith(n) or n.startswith(k)) and min(len(k), len(n)) >= 4]
    return c[0] if c else None

out, seen, used = [], {}, set()
for r in rows:
    r += [''] * (10 - len(r))
    name, cat, sat, pos, freq, pol, sr = r[0].strip(), r[1].strip(), r[2], r[3], r[4], r[5], r[6]
    key = norm(name) or name.lower()
    tp = '%s %s %s %s/%s' % (sat, pos, freq, pol, sr)
    if key in seen:
        if tp not in out[seen[key]]['sat']: out[seen[key]]['sat'].append(tp)
        continue
    k = find(name)
    if k: used.add(k)
    seen[key] = len(out)
    out.append({'n': name, 'c': cat.split(' (')[0], 'sat': [tp], 'u': online[k]['urls'] if k else [], 'l': online[k]['logo'] if k else '', 'k': k or norm(name)})
# Free Persian channels online that aren't in your list go in their own group.
extra = 0
for k, e in sorted(online.items(), key=lambda x: x[1]['name'].lower()):
    if k in used or not e['urls']: continue
    out.append({'n': e['name'], 'c': 'More online channels', 'sat': [], 'u': e['urls'], 'l': e['logo'], 'k': k})
    extra += 1
js = '// Made by build-channels.py from your satellite list and iptv-org. n=name c=category sat=dish transponders u=internet streams l=logo k=match key\nvar CHANNELS = ' + json.dumps(out, ensure_ascii=False, separators=(',', ':')) + ';\n'
open('sat/app/channels.js', 'w', encoding='utf-8').write(js)
mine = [c for c in out if c['sat']]
print(len(mine), 'channels from your list,', sum(1 for c in mine if c['u']), 'of them online;', extra, 'more online channels;', len(js) // 1024, 'KB')
