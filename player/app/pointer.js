// pointer.js: lets the LG Magic Remote pointer and a USB or Bluetooth mouse drive an app made for the arrow keys.
// The apps move a highlight (class "focus" or "sel") with the arrow keys and act on OK. This file turns pointer
// actions into those same keys, so every app works with a pointer without its own mouse code:
//   pointing at an item  -> arrow presses until the highlight is on it
//   click                -> the same, then OK (on an app with no highlight, just OK)
//   wheel                -> Up / Down
//   right click          -> Back
// An app can take the pointer itself with window.pointerHook = function (type, x, y, e) { return true; },
// where type is 'move', 'click', 'wheel' (e.deltaY / e.wheelDelta) or 'back'.
// The master copy is tools/pointer.js; tools/sync-pointer.sh copies it into every app. ES5 only (webOS 2).
(function () {
  var FOCUS = /(^|\s)(focus|sel)(\s|$)/;
  var synth = false, lastClick = 0, lastWheel = 0, hoverT = null, busy = false;

  function now() { return new Date().getTime(); }

  // Sends a key the way the remote would, to the app's own keydown handlers.
  function press(code) {
    var ev;
    try { ev = document.createEvent('Event'); ev.initEvent('keydown', true, true); } catch (e) { return; }
    ev.keyCode = code; ev.which = code;
    if (window.pointerLog) window.pointerLog.push(code);
    synth = true;
    try { (document.activeElement || document.body).dispatchEvent(ev); } catch (e) {}
    synth = false;
  }

  function visible(el) {
    if (!el || !el.getClientRects || !el.getClientRects().length) return false;
    var r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    var s = window.getComputedStyle(el);
    return s.visibility !== 'hidden' && s.display !== 'none' && s.opacity !== '0';
  }

  function isField(el) {
    for (; el && el.nodeType === 1; el = el.parentNode) {
      var t = el.tagName;
      if (t === 'INPUT' || t === 'TEXTAREA' || t === 'SELECT' || t === 'A' || t === 'BUTTON' || el.onclick) return true;
    }
    return false;
  }

  // The highlighted elements on screen.
  function focusedAll() {
    var all = document.querySelectorAll('.focus, .sel'), out = [], i;
    for (i = 0; i < all.length; i++) if (FOCUS.test(all[i].className) && visible(all[i])) out.push(all[i]);
    return out;
  }

  function depth(el) { var d = 0; for (; el; el = el.parentNode) d++; return d; }
  function contains(a, b) { for (; b; b = b.parentNode) if (a === b) return true; return false; }

  // Finds the highlight that belongs to the same list as the pointed element, and the item of that list the pointer is on.
  function locate(target) {
    var cands = focusedAll(), best = null, bestItem = null, bestD = -1, i, cur, item, common;
    for (i = 0; i < cands.length; i++) {
      cur = cands[i];
      if (contains(cur, target)) return { cur: cur, item: cur };
      // Walk up from the target until a sibling of the highlight (same parent) or an element with the same first class.
      var cls = (cur.className.replace(FOCUS, ' ').replace(/^\s+/, '').split(/\s+/)[0]) || '';
      item = null;
      for (var el = target; el && el !== document.body; el = el.parentNode) {
        if (el.parentNode === cur.parentNode || (cls && el.className && typeof el.className === 'string' && (' ' + el.className + ' ').indexOf(' ' + cls + ' ') >= 0)) { item = el; break; }
      }
      if (!item) continue;
      common = item; while (common && !contains(common, cur)) common = common.parentNode;
      var d = depth(common);
      if (d > bestD) { bestD = d; best = cur; bestItem = item; }
    }
    return best ? { cur: best, item: bestItem } : null;
  }

  // The list item under the pointer in a list without the highlight: an element with siblings of the same class.
  function listItem(target) {
    for (var el = target; el && el !== document.body && el.parentNode; el = el.parentNode) {
      var cls = typeof el.className === 'string' ? el.className.split(/\s+/)[0] : '';
      if (!cls) continue;
      var sib = el.parentNode.children, n = 0, i;
      for (i = 0; i < sib.length && n < 2; i++) if (typeof sib[i].className === 'string' && sib[i].className.split(/\s+/)[0] === cls) n++;
      if (n >= 2) { var r = el.getBoundingClientRect(); return r.width >= 40 && r.height >= 24 ? el : null; }
    }
    return null;
  }

  // A path from the nearest ancestor with an id, so the item can be found again after the app redraws its list.
  function pathOf(el) {
    var p = [];
    for (; el && el.nodeType === 1 && !el.id && el !== document.body; el = el.parentNode) {
      var i = 0, s = el; while ((s = s.previousElementSibling)) i++;
      p.unshift(i);
    }
    return { root: el && el.id ? el.id : null, p: p, txt: '' };
  }
  function fromPath(pt) {
    var el = pt.root ? document.getElementById(pt.root) : document.body, i;
    for (i = 0; el && i < pt.p.length; i++) el = el.children[pt.p[i]];
    if (!el || !pt.txt || el.textContent === pt.txt) return el || null;
    // The list scrolled and redrew: find the same item among its neighbours by its text.
    var sib = el.parentNode ? el.parentNode.children : [];
    for (i = 0; i < sib.length; i++) if (sib[i].textContent === pt.txt) return sib[i];
    return null;
  }
  // What the highlights look like now, to tell whether a key press moved one.
  function sig() {
    var f = focusedAll(), out = [], i, r;
    for (i = 0; i < f.length; i++) { r = f[i].getBoundingClientRect(); out.push(Math.round(r.left) + ':' + Math.round(r.top) + ':' + f[i].textContent.length); }
    return out.join('|');
  }
  function nearest(c) {
    var f = focusedAll(), best = null, bd = 1e9, i, cc, d;
    for (i = 0; i < f.length; i++) { cc = center(f[i]); d = Math.abs(cc.x - c.x) + Math.abs(cc.y - c.y); if (d < bd) { bd = d; best = cc; } }
    return best;
  }
  function center(el) { var r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, r: r }; }

  // Presses arrows until the highlight reaches the item. Returns true when it got there.
  // other: also go to an item of another list (side menu, tabs), for clicks.
  function moveTo(target, other) {
    var loc = locate(target), start;
    if (loc) {
      if (loc.cur === loc.item || contains(loc.cur, target)) return true;
      start = loc.item;
    } else {
      if (!other || !focusedAll().length) return false;
      start = listItem(target);
      if (!start) return false;
    }
    var pt = pathOf(start), tries = 0, stuck = 0, axis = null;
    pt.txt = start.textContent;
    busy = true;
    while (tries++ < 60) {
      var item = fromPath(pt), cands = focusedAll(), cur = null, i;
      if (!item) break;
      for (i = 0; i < cands.length; i++) if (contains(item, cands[i]) || contains(cands[i], item)) { busy = false; return true; }
      // The highlight nearest the item is the one being moved.
      var c = center(item), bestD = 1e9;
      for (i = 0; i < cands.length; i++) { var cc = center(cands[i]), dd = Math.abs(cc.x - c.x) + Math.abs(cc.y - c.y); if (dd < bestD) { bestD = dd; cur = cands[i]; } }
      if (!cur) break;
      // Go along the axis with the bigger gap between the two boxes (rows first in a list, across into a side menu).
      var a = center(cur);
      var gx = Math.max(0, Math.max(a.r.left, c.r.left) - Math.min(a.r.right, c.r.right));
      var gy = Math.max(0, Math.max(a.r.top, c.r.top) - Math.min(a.r.bottom, c.r.bottom));
      if (!gx && !gy) { gx = Math.abs(a.x - c.x); gy = Math.abs(a.y - c.y); }
      var useX = axis ? axis === 'x' : gx > gy;
      var code = useX ? (c.x < a.x ? 37 : 39) : (c.y < a.y ? 38 : 40);
      var before = sig(), dist = Math.abs(a.x - c.x) + Math.abs(a.y - c.y);
      press(code);
      if (sig() === before) {
        // Blocked at an edge: try the other direction once, but only if the item is that way too.
        if (++stuck > 1 || !(useX ? gy : gx)) break;
        axis = useX ? 'y' : 'x';
        continue;
      }
      stuck = 0; axis = null;
      // The highlight jumped away (a list that wraps around, or the key does something else here): undo and stop.
      var na = nearest(c);
      if (!na || Math.abs(na.x - c.x) + Math.abs(na.y - c.y) >= dist) { press(code === 37 ? 39 : code === 39 ? 37 : code === 38 ? 40 : 38); break; }
    }
    busy = false;
    return false;
  }

  // Arrows drawn with CSS (::before ◀, ::after ▶) at the ends of a choice.
  function pseudoArrow(el, x) {
    try {
      var r = el.getBoundingClientRect(), bf = window.getComputedStyle(el, ':before').content || '', af = window.getComputedStyle(el, ':after').content || '';
      if (/[◀◁‹]/.test(bf) && /[▶▷›]/.test(af)) return x < r.left + r.width / 2 ? 37 : 39;  // left half back, right half on
      if (x < r.left + 30 && /[◀◁‹]/.test(bf)) return 37;
      if (x > r.right - 30 && /[▶▷›]/.test(af)) return 39;
    } catch (er) {}
    return 0;
  }

  function hook(type, x, y, e) { try { return !!(window.pointerHook && window.pointerHook(type, x, y, e)); } catch (er) { return false; } }

  // A real OK from the remote right after a click is the same press: the app has already acted on it.
  window.addEventListener('keydown', function (e) {
    if (synth) return;
    if (e.keyCode === 13 && now() - lastClick < 400) { e.stopPropagation(); if (e.stopImmediatePropagation) e.stopImmediatePropagation(); e.preventDefault(); }
  }, true);

  document.addEventListener('mousemove', function (e) {
    if (hook('move', e.clientX, e.clientY, e) || busy) return;
    var t = e.target;
    clearTimeout(hoverT);
    hoverT = setTimeout(function () { if (!isField(t) && t !== document.body && t !== document.documentElement) moveTo(t); }, 140);
  }, false);

  document.addEventListener('click', function (e) {
    if (hook('click', e.clientX, e.clientY, e)) { e.preventDefault(); return; }
    var t = e.target;
    // The hook may have redrawn the page: take what is under the pointer now.
    if (!document.body.contains(t)) t = document.elementFromPoint(e.clientX, e.clientY) || document.body;
    if (isField(t)) return;
    clearTimeout(hoverT);
    e.preventDefault();
    // With no highlight on screen (a player, a slideshow) a click is OK; otherwise it goes to the item, then OK.
    // A click on a ◀ or ▶ sign changes the value, as Left / Right would.
    var sign = (t.textContent || '').replace(/\s/g, ''), code = /^[◀◁‹<]$/.test(sign) ? 37 : /^[▶▷›>]$/.test(sign) ? 39 : 13;
    if (code === 13) code = pseudoArrow(t, e.clientX) || 13;
    if (!focusedAll().length || moveTo(t, true)) { lastClick = now(); press(code); }
  }, false);

  function wheel(e) {
    var d = e.deltaY !== undefined ? e.deltaY : -(e.wheelDelta || 0);
    e.preventDefault();
    if (hook('wheel', e.clientX, e.clientY, e) || !d || now() - lastWheel < 110) return;
    lastWheel = now();
    press(d > 0 ? 40 : 38);
  }
  if ('onwheel' in document) document.addEventListener('wheel', wheel, { passive: false });
  else document.addEventListener('mousewheel', wheel, false);

  window.__pointer = { locate: locate, moveTo: moveTo, focusedAll: focusedAll, listItem: listItem };  // for tests

  document.addEventListener('contextmenu', function (e) {
    e.preventDefault();
    if (!hook('back', e.clientX, e.clientY, e)) press(461);
  }, false);
})();
