// Runs on the TV (Node 0.10): ES5 only.
// 'scan' finds the devices on the TV's own Wi-Fi/LAN: it knocks on common ports of every address in the
// TV's /24 network, then reads the ARP table for hardware addresses. Read-only: it never logs in anywhere.
var Service = require('webos-service');
var net = require('net'), os = require('os'), fs = require('fs'), dns = require('dns');
var service = new Service('com.alii.today.service');

// Ports that hint at what a device is.
var PORTS = [80, 443, 22, 53, 139, 445, 554, 3000, 5555, 8008, 8009, 8080, 9100, 62078];

function myAddress() {
  var ifs = os.networkInterfaces(), best = null;
  Object.keys(ifs).forEach(function (n) {
    ifs[n].forEach(function (a) {
      if (a.family === 'IPv4' && !a.internal && /^(10|172|192)\./.test(a.address) && (!best || /^wlan|^eth/.test(n))) best = { ip: a.address, iface: n };
    });
  });
  return best;
}
function gateway() {
  try {
    var lines = fs.readFileSync('/proc/net/route', 'utf8').split('\n');
    for (var i = 1; i < lines.length; i++) {
      var c = lines[i].split(/\s+/);
      if (c[1] === '00000000' && c[2]) {
        var h = c[2]; return [parseInt(h.substr(6, 2), 16), parseInt(h.substr(4, 2), 16), parseInt(h.substr(2, 2), 16), parseInt(h.substr(0, 2), 16)].join('.');
      }
    }
  } catch (e) {}
  return null;
}
function arp() {
  var out = {};
  try {
    fs.readFileSync('/proc/net/arp', 'utf8').split('\n').slice(1).forEach(function (l) {
      var c = l.split(/\s+/);
      if (c.length > 3 && c[3] !== '00:00:00:00:00:00' && c[2] !== '0x0') out[c[0]] = c[3];
    });
  } catch (e) {}
  return out;
}
// Resolves with true if the port accepted a connection, 'refused' if the host answered with a refusal.
function knock(ip, port, cb) {
  var done = false, s = net.connect({ host: ip, port: port });
  function fin(v) { if (done) return; done = true; try { s.destroy(); } catch (e) {} cb(v); }
  s.setTimeout(500, function () { fin(false); });
  s.on('connect', function () { fin(true); });
  s.on('error', function (e) { fin(e && e.code === 'ECONNREFUSED' ? 'refused' : false); });
}

service.register('scan', function (msg) {
  var me = myAddress();
  if (!me) { msg.respond({ returnValue: false, errorText: 'No network connection' }); return; }
  var base = me.ip.split('.').slice(0, 3).join('.'), jobs = [], found = {}, i, j;
  for (i = 1; i < 255; i++) for (j = 0; j < PORTS.length; j++) jobs.push([base + '.' + i, PORTS[j]]);
  var running = 0, next = 0, LIMIT = 120;
  function pump() {
    while (running < LIMIT && next < jobs.length) {
      (function (job) {
        running++;
        knock(job[0], job[1], function (r) {
          running--;
          if (r) { var f = found[job[0]] || (found[job[0]] = { ip: job[0], ports: [], alive: true }); if (r === true) f.ports.push(job[1]); }
          if (next >= jobs.length && running === 0) finish(); else pump();
        });
      })(jobs[next++]);
    }
  }
  function finish() {
    var table = arp(), gw = gateway(), list = [];
    Object.keys(table).forEach(function (ip) { if (ip.indexOf(base + '.') === 0 && !found[ip]) found[ip] = { ip: ip, ports: [], alive: true }; });
    found[me.ip] = found[me.ip] || { ip: me.ip, ports: [] };
    Object.keys(found).forEach(function (ip) { var f = found[ip]; f.mac = table[ip] || ''; f.self = ip === me.ip; f.router = ip === gw; list.push(f); });
    list.sort(function (a, b) { return +a.ip.split('.')[3] - +b.ip.split('.')[3]; });
    var left = list.length;
    if (!left) { msg.respond({ returnValue: true, me: me.ip, gateway: gw, devices: [] }); return; }
    list.forEach(function (f) {
      var t = setTimeout(function () { t = null; if (--left === 0) reply(); }, 1500);
      dns.reverse(f.ip, function (err, names) { if (!t) return; clearTimeout(t); if (!err && names && names[0]) f.name = names[0]; if (--left === 0) reply(); });
    });
    function reply() { msg.respond({ returnValue: true, me: me.ip, gateway: gw, devices: list }); }
  }
  pump();
});
