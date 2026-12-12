// Bundles src/*.js into www/app.bundle.js for the browser/Capacitor.
// The src files use CommonJS (require/module.exports) so they also run in Node for tests;
// this wraps them with a tiny require shim. No dependencies needed.
const fs = require('fs');
const path = require('path');

const srcDir = path.join(__dirname, '..', 'src');
const out = path.join(__dirname, '..', 'www', 'app.bundle.js');
const files = fs.readdirSync(srcDir).filter((f) => f.endsWith('.js'));

let code = '(function(){\nvar defs = {}, cache = {};\n';
code += 'function req(name){ name = name.replace(/^\\.\\//, "").replace(/\\.js$/, "");\n';
code += '  if (cache[name]) return cache[name].exports;\n';
code += '  var m = cache[name] = { exports: {} }; defs[name](m, m.exports, req); return m.exports; }\n';
for (const f of files) {
  const name = f.replace(/\.js$/, '');
  code += 'defs[' + JSON.stringify(name) + '] = function(module, exports, require){\n';
  code += fs.readFileSync(path.join(srcDir, f), 'utf8') + '\n};\n';
}
code += 'window.Tracker = { parser: req("parser"), bank: req("bank"), report: req("report"), csv: req("csv"), banks: req("banks") };\n})();\n';

fs.writeFileSync(out, code);
console.log('Built', path.relative(process.cwd(), out), '(' + files.length + ' modules)');
