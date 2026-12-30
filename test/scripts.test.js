const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// Browsers load each group of scripts into one global scope, where two
// files declaring the same top-level name fail with a SyntaxError before
// they run. Errors from the missing browser APIs are expected here.
const src = path.join(__dirname, '..', 'src');
const read = (file) => fs.readFileSync(path.join(src, file), 'utf8');
const manifest = JSON.parse(read('manifest.json'));
const groups = {
  background: manifest.background.scripts,
  options: [...read('options.html').matchAll(/<script src="([^"]+)"/g)].map((match) => match[1]),
  web: JSON.parse(read('background.js').match(/js: (\[[^\]]*'web\.js'\])/)[1].replace(/'/g, '"')),
  ...Object.fromEntries(manifest.content_scripts.map((script) => [script.js.at(-1), script.js])),
};

for (const [name, files] of Object.entries(groups)) {
  test(`the ${name} scripts load together`, () => {
    const context = vm.createContext({});
    for (const file of files) {
      try {
        vm.runInContext(read(file), context, { filename: file });
      } catch (error) {
        assert.notEqual(error.name, 'SyntaxError', `${file}: ${error.message}`);
      }
    }
  });
}
