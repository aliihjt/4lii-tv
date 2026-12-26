<p align="center">
  <img src="docs/banner.png" alt="4lii TV: apps for older LG webOS TVs" width="100%">
</p>

<p align="center">
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-5c6bc0"></a>
  <img alt="LG webOS 2+" src="https://img.shields.io/badge/LG%20webOS-2.0%2B-1e88e5">
  <img alt="Android 6+" src="https://img.shields.io/badge/Android-6%2B-00acc1">
  <img alt="No build step" src="https://img.shields.io/badge/apps-plain%20HTML%20%2B%20ES5-26a69a">
</p>

<p align="center"><a href="https://nowpayments.io/donation/aliihjt"><img src="https://img.shields.io/badge/Donate_with-crypto-F7931A?style=for-the-badge&logo=bitcoin&logoColor=white" alt="Donate with crypto" height="35"></a></p>

**4lii TV** is a set of free, open-source apps that give an old LG smart TV a second life.
It was made for a 2015 **LG 50LF651V (webOS 2)**, whose browser is too old for most of today's web,
and it uses an **old Android phone on the same Wi‑Fi** as a helper for the things the TV can't do by itself.

Everything is plain HTML and ES5 JavaScript (no frameworks, no build step), so it runs on the TV's 2015 engine.
Every app works with the remote's arrows and OK, the **Magic Remote pointer**, and a **USB or Bluetooth mouse** (point, click, scroll wheel, right click for Back).

<p align="center"><img src="docs/apps.png" alt="All 4lii TV apps" width="85%"></p>

## The apps

| App | What it does |
| --- | --- |
| **4lii TV** | A home screen for everything: your apps, the phone browser (modern websites rendered on the phone and shown on the TV, with sound), and a Claude chat. |
| **Player** | Plays video links and live streams (mp4, HLS), free Persian live channels, history, favourites, Persian subtitles (UTF‑8 or old Windows‑1256), and a **Watch later** list you fill from your phone. Resumes where you stopped. |
| **Files** | Browses the USB stick and TV storage; videos open in Player with matching subtitles. Includes a **reader** for `.txt` books and `.srt` subtitles: big text, Persian or English, pages, themes, remembers your page. |
| **Today** | Your day at a glance: clock, Persian / Hijri / Gregorian date, weather, next prayer, birthdays and events (Persian calendar), news, earthquakes in Iran, air quality. Also world clock, timer / stopwatch / alarm, sun and moon (phases, eclipses), currency converter, QR codes (Wi‑Fi or link) and a scan of the devices on your network. |
| **Calendar** | Persian calendar with Iranian holidays, Hijri dates and prayer times for 25 cities (works offline). |
| **Weather** | Forecast and air quality for your city (Open‑Meteo, no key needed). |
| **Photo Frame** | A slideshow of the photos on your USB stick, with the clock; reads EXIF rotation. |
| **Ambient** | Rain, sea, fireplace, wind, summer night and fan sounds with calm moving scenes and a sleep timer. All sounds are synthesized (`tools/ambient_gen.py`), no recordings. |
| **Screen Time** | Daily TV limits for school days and weekends, bedtime and a parent PIN. The phone watches the TV, warns before the limit and turns the TV off at the limit. |
| **Persian Satellite** | Persian channels from your satellite list, with the free internet streams where they exist. |
| **Web** + site icons | One-click shortcuts (Aparat, Filimo, Namava, Telewebion, Digikala, Instagram, TikTok, Telegram, Spotify, YouTube Music, SoundCloud, Twitch, GitHub, Claude…) that open in the phone browser. |
| **Controller Check** | Shows whether a gamepad, WebRTC and video formats work on your TV, and which key codes the remote sends. |

### The phone helper (`phone-app`)

**4lii TV Server** is a small Android app (Android 6+) for a spare phone that stays at home on the Wi‑Fi:

- renders modern websites in a hidden browser and streams the picture and sound to the TV;
- **4lii Remote**: a TV remote on the phone, plus "Share → 4lii Remote" to send any link to the TV or save it for **Watch later**;
- keeps the **Screen Time** rules and talks to the TV over LG's own remote-control connection;
- a small relay for the TV apps' data (weather, earthquakes, rates, news) when the TV's old HTTPS can't reach a site.

It only answers devices on your home network.

## Install on the TV

1. On the TV, install **Developer Mode** from the LG Content Store and turn it on ([LG's guide](https://webostv.developer.lge.com/develop/getting-started/developer-mode-app)).
2. On your computer, install the webOS CLI and add the TV:
   ```bash
   npm install -g @webos-tools/cli
   ares-setup-device        # add the TV with the name "tv"
   ares-novacom --device tv --getkey
   ```
3. Package and install everything (or name only the apps you want):
   ```bash
   ./install-on-tv.sh
   ./install-on-tv.sh today ambient player
   ```

Developer Mode sessions expire after a while on some TVs; renew it in the Developer Mode app.

## Build the phone app

`phone-app/build.sh` builds the APK without Gradle (aapt, javac, dx, zipalign, apksigner). Point `TOOLS` at a folder with a JDK 17 (`jdk-17*`) and the Android build tools (`sdk/`):

```bash
TOOLS=~/android-tools ./phone-app/build.sh
```

The first build makes a signing key in `phone-app/keys/` (ignored by git). Keep it: Android only installs updates signed with the same key.

## Project layout

```
home/ player/ files/ web/ sat/ calendar/ weather/ photos/ gamepad/ today/ ambient/ screentime/
    app/        the web app (index.html, appinfo.json, artwork)
    service/    a Node 0.10 service where the app needs one (files, photos, today)
webapps/        the site icon apps (generated by webapps/make.py)
phone-app/      the Android helper (Java, no Gradle)
tools/          brand.py (all logos, banners, splash screens), ambient_gen.py, es5check.js, readme_art.py
```

Check that a page still runs on the TV's engine with `node tools/es5check.js some/app/index.html`.

Pointer and mouse support lives in `tools/pointer.js` (one file for every app); after changing it, run `tools/sync-pointer.sh` to copy it into the apps.

## Data sources and credits

- Weather and air quality: [Open‑Meteo](https://open-meteo.com) (CC BY 4.0)
- Earthquakes: [USGS](https://earthquake.usgs.gov) · Exchange rates: [ExchangeRate‑API](https://www.exchangerate-api.com) · News: BBC Persian RSS
- Live channel lists: [iptv-org](https://github.com/iptv-org/iptv)
- Fonts: [Inter](https://rsms.me/inter/) and [Vazirmatn](https://github.com/rastikerdar/vazirmatn), both SIL Open Font License (license files next to the fonts)
- QR codes: [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) by Kazuhiko Arase (MIT)

## Notes

- This is a hobby project. It is not made by, endorsed by or connected with LG Electronics or any of the services it links to.
  The site icons are drawn after those services' own logos only to make them easy to recognise on the TV; all names and logos belong to their owners.
- Tested on one TV (LG 50LF651V, webOS 2.2, firmware 04.06.75) and a Nokia G10 (Android 13). Other webOS TVs should work but are untested.

## License

[MIT](LICENSE). Fonts and the QR library keep their own licenses, listed above.
