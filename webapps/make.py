# Makes one small TV app per website. Each icon opens the site in the phone browser, shown on the TV by 4lii TV.
import json, os, subprocess, glob, sys
JAVA = glob.glob(os.path.expanduser('~/.local/share/tvapp-tools/jdk-17*/bin/java'))[0]
SITES = [
    ('instagram', 'Instagram', 'https://www.instagram.com', '#c13584', 'IG'),
    ('tiktok', 'TikTok', 'https://www.tiktok.com', '#111111', 'TT'),
    ('spotify', 'Spotify', 'https://open.spotify.com', '#1db954', 'S'),
    ('github', 'GitHub', 'https://github.com', '#24292f', 'GH'),
    ('telegram', 'Telegram', 'https://web.telegram.org/k/', '#229ed9', 'T'),
    ('aparat', 'Aparat', 'https://www.aparat.com', '#df0f50', 'A'),
    ('filimo', 'Filimo', 'https://www.filimo.com', '#f5a623', 'F'),
    ('claudeai', 'Claude', 'https://claude.ai', '#d97757', 'C'),
    ('ytmusic', 'YouTube Music', 'https://music.youtube.com', '#ff0000', 'YM'),
    ('soundcloud', 'SoundCloud', 'https://soundcloud.com', '#ff5500', 'SC'),
    ('twitch', 'Twitch', 'https://www.twitch.tv', '#9146ff', 'TW'),
    ('namava', 'Namava', 'https://www.namava.ir', '#e4185d', 'N'),
    ('telewebion', 'Telewebion', 'https://telewebion.com', '#1565c0', 'TV'),
    ('digikala', 'Digikala', 'https://www.digikala.com', '#ef394e', 'D'),
]
PAGE = '''<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>%(title)s</title>
<style>body{margin:0;width:1280px;height:720px;background:%(color)s;color:#fff;font:30px Arial,sans-serif;display:flex;display:-webkit-flex;align-items:center;-webkit-align-items:center;justify-content:center;-webkit-justify-content:center;text-align:center}small{display:block;font-size:22px;opacity:.8;margin-top:12px}</style>
</head><body><div id="m">Opening %(title)s through the phone…</div>
<script>
// Hands the site to 4lii TV, which shows it from the phone browser, then closes this launcher.
(function () {
  var params = { site: %(url)s };
  try {
    var b = new PalmServiceBridge();
    b.onservicecallback = function (msg) {
      var r = {}; try { r = JSON.parse(msg); } catch (e) {}
      if (r.returnValue === false) { document.getElementById('m').innerHTML = '4lii TV is not installed.<small>Install com.alii.home first.</small>'; return; }
      setTimeout(function () { try { window.close(); } catch (e) {} }, 800);
    };
    b.call('luna://com.webos.applicationManager/launch', JSON.stringify({ id: 'com.alii.home', params: params }));
    window.keepBridge = b;
  } catch (e) { document.getElementById('m').innerHTML = 'This only works on the TV.'; }
})();
</script></body></html>
'''
here = os.path.dirname(os.path.abspath(__file__))
for key, title, url, color, label in SITES:
    d = os.path.join(here, key, 'app'); os.makedirs(d, exist_ok=True)
    json.dump({'id': 'com.alii.w.' + key, 'version': '1.0.0', 'vendor': 'Alii', 'type': 'web', 'main': 'index.html',
               'title': title, 'icon': 'icon.png', 'largeIcon': 'largeIcon.png', 'resolution': '1280x720', 'disableBackHistoryAPI': True},
              open(os.path.join(d, 'appinfo.json'), 'w'), indent=2)
    open(os.path.join(d, 'index.html'), 'w', encoding='utf-8').write(PAGE % {'title': title, 'color': color, 'url': json.dumps(url)})
    for name, size in (('icon.png', 80), ('largeIcon.png', 130)):
        subprocess.check_call([JAVA, os.path.join(here, '..', 'tools', 'Icon.java'), os.path.join(d, name), str(size), color, label])
    print('made', 'com.alii.w.' + key, '->', url)

# Replace the plain placeholder icons with the designed logos, banners and launch screens.
subprocess.check_call([sys.executable, os.path.join(here, "..", "tools", "brand.py"), "webapps/"])
