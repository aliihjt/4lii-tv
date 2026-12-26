// Runs on the TV (Node 0.10): ES5 only.
// 'scan' walks the USB drives (and any extra folders asked for) and returns every photo with its
// EXIF rotation, so the page can turn phone pictures upright (the TV's browser ignores EXIF).
var Service = require('webos-service');
var fs = require('fs'), path = require('path');
var service = new Service('com.alii.photos.service');
var IMAGE = /\.(jpe?g|png|gif|bmp|webp)$/i, MAX = 5000, MAX_DEPTH = 8;

// EXIF orientation of a JPEG: 1 (normal), 3 (180°), 6 (90° clockwise), 8 (90° counter-clockwise) …
function orientation(file) {
  var fd, buf = new Buffer(65536), n;
  try { fd = fs.openSync(file, 'r'); n = fs.readSync(fd, buf, 0, buf.length, 0); fs.closeSync(fd); } catch (e) { return 1; }
  if (n < 4 || buf[0] !== 0xFF || buf[1] !== 0xD8) return 1;
  var off = 2;
  while (off + 4 < n) {
    if (buf[off] !== 0xFF) return 1;
    var marker = buf[off + 1], len = buf.readUInt16BE(off + 2);
    if (marker === 0xE1 && buf.toString('ascii', off + 4, off + 8) === 'Exif') {
      var t = off + 10, le = buf.toString('ascii', t, t + 2) === 'II';
      var u16 = function (o) { return le ? buf.readUInt16LE(o) : buf.readUInt16BE(o); };
      var u32 = function (o) { return le ? buf.readUInt32LE(o) : buf.readUInt32BE(o); };
      if (t + 8 > n) return 1;
      var ifd = t + u32(t + 4); if (ifd + 2 > n) return 1;
      var count = u16(ifd);
      for (var i = 0; i < count; i++) {
        var e = ifd + 2 + i * 12; if (e + 12 > n) break;
        if (u16(e) === 0x0112) return u16(e + 8) || 1;
      }
      return 1;
    }
    if (marker === 0xDA) return 1;   // start of image data: no EXIF before it
    off += 2 + len;
  }
  return 1;
}

function walk(dir, depth, out) {
  if (out.length >= MAX || depth > MAX_DEPTH) return;
  var names;
  try { names = fs.readdirSync(dir); } catch (e) { return; }
  names.sort();
  for (var i = 0; i < names.length && out.length < MAX; i++) {
    var n = names[i];
    if (n.charAt(0) === '.' || /^(System Volume Information|\$RECYCLE\.BIN|LOST\.DIR|lost\+found)$/i.test(n)) continue;
    var p = path.join(dir, n), st;
    try { st = fs.statSync(p); } catch (e) { continue; }
    if (st.isDirectory()) walk(p, depth + 1, out);
    else if (IMAGE.test(n) && st.size > 8192) out.push({ path: p, folder: dir, size: st.size, mtime: st.mtime.getTime(), rot: /\.jpe?g$/i.test(n) ? orientation(p) : 1 });
  }
}

service.register('scan', function (msg) {
  var roots = (msg.payload.roots && msg.payload.roots.length) ? msg.payload.roots : ['/tmp/usb'];
  var out = [];
  roots.forEach(function (r) { walk(r, 0, out); });
  msg.respond({ returnValue: true, photos: out, truncated: out.length >= MAX });
});
