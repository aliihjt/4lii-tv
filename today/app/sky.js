// Moon phases and eclipses (Meeus, Astronomical Algorithms ch. 49 and 54), and world time zones with DST.
// ES5, no network. Also loaded by node for tests.
var Sky = (function () {
  var R = Math.PI / 180;
  function sin(d) { return Math.sin(d * R); }
  function cos(d) { return Math.cos(d * R); }
  function norm(d) { d = d % 360; return d < 0 ? d + 360 : d; }
  function jdToDate(jd) { return new Date((jd - 2440587.5) * 86400000); }
  function dateToJd(d) { return d.getTime() / 86400000 + 2440587.5; }

  // phase: 0 new, 0.25 first quarter, 0.5 full, 0.75 last quarter. k is any integer lunation number (k=0: Jan 2000).
  function phaseAt(k, phase) {
    k = k + phase;
    var T = k / 1236.85, T2 = T * T, T3 = T2 * T, T4 = T3 * T;
    var jde = 2451550.09766 + 29.530588861 * k + 0.00015437 * T2 - 0.000000150 * T3 + 0.00000000073 * T4;
    var E = 1 - 0.002516 * T - 0.0000074 * T2;
    var M = norm(2.5534 + 29.10535670 * k - 0.0000014 * T2 - 0.00000011 * T3);
    var Mp = norm(201.5643 + 385.81693528 * k + 0.0107582 * T2 + 0.00001238 * T3 - 0.000000058 * T4);
    var F = norm(160.7108 + 390.67050284 * k - 0.0016118 * T2 - 0.00000227 * T3 + 0.000000011 * T4);
    var O = norm(124.7746 - 1.56375588 * k + 0.0020672 * T2 + 0.00000215 * T3);
    var c;
    if (phase === 0 || phase === 0.5) {
      var nw = phase === 0;
      c = (nw ? -0.40720 : -0.40614) * sin(Mp) + (nw ? 0.17241 : 0.17302) * E * sin(M) + (nw ? 0.01608 : 0.01614) * sin(2 * Mp) +
        (nw ? 0.01039 : 0.01043) * sin(2 * F) + (nw ? 0.00739 : 0.00734) * E * sin(Mp - M) - (nw ? 0.00514 : 0.00515) * E * sin(Mp + M) +
        (nw ? 0.00208 : 0.00209) * E * E * sin(2 * M) - 0.00111 * sin(Mp - 2 * F) - 0.00057 * sin(Mp + 2 * F) +
        0.00056 * E * sin(2 * Mp + M) - 0.00042 * sin(3 * Mp) + 0.00042 * E * sin(M + 2 * F) + 0.00038 * E * sin(M - 2 * F) -
        0.00024 * E * sin(2 * Mp - M) - 0.00017 * sin(O) - 0.00007 * sin(Mp + 2 * M) + 0.00004 * sin(2 * Mp - 2 * F) +
        0.00004 * sin(3 * M) + 0.00003 * sin(Mp + M - 2 * F) + 0.00003 * sin(2 * Mp + 2 * F) - 0.00003 * sin(Mp + M + 2 * F) +
        0.00003 * sin(Mp - M + 2 * F) - 0.00002 * sin(Mp - M - 2 * F) - 0.00002 * sin(3 * Mp + M) + 0.00002 * sin(4 * Mp);
    } else {
      c = -0.62801 * sin(Mp) + 0.17172 * E * sin(M) - 0.01183 * E * sin(Mp + M) + 0.00862 * sin(2 * Mp) + 0.00804 * sin(2 * F) +
        0.00454 * E * sin(Mp - M) + 0.00204 * E * E * sin(2 * M) - 0.00180 * sin(Mp - 2 * F) - 0.00070 * sin(Mp + 2 * F) -
        0.00040 * sin(3 * Mp) - 0.00034 * E * sin(2 * Mp - M) + 0.00032 * E * sin(M + 2 * F) + 0.00032 * E * sin(M - 2 * F) -
        0.00028 * E * E * sin(Mp + 2 * M) + 0.00027 * E * sin(2 * Mp + M) - 0.00017 * sin(O) - 0.00005 * sin(Mp - M - 2 * F) +
        0.00004 * sin(2 * Mp + 2 * F) - 0.00004 * sin(Mp + M + 2 * F) + 0.00004 * sin(Mp - 2 * M) + 0.00003 * sin(Mp + M - 2 * F) +
        0.00003 * sin(3 * M) + 0.00002 * sin(2 * Mp - 2 * F) + 0.00002 * sin(Mp - M + 2 * F) - 0.00002 * sin(3 * Mp + M);
      var W = 0.00306 - 0.00038 * E * cos(M) + 0.00026 * cos(Mp) - 0.00002 * cos(Mp - M) + 0.00002 * cos(Mp + M) + 0.00002 * cos(2 * F);
      c += phase === 0.25 ? W : -W;
    }
    jde += c;
    var res = { phase: phase, date: jdToDate(jde - 69 / 86400), eclipse: null };   // TT -> UT (ΔT ≈ 69 s)
    if (phase === 0 || phase === 0.5) res.eclipse = eclipse(phase, k, T, E, M, Mp, F, O);
    return res;
  }

  function eclipse(phase, k, T, E, M, Mp, F, O) {
    if (Math.abs(sin(F)) > 0.36) return null;
    var F1 = F - 0.02665 * sin(O);
    var P = 0.2070 * E * sin(M) + 0.0024 * E * sin(2 * M) - 0.0392 * sin(Mp) + 0.0116 * sin(2 * Mp) - 0.0073 * E * sin(Mp + M) +
      0.0067 * E * sin(Mp - M) + 0.0118 * sin(2 * F1);
    var Q = 5.2207 - 0.0048 * E * cos(M) + 0.0020 * E * cos(2 * M) - 0.3299 * cos(Mp) - 0.0060 * E * cos(Mp + M) + 0.0041 * E * cos(Mp - M);
    var W = Math.abs(cos(F1));
    var g = (P * cos(F1) + Q * sin(F1)) * (1 - 0.0048 * W);
    var u = 0.0059 + 0.0046 * E * cos(M) - 0.0182 * cos(Mp) + 0.0004 * cos(2 * Mp) - 0.0005 * cos(M + Mp);
    var ag = Math.abs(g);
    if (phase === 0) {
      if (ag > 1.5433 + u) return null;
      if (ag < 0.9972) {
        if (u < 0) return 'Total solar eclipse';
        if (u > 0.0047) return 'Annular solar eclipse';
        var om = 0.00464 * Math.sqrt(1 - g * g);
        return u < om ? 'Hybrid solar eclipse' : 'Annular solar eclipse';
      }
      return 'Partial solar eclipse';
    }
    var umb = (1.0128 - u - ag) / 0.5450, pen = (1.5573 + u - ag) / 0.5450;
    if (umb >= 1) return 'Total lunar eclipse';
    if (umb > 0) return 'Partial lunar eclipse';
    if (pen > 0) return 'Penumbral lunar eclipse';
    return null;
  }

  function lunation(d) { return Math.floor((d.getTime() / 86400000 + 2440587.5 - 2451550.09766) / 29.530588861); }

  // The next n phases (any kind) after date d.
  function nextPhases(d, n) {
    var out = [], k = lunation(d) - 1, ph = [0, 0.25, 0.5, 0.75], i;
    while (out.length < n) {
      for (i = 0; i < 4; i++) { var p = phaseAt(k, ph[i]); if (p.date > d && out.length < n) out.push(p); }
      k++;
    }
    return out;
  }
  // The next n eclipses after d (checks each new and full moon).
  function nextEclipses(d, n) {
    var out = [], k = lunation(d) - 1, guard = 0;
    while (out.length < n && guard++ < 400) {
      var a = phaseAt(k, 0), b = phaseAt(k, 0.5);
      if (a.eclipse && a.date > d) out.push(a);
      if (b.eclipse && b.date > d && out.length < n) out.push(b);
      k++;
    }
    return out;
  }
  // Moon age in days and lit fraction now.
  function moonNow(d) {
    var k = lunation(d) + 1, nm = phaseAt(k, 0);
    while (nm.date > d) { k--; nm = phaseAt(k, 0); }
    var age = (d - nm.date) / 86400000, lit = (1 - Math.cos(2 * Math.PI * age / 29.530588861)) / 2;
    return { age: age, lit: lit, waxing: age < 14.765 };
  }

  // ---------- time zones ----------
  // Day of month of the n-th Sunday (n = -1: last) of month m (1-12) in year y.
  function nthSunday(y, m, n) {
    if (n < 0) { var last = new Date(Date.UTC(y, m, 0)); return last.getUTCDate() - last.getUTCDay(); }
    var first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
    return 1 + (7 - first) % 7 + (n - 1) * 7;
  }
  function eu(y, t) { return t >= Date.UTC(y, 2, nthSunday(y, 3, -1), 1) && t < Date.UTC(y, 9, nthSunday(y, 10, -1), 1); }
  function us(std) {
    return function (y, t) { return t >= Date.UTC(y, 2, nthSunday(y, 3, 2), 2 - std) && t < Date.UTC(y, 10, nthSunday(y, 11, 1), 1 - std); };
  }
  function au(y, t) { // southern: DST from first Sunday of October to first Sunday of April (02:00/03:00 local, AEST +10)
    return !(t >= Date.UTC(y, 3, nthSunday(y, 4, 1), 3 - 11) && t < Date.UTC(y, 9, nthSunday(y, 10, 1), 2 - 10));
  }
  // [name, standard UTC offset (hours), DST rule or null]
  var ZONES = [
    ['Tehran', 3.5, null], ['Dubai', 4, null], ['Istanbul', 3, null], ['Moscow', 3, null], ['Kabul', 4.5, null],
    ['London', 0, eu], ['Paris', 1, eu], ['Berlin', 1, eu], ['Stockholm', 1, eu],
    ['New York', -5, us(-5)], ['Toronto', -5, us(-5)], ['Los Angeles', -8, us(-8)], ['Vancouver', -8, us(-8)],
    ['Delhi', 5.5, null], ['Beijing', 8, null], ['Tokyo', 9, null], ['Sydney', 10, au]
  ];
  function zoneTime(z, now) {
    var t = now.getTime(), y = now.getUTCFullYear(), dst = z[2] ? z[2](y, t) : false, off = z[1] + (dst ? 1 : 0);
    var d = new Date(t + off * 3600000);
    return { h: d.getUTCHours(), m: d.getUTCMinutes(), off: off, dst: dst, day: d.getUTCDay(), date: d.getUTCDate(), mon: d.getUTCMonth() };
  }

  return { nextPhases: nextPhases, nextEclipses: nextEclipses, moonNow: moonNow, phaseAt: phaseAt, ZONES: ZONES, zoneTime: zoneTime, dateToJd: dateToJd };
})();
if (typeof module !== 'undefined') module.exports = Sky;
