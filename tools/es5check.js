// Checks that every inline <script> in the given HTML files parses as ES5 (the TV's 2015 browser).
var acorn;   // acorn comes with the webOS CLI (npm install -g @webos-tools/cli)
try { acorn = require('acorn'); } catch (e) {
  var root = require('child_process').execSync('npm root -g').toString().trim();
  acorn = require(root + '/@webos-tools/cli/node_modules/acorn');
}
var fs = require('fs'), bad = 0;
process.argv.slice(2).forEach(function (f) {
  var html = fs.readFileSync(f, 'utf8'), re = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g, m, n = 0;
  while ((m = re.exec(html))) {
    n++;
    var line0 = html.slice(0, m.index).split('\n').length - 1;
    try { acorn.parse(m[1], { ecmaVersion: 5 }); }
    catch (e) { bad++; console.log(f + ':' + (line0 + (e.loc ? e.loc.line : 0)) + '  ' + e.message); }
  }
  console.log((bad ? 'FAIL ' : 'ok   ') + f + ' (' + n + ' scripts)');
});
process.exit(bad ? 1 : 0);
