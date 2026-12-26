// Book and subtitle reader for Files: big text, pages, Persian (right-to-left) and English, remembers the page.
// ES5 only (webOS 2).
var Reader = (function () {
  var CP1256 = '\u20ac\u067e\u201a\u0192\u201e\u2026\u2020\u2021\u02c6\u2030\u0679\u2039\u0152\u0686\u0698\u0688\u06af\u2018\u2019\u201c\u201d\u2022\u2013\u2014\u06a9\u2122\u0691\u203a\u0153\u200c\u200d\u06ba\u00a0\u060c\u00a2\u00a3\u00a4\u00a5\u00a6\u00a7\u00a8\u00a9\u06be\u00ab\u00ac\u00ad\u00ae\u00af\u00b0\u00b1\u00b2\u00b3\u00b4\u00b5\u00b6\u00b7\u00b8\u00b9\u061b\u00bb\u00bc\u00bd\u00be\u061f\u06c1\u0621\u0622\u0623\u0624\u0625\u0626\u0627\u0628\u0629\u062a\u062b\u062c\u062d\u062e\u062f\u0630\u0631\u0632\u0633\u0634\u0635\u0636\u00d7\u0637\u0638\u0639\u063a\u0640\u0641\u0642\u0643\u00e0\u0644\u00e2\u0645\u0646\u0647\u0648\u00e7\u00e8\u00e9\u00ea\u00eb\u0649\u064a\u00ee\u00ef\u064b\u064c\u064d\u064e\u00f4\u064f\u0650\u00f7\u0651\u00f9\u0652\u00fb\u00fc\u200e\u200f\u06d2';
  var SIZES = [26, 32, 38, 46, 56], THEMES = ['dark', 'sepia', 'light'], SEG = 24000, MAXB = 6 * 1048576;
  var $ = function (id) { return document.getElementById(id); };
  function load(k, d) { try { var v = localStorage.getItem('alii.files.' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } }
  function store(k, v) { try { localStorage.setItem('alii.files.' + k, JSON.stringify(v)); } catch (e) {} }
  function esc(s) { return String(s).replace(/[&<>]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]; }); }

  // bytes (a binary string) -> text: UTF-8 / UTF-16 with BOM, else UTF-8, else old Windows Persian (cp1256)
  function decode(bin) {
    var c0 = bin.charCodeAt(0), c1 = bin.charCodeAt(1), i, out;
    if (c0 === 0xFF && c1 === 0xFE || c0 === 0xFE && c1 === 0xFF) {
      out = []; var le = c0 === 0xFF;
      for (i = 2; i + 1 < bin.length; i += 2) out.push(String.fromCharCode(le ? bin.charCodeAt(i) | bin.charCodeAt(i + 1) << 8 : bin.charCodeAt(i) << 8 | bin.charCodeAt(i + 1)));
      return out.join('');
    }
    if (c0 === 0xEF && c1 === 0xBB && bin.charCodeAt(2) === 0xBF) bin = bin.slice(3);
    try { return decodeURIComponent(escape(bin)); } catch (e) {}
    // A file cut in the middle of a UTF-8 letter: drop the last few bytes and try again.
    for (i = 1; i <= 3; i++) { try { return decodeURIComponent(escape(bin.slice(0, bin.length - i))); } catch (e2) {} }
    out = [];
    for (i = 0; i < bin.length; i++) { var b = bin.charCodeAt(i); out.push(b < 128 ? bin.charAt(i) : CP1256.charAt(b - 128)); }
    out = out.join('');
    // Persian files from old Windows use the Arabic ye and kaf; show the Persian letters.
    if (/[\u067E\u0686\u0698\u06AF]/.test(out)) out = out.replace(/\u064A/g, '\u06CC').replace(/\u0643/g, '\u06A9');
    return out;
  }

  // .srt / .vtt -> readable text; with times, each line starts with [h:mm:ss]
  function subsToText(t, times) {
    var blocks = t.replace(/\r/g, '').replace(/^WEBVTT[^\n]*\n/, '').split(/\n\s*\n/), out = [];
    for (var i = 0; i < blocks.length; i++) {
      var ls = blocks[i].split('\n'), tm = '', txt = [];
      for (var j = 0; j < ls.length; j++) {
        var l = ls[j].trim();
        if (!l || /^\d+$/.test(l)) continue;
        var m = /^(\d+:)?(\d+):(\d+)[,.]\d+\s*-->/.exec(l);
        if (m) { tm = '[' + (m[1] ? +m[1].slice(0, -1) + ':' : '0:') + m[2] + ':' + m[3] + '] '; continue; }
        txt.push(l.replace(/<[^>]+>/g, '').replace(/\{\\[^}]*\}/g, ''));
      }
      if (txt.length) out.push((times ? tm : '') + txt.join(' '));
    }
    return out.join('\n\n');
  }

  function split(text) {
    var segs = [], i = 0;
    while (i < text.length) {
      var end = Math.min(text.length, i + SEG);
      if (end < text.length) { var nl = text.lastIndexOf('\n', end); if (nl > i + SEG / 2) end = nl + 1; }
      segs.push(text.slice(i, end)); i = end;
    }
    return segs.length ? segs : [''];
  }
  function isRtl(t) {
    var s = t.slice(0, 4000), ar = (s.match(/[\u0600-\u06FF]/g) || []).length, la = (s.match(/[A-Za-z]/g) || []).length;
    return ar > la;
  }

  var R = null;   // the open book

  function el() {
    var box = $('reader');
    if (!box) {
      box = document.createElement('div'); box.id = 'reader';
      box.innerHTML = '<div id="rpage"><div id="rtext"></div></div><div id="rbar"><span id="rname"></span><span id="rpos"></span></div><div id="rprog"><i></i></div><div id="rhelp"></div>';
      document.body.appendChild(box);
    }
    return box;
  }

  function lineH() { return Math.round(SIZES[R.size] * 1.75); }
  function layout() {
    var page = $('rpage'), lh = lineH(), avail = 720 - 60 - 74;
    var ph = Math.floor(avail / lh) * lh;
    page.style.height = ph + 'px';
    page.style.top = Math.round(40 + (avail - ph) / 2) + 'px';
    var t = $('rtext');
    t.style.fontSize = SIZES[R.size] + 'px'; t.style.lineHeight = lh + 'px';
    t.className = R.rtl ? 'rtl' : '';
    var ps = R.segs[R.seg].split('\n'), h = '';
    for (var i = 0; i < ps.length; i++) h += ps[i].trim() ? '<div dir="auto">' + esc(ps[i]) + '</div>' : '<div class="gap"></div>';
    t.innerHTML = h;
    t.style.top = '0px';
    R.ph = ph;
    R.pages = Math.max(1, Math.ceil((t.offsetHeight - 2) / ph));
    if (R.page >= R.pages) R.page = R.pages - 1;
    if (R.page < 0) R.page = R.pages - 1;   // -1 means "last page" (going back a part)
    show();
  }
  function show() {
    $('rtext').style.top = (-R.page * R.ph) + 'px';
    var f = (R.seg + (R.page + 1) / R.pages) / R.segs.length;
    $('rpos').textContent = 'Page ' + (R.page + 1) + ' / ' + R.pages + (R.segs.length > 1 ? '  ·  part ' + (R.seg + 1) + ' / ' + R.segs.length : '') + '  ·  ' + Math.round(f * 100) + '%';
    $('rprog').firstChild.style.width = (f * 100) + '%';
    var all = load('pos', {});
    all[R.path] = { seg: R.seg, page: R.page, t: Date.now() };
    var ks = Object.keys(all); if (ks.length > 60) { ks.sort(function (a, b) { return all[a].t - all[b].t; }); delete all[ks[0]]; }
    store('pos', all);
  }
  function go(d) {
    var p = R.page + d;
    if (p >= R.pages) { if (R.seg < R.segs.length - 1) { R.seg++; R.page = 0; layout(); } else flash('The end'); return; }
    if (p < 0) { if (R.seg > 0) { R.seg--; R.page = -1; layout(); } else flash('This is the first page'); return; }
    R.page = p; show();
  }
  function jump(frac) { R.seg = Math.min(R.segs.length - 1, Math.floor(frac * R.segs.length)); R.page = 0; layout(); }
  function flash(t) { var b = $('rhelp'); b.textContent = t; b.style.display = 'block'; clearTimeout(flash.t); flash.t = setTimeout(function () { b.style.display = 'none'; }, 2500); }
  function theme() { el().className = 'th-' + THEMES[R.theme]; }
  function setText(raw) {
    var t = R.subs ? subsToText(raw, R.times) : raw.replace(/\r\n?/g, '\n');
    R.segs = split(t); R.rtl = isRtl(t);
  }

  function open(path, name, readChunk, done) {
    var box = el();
    R = { path: path, name: name, size: load('rsize', 1), theme: load('rtheme', 0), subs: /\.(srt|vtt)$/i.test(name), times: false, seg: 0, page: 0, segs: ['Loading…'], pages: 1 };
    theme(); box.style.display = 'block';
    $('rname').textContent = name;
    $('rtext').innerHTML = '<div>Loading…</div>';
    var parts = [], got = 0;
    (function next() {
      readChunk(got, function (r) {
        if (!R || R.path !== path) return;
        if (!r.returnValue) { $('rtext').innerHTML = '<div>Can\'t read this file: ' + esc(r.errorText || 'error') + '</div>'; return; }
        var bin = atob(r.data); parts.push(bin); got += bin.length;
        if (bin.length && got < r.size && got < MAXB) { $('rtext').innerHTML = '<div>Loading… ' + Math.round(100 * got / r.size) + '%</div>'; next(); return; }
        R.raw = decode(parts.join('')); parts = null;
        setText(R.raw);
        var saved = load('pos', {})[path];
        if (saved && saved.seg < R.segs.length) { R.seg = saved.seg; R.page = saved.page; }
        layout();
        if (got >= MAXB && got < r.size) flash('Showing the first 6 MB of this file');
        else if (saved && (saved.seg || saved.page)) flash('Opened where you stopped');
        else flash('Left/Right turn pages · Yellow text size · Blue colours' + (R.subs ? ' · Green times' : '') + ' · 0–9 jump');
        if (done) done();
      });
    })();
  }
  function close() { var b = $('reader'); if (b) b.style.display = 'none'; R = null; }
  function key(k) {
    if (!R || !R.segs) return false;
    if (k === 39 || k === 40 || k === 34 || k === 417 || k === 13) go(1);
    else if (k === 37 || k === 38 || k === 33 || k === 412) go(-1);
    else if (k === 405) {          // bigger text, keeping roughly the same place in the part
      var f = R.page / R.pages;
      R.size = (R.size + 1) % SIZES.length; store('rsize', R.size);
      R.page = 0; layout(); R.page = Math.min(R.pages - 1, Math.floor(f * R.pages)); show();
      flash('Text size ' + (R.size + 1) + ' of ' + SIZES.length);
    }
    else if (k === 406) { R.theme = (R.theme + 1) % THEMES.length; store('rtheme', R.theme); theme(); }
    else if (k === 404 && R.subs && R.raw) { R.times = !R.times; setText(R.raw); R.seg = Math.min(R.seg, R.segs.length - 1); R.page = 0; layout(); flash(R.times ? 'Showing times' : 'Text only'); }
    else if (k >= 48 && k <= 57) { jump((k - 48) / 10); flash((k - 48) * 10 + '%'); }
    else return false;
    return true;
  }
  return { open: open, close: close, key: key, isOpen: function () { return !!R; }, _decode: decode, _subs: subsToText };
})();
