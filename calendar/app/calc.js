// Persian calendar, lunar (Hijri) dates, Iranian holidays and prayer times. ES5, no network.
// Also loaded by node for tests: module.exports at the end.
var Cal = (function () {
  function div(a, b) { return ~~(a / b); }
  function mod(a, b) { return a - ~~(a / b) * b; }

  // ---------- Jalali <-> Gregorian (Borkowski's algorithm, as in jalaali-js) ----------
  var BREAKS = [-61, 9, 38, 199, 426, 686, 756, 818, 1111, 1181, 1210, 1635, 2060, 2097, 2192, 2262, 2324, 2394, 2456, 3178];
  function jalCal(jy) {
    var bl = BREAKS.length, gy = jy + 621, leapJ = -14, jp = BREAKS[0], jm, jump = 0, leap, leapG, march, n, i;
    for (i = 1; i < bl; i += 1) { jm = BREAKS[i]; jump = jm - jp; if (jy < jm) break; leapJ = leapJ + div(jump, 33) * 8 + div(mod(jump, 33), 4); jp = jm; }
    n = jy - jp;
    leapJ = leapJ + div(n, 33) * 8 + div(mod(n, 33) + 3, 4);
    if (mod(jump, 33) === 4 && jump - n === 4) leapJ += 1;
    leapG = div(gy, 4) - div((div(gy, 100) + 1) * 3, 4) - 150;
    march = 20 + leapJ - leapG;
    if (jump - n < 6) n = n - jump + div(jump + 4, 33) * 33;
    leap = mod(mod(n + 1, 33) - 1, 4);
    if (leap === -1) leap = 4;
    return { leap: leap, gy: gy, march: march };
  }
  function g2d(gy, gm, gd) {
    var d = div((gy + div(gm - 8, 6) + 100100) * 1461, 4) + div(153 * mod(gm + 9, 12) + 2, 5) + gd - 34840408;
    return d - div(div(gy + 100100 + div(gm - 8, 6), 100) * 3, 4) + 752;
  }
  function d2g(jdn) {
    var j = 4 * jdn + 139361631; j = j + div(div(4 * jdn + 183187720, 146097) * 3, 4) * 4 - 3908;
    var i = div(mod(j, 1461), 4) * 5 + 308, gd = div(mod(i, 153), 5) + 1, gm = mod(div(i, 153), 12) + 1, gy = div(j, 1461) - 100100 + div(8 - gm, 6);
    return { y: gy, m: gm, d: gd };
  }
  function j2d(jy, jm, jd) { var r = jalCal(jy); return g2d(r.gy, 3, r.march) + (jm - 1) * 31 - div(jm, 7) * (jm - 7) + jd - 1; }
  function d2j(jdn) {
    var gy = d2g(jdn).y, jy = gy - 621, r = jalCal(jy), jdn1f = g2d(gy, 3, r.march), jd, jm, k;
    k = jdn - jdn1f;
    if (k >= 0) {
      if (k <= 185) { jm = 1 + div(k, 31); jd = mod(k, 31) + 1; return { y: jy, m: jm, d: jd }; }
      k -= 186;
    } else { jy -= 1; k += 179; if (r.leap === 1) k += 1; }
    jm = 7 + div(k, 30); jd = mod(k, 30) + 1;
    return { y: jy, m: jm, d: jd };
  }
  function monthLength(jy, jm) { return jm <= 6 ? 31 : jm <= 11 ? 30 : (jalCal(jy).leap === 0 ? 30 : 29); }

  // ---------- Hijri (tabular / civil calendar; Iran's official date can differ by a day: offset setting) ----------
  function d2h(jdn) {
    var l = jdn - 1948440 + 10632, n = div(l - 1, 10631); l = l - 10631 * n + 354;
    var j = div(10985 - l, 5316) * div(50 * l, 17719) + div(l, 5670) * div(43 * l, 15238);
    l = l - div(30 - j, 15) * div(17719 * j, 50) - div(j, 16) * div(15238 * j, 43) + 29;
    var m = div(24 * l, 709), d = l - div(709 * m, 24), y = 30 * n + j - 30;
    return { y: y, m: m, d: d };
  }

  var J_MONTHS = ['Farvardin', 'Ordibehesht', 'Khordad', 'Tir', 'Mordad', 'Shahrivar', 'Mehr', 'Aban', 'Azar', 'Dey', 'Bahman', 'Esfand'];
  var H_MONTHS = ['Muharram', 'Safar', 'Rabi al-Awwal', 'Rabi al-Thani', 'Jumada al-Awwal', 'Jumada al-Thani', 'Rajab', 'Shaban', 'Ramadan', 'Shawwal', 'Dhu al-Qadah', 'Dhu al-Hijjah'];
  var G_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var WEEKDAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
  function weekday(jdn) { return mod(jdn + 2, 7); } // 0 = Saturday … 6 = Friday

  // Official Iranian holidays (red days). Solar ones are fixed; lunar ones follow the Hijri date.
  var SOLAR = { '1-1': 'Nowruz', '1-2': 'Nowruz', '1-3': 'Nowruz', '1-4': 'Nowruz', '1-12': 'Islamic Republic Day', '1-13': 'Nature Day (Sizdah Bedar)',
    '3-14': 'Death of Imam Khomeini', '3-15': 'Khordad 15 Uprising', '11-22': 'Revolution Day', '12-29': 'Oil Nationalization Day' };
  var LUNAR = { '1-9': 'Tasua', '1-10': 'Ashura', '2-20': 'Arbaeen', '2-28': 'Death of the Prophet, martyrdom of Imam Hassan', '2-30': 'Martyrdom of Imam Reza',
    '3-8': 'Martyrdom of Imam Hassan Askari', '3-17': 'Birth of the Prophet and Imam Sadiq', '6-3': 'Martyrdom of Fatimah', '7-13': 'Birth of Imam Ali', '7-27': 'Mab\'ath',
    '8-15': 'Birth of Imam Mahdi', '9-21': 'Martyrdom of Imam Ali', '10-1': 'Eid al-Fitr', '10-2': 'Eid al-Fitr holiday', '10-25': 'Martyrdom of Imam Sadiq',
    '12-10': 'Eid al-Adha', '12-18': 'Eid al-Ghadir' };
  function holidays(jdn, hijriOffset) {
    var j = d2j(jdn), h = d2h(jdn + (hijriOffset || 0)), out = [];
    if (SOLAR[j.m + '-' + j.d]) out.push(SOLAR[j.m + '-' + j.d]);
    var hk = h.m + '-' + h.d;
    // Safar has 29 days in some years: the last day of Safar is Imam Reza's martyrdom.
    if (h.m === 2 && h.d === 29 && d2h(jdn + 1 + (hijriOffset || 0)).m === 3) hk = '2-30';
    if (LUNAR[hk]) out.push(LUNAR[hk]);
    return out;
  }

  // ---------- Prayer times (Tehran Institute of Geophysics method, as Iran's official times) ----------
  var R = Math.PI / 180;
  function fix(a, b) { a = a - b * Math.floor(a / b); return a < 0 ? a + b : a; }
  function sunPos(jd) {
    var D = jd - 2451545.0, g = fix(357.529 + 0.98560028 * D, 360), q = fix(280.459 + 0.98564736 * D, 360);
    var L = fix(q + 1.915 * Math.sin(g * R) + 0.020 * Math.sin(2 * g * R), 360), e = 23.439 - 0.00000036 * D;
    var RA = Math.atan2(Math.cos(e * R) * Math.sin(L * R), Math.cos(L * R)) / R / 15;
    return { dec: Math.asin(Math.sin(e * R) * Math.sin(L * R)) / R, eqt: q / 15 - fix(RA, 24) };
  }
  // Times in hours (local, tz in hours) for the Gregorian date y/m/d.
  function prayerTimes(y, m, d, lat, lng, tz) {
    var jdate = g2d(y, m, d) - 0.5 - lng / 360;   // Julian date at local midnight
    function midDay(t) { var e = sunPos(jdate + t).eqt; return fix(12 - e, 24); }
    function angleTime(angle, t, ccw) {
      var dec = sunPos(jdate + t).dec;
      var x = (-Math.sin(angle * R) - Math.sin(dec * R) * Math.sin(lat * R)) / (Math.cos(dec * R) * Math.cos(lat * R));
      x = Math.max(-1, Math.min(1, x));
      var tt = Math.acos(x) / R / 15;
      return midDay(t) + (ccw ? -tt : tt);
    }
    // two passes: first guess, then recompute the sun at the guessed times
    var t = { fajr: 5, sunrise: 6, dhuhr: 12, sunset: 18, maghrib: 18 };
    for (var pass = 0; pass < 2; pass++) {
      var p = {}; for (var k in t) p[k] = t[k] / 24;
      t = {
        fajr: angleTime(17.7, p.fajr, true),
        sunrise: angleTime(0.833, p.sunrise, true),
        dhuhr: midDay(p.dhuhr),
        sunset: angleTime(0.833, p.sunset, false),
        maghrib: angleTime(4.5, p.maghrib, false)
      };
    }
    var adj = tz - lng / 15, out = {};
    for (var n in t) out[n] = t[n] + adj;
    // Shia midnight: halfway between sunset and the next dawn
    var nextFajr = out.fajr + 24;
    out.midnight = fix(out.sunset + (nextFajr - out.sunset) / 2, 24);
    return out;
  }
  function hm(h) { h = fix(h + 0.5 / 60, 24); var H = Math.floor(h), M = Math.floor((h - H) * 60); return (H < 10 ? '0' : '') + H + ':' + (M < 10 ? '0' : '') + M; }

  var CITIES = [
    ['Tehran', 35.6892, 51.389], ['Mashhad', 36.2605, 59.6168], ['Isfahan', 32.6546, 51.668], ['Shiraz', 29.5918, 52.5837], ['Tabriz', 38.08, 46.2919],
    ['Karaj', 35.8327, 50.9915], ['Qom', 34.6416, 50.8746], ['Ahvaz', 31.3183, 48.6706], ['Kermanshah', 34.3142, 47.065], ['Rasht', 37.2808, 49.5832],
    ['Kerman', 30.2839, 57.0834], ['Yazd', 31.8974, 54.3569], ['Urmia', 37.5527, 45.0761], ['Hamadan', 34.7983, 48.5146], ['Zahedan', 29.4963, 60.8629],
    ['Arak', 34.0954, 49.7013], ['Ardabil', 38.2498, 48.2933], ['Bandar Abbas', 27.1832, 56.2666], ['Qazvin', 36.2797, 50.0049], ['Zanjan', 36.6765, 48.4963],
    ['Sari', 36.5633, 53.0601], ['Gorgan', 36.8456, 54.4393], ['Sanandaj', 35.3219, 46.9862], ['Khorramabad', 33.4878, 48.3558], ['Bushehr', 28.9234, 50.8203]
  ];

  return { j2d: j2d, d2j: d2j, g2d: g2d, d2g: d2g, d2h: d2h, monthLength: monthLength, weekday: weekday, holidays: holidays,
    prayerTimes: prayerTimes, hm: hm, J_MONTHS: J_MONTHS, H_MONTHS: H_MONTHS, G_MONTHS: G_MONTHS, WEEKDAYS: WEEKDAYS, CITIES: CITIES };
})();
if (typeof module !== 'undefined') module.exports = Cal;
