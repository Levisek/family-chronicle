import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const Z = require('../../engine/zip.js');
const { utf8 } = require('../../engine/text.js');

test('crc32_known', () => {
  assert.equal(Z.crc32(utf8('123456789')), 0xCBF43926);
  assert.equal(Z.crc32(new Uint8Array(0)), 0);
});

test('zip_entries_made_on_unix', () => {
  // unzip may ignore the UTF-8 flag on entries made on MS-DOS (host 0), see issue #8
  const zip = Z.create(new Map([['a.txt', utf8('a')], ['chronicles/Černý.md', utf8('# Černý\n')]]), new Date(2026, 10, 26));
  const v = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const end = zip.length - 22;                                  // no archive comment
  assert.equal(v.getUint32(end, true), 0x06054b50);
  let at = v.getUint32(end + 16, true);
  for (let n = v.getUint16(end + 10, true); n > 0; n--) {
    assert.equal(v.getUint32(at, true), 0x02014b50);
    assert.equal(v.getUint16(at + 4, true) >> 8, 3);            // version made by: the host system is Unix
    assert.equal(v.getUint16(at + 8, true) & 0x0800, 0x0800);   // names in UTF-8
    assert.equal(v.getUint32(at + 38, true) >>> 16, 0o100644);  // external attributes: the Unix file mode
    at += 46 + v.getUint16(at + 28, true);
  }
  assert.equal(at, end);
});

test('zip_readable', () => {
  const files = new Map([
    ['family/index.html', utf8('<p>hi</p>')],
    ['chronicles/Černý.md', utf8('# Černý\n')],
    ['empty.txt', new Uint8Array(0)],
    ['bin.dat', Uint8Array.from({ length: 300 }, (_, i) => i % 256)],
  ]);
  const zip = Z.create(files, new Date(2026, 10, 26, 14, 30, 10));
  const dir = mkdtempSync(join(tmpdir(), 'fc-zip-'));
  const path = join(dir, 'a.zip');
  writeFileSync(path, zip);
  execFileSync('unzip', ['-tq', path]);
  // the extracted files, not the listing: the unzip of macOS prints non-ASCII names wrongly
  const out = join(dir, 'out');
  execFileSync('unzip', ['-q', path, '-d', out]);
  for (const [name, data] of files) assert.deepEqual(new Uint8Array(readFileSync(join(out, name))), data, name);
  assert.equal(readdirSync(out, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).length, files.size);
  assert.match(execFileSync('unzip', ['-l', path], { encoding: 'utf8' }), /(2026-11-26|11-26-2026) 14:30/);
});
