import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

// The build writes documents as {description, crop, sheet, verified} (docs/data-format.md);
// the scripts must read exactly those keys.
const root = new URL('../', import.meta.url);
const read = (f) => readFileSync(new URL('static/' + f, root), 'utf8');
const code = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/[^\n]*/g, '$1');

test('the scripts that show documents read `verified` and `sheet`', () => {
  for (const f of ['tree.js', 'map-film.js']) {
    const src = code(read(f));
    assert.match(src, /\.sheet\b/, `${f} reads .sheet`);
    assert.match(src, /\.crop\b/, `${f} reads .crop`);
  }
  assert.match(code(read('tree.js')), /\.verified\b/, 'tree.js reads .verified');
});

test('no leftover keys or identifiers from the old data format', () => {
  const banned = [/\.overeny\b/, /\.list\b/, /Lupy/, /Barva/, /panelObsah/, /\.vetev\b/, /\.zijici\b/];
  for (const f of readdirSync(new URL('static/', root)).filter((x) => x.endsWith('.js'))) {
    const src = code(read(f));
    for (const re of banned) assert.ok(!re.test(src), `${f}: ${re}`);
  }
});

test('tree: a person with no recorded sex takes it from the ahnentafel number (issue #3)', () => {
  const src = code(read('tree.js'));
  const line = src.match(/const sexOf = [^\n]*;/);
  assert.ok(line, 'tree.js defines sexOf');
  const sexOf = new Function(`${line[0]} return sexOf;`)();
  assert.equal(sexOf({ sex: '', ahnentafel: 33 }), 'F');   // odd = mother
  assert.equal(sexOf({ sex: '', ahnentafel: 32 }), 'M');
  assert.equal(sexOf({ sex: 'M', ahnentafel: 33 }), 'M');  // recorded sex wins
  assert.equal(sexOf({ sex: '', ahnentafel: 1 }), '');     // the root has no parity
  assert.equal(sexOf({ sex: '', ahnentafel: null }), '');
  assert.match(src, /const bySex = \(o, m, f\) => \(sexOf\(o\) === 'F'/, 'bySex goes through sexOf');
  assert.match(src, /group_parents, bloodline\.map\(\(x\) => row\(x, \{ M: R\.father, F: R\.mother \}\[sexOf\(people\[x\]\)\]/, 'the parents block goes through sexOf');
});

test('home: the branch list carries the class its card styles target (issue #4)', () => {
  const home = readFileSync(new URL('templates/home.html', root), 'utf8');
  assert.match(read('style.css'), /ul\.cards a\b/);
  assert.match(home, /<ul class="[^"]*\bbranch-list\b[^"]*\bcards\b[^"]*">/);
});
