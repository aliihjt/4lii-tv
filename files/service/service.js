// Runs on the TV (Node 0.10): ES5 only.
var Service = require('webos-service');
var fs = require('fs');
var path = require('path');
var service = new Service('com.alii.files.service');

service.register('list', function (msg) {
  var dir = msg.payload.path || '/';
  fs.readdir(dir, function (err, names) {
    if (err) { msg.respond({ returnValue: false, errorText: err.message, path: dir }); return; }
    var items = [];
    names.forEach(function (n) {
      try {
        var st = fs.statSync(path.join(dir, n));
        items.push({ name: n, dir: st.isDirectory(), size: st.size, mtime: st.mtime.getTime() });
      } catch (e) { items.push({ name: n, dir: false, size: -1, mtime: 0 }); }
    });
    msg.respond({ returnValue: true, path: dir, items: items });
  });
});

service.register('read', function (msg) {
  var file = msg.payload.path;
  fs.open(file, 'r', function (err, fd) {
    if (err) { msg.respond({ returnValue: false, errorText: err.message }); return; }
    var buf = new Buffer(65536);
    fs.read(fd, buf, 0, buf.length, 0, function (e, n) {
      fs.close(fd, function () {});
      if (e) { msg.respond({ returnValue: false, errorText: e.message }); return; }
      msg.respond({ returnValue: true, text: buf.slice(0, n).toString('utf8'), truncated: n === buf.length });
    });
  });
});

// Raw bytes of part of a file, as base64, so the reader can open big books in any text encoding.
service.register('chunk', function (msg) {
  var file = msg.payload.path, offset = Math.max(0, +msg.payload.offset || 0), len = Math.min(1048576, Math.max(1, +msg.payload.length || 1048576));
  fs.open(file, 'r', function (err, fd) {
    if (err) { msg.respond({ returnValue: false, errorText: err.message }); return; }
    fs.fstat(fd, function (se, st) {
      var buf = new Buffer(len);
      fs.read(fd, buf, 0, len, offset, function (e, n) {
        fs.close(fd, function () {});
        if (e) { msg.respond({ returnValue: false, errorText: e.message }); return; }
        msg.respond({ returnValue: true, data: buf.slice(0, n).toString('base64'), offset: offset, size: se ? -1 : st.size });
      });
    });
  });
});

service.register('exists', function (msg) {
  var out = {};
  (msg.payload.paths || []).forEach(function (p) { out[p] = fs.existsSync(p); });
  msg.respond({ returnValue: true, exists: out });
});
