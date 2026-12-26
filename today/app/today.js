// 4lii Today: dashboard, events, world clock, timers, sky, earthquakes, air map, currency, QR codes, network, settings.
// ES5 only (webOS 2).
(function () {
  var C = Cal, TZ = 3.5;
  var $ = function (id) { return document.getElementById(id); };
  function esc(s) { return String(s === undefined || s === null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function load(k, d) { try { var v = localStorage.getItem('alii.today.' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } }
  function store(k, v) { try { localStorage.setItem('alii.today.' + k, JSON.stringify(v)); } catch (e) {} }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function fmtNum(n, dec) {
    var s = (dec ? n.toFixed(dec) : String(Math.round(n))), p = s.split('.');
    p[0] = p[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return p.join('.');
  }
  var toastT = null;
  function toast(t) { var el = $('toast'); el.innerHTML = esc(t); el.style.display = 'block'; clearTimeout(toastT); toastT = setTimeout(function () { el.style.display = 'none'; }, 3000); }

  var cfg = { city: load('city', 0), phone: load('phone', '10.5.0.227'), news: load('news', 'fa'), qmin: load('qmin', 4) };
  if (!(cfg.city >= 0 && cfg.city < C.CITIES.length)) cfg.city = 0;
  function city() { return C.CITIES[cfg.city]; }

  // ---------- time in Iran ----------
  function iranNow() {
    var d = new Date(Date.now() + TZ * 3600000);
    return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), h: d.getUTCHours(), mi: d.getUTCMinutes(), s: d.getUTCSeconds(), wd: d.getUTCDay() };
  }
  function todayJdn() { var n = iranNow(); return C.g2d(n.y, n.m, n.d); }
  function iranTime(date) { var d = new Date(date.getTime() + TZ * 3600000); return { h: d.getUTCHours(), mi: d.getUTCMinutes(), y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() }; }
  var GSHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function dateLabel(date) {   // "Thu 24 Dec, 04:58" in Iran time
    var t = iranTime(date), jdn = C.g2d(t.y, t.m, t.d);
    return C.WEEKDAYS[C.weekday(jdn)].slice(0, 3) + ' ' + t.d + ' ' + GSHORT[t.m - 1] + ' ' + t.y + ', ' + pad(t.h) + ':' + pad(t.mi);
  }
  function shortDate(date) { var t = iranTime(date); return t.d + ' ' + GSHORT[t.m - 1] + ' ' + t.y + ', ' + pad(t.h) + ':' + pad(t.mi); }
  function ago(ms) {
    var m = Math.round((Date.now() - ms) / 60000);
    if (m < 60) return m + ' min ago';
    if (m < 48 * 60) return Math.round(m / 60) + ' h ago';
    return Math.round(m / 1440) + ' days ago';
  }

  // ---------- data from the internet ----------
  // Tries the site directly; if the TV's old browser can't (no modern HTTPS), asks the 4lii TV Server phone to fetch it.
  var HTTP_OK = /^https:\/\/(api|air-quality-api)\.open-meteo\.com\//;
  function xhr(url, cb) {
    var x = new XMLHttpRequest(), done = false;
    function fin(ok) { if (done) return; done = true; cb(ok ? x.responseText : null); }
    try { x.open('GET', url, true); } catch (e) { fin(false); return; }
    x.timeout = 15000;
    x.onload = function () { fin(x.status === 200 && x.responseText); };
    x.onerror = x.ontimeout = function () { fin(false); };
    setTimeout(function () { fin(false); }, 16000);
    try { x.send(); } catch (e2) { fin(false); }
  }
  function getText(url, cb) {
    var tries = [url];
    if (HTTP_OK.test(url)) tries.push(url.replace(/^https:/, 'http:'));
    if (cfg.phone) tries.push('http://' + cfg.phone + ':8080/fetch?url=' + encodeURIComponent(url));
    (function next(i) {
      if (i >= tries.length) { cb(null); return; }
      xhr(tries[i], function (t) { if (t) cb(t); else next(i + 1); });
    })(0);
  }
  function getJSON(url, cb) { getText(url, function (t) { var d = null; if (t) { try { d = JSON.parse(t); } catch (e) {} } cb(d); }); }
  // Cached fetch: shows saved data at once, refreshes when older than maxAge minutes.
  function cached(key, maxAge, url, cb, parse) {
    var c = load('c.' + key, null);
    if (c) cb(c.d, c.t);
    if (c && Date.now() - c.t < maxAge * 60000) return;
    (parse === 'text' ? getText : getJSON)(url, function (d) {
      if (d) { var now = Date.now(); store('c.' + key, { t: now, d: d }); cb(d, now); }
      else if (!c) cb(null, 0);
    });
  }

  // ---------- weather words ----------
  function wmo(c) {
    if (c === 0) return 'Clear'; if (c === 1) return 'Mostly clear'; if (c === 2) return 'Partly cloudy'; if (c === 3) return 'Cloudy';
    if (c === 45 || c === 48) return 'Fog'; if (c >= 51 && c <= 57) return 'Drizzle'; if (c >= 61 && c <= 67) return 'Rain';
    if (c >= 71 && c <= 77) return 'Snow'; if (c >= 80 && c <= 82) return 'Showers'; if (c === 85 || c === 86) return 'Snow showers';
    if (c >= 95) return 'Thunderstorm'; return '';
  }
  function aqiInfo(v) {
    if (v <= 50) return ['Good', '#43a047']; if (v <= 100) return ['Moderate', '#fbc02d']; if (v <= 150) return ['Sensitive groups', '#fb8c00'];
    if (v <= 200) return ['Unhealthy', '#e53935']; if (v <= 300) return ['Very unhealthy', '#8e24aa']; return ['Hazardous', '#6d1b1b'];
  }
  function magColor(m) { return m >= 6 ? '#d32f2f' : m >= 5 ? '#f4511e' : m >= 4 ? '#fb8c00' : m >= 3 ? '#fdd835' : '#9ccc65'; }

  // ---------- generic form (Up/Down moves, Left/Right changes a choice, OK edits text or presses a button) ----------
  function Form(el, fields, onChange) {
    this.el = el; this.fields = fields; this.sel = 0; this.onChange = onChange;
    this.render();
  }
  Form.prototype.visible = function () { var o = []; for (var i = 0; i < this.fields.length; i++) if (!this.fields[i].hide || !this.fields[i].hide()) o.push(this.fields[i]); return o; };
  Form.prototype.render = function () {
    var v = this.visible(), h = '', i;
    if (this.sel >= v.length) this.sel = v.length - 1;
    for (i = 0; i < v.length; i++) {
      var f = v[i], cls = 'f' + (f.type === 'button' ? ' btn' : '') + (i === this.sel && this.active ? ' sel' : '');
      if (f.type === 'button') h += '<div class="' + cls + '">' + esc(f.label) + '</div>';
      else if (f.type === 'choice') h += '<div class="' + cls + '"><label>' + esc(f.label) + '</label><span class="ch">' + esc(f.options[f.value][1]) + '</span></div>';
      else h += '<div class="' + cls + '"><label>' + esc(f.label) + '</label><input type="' + (f.secret ? 'password' : 'text') + '" data-i="' + i + '" value="' + esc(f.value) + '" placeholder="' + esc(f.hint || '') + '"></div>';
    }
    this.el.innerHTML = h;
  };
  Form.prototype.current = function () { return this.visible()[this.sel]; };
  Form.prototype.key = function (k) {
    var v = this.visible(), f = v[this.sel];
    if (k === 38 && this.sel > 0) { this.sel--; this.render(); return true; }
    if (k === 40 && this.sel < v.length - 1) { this.sel++; this.render(); return true; }
    if (k === 38 || k === 40) return true;
    if (f && f.type === 'choice' && (k === 37 || k === 39 || k === 13)) {
      f.value = (f.value + (k === 37 ? f.options.length - 1 : 1)) % f.options.length;
      this.render(); if (this.onChange) this.onChange(f); return true;
    }
    if (f && k === 13) {
      if (f.type === 'button') { f.action(); return true; }
      var inp = this.el.getElementsByTagName('input');
      for (var i = 0; i < inp.length; i++) if (+inp[i].getAttribute('data-i') === this.sel) { inp[i].focus(); var me = this; inp[i].onblur = function () { me.take(this); }; }
      return true;
    }
    return false;
  };
  Form.prototype.take = function (inp) {
    var f = this.visible()[+inp.getAttribute('data-i')];
    if (f && f.value !== inp.value) { f.value = inp.value; if (this.onChange) this.onChange(f); }
  };
  Form.prototype.get = function (id) { for (var i = 0; i < this.fields.length; i++) if (this.fields[i].id === id) return this.fields[i]; return null; };

  // =====================================================================================
  // Screens
  // =====================================================================================
  var data = { weather: null, news: [], newsAt: 0, newsIdx: 0, quakes: null, air: null };

  // ---------- Dashboard ----------
  var Dash = {
    name: 'Dashboard', help: '<span class="k">▲▼</span>Menu &nbsp; <span class="k">OK</span>Open &nbsp; <span class="k">Back</span>Exit',
    show: function (v) {
      v.innerHTML = '<div style="position:relative;height:590px">' +
        '<div class="card" id="dClock" style="left:0;top:0;width:470px;height:196px"></div>' +
        '<div class="card" id="dWeather" style="left:486px;top:0;width:482px;height:196px"><h3>Weather</h3><div class="dim">Loading…</div></div>' +
        '<div class="card" id="dPray" style="left:0;top:212px;width:470px;height:136px"></div>' +
        '<div class="card" id="dEvents" style="left:486px;top:212px;width:482px;height:136px"></div>' +
        '<div class="card" id="dNews" style="left:0;top:364px;width:968px;height:96px"><h3>News</h3><div class="dim">Loading…</div></div>' +
        '<div class="card" id="dQuake" style="left:0;top:476px;width:470px;height:108px"><h3>Earthquakes in Iran</h3><div class="dim">Loading…</div></div>' +
        '<div class="card" id="dAir" style="left:486px;top:476px;width:482px;height:108px"><h3>Air quality</h3><div class="dim">Loading…</div></div></div>';
      this.tick(); this.refresh();
    },
    tick: function () {
      if (!$('dClock')) return;
      var n = iranNow(), jdn = C.g2d(n.y, n.m, n.d), j = C.d2j(jdn), h = C.d2h(jdn);
      $('dClock').innerHTML = '<div class="big" style="font-size:64px">' + pad(n.h) + ':' + pad(n.mi) + '</div>' +
        '<div class="mid" style="margin-top:6px"><b>' + C.WEEKDAYS[C.weekday(jdn)] + ', ' + j.d + ' ' + C.J_MONTHS[j.m - 1] + ' ' + j.y + '</b></div>' +
        '<div class="dim" style="font-size:18px;line-height:1.5">' + n.d + ' ' + C.G_MONTHS[n.m - 1] + ' ' + n.y + ' &nbsp;·&nbsp; ' + h.d + ' ' + C.H_MONTHS[h.m - 1] + ' ' + h.y + '</div>';
      // next prayer
      var c = city(), t = C.prayerTimes(n.y, n.m, n.d, c[1], c[2], TZ), now = n.h + n.mi / 60;
      var P = [['fajr', 'Fajr'], ['sunrise', 'Sunrise'], ['dhuhr', 'Dhuhr'], ['sunset', 'Sunset'], ['maghrib', 'Maghrib']], nx = null, i;
      for (i = 0; i < P.length; i++) if (t[P[i][0]] > now) { nx = [P[i][1], t[P[i][0]]]; break; }
      if (!nx) { var tn = C.d2g(jdn + 1), t2 = C.prayerTimes(tn.y, tn.m, tn.d, c[1], c[2], TZ); nx = ['Fajr', t2.fajr + 24]; }
      var left = Math.max(0, Math.round((nx[1] - now) * 60));
      var row = ''; for (i = 0; i < P.length; i++) row += '<span style="margin-right:9px">' + P[i][1] + ' <b>' + C.hm(t[P[i][0]]) + '</b></span>';
      $('dPray').innerHTML = '<h3>Next prayer · ' + esc(c[0]) + '</h3><div class="mid"><b class="yel">' + nx[0] + ' ' + C.hm(nx[1]) + '</b> <span class="dim">in ' + (left >= 60 ? Math.floor(left / 60) + ' h ' : '') + (left % 60) + ' min</span></div>' +
        '<div class="dim" style="font-size:14px;margin-top:8px;white-space:nowrap">' + row + '</div>';
      // events
      var up = Events.upcoming(3), eh = '';
      if (!up.length) eh = '<div class="dim" style="font-size:18px">No birthdays or events yet. Add them in Events.</div>';
      for (i = 0; i < up.length; i++) {
        var e = up[i];
        eh += '<div style="font-size:18px;line-height:30px">' + (e.days === 0 ? '<b class="red">TODAY</b> ' : '<b>' + (e.days === 1 ? 'Tomorrow' : 'In ' + e.days + ' days') + '</b> ') +
          esc(e.ev.name) + (e.age !== null ? ' <span class="dim">(' + e.age + ')</span>' : '') + ' <span class="dim">· ' + e.label + '</span></div>';
      }
      $('dEvents').innerHTML = '<h3>Birthdays &amp; events</h3>' + eh;
      // news rotates
      if (data.news.length) {
        var it = data.news[data.newsIdx % data.news.length];
        $('dNews').innerHTML = '<h3>News · ' + (cfg.news === 'fa' ? 'BBC Persian' : 'BBC World') + ' <span style="text-transform:none">(' + (data.newsIdx % data.news.length + 1) + '/' + data.news.length + ')</span></h3>' +
          '<div class="mid' + (cfg.news === 'fa' ? ' rtl' : '') + '" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + esc(it) + '</div>';
      }
    },
    refresh: function () {
      var c = city(), ll = 'latitude=' + c[1] + '&longitude=' + c[2];
      cached('w' + cfg.city, 15, 'https://api.open-meteo.com/v1/forecast?' + ll + '&timezone=Asia%2FTehran&current=temperature_2m,apparent_temperature,weather_code,relative_humidity_2m,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min&forecast_days=1', function (d, t) {
        if (!$('dWeather')) return;
        if (!d) { $('dWeather').innerHTML = '<h3>Weather · ' + esc(c[0]) + '</h3><div class="red">No connection</div>'; return; }
        var cu = d.current;
        $('dWeather').innerHTML = '<h3>Weather · ' + esc(c[0]) + '</h3><div class="big" style="font-size:64px">' + Math.round(cu.temperature_2m) + '°</div>' +
          '<div class="mid">' + wmo(cu.weather_code) + ' <span class="dim">· feels ' + Math.round(cu.apparent_temperature) + '°</span></div>' +
          '<div class="dim" style="font-size:17px">High ' + Math.round(d.daily.temperature_2m_max[0]) + '° · Low ' + Math.round(d.daily.temperature_2m_min[0]) + '° · Humidity ' + cu.relative_humidity_2m + '% · ' + ago(t) + '</div>';
      });
      cached('aq' + cfg.city, 30, 'https://air-quality-api.open-meteo.com/v1/air-quality?' + ll + '&current=us_aqi,pm2_5', function (d) {
        if (!$('dAir')) return;
        if (!d || !d.current) { $('dAir').innerHTML = '<h3>Air quality · ' + esc(c[0]) + '</h3><div class="red">No connection</div>'; return; }
        var a = d.current.us_aqi, ai = aqiInfo(a);
        $('dAir').innerHTML = '<h3>Air quality · ' + esc(c[0]) + '</h3><div class="mid"><span class="badge" style="background:' + ai[1] + '">' + a + '</span><b>' + ai[0] + '</b> <span class="dim">· PM2.5 ' + Math.round(d.current.pm2_5) + '</span></div>';
      });
      Quakes.fetch(function () {
        if (!$('dQuake')) return;
        var q = data.quakes;
        if (!q) { $('dQuake').innerHTML = '<h3>Earthquakes in Iran</h3><div class="red">No connection</div>'; return; }
        var big = null, i;
        for (i = 0; i < q.length; i++) if (q[i].mag >= cfg.qmin && /Iran/.test(q[i].place) && Date.now() - q[i].time < 7 * 86400000) { big = q[i]; break; }
        $('dQuake').innerHTML = '<h3>Earthquakes in Iran · last 7 days</h3>' + (big ?
          '<div style="font-size:18px;line-height:1.5"><span class="badge" style="background:' + magColor(big.mag) + '">M' + big.mag.toFixed(1) + '</span>' + esc(big.place) + '<br><span class="dim">' + ago(big.time) + '</span></div>' :
          '<div class="grn" style="font-size:18px">None of magnitude ' + cfg.qmin + ' or more.</div>');
      });
      var feed = cfg.news === 'fa' ? 'https://feeds.bbci.co.uk/persian/rss.xml' : 'https://feeds.bbci.co.uk/news/world/rss.xml';
      cached('news' + cfg.news, 30, feed, function (t) {
        if (!t) { if ($('dNews')) $('dNews').innerHTML = '<h3>News</h3><div class="red">No connection</div>'; return; }
        var re = /<item[\s>][\s\S]*?<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/g, m, out = [];
        while ((m = re.exec(t)) && out.length < 12) out.push(m[1].replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/^\s+|\s+$/g, ''));
        data.news = out;
        if (!out.length && $('dNews')) $('dNews').innerHTML = '<h3>News</h3><div class="dim">No headlines right now. The news needs the 4lii TV Server phone (version 1.4) when the TV can\'t reach the site itself.</div>';
        Dash.tick();
      }, 'text');
    }
  };

  // ---------- Events & birthdays ----------
  var Events = {
    name: 'Events', list: load('events', []), sel: 0, form: null, editing: -1, armed: -1,
    help: '<span class="k">▲▼</span>Choose &nbsp; <span class="k">OK</span>Edit &nbsp; <span class="k kg">Green</span>Add &nbsp; <span class="k kr">Red</span>Delete (press twice) &nbsp; <span class="k">◀</span>Menu',
    next: function (ev) {
      var today = todayJdn(), y = C.d2j(today).y, k;
      for (k = 0; k < 2; k++) {
        var yy = y + k, d = Math.min(ev.d, C.monthLength(yy, ev.m)), jdn = C.j2d(yy, ev.m, d);
        if (jdn >= today) {
          var g = C.d2g(jdn);
          return { ev: ev, days: jdn - today, jdn: jdn, age: ev.y ? yy - ev.y : null,
            label: ev.d + ' ' + C.J_MONTHS[ev.m - 1] + ' (' + g.d + ' ' + GSHORT[g.m - 1] + ')' };
        }
      }
      return null;
    },
    upcoming: function (n) {
      var o = [], i;
      for (i = 0; i < this.list.length; i++) { var x = this.next(this.list[i]); if (x) { x.idx = i; o.push(x); } }
      o.sort(function (a, b) { return a.days - b.days; });
      return n ? o.slice(0, n) : o;
    },
    show: function (v) { this.v = v; this.form = null; this.render(); },
    render: function () {
      if (this.form) return;
      var up = this.upcoming(0), h = '', i;
      var today = []; for (i = 0; i < up.length; i++) if (up[i].days === 0) today.push(up[i]);
      for (i = 0; i < today.length; i++) h += '<div class="banner">' + (today[i].ev.kind === 0 ? '🎂 Happy birthday, ' : '★ Today: ') + esc(today[i].ev.name) + (today[i].age !== null ? ' — ' + today[i].age + (today[i].ev.kind === 0 ? ' years old' : ' years') : '') + '</div>';
      if (!up.length) h += '<div class="mid dim" style="margin-top:40px">No birthdays or events yet.<br>Press <b>Green</b> to add one. Dates are in the Persian calendar and repeat every year.</div>';
      if (this.sel >= up.length) this.sel = Math.max(0, up.length - 1);
      var top = Math.max(0, Math.min(this.sel - 5, up.length - 11));
      for (i = top; i < Math.min(up.length, top + 11); i++) {
        var e = up[i];
        h += '<div class="row' + (i === this.sel && body().className !== 'menu' ? ' sel' : '') + '"><span><b>' + esc(e.ev.name) + '</b> <span class="dim">· ' + KINDS[e.ev.kind][1] + (e.age !== null ? ', ' + e.age : '') + '</span></span><span>' +
          e.label + ' &nbsp; <b class="' + (e.days === 0 ? 'red' : e.days <= 7 ? 'yel' : '') + '">' + (e.days === 0 ? 'Today' : e.days === 1 ? 'Tomorrow' : 'in ' + e.days + ' days') + '</b>' +
          (i === this.armed ? ' <b class="red">Press Red again to delete</b>' : '') + '</span></div>';
      }
      this.v.innerHTML = h; this.up = up;
    },
    openForm: function (idx) {
      var ev = idx >= 0 ? this.list[idx] : { name: '', kind: 0, m: 1, d: 1, y: '' }, me = this, months = [], days = [], i;
      for (i = 0; i < 12; i++) months.push([i + 1, C.J_MONTHS[i]]);
      for (i = 1; i <= 31; i++) days.push([i, String(i)]);
      this.editing = idx;
      this.v.innerHTML = '<div class="mid dim" style="margin-bottom:10px">' + (idx >= 0 ? 'Edit' : 'New') + ' birthday or event (Persian calendar, repeats every year)</div><div id="evForm" style="width:640px"></div>';
      this.form = new Form($('evForm'), [
        { id: 'name', label: 'Name', type: 'text', value: ev.name, hint: 'e.g. Sara' },
        { id: 'kind', label: 'Type', type: 'choice', value: ev.kind, options: KINDS },
        { id: 'm', label: 'Month', type: 'choice', value: ev.m - 1, options: months },
        { id: 'd', label: 'Day', type: 'choice', value: ev.d - 1, options: days },
        { id: 'y', label: 'Year (optional)', type: 'text', value: ev.y ? String(ev.y) : '', hint: 'Persian year, e.g. 1370, to show the age' },
        { label: 'Save', type: 'button', action: function () { me.save(); } },
        { label: 'Cancel', type: 'button', action: function () { me.form = null; me.render(); } }
      ]);
      this.form.active = true; this.form.render();
    },
    save: function () {
      var f = this.form, name = String(f.get('name').value).replace(/^\s+|\s+$/g, '');
      if (!name) { toast('Please type a name first'); return; }
      var y = parseInt(String(f.get('y').value).replace(/[^\d۰-۹]/g, '').replace(/[۰-۹]/g, function (c) { return c.charCodeAt(0) - 1776; }), 10);
      var ev = { name: name, kind: f.get('kind').value, m: f.get('m').value + 1, d: f.get('d').value + 1, y: y > 1200 && y < 1500 ? y : (y > 1900 && y < 2100 ? y - 621 : '') };
      if (this.editing >= 0) this.list[this.editing] = ev; else this.list.push(ev);
      store('events', this.list); this.form = null; toast('Saved: ' + name); this.render();
    },
    key: function (k) {
      if (this.form) { if (this.form.key(k)) return true; if (k === 461 || k === 8 || k === 27) { this.form = null; this.render(); return true; } return k === 37 || k === 39; }
      if (k === 404) { this.openForm(-1); return true; }
      var up = this.up || [];
      if (k === 38 && this.sel > 0) { this.sel--; this.armed = -1; this.render(); return true; }
      if (k === 40 && this.sel < up.length - 1) { this.sel++; this.armed = -1; this.render(); return true; }
      if (k === 38 || k === 40) return true;
      if (k === 13 && up[this.sel]) { this.openForm(up[this.sel].idx); return true; }
      if (k === 403 && up[this.sel]) {
        if (this.armed === this.sel) { var nm = this.list[up[this.sel].idx].name; this.list.splice(up[this.sel].idx, 1); store('events', this.list); this.armed = -1; toast('Deleted: ' + nm); }
        else this.armed = this.sel;
        this.render(); return true;
      }
      return false;
    }
  };
  var KINDS = [[0, 'Birthday'], [1, 'Anniversary'], [2, 'Event'], [3, 'Reminder']];

  // ---------- World clock ----------
  var World = {
    name: 'World clock', focusable: false,
    help: '<span class="k">▲▼</span>Menu &nbsp; Times include daylight saving',
    show: function (v) { this.v = v; this.tick(); },
    tick: function () {
      if (!this.v || cur !== this) return;
      var now = new Date(), teh = Sky.zoneTime(Sky.ZONES[0], now), h = '', i;
      for (i = 0; i < Sky.ZONES.length; i++) {
        var z = Sky.ZONES[i], t = Sky.zoneTime(z, now), diff = t.off - TZ, dd = (t.mon * 40 + t.date) - (teh.mon * 40 + teh.date);
        if (dd > 1) dd = -1; if (dd < -1) dd = 1;       // month/year wrap
        var dh = Math.floor(Math.abs(diff)), dm = Math.round((Math.abs(diff) - dh) * 60);
        h += '<div class="clock' + (t.h < 6 || t.h >= 19 ? ' night' : '') + '"' + (i === 0 ? ' style="box-shadow:0 0 0 2px #ffb74d inset"' : '') + '><span class="dim" style="font-size:15px">' + esc(z[0]) + (t.dst ? ' · summer time' : '') + '</span><b>' + pad(t.h) + ':' + pad(t.m) + '</b>' +
          '<span class="dim" style="font-size:14px">' + (dd === 1 ? 'Tomorrow' : dd === -1 ? 'Yesterday' : 'Today') + (i ? ' · ' + (diff >= 0 ? '+' : '−') + dh + (dm ? ':' + pad(dm) : '') + ' h' : ' · home') + '</span></div>';
      }
      this.v.innerHTML = h;
    }
  };

  // ---------- Timers ----------
  var Timer = {
    name: 'Timer', panel: 0,
    cd: { set: load('cdset', 5 * 60), left: load('cdset', 5 * 60), run: false, end: 0 },
    sw: { run: false, start: 0, acc: 0, laps: [] },
    al: load('alarm', { h: 7, m: 0, on: false }), alFired: '',
    help: '<span class="k">◀ ▶</span>Panel &nbsp; <span class="k">OK</span>Start / stop &nbsp; <span class="k">▲▼</span>±1 min &nbsp; <span class="k">CH</span>±10 min (alarm: ±1 h) &nbsp; <span class="k kg">Green</span>Lap &nbsp; <span class="k kr">Red</span>Reset',
    show: function (v) {
      this.v = v;
      v.innerHTML = '<div style="position:relative;height:560px"><div class="panel" id="p0" style="left:0"></div><div class="panel" id="p1" style="left:322px"></div><div class="panel" id="p2" style="left:644px"></div></div>';
      this.tick();
    },
    fmt: function (s) { s = Math.max(0, Math.round(s)); var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return (h ? h + ':' + pad(m) : pad(m)) + ':' + pad(x); },
    swTime: function () { return this.sw.acc + (this.sw.run ? Date.now() - this.sw.start : 0); },
    tick: function () {
      var cd = this.cd;
      if (cd.run) { cd.left = (cd.end - Date.now()) / 1000; if (cd.left <= 0) { cd.run = false; cd.left = 0; ring('Time\'s up!'); } }
      var n = iranNow(), key = n.y + '-' + n.m + '-' + n.d + ' ' + n.h + ':' + n.mi;
      if (this.al.on && n.h === this.al.h && n.mi === this.al.m && this.alFired !== key) { this.alFired = key; ring('Alarm ' + pad(this.al.h) + ':' + pad(this.al.m)); }
      if (cur !== this || !$('p0')) return;
      var act = body().className !== 'menu';
      $('p0').className = 'panel' + (act && this.panel === 0 ? ' sel' : '');
      $('p1').className = 'panel' + (act && this.panel === 1 ? ' sel' : '');
      $('p2').className = 'panel' + (act && this.panel === 2 ? ' sel' : '');
      $('p0').innerHTML = '<div class="mid">Countdown</div><div class="big">' + this.fmt(cd.run ? cd.left : cd.left || cd.set) + '</div><div class="dim mid">' + (cd.run ? 'Running' : cd.left < cd.set && cd.left > 0 ? 'Paused' : 'Set with ▲▼ and CH') + '</div>';
      var t = this.swTime(), cs = Math.floor(t / 10) % 100, laps = '';
      for (var i = 0; i < Math.min(4, this.sw.laps.length); i++) laps += '<div class="dim" style="font-size:17px">Lap ' + (this.sw.laps.length - i) + ': ' + this.fmt(this.sw.laps[i] / 1000) + '</div>';
      $('p1').innerHTML = '<div class="mid">Stopwatch</div><div class="big">' + this.fmt(t / 1000) + '<span style="font-size:30px">.' + pad(cs) + '</span></div>' + laps;
      $('p2').innerHTML = '<div class="mid">Alarm</div><div class="big' + (this.al.on ? ' yel' : ' dim') + '">' + pad(this.al.h) + ':' + pad(this.al.m) + '</div><div class="mid">' + (this.al.on ? '<b class="grn">On</b>' : 'Off') + '</div><div class="dim" style="font-size:15px;padding:12px 18px">Rings while this app is open</div>';
    },
    key: function (k) {
      var cd = this.cd, p = this.panel;
      if (k === 37) { if (p === 0) return false; this.panel--; this.tick(); return true; }
      if (k === 39) { if (p < 2) this.panel++; this.tick(); return true; }
      if (p === 0) {
        var step = k === 38 ? 60 : k === 40 ? -60 : k === 33 ? 600 : k === 34 ? -600 : 0;
        if (step && !cd.run) { cd.set = Math.max(60, Math.min(24 * 3600, (cd.left > 0 && cd.left < cd.set ? Math.ceil(cd.left / 60) * 60 : cd.set) + step)); cd.left = cd.set; store('cdset', cd.set); }
        else if (k === 13) { if (cd.run) { cd.run = false; cd.left = (cd.end - Date.now()) / 1000; } else { if (cd.left <= 0) cd.left = cd.set; cd.end = Date.now() + cd.left * 1000; cd.run = true; } }
        else if (k === 403) { cd.run = false; cd.left = cd.set; }
        else if (!step) return false;
      } else if (p === 1) {
        var sw = this.sw;
        if (k === 13) { if (sw.run) { sw.acc += Date.now() - sw.start; sw.run = false; } else { sw.start = Date.now(); sw.run = true; } }
        else if (k === 404) { if (sw.run) sw.laps.unshift(this.swTime()); }
        else if (k === 403) { sw.run = false; sw.acc = 0; sw.laps = []; }
        else if (k === 38 || k === 40) return true;
        else return false;
      } else {
        var al = this.al, mins = al.h * 60 + al.m, d = k === 38 ? 1 : k === 40 ? -1 : k === 33 ? 60 : k === 34 ? -60 : 0;
        if (d) { mins = (mins + d + 1440) % 1440; al.h = Math.floor(mins / 60); al.m = mins % 60; al.on = true; }
        else if (k === 13) al.on = !al.on;
        else return false;
        store('alarm', al);
      }
      this.tick(); return true;
    }
  };
  var ringing = false;
  function ring(text) {
    ringing = true; $('ringT').innerHTML = esc(text); $('ring').style.display = 'block';
    var a = $('chime'); try { a.loop = true; a.currentTime = 0; a.play(); } catch (e) {}
  }
  function stopRing() { ringing = false; $('ring').style.display = 'none'; var a = $('chime'); try { a.pause(); a.loop = false; } catch (e) {} }
  function chimeOnce() { var a = $('chime'); try { a.loop = false; a.currentTime = 0; a.play(); } catch (e) {} }

  // ---------- Sky ----------
  function moonSvg(lit, waxing, r) {
    var cx = r + 4, cy = r + 4, rx = Math.abs(1 - 2 * lit) * r;
    var path = 'M' + cx + ',' + (cy - r) + ' A' + r + ',' + r + ' 0 0 1 ' + cx + ',' + (cy + r) + ' A' + rx + ',' + r + ' 0 0 ' + (lit < 0.5 ? 0 : 1) + ' ' + cx + ',' + (cy - r) + ' Z';
    return '<svg width="' + (2 * r + 8) + '" height="' + (2 * r + 8) + '" xmlns="http://www.w3.org/2000/svg"><circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="#263040"/>' +
      '<path d="' + path + '" fill="#fff3c4"' + (waxing ? '' : ' transform="translate(' + (2 * cx) + ',0) scale(-1,1)"') + '/></svg>';
  }
  var PHASE = { 0: 'New moon', 0.25: 'First quarter', 0.5: 'Full moon', 0.75: 'Last quarter' };
  var Sky1 = {
    name: 'Sun & moon', focusable: false, help: '<span class="k">▲▼</span>Menu &nbsp; City is set in Settings',
    show: function (v) {
      var c = city(), n = iranNow(), t = C.prayerTimes(n.y, n.m, n.d, c[1], c[2], TZ), jdn = C.g2d(n.y, n.m, n.d), yd = C.d2g(jdn - 1), t0 = C.prayerTimes(yd.y, yd.m, yd.d, c[1], c[2], TZ);
      var len = t.sunset - t.sunrise, dl = Math.round((len - (t0.sunset - t0.sunrise)) * 60 * 60), mn = Sky.moonNow(new Date()), i;
      var ph = Sky.nextPhases(new Date(), 4), ec = Sky.nextEclipses(new Date(), 5), phh = '', ech = '';
      for (i = 0; i < ph.length; i++) phh += '<div class="row" style="font-size:17px"><span>' + PHASE[ph[i].phase] + '</span><span>' + dateLabel(ph[i].date) + '</span></div>';
      for (i = 0; i < ec.length; i++) {
        var e = ec[i], vis = '';
        if (/lunar/.test(e.eclipse)) {   // visible from the city if the sun is down there at that moment
          var it = iranTime(e.date), tt = C.prayerTimes(it.y, it.m, it.d, c[1], c[2], TZ), hh = it.h + it.mi / 60;
          vis = (hh < tt.sunrise || hh > tt.sunset) ? ' <b class="grn">· seen</b>' : ' <span class="dim">· not seen</span>';
        }
        ech += '<div class="row" style="font-size:17px"><span>' + e.eclipse.replace(' eclipse', '') + vis + '</span><span>' + shortDate(e.date) + '</span></div>';
      }
      v.innerHTML = '<div style="position:relative;height:590px">' +
        '<div class="card" style="left:0;top:0;width:470px;height:250px"><h3>Sun · ' + esc(c[0]) + '</h3>' +
        '<div class="row"><span>Sunrise</span><b>' + C.hm(t.sunrise) + '</b></div><div class="row"><span>Solar noon</span><b>' + C.hm(t.dhuhr) + '</b></div>' +
        '<div class="row"><span>Sunset</span><b>' + C.hm(t.sunset) + '</b></div><div class="row"><span>Day length</span><b>' + Math.floor(len) + ' h ' + Math.round((len % 1) * 60) + ' min</b></div>' +
        '<div class="dim" style="font-size:16px;margin-top:6px">' + (dl >= 0 ? dl + ' s longer' : -dl + ' s shorter') + ' than yesterday</div></div>' +
        '<div class="card" style="left:486px;top:0;width:482px;height:250px"><h3>Moon now</h3><div style="float:left;margin:6px 24px 0 0">' + moonSvg(mn.lit, mn.waxing, 80) + '</div>' +
        '<div class="mid" style="padding-top:30px"><b>' + Math.round(mn.lit * 100) + '% lit</b><br>' + (mn.waxing ? 'Waxing' : 'Waning') + '<br><span class="dim">' + mn.age.toFixed(1) + ' days old</span></div></div>' +
        '<div class="card" style="left:0;top:266px;width:470px;height:240px"><h3>Next moon phases (Iran time)</h3>' + phh + '</div>' +
        '<div class="card" style="left:486px;top:266px;width:482px;height:240px"><h3>Next eclipses (Iran time)</h3>' + ech + '<div class="dim" style="font-size:14px;margin-top:6px">Seen / not seen: whether a lunar eclipse happens at night in ' + esc(c[0]) + '</div></div></div>';
    }
  };

  // ---------- Map helper (Iran box; dots only) ----------
  function mapBox(w, h) { return { w: w, h: h, x: function (lon) { return (lon - 44) / 19.5 * w; }, y: function (lat) { return (40 - lat) / 15.5 * h; } }; }
  function cityDots(m) {
    var h = '', i;
    for (i = 0; i < C.CITIES.length; i++) {
      var c = C.CITIES[i], x = m.x(c[2]), y = m.y(c[1]);
      h += '<div class="dot" style="left:' + (x - 3) + 'px;top:' + (y - 3) + 'px;width:6px;height:6px;background:rgba(255,255,255,.5)"></div>' +
        (i < 12 ? '<div class="dotl" style="left:' + (x + 6) + 'px;top:' + (y - 8) + 'px">' + esc(c[0]) + '</div>' : '');
    }
    return h;
  }
  function nearestCity(lat, lon) {
    var best = null, bd = 1e9, i;
    for (i = 0; i < C.CITIES.length; i++) {
      var c = C.CITIES[i], dLat = (lat - c[1]) * Math.PI / 180, dLon = (lon - c[2]) * Math.PI / 180;
      var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(lat * Math.PI / 180) * Math.cos(c[1] * Math.PI / 180) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
      var d = 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
      if (d < bd) { bd = d; best = c[0]; }
    }
    return { name: best, km: Math.round(bd) };
  }

  // ---------- Earthquakes ----------
  var Quakes = {
    name: 'Earthquakes', sel: 0, seen: load('qseen', {}),
    help: '<span class="k">▲▼</span>Choose &nbsp; <span class="k kg">Green</span>Refresh &nbsp; <span class="k">◀</span>Menu &nbsp; Iran and nearby · USGS · last 30 days · magnitude 2.5+',
    url: function () {
      var s = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
      return 'https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&minlatitude=24.5&maxlatitude=40&minlongitude=44&maxlongitude=63.5&minmagnitude=2.5&orderby=time&limit=120&starttime=' + s;
    },
    fetch: function (cb, force) {
      var me = this;
      if (force) store('c.quakes', null);
      cached('quakes', 10, this.url(), function (d) {
        if (d && d.features) {
          var q = [], i;
          for (i = 0; i < d.features.length; i++) {
            var f = d.features[i], p = f.properties, g = f.geometry.coordinates;
            if (p.mag === null) continue;
            q.push({ id: f.id, mag: p.mag, place: p.place || '', time: p.time, lon: g[0], lat: g[1], depth: g[2] });
          }
          data.quakes = q; me.alert();
        }
        if (cb) cb();
      });
    },
    alert: function () {   // a new strong quake in the last 24 hours: toast and chime once
      var q = data.quakes || [], i, changed = false;
      for (i = 0; i < q.length; i++) {
        if (q[i].mag >= cfg.qmin && /Iran/.test(q[i].place) && Date.now() - q[i].time < 86400000 && !this.seen[q[i].id]) {
          this.seen[q[i].id] = 1; changed = true;
          toast('Earthquake M' + q[i].mag.toFixed(1) + ' · ' + q[i].place + ' · ' + ago(q[i].time)); chimeOnce();
        }
      }
      if (changed) store('qseen', this.seen);
    },
    show: function (v) { this.v = v; this.render(); var me = this; this.fetch(function () { if (cur === me) me.render(); }); },
    render: function () {
      var q = data.quakes, m = mapBox(400, 318), h = '', i;
      if (!q) { this.v.innerHTML = '<div class="mid dim">Loading earthquakes…</div>'; return; }
      if (this.sel >= q.length) this.sel = Math.max(0, q.length - 1);
      var top = Math.max(0, Math.min(this.sel - 5, q.length - 12)), act = body().className !== 'menu';
      h += '<div class="list" style="left:0;top:0;width:552px;height:540px">';
      if (!q.length) h += '<div class="mid grn">No earthquakes of magnitude 2.5+ in the last 30 days.</div>';
      for (i = top; i < Math.min(q.length, top + 12); i++) {
        var e = q[i];
        h += '<div class="row' + (i === this.sel && act ? ' sel' : '') + '" style="font-size:17px"><span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:380px"><span class="badge" style="background:' + magColor(e.mag) + '">' + e.mag.toFixed(1) + '</span>' + esc(e.place) + '</span><span class="dim">' + ago(e.time) + '</span></div>';
      }
      h += '</div><div class="card" style="left:568px;top:0;width:400px;height:318px;padding:0">' + cityDots(m);
      for (i = q.length - 1; i >= 0; i--) {
        var r = Math.max(4, (q[i].mag - 2) * 4), sel = i === this.sel;
        h += '<div class="dot" style="left:' + (m.x(q[i].lon) - r) + 'px;top:' + (m.y(q[i].lat) - r) + 'px;width:' + 2 * r + 'px;height:' + 2 * r + 'px;background:' + magColor(q[i].mag) + ';opacity:' + (sel ? 1 : 0.6) + (sel ? ';box-shadow:0 0 0 3px #fff' : '') + '"></div>';
      }
      h += '</div>';
      var s = q[this.sel];
      if (s) {
        var nc = nearestCity(s.lat, s.lon);
        h += '<div class="card" style="left:568px;top:334px;width:400px;height:206px"><h3>Selected</h3><div class="mid"><b>Magnitude ' + s.mag.toFixed(1) + '</b></div>' +
          '<div style="font-size:17px;line-height:1.6">' + esc(s.place) + '<br>' + dateLabel(new Date(s.time)) + ' Iran time<br>Depth ' + Math.round(s.depth) + ' km · ' + nc.km + ' km from ' + esc(nc.name) + '</div></div>';
      }
      this.v.innerHTML = '<div style="position:relative;height:560px">' + h + '</div>';
    },
    key: function (k) {
      var q = data.quakes || [];
      if (k === 38 && this.sel > 0) { this.sel--; this.render(); return true; }
      if (k === 40 && this.sel < q.length - 1) { this.sel++; this.render(); return true; }
      if (k === 38 || k === 40) return true;
      if (k === 404) { var me = this; toast('Refreshing…'); this.fetch(function () { me.render(); }, true); return true; }
      return false;
    }
  };

  // ---------- Air map ----------
  var Air = {
    name: 'Air map', help: '<span class="k kg">Green</span>Refresh &nbsp; <span class="k">◀</span>Menu &nbsp; US AQI from Open-Meteo',
    show: function (v) { this.v = v; this.fetch(false); },
    fetch: function (force) {
      var lat = [], lon = [], i, me = this;
      for (i = 0; i < C.CITIES.length; i++) { lat.push(C.CITIES[i][1]); lon.push(C.CITIES[i][2]); }
      if (force) store('c.airall', null);
      this.v.innerHTML = '<div class="mid dim">Loading air quality…</div>';
      cached('airall', 30, 'https://air-quality-api.open-meteo.com/v1/air-quality?latitude=' + lat.join(',') + '&longitude=' + lon.join(',') + '&current=us_aqi,pm2_5', function (d, t) {
        if (cur !== me) return;
        if (!d) { me.v.innerHTML = '<div class="mid red">No connection</div>'; return; }
        if (!(d instanceof Array)) d = [d];
        var rows = [], m = mapBox(530, 430), h = '<div class="card" style="left:0;top:0;width:560px;height:460px;padding:0"><div style="position:absolute;left:12px;top:14px">', placed = [];
        for (i = 0; i < d.length && i < C.CITIES.length; i++) {
          var a = d[i].current ? d[i].current.us_aqi : null; if (a === null || a === undefined) continue;
          var c = C.CITIES[i], ai = aqiInfo(a), x = m.x(c[2]), y = m.y(c[1]), free = true, j;
          rows.push([c[0], a, ai]);
          for (j = 0; j < placed.length; j++) if (Math.abs(placed[j][0] - x) < 70 && Math.abs(placed[j][1] - y) < 22) free = false;
          h += '<div class="dot" style="left:' + (x - 13) + 'px;top:' + (y - 13) + 'px;width:26px;height:26px;line-height:26px;font-size:11px;background:' + ai[1] + '">' + a + '</div>';
          if (free) { placed.push([x, y]); h += '<div class="dotl" style="left:' + (x + 15) + 'px;top:' + (y - 8) + 'px">' + esc(c[0]) + '</div>'; }
        }
        h += '</div>';
        h += '</div>';
        rows.sort(function (p, q) { return q[1] - p[1]; });
        h += '<div class="list" style="left:580px;top:0;width:388px"><div class="dim" style="font-size:16px;margin-bottom:4px">Worst first · ' + ago(t) + '</div>';
        for (i = 0; i < Math.min(11, rows.length); i++) h += '<div class="row" style="font-size:17px;line-height:36px"><span><span class="badge" style="background:' + rows[i][2][1] + '">' + rows[i][1] + '</span>' + esc(rows[i][0]) + '</span><span class="dim">' + rows[i][2][0] + '</span></div>';
        h += '</div>';
        me.v.innerHTML = '<div style="position:relative;height:560px">' + h + '</div>';
      });
    },
    key: function (k) { if (k === 404) { this.fetch(true); return true; } return k === 38 || k === 40; }
  };

  // ---------- Currency ----------
  var CUR = [['IRT', 'Toman'], ['IRR', 'Rial'], ['USD', 'US dollar'], ['EUR', 'Euro'], ['GBP', 'British pound'], ['AED', 'UAE dirham'], ['TRY', 'Turkish lira'],
    ['CNY', 'Chinese yuan'], ['IQD', 'Iraqi dinar'], ['AFN', 'Afghan afghani'], ['CAD', 'Canadian dollar'], ['AUD', 'Australian dollar'], ['RUB', 'Russian ruble'], ['CHF', 'Swiss franc']];
  var Money = {
    name: 'Currency', rates: null, ratesAt: 0,
    help: '<span class="k">▲▼</span>Field &nbsp; <span class="k">◀ ▶</span>Change &nbsp; <span class="k">OK</span>Type &nbsp; Rates: open.er-api.com',
    show: function (v) {
      var s = load('money', { amt: '100', from: 2, to: 0, src: 1, mkt: '', coin: '', gram: '' }), me = this, opts = [], i;
      for (i = 0; i < CUR.length; i++) opts.push([i, CUR[i][0] + ' · ' + CUR[i][1]]);
      v.innerHTML = '<div style="position:relative;height:560px"><div id="mForm" style="position:absolute;left:0;top:0;width:520px"></div><div class="card" id="mOut" style="left:540px;top:0;width:428px;height:540px"></div></div>';
      this.form = new Form($('mForm'), [
        { id: 'amt', label: 'Amount', type: 'text', value: s.amt },
        { id: 'from', label: 'From', type: 'choice', value: s.from, options: opts },
        { id: 'to', label: 'To', type: 'choice', value: s.to, options: opts },
        { id: 'src', label: 'Rial rate', type: 'choice', value: s.src, options: [[0, 'From the internet'], [1, 'Your price below']] },
        { id: 'mkt', label: 'Dollar, market', type: 'text', value: s.mkt, hint: 'Toman per US dollar' },
        { id: 'coin', label: 'Gold coin', type: 'text', value: s.coin, hint: 'Emami coin, Toman' },
        { id: 'gram', label: 'Gold 18k / g', type: 'text', value: s.gram, hint: 'Toman per gram' }
      ], function () { me.save(); me.out(); });
      this.form.active = body().className !== 'menu'; this.form.render();
      cached('rates', 360, 'https://open.er-api.com/v6/latest/USD', function (d, t) { if (d && d.rates) { me.rates = d.rates; me.ratesAt = t; } if (cur === me) me.out(); });
      this.out();
    },
    num: function (s) { s = String(s || '').replace(/[۰-۹]/g, function (c) { return c.charCodeAt(0) - 1776; }).replace(/[٠-٩]/g, function (c) { return c.charCodeAt(0) - 1632; }).replace(/[^\d.]/g, ''); return parseFloat(s) || 0; },
    save: function () { var f = this.form; store('money', { amt: f.get('amt').value, from: f.get('from').value, to: f.get('to').value, src: f.get('src').value, mkt: f.get('mkt').value, coin: f.get('coin').value, gram: f.get('gram').value }); },
    perUsd: function (code) {
      var r = this.rates; if (!r) return 0;
      var mkt = this.num(this.form.get('mkt').value), useM = this.form.get('src').value === 1 && mkt > 0;
      var irr = useM ? mkt * 10 : r.IRR;
      if (code === 'IRR') return irr; if (code === 'IRT') return irr / 10;
      return r[code] || 0;
    },
    out: function () {
      if (!$('mOut') || !this.form) return;
      var f = this.form, h = '<h3>Result</h3>';
      if (!this.rates) { $('mOut').innerHTML = h + '<div class="dim mid">Getting exchange rates…</div>'; return; }
      var a = this.num(f.get('amt').value), fr = CUR[f.get('from').value][0], to = CUR[f.get('to').value][0];
      var res = a / this.perUsd(fr) * this.perUsd(to), useM = f.get('src').value === 1 && this.num(f.get('mkt').value) > 0;
      h += '<div class="mid dim">' + fmtNum(a, a % 1 ? 2 : 0) + ' ' + fr + ' =</div><div class="big" style="font-size:40px;word-wrap:break-word">' + fmtNum(res, res < 100 ? 2 : 0) + ' ' + to + '</div>';
      h += '<div class="dim" style="font-size:15px;margin:6px 0 10px">' + (useM ? 'Rial at your own dollar price' : 'Rial rate from open.er-api.com; street prices can differ, so you can type your own') + ' · updated ' + ago(this.ratesAt) + '</div><h3>1 unit in Toman</h3>';
      var show = ['USD', 'EUR', 'GBP', 'AED', 'TRY', 'CNY'], i;
      for (i = 0; i < show.length; i++) h += '<div class="row" style="font-size:17px;line-height:34px"><span>' + show[i] + '</span><b>' + fmtNum(this.perUsd('IRT') / this.perUsd(show[i])) + '</b></div>';
      var coin = this.num(f.get('coin').value), gram = this.num(f.get('gram').value);
      if (coin) h += '<div class="row" style="font-size:17px;line-height:34px"><span>Gold coin</span><b>' + fmtNum(coin) + '</b></div>';
      if (gram) h += '<div class="row" style="font-size:17px;line-height:34px"><span>Gold 18k, 1 g</span><b>' + fmtNum(gram) + '</b></div>';
      $('mOut').innerHTML = h;
    },
    key: function (k) { return this.form.key(k); },
    focus: function (on) { if (this.form) { this.form.active = on; this.form.render(); } }
  };

  // ---------- QR codes ----------
  qrcode.stringToBytes = qrcode.stringToBytesFuncs['UTF-8'];
  function wifiEsc(s) { return String(s).replace(/([\\;,:"])/g, '\\$1'); }
  var QR = {
    name: 'QR codes', reveal: false,
    help: '<span class="k">▲▼</span>Field &nbsp; <span class="k">◀ ▶</span>Change &nbsp; <span class="k">OK</span>Type &nbsp; <span class="k kb">Blue</span>Show / hide password &nbsp; Guests scan it with their phone camera',
    show: function (v) {
      var s = load('qr', { mode: 0, ssid: '', pass: '', sec: 0, hid: 0, url: '' }), me = this;
      v.innerHTML = '<div style="position:relative;height:560px"><div id="qForm" style="position:absolute;left:0;top:0;width:500px"></div>' +
        '<div class="card" style="left:520px;top:0;width:448px;height:540px;background:#fff;color:#111;text-align:center"><canvas id="qCan" width="380" height="380" style="margin-top:14px"></canvas><div id="qCap" style="font-size:20px;line-height:1.5"></div></div></div>';
      var wifi = function () { return me.form && me.form.get('mode').value === 0; };
      this.form = new Form($('qForm'), [
        { id: 'mode', label: 'QR code for', type: 'choice', value: s.mode, options: [[0, 'Wi-Fi network'], [1, 'Link or text']] },
        { id: 'ssid', label: 'Network name', type: 'text', value: s.ssid, hide: function () { return !wifi(); } },
        { id: 'pass', label: 'Password', type: 'text', secret: true, value: s.pass, hide: function () { return !wifi(); } },
        { id: 'sec', label: 'Security', type: 'choice', value: s.sec, options: [[0, 'WPA / WPA2 / WPA3'], [1, 'WEP'], [2, 'None (open)']], hide: function () { return !wifi(); } },
        { id: 'hid', label: 'Hidden network', type: 'choice', value: s.hid, options: [[0, 'No'], [1, 'Yes']], hide: function () { return !wifi(); } },
        { id: 'url', label: 'Link or text', type: 'text', value: s.url, hint: 'https://…', hide: function () { return wifi(); } }
      ], function () { me.save(); me.draw(); me.form.render(); });
      this.form.active = body().className !== 'menu'; this.form.render(); this.draw();
    },
    save: function () { var f = this.form; store('qr', { mode: f.get('mode').value, ssid: f.get('ssid').value, pass: f.get('pass').value, sec: f.get('sec').value, hid: f.get('hid').value, url: f.get('url').value }); },
    text: function () {
      var f = this.form;
      if (f.get('mode').value === 1) return String(f.get('url').value);
      var ssid = String(f.get('ssid').value); if (!ssid) return '';
      var sec = ['WPA', 'WEP', 'nopass'][f.get('sec').value];
      return 'WIFI:T:' + sec + ';S:' + wifiEsc(ssid) + ';' + (sec !== 'nopass' ? 'P:' + wifiEsc(f.get('pass').value) + ';' : '') + (f.get('hid').value ? 'H:true;' : '') + ';';
    },
    draw: function () {
      var cv = $('qCan'); if (!cv) return;
      var g = cv.getContext('2d'), txt = this.text(), f = this.form;
      g.fillStyle = '#fff'; g.fillRect(0, 0, 380, 380);
      if (!txt) { $('qCap').innerHTML = '<span style="color:#666">' + (f.get('mode').value === 0 ? 'Type the network name and password' : 'Type a link or some text') + '</span>'; return; }
      var q;
      try { q = qrcode(0, 'M'); q.addData(txt); q.make(); } catch (e) { $('qCap').innerHTML = 'Too long for a QR code'; return; }
      var n = q.getModuleCount(), cell = Math.floor(380 / (n + 8)), off = Math.floor((380 - cell * n) / 2), r, c;
      g.fillStyle = '#000';
      for (r = 0; r < n; r++) for (c = 0; c < n; c++) if (q.isDark(r, c)) g.fillRect(off + c * cell, off + r * cell, cell, cell);
      if (f.get('mode').value === 0) {
        var p = String(f.get('pass').value);
        $('qCap').innerHTML = '<b>Wi-Fi: ' + esc(f.get('ssid').value) + '</b><br>' + (f.get('sec').value === 2 ? 'Open network' : 'Password: ' + (this.reveal ? esc(p) : new Array(p.length + 1).join('•')));
      } else $('qCap').innerHTML = '<span style="word-wrap:break-word">' + esc(txt.length > 60 ? txt.slice(0, 60) + '…' : txt) + '</span>';
    },
    key: function (k) { if (k === 406) { this.reveal = !this.reveal; this.draw(); return true; } return this.form.key(k); },
    focus: function (on) { if (this.form) { this.form.active = on; this.form.render(); } }
  };

  // ---------- Network ----------
  function deviceKind(d) {
    var p = d.ports, has = function (x) { return p.indexOf(x) >= 0; };
    if (d.self) return 'This TV';
    if (d.router) return 'Router';
    if (d.ip === cfg.phone) return '4lii TV Server (Nokia)';
    if (has(3000)) return 'LG TV';
    if (has(62078)) return 'iPhone or iPad';
    if (has(8008) || has(8009)) return 'Chromecast / Google TV';
    if (has(5555)) return 'Android device';
    if (has(9100)) return 'Printer';
    if (has(554)) return 'Camera';
    if (has(445) || has(139)) return 'Windows PC';
    if (has(22)) return 'Computer (SSH)';
    if (has(80) || has(443) || has(8080)) return 'Device with a web page';
    var mac = d.mac ? parseInt(d.mac.slice(0, 2), 16) : 0;
    return (mac & 2) ? 'Phone or laptop (private address)' : 'Device';
  }
  var Network = {
    name: 'Network', result: null, scanning: false, sel: 0,
    help: '<span class="k">OK</span>Scan again &nbsp; <span class="k">▲▼</span>Scroll &nbsp; <span class="k">◀</span>Menu &nbsp; A scan takes about 20 seconds',
    show: function (v) { this.v = v; if (!this.result && !this.scanning) this.scan(); else this.render(); },
    scan: function () {
      var me = this; this.scanning = true; this.render();
      if (typeof PalmServiceBridge === 'undefined') { this.scanning = false; this.result = { error: 'The network scan runs on the TV only.' }; this.render(); return; }
      try {
        var b = new PalmServiceBridge();
        b.onservicecallback = function (msg) { var r = {}; try { r = JSON.parse(msg); } catch (e) {} me.scanning = false; me.result = r.returnValue ? r : { error: r.errorText || 'Scan failed' }; if (cur === me) me.render(); };
        b.call('luna://com.alii.today.service/scan', '{}'); window.netBridge = b;
      } catch (e) { this.scanning = false; this.result = { error: String(e) }; this.render(); }
    },
    render: function () {
      if (cur !== this) return;
      if (this.scanning) { this.v.innerHTML = '<div class="mid dim">Scanning your network…</div>'; return; }
      var r = this.result || {}, h = '', i;
      if (r.error) { this.v.innerHTML = '<div class="mid red">' + esc(r.error) + '</div>'; return; }
      var d = r.devices || [], top = Math.max(0, Math.min(this.sel, d.length - 11));
      h += '<div class="mid" style="margin-bottom:8px">' + d.length + ' devices on your network <span class="dim">· this TV is ' + esc(r.me) + '</span></div>';
      for (i = top; i < Math.min(d.length, top + 11); i++) {
        var x = d[i];
        h += '<div class="row" style="font-size:17px"><span><b style="display:inline-block;width:130px">' + esc(x.ip) + '</b>' + esc(deviceKind(x)) + (x.name && !/^_gateway$/.test(x.name) ? ' <span class="dim">· ' + esc(x.name) + '</span>' : '') + '</span>' +
          '<span class="dim">' + esc(x.mac || '') + (x.ports.length ? ' · ports ' + x.ports.join(', ') : '') + '</span></div>';
      }
      this.v.innerHTML = h;
    },
    key: function (k) {
      var n = this.result && this.result.devices ? this.result.devices.length : 0;
      if (k === 13) { if (!this.scanning) this.scan(); return true; }
      if (k === 38) { if (this.sel > 0) this.sel--; this.render(); return true; }
      if (k === 40) { if (this.sel < n - 11) this.sel++; this.render(); return true; }
      return false;
    }
  };

  // ---------- Settings ----------
  var Settings = {
    name: 'Settings', help: '<span class="k">▲▼</span>Field &nbsp; <span class="k">◀ ▶</span>Change &nbsp; <span class="k">OK</span>Type',
    show: function (v) {
      var cities = [], i, me = this;
      for (i = 0; i < C.CITIES.length; i++) cities.push([i, C.CITIES[i][0]]);
      v.innerHTML = '<div id="sForm" style="width:700px"></div><div class="dim" style="font-size:17px;line-height:1.6;margin-top:16px;width:700px">' +
        'The phone server fetches websites this TV\'s old browser can\'t open (it needs 4lii TV Server 1.4 on the Nokia). Events, Wi-Fi details and prices are saved on this TV only.</div>';
      this.form = new Form($('sForm'), [
        { id: 'city', label: 'City', type: 'choice', value: cfg.city, options: cities },
        { id: 'phone', label: 'Phone server', type: 'text', value: cfg.phone, hint: '10.5.0.227' },
        { id: 'news', label: 'News', type: 'choice', value: cfg.news === 'fa' ? 0 : 1, options: [[0, 'BBC Persian'], [1, 'BBC World (English)']] },
        { id: 'qmin', label: 'Quake alerts from', type: 'choice', value: [4, 4.5, 5, 5.5].indexOf(cfg.qmin) < 0 ? 0 : [4, 4.5, 5, 5.5].indexOf(cfg.qmin), options: [[0, 'Magnitude 4.0'], [1, 'Magnitude 4.5'], [2, 'Magnitude 5.0'], [3, 'Magnitude 5.5']] }
      ], function (f) {
        if (f.id === 'city') { cfg.city = f.value; store('city', cfg.city); }
        if (f.id === 'phone') { cfg.phone = String(f.value).replace(/[^0-9a-zA-Z.:-]/g, ''); store('phone', cfg.phone); }
        if (f.id === 'news') { cfg.news = f.value === 0 ? 'fa' : 'en'; store('news', cfg.news); data.news = []; }
        if (f.id === 'qmin') { cfg.qmin = [4, 4.5, 5, 5.5][f.value]; store('qmin', cfg.qmin); }
        toast('Saved');
      });
      this.form.active = body().className !== 'menu'; this.form.render();
    },
    key: function (k) { return this.form.key(k); },
    focus: function (on) { if (this.form) { this.form.active = on; this.form.render(); } }
  };

  // =====================================================================================
  // Menu and keys
  // =====================================================================================
  var SCREENS = [Dash, Events, World, Timer, Sky1, Quakes, Air, Money, QR, Network, Settings];
  var msel = load('screen', 0), cur = null;
  if (!(msel >= 0 && msel < SCREENS.length)) msel = 0;
  function body() { return document.body; }
  function renderMenu() {
    var h = '', i;
    for (i = 0; i < SCREENS.length; i++) h += '<div class="mi' + (i === msel ? ' sel' : '') + '">' + esc(SCREENS[i].name) + '</div>';
    $('mlist').innerHTML = h;
  }
  function open(i) {
    msel = i; store('screen', i); cur = SCREENS[i]; renderMenu();
    $('title').innerHTML = esc(cur.name);
    cur.show($('view'));
    $('help').innerHTML = cur.help || '';
  }
  function setFocus(content) {
    body().className = content ? '' : 'menu';
    if (cur.focus) cur.focus(content);
    if (cur.render && !cur.form) cur.render();
    if (cur === Timer) Timer.tick();
  }

  document.addEventListener('keydown', function (e) {
    var k = e.keyCode, a = document.activeElement;
    if (ringing) { if (k === 13 || k === 461 || k === 8 || k === 27) { stopRing(); e.preventDefault(); } return; }
    if (a && a.tagName === 'INPUT') {                 // typing in a field: the TV keyboard handles most keys
      if (k === 13 || k === 461 || k === 27 || k === 38 || k === 40) {
        if (a.onblur) a.onblur.call(a);              // keep the typed text even if no blur event arrives
        a.blur(); e.preventDefault();
        if ((k === 38 || k === 40) && cur.key) cur.key(k);
      }
      return;
    }
    if (body().className === 'menu') {
      if (k === 38 && msel > 0) open(msel - 1);
      else if (k === 40 && msel < SCREENS.length - 1) open(msel + 1);
      else if ((k === 13 || k === 39) && cur.key && cur.focusable !== false) setFocus(true);
      else if (k === 461 || k === 8 || k === 27) { try { window.close(); } catch (er) {} }
      else if (k === 38 || k === 40) {}
      else return;
      e.preventDefault(); return;
    }
    if (cur.key && cur.key(k)) { e.preventDefault(); return; }
    if (k === 37 || k === 461 || k === 8 || k === 27) { setFocus(false); e.preventDefault(); }
  }, false);

  // Magic Remote / mouse on the menu (pointer.js handles the pages): pointing opens a screen while the menu is active,
  // a click opens it from anywhere.
  window.pointerHook = function (type, x, y, e) {
    var t = e && e.target, el, i;
    if (ringing) return false;
    for (el = t; el && el.parentNode && el.parentNode.id !== 'mlist'; el = el.parentNode) {}
    if (!el || !el.parentNode) {
      // On the page while the menu is active: pointing does nothing, a click first moves into the page.
      if (body().className !== 'menu' || !$('menu') || $('menu').contains(t)) return false;
      if (type === 'move') return true;
      if (type === 'click' && cur.key && cur.focusable !== false) setFocus(true);
      return false;
    }
    for (i = 0; el.previousElementSibling; el = el.previousElementSibling) i++;
    if (type === 'click') { if (body().className !== 'menu') setFocus(false); if (i !== msel) open(i); return true; }
    if (type === 'move') { if (body().className === 'menu' && i !== msel) open(i); return true; }
    return false;
  };

  renderMenu(); open(msel);
  setInterval(function () { if (cur === Dash) Dash.tick(); if (cur === World) World.tick(); }, 10000);
  setInterval(function () { Timer.tick(); }, 250);
  setInterval(function () { data.newsIdx++; if (cur === Dash) Dash.tick(); }, 12000);
  setInterval(function () { if (cur === Dash) Dash.refresh(); else Quakes.fetch(); }, 10 * 60 * 1000);
  if (cur !== Dash) Quakes.fetch();
  // test hook for the desktop preview
  window.__today = { open: open, setFocus: setFocus, screens: SCREENS };
})();
