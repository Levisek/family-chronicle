// Smoke test of the offline app (Family Chronicle.html) from a file:// URL, no server.
//
//   PLAYWRIGHT_MODULES=<node_modules with playwright> node tests/app.mjs
//
// Without PLAYWRIGHT_MODULES it prints a message and exits 0 (it is optional). Every browser gets
// its own profile in a temporary folder. Nominatim is answered by page.route: no network.
// In Chromium the folder picker is replaced by an in-memory folder with the File System Access
// interface (window.__folders); the origin private file system is not open to file:// pages.
// Scenarios: chromium_example, chromium_folder, xss_name, leak_refused, own_basemap,
// online_only_places, firefox_backup_warning, firefox_saved_family, firefox_suggested_root,
// new_gedcom_renumbered, new_gedcom_same_answer_twice, chronicle_editor, chronicle_xss_preview,
// firefox_chronicle, ai_dialog, living_step, places_step, places_saved_family, chromium_preview,
// firefox_preview.
// ONLY=<name>,<name> runs just those.
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const modules = process.env.PLAYWRIGHT_MODULES;
if (!modules) {
  console.log('app.mjs skipped: set PLAYWRIGHT_MODULES to a node_modules directory with playwright.');
  process.exit(0);
}
const require = createRequire(modules.replace(/\/?$/, '/'));
const { chromium, firefox } = require('playwright');

const REPO = fileURLToPath(new URL('../', import.meta.url));
const APP = pathToFileURL(join(REPO, 'Family Chronicle.html')).href;
const TMP = mkdtempSync(join(tmpdir(), 'fc-app-'));
const results = [];
const BLANK_PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==', 'base64');

// a small GEDCOM: `name` is the person with the most ancestors, the place `place` is in no gazetteer
function gedcom(name, place = 'Linz', fatherPlace = 'Linz') {
  const people = [[1, name, 'M', 1990, 1], [2, 'Otto /Alt/', 'M', 1960, 2], [3, 'Ida /Berg/', 'F', 1962, 3],
    [4, 'Karl /Alt/', 'M', 1930, 0], [5, 'Rosa /Alt/', 'F', 1932, 0], [6, 'Emil /Berg/', 'M', 1931, 0], [7, 'Anna /Berg/', 'F', 1933, 0]];
  const lines = ['0 HEAD', '1 CHAR UTF-8'];
  for (const [id, n, sex, year, famc] of people) {
    lines.push(`0 @I${id}@ INDI`, `1 NAME ${n}`, `1 SEX ${sex}`, '1 BIRT', `2 DATE ${year}`, `2 PLAC ${id === 1 ? place : id === 2 ? fatherPlace : 'Linz'}`);
    if (year < 1940) lines.push('1 DEAT', '2 DATE 2000');
    if (famc) lines.push(`1 FAMC @F${famc}@`);
  }
  lines.push('0 @F1@ FAM', '1 HUSB @I2@', '1 WIFE @I3@', '1 CHIL @I1@', '0 @F2@ FAM', '1 HUSB @I4@', '1 WIFE @I5@', '1 CHIL @I2@',
    '0 @F3@ FAM', '1 HUSB @I6@', '1 WIFE @I7@', '1 CHIL @I3@', '0 TRLR', '');
  const path = join(TMP, `${Math.random().toString(36).slice(2)}.ged`);
  writeFileSync(path, lines.join('\n'));
  return path;
}

// The folder picker returns an in-memory folder `dir` (Chromium only): the part of
// FileSystemDirectoryHandle the app uses. Handles cannot go into IndexedDB (the app copes).
const FAKE_PICKER = (dir) => {
  const file = (name, store) => ({
    kind: 'file', name,
    async getFile() { const b = store.get(name); return new File([b], name); },
    async createWritable() { const parts = []; return { async write(x) { parts.push(x); }, async close() { store.set(name, new Uint8Array(await new Blob(parts).arrayBuffer())); } }; },
  });
  const folder = (name) => {
    const files = new Map(), dirs = new Map();
    const h = {
      kind: 'directory', name, files, dirs,
      async *entries() { for (const [n, d] of dirs) yield [n, d]; for (const n of files.keys()) yield [n, file(n, files)]; },
      async getDirectoryHandle(n, o = {}) { if (!dirs.has(n)) { if (!o.create) throw new DOMException('no', 'NotFoundError'); dirs.set(n, folder(n)); } return dirs.get(n); },
      async getFileHandle(n, o = {}) { if (!files.has(n)) { if (!o.create) throw new DOMException('no', 'NotFoundError'); files.set(n, new Uint8Array()); } return file(n, files); },
      async removeEntry(n) { if (!files.delete(n) && !dirs.delete(n)) throw new DOMException('no', 'NotFoundError'); },
      async queryPermission() { return 'granted'; },
      async requestPermission() { return 'granted'; },
    };
    return h;
  };
  window.__folders = window.__folders || {};
  window.showDirectoryPicker = async () => (window.__folders[dir] = window.__folders[dir] || folder(dir));
};

async function folderList(page, dir) {
  return page.evaluate((d) => {
    const out = {};
    const walk = (h, prefix) => {
      for (const [n, x] of h.dirs) walk(x, `${prefix}${n}/`);
      for (const [n, b] of h.files) out[prefix + n] = n.endsWith('.json') || n.endsWith('.geojson') || n.endsWith('-output') ? new TextDecoder().decode(b) : b.length;
    };
    if (window.__folders[d]) walk(window.__folders[d], '');
    return out;
  }, dir);
}

async function open(type, name) {
  const ctx = await type.launchPersistentContext(join(TMP, `profile-${name}`), { headless: true, viewport: { width: 1280, height: 800 }, locale: 'en-US', acceptDownloads: true });
  const page = ctx.pages()[0] || await ctx.newPage();
  const problems = [];
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') problems.push(`console ${m.type()}: ${m.text()}`); });
  page.on('pageerror', (e) => problems.push(`page error: ${e.message}`));
  // no network: map tiles are a blank picture, Nominatim knows nothing (a scenario may answer it)
  for (const tiles of ['https://*.tile.opentopomap.org/**', 'https://server.arcgisonline.com/**'])
    await page.route(tiles, (route) => route.fulfill({ status: 200, contentType: 'image/png', body: BLANK_PNG }));
  await page.route('https://nominatim.openstreetmap.org/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '[]' }));
  await page.addInitScript(() => {
    window.__csp = [];
    document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(`${e.violatedDirective} ${e.blockedURI}`));
  });
  return { ctx, page, problems };
}

async function clean(page, problems) {
  const csp = await page.evaluate(() => window.__csp);
  return [...problems, ...csp.map((x) => `CSP: ${x}`)];
}

async function nextTo(page, step) {
  for (;;) {
    const current = await page.textContent('[aria-current="step"]');
    if (current.startsWith(`${step} `)) return;
    await page.click('#next');
    if (current.startsWith('3 ')) await page.waitForSelector('#places-panel, .page .lead', { timeout: 30000 });
  }
}

// step 4 shows one place at a time: go through the tab until `town` is on screen
async function showPlace(page, town, tab = 'open') {
  await page.click(`.place-tab[data-tab="${tab}"]`);
  for (let i = 0; i < 50; i++) {
    if (await page.locator(`.place-card[data-town="${town}"]`).count()) return page.locator(`.place-card[data-town="${town}"]`);
    if (await page.locator('#place-next').isDisabled()) break;
    await page.click('#place-next');
  }
  throw new Error(`${town} is not in the tab ${tab}`);
}
async function towns(page, tab) {
  await page.click(`.place-tab[data-tab="${tab}"]`);
  const out = [];
  for (let i = 0; i < 50 && await page.locator('.place-card[data-town]').count(); i++) {
    out.push(await page.getAttribute('.place-card', 'data-town'));
    if (await page.locator('#place-next').isDisabled()) break;
    await page.click('#place-next');
  }
  return out;
}

async function scenario(name, type, fn) {
  if (process.env.ONLY && !process.env.ONLY.split(',').includes(name)) return;   // ONLY=a,b runs just these
  const t0 = Date.now();
  const { ctx, page, problems } = await open(type, name);
  try {
    const notes = (await fn(page)) || '';
    const left = await clean(page, problems);
    if (left.length) throw new Error(left.join('\n'));
    results.push([name, 'ok', `${Date.now() - t0} ms ${notes}`]);
  } catch (e) {
    await page.screenshot({ path: join(TMP, `${name}.png`) }).catch(() => {});
    results.push([name, 'FAIL', e.message.split('\n').slice(0, 6).join(' | ')]);
  } finally {
    await ctx.close();
  }
}

const assert = (cond, msg) => { if (!cond) throw new Error(msg); };

// the example folder as {path: base64}
function exampleFiles() {
  const files = {};
  const walk = (dir, prefix = '') => {
    for (const e of require('node:fs').readdirSync(dir, { withFileTypes: true })) {
      if (e.isDirectory()) walk(join(dir, e.name), `${prefix}${e.name}/`);
      else files[prefix + e.name] = readFileSync(join(dir, e.name)).toString('base64');
    }
  };
  walk(join(REPO, 'example'));
  return files;
}

// the in-memory folder `name` (FAKE_PICKER) gets the files {path: base64}; opens the app
async function seedFolder(page, name, files) {
  await page.addInitScript(FAKE_PICKER, name);
  await page.goto(APP);
  await page.evaluate(async (all) => {
    const root = await window.showDirectoryPicker();
    for (const [path, b64] of Object.entries(all)) {
      let d = root;
      const parts = path.split('/');
      for (const p of parts.slice(0, -1)) d = await d.getDirectoryHandle(p, { create: true });
      const w = await (await d.getFileHandle(parts.at(-1), { create: true })).createWritable();
      await w.write(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
      await w.close();
    }
  }, files);
}

await scenario('chromium_example', chromium, async (page) => {
  await page.goto(APP);
  await page.click('text=Try it on the example');
  await nextTo(page, 6);
  await page.click('#build');
  await page.waitForSelector('#build-ok, .error', { timeout: 60000 });
  assert(await page.isVisible('#build-ok'), `build: ${await page.textContent('#screen')}`);
  return (await page.textContent('#build-ok')).replace(/^.*(Built in [\d.]+ s)\..*$/, '$1');
});

// "View the website": the built example opens in a new tab straight from memory; its styles,
// data (the tree), document images and links work, and Back returns to the previous page.
async function previewExample(page) {
  await page.goto(APP);
  await page.click('text=Try it on the example');
  await nextTo(page, 6);
  // the progress bar: watched from inside the page, it must show and move while the build runs
  await page.evaluate(() => {
    const seen = (window.__progress = []);
    new MutationObserver(() => {
      const bar = document.getElementById('build-progress');
      if (bar) seen.push([bar.value, document.getElementById('build-progress-label')?.textContent || '']);
    }).observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
  });
  await page.click('#build');
  await page.waitForSelector('#preview-web', { timeout: 60000 });
  const seen = await page.evaluate(() => window.__progress);
  assert(seen.length > 2, `the progress bar did not show or move: ${JSON.stringify(seen)}`);
  assert(seen.some(([, l]) => /documents/i.test(l)) && seen.some(([, l]) => /pages/i.test(l)), `progress labels: ${JSON.stringify(seen.map(([, l]) => l))}`);
  assert(new Set(seen.map(([v]) => v)).size > 2, `the bar stood still: ${JSON.stringify(seen)}`);
  assert(!(await page.$('#build-progress')), 'the progress bar stays after the build');
  // a returning visitor: the first-visit dialog of the tree would cover the cards (the preview
  // shares the storage of the app)
  await page.evaluate(() => localStorage.setItem('chronicle.from', 'I1'));
  const [tab] = await Promise.all([page.context().waitForEvent('page'), page.click('#preview-web')]);
  const errors = [];
  tab.on('console', (m) => { if (m.type() === 'error') errors.push(`preview console: ${m.text()}`); });
  tab.on('pageerror', (e) => errors.push(`preview error: ${e.message}`));
  const frame = async () => (await tab.waitForSelector('iframe#preview')).contentFrame();
  let f = await frame();
  await f.waitForSelector('nav.main');
  assert(await f.evaluate(() => getComputedStyle(document.body).fontFamily.includes('Garamond')), 'the styles of the website are missing');
  await f.click('nav.main a[href="tree.html"]');
  await tab.waitForFunction(() => document.getElementById('preview')?.contentDocument.querySelector('#cards .pcard[data-id="I5"]'), null, { timeout: 30000 });
  await tab.waitForFunction(() => /Family tree|Tree/i.test(document.title) && !/\.html$/.test(document.title), null, { timeout: 5000 }).catch(async () => { throw new Error(`tab title: ${await tab.title()}`); });
  f = await frame();
  await f.click('#cards .pcard[data-id="I5"]');
  await f.click('#panel-content a[href$="person/I5.html"]');
  await tab.waitForFunction(() => /Karl/.test(document.getElementById('preview').contentDocument.querySelector('h1')?.textContent || ''), null, { timeout: 30000 });
  f = await frame();
  const img = f.locator('img[alt^="Baptism entry"]');
  await img.scrollIntoViewIfNeeded();
  await f.waitForFunction(() => { const i = document.querySelector('img[alt^="Baptism entry"]'); return i && i.complete && i.naturalWidth > 0; }, null, { timeout: 10000 });
  await tab.goBack();
  await tab.waitForFunction(() => document.getElementById('preview')?.contentDocument.querySelector('#cards .pcard'), null, { timeout: 30000 });
  // a reload keeps the page that was open
  await tab.reload();
  await tab.waitForFunction(() => document.getElementById('preview')?.contentDocument.querySelector('#cards .pcard'), null, { timeout: 30000 });
  // the family home builds the website again and shows it
  await page.click('#home');
  const [tab2] = await Promise.all([page.context().waitForEvent('page'), page.click('#home-open')]);
  tab2.on('pageerror', (e) => errors.push(`preview error: ${e.message}`));
  await tab2.waitForFunction(() => document.getElementById('preview')?.contentDocument.querySelector('nav.main'), null, { timeout: 60000 });
  assert(!errors.length, errors.join('\n'));
}

await scenario('chromium_preview', chromium, previewExample);
await scenario('firefox_preview', firefox, previewExample);

await scenario('chromium_folder', chromium, async (page) => {
  await page.addInitScript(FAKE_PICKER, 'family-folder');
  await page.goto(APP);
  await page.click('text=Start with your own GEDCOM');
  await page.setInputFiles('#ged-input', join(REPO, 'example/family.ged'));
  await page.waitForSelector('#gedcom-summary');
  await nextTo(page, 6);
  await page.click('#build');
  await page.waitForSelector('#choose-folder', { timeout: 60000 });
  assert((await page.textContent('#build-ok')).includes('not saved yet'), 'an unsaved web does not look finished');
  // writing into the folder shows how far it is; the buttons of the unsaved state are gone meanwhile
  await page.evaluate(() => {
    const seen = (window.__saving = []);
    new MutationObserver(() => {
      const label = document.getElementById('build-progress-label');
      if (label) seen.push([label.textContent, !!document.getElementById('choose-folder')]);
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
  });
  await page.click('#choose-folder');
  await page.waitForSelector('#saved', { timeout: 30000 });
  const saving = await page.evaluate(() => window.__saving);
  assert(saving.some(([l]) => /Saving into the folder/.test(l)), `no progress while saving: ${JSON.stringify(saving)}`);
  assert(!saving.some(([, button]) => button), 'the folder button stays while saving');
  assert(!(await page.$('#build-progress')), 'the progress bar stays after saving');
  assert(!(await page.textContent('#build-ok')).includes('not saved yet'), 'a saved web is not called unsaved');
  const files = await folderList(page, 'family-folder');
  for (const f of ['site.json', 'places.json', 'basemap.geojson', 'family.ged', 'AGENTS.md', 'web/.family-chronicle-output', 'web/family/index.html', 'web/manifest.json']) assert(f in files, `missing ${f}`);
  assert(JSON.parse(files['web/manifest.json']).check === 'ok', 'manifest check is not ok');
  const places = JSON.parse(files['places.json']);
  assert(Object.values(places).every((p) => ['gedcom', 'gazetteer', 'online', 'manual'].includes(p.source)), 'places without a source');
  // saved again: the files a person wrote go to history/ first
  await page.click('#home');
  await page.click('#home-settings');
  await page.click('[aria-current="step"]');
  await page.check('input[type="checkbox"] >> nth=1');   // a second website language
  await nextTo(page, 6);
  await page.click('#build');
  await page.waitForSelector('#saved', { timeout: 60000 });
  const after = await folderList(page, 'family-folder');
  assert(Object.keys(after).some((f) => /^history\/\d{4}-\d\d-\d\d-\d{6}\/site\.json$/.test(f)), 'no backup of site.json in history/');
  return `${Object.keys(files).length} files`;
});

await scenario('xss_name', chromium, async (page) => {
  const evil = '<img src=x onerror=window.__x=1> /Evil/';
  await page.addInitScript(FAKE_PICKER, 'xss');
  await page.goto(APP);
  await page.click('text=Start with your own GEDCOM');
  await page.setInputFiles('#ged-input', gedcom(evil, '<img src=y onerror=window.__x=2>'));
  await page.waitForSelector('#gedcom-summary');
  await page.click('#next');
  await page.waitForSelector('#people');
  assert((await page.textContent('#people')).includes('<img src=x onerror=window.__x=1>'), 'the name is not shown as text');
  assert(await page.locator('#people img').count() === 0, 'an img element was made from the name');
  await page.click('#next');
  await page.waitForSelector('#pedigree');
  assert((await page.textContent('#pedigree')).includes('<img'), 'the pedigree does not show the name as text');
  await page.click('#next');
  await page.waitForSelector('#places-panel');
  assert((await page.textContent('#places-panel')).includes('<img src=y'), 'the place is not shown as text');
  await page.click('#next');
  assert((await page.textContent('#screen')).includes('<img src=x'), 'the living person is not shown by name');
  await nextTo(page, 6);
  await page.click('#build');
  await page.waitForSelector('#choose-folder, #findings, .error', { timeout: 60000 });
  await page.click('#choose-folder');
  await page.waitForSelector('#saved', { timeout: 30000 });
  await page.click('#home');
  await page.waitForSelector('#home-counts');
  assert(await page.locator('img[src="x"], img[src="y"]').count() === 0, 'an img element was made from the GEDCOM');
  assert(await page.evaluate(() => window.__x) === undefined, 'the onerror handler ran');
});

await scenario('leak_refused', chromium, async (page) => {
  // a saved family whose intro gives the birth date of a living person (Daniel, born 12 March 1990)
  const files = exampleFiles();
  // (chronicles are redacted by the build; the intro in site.json is published as written)
  const site = JSON.parse(readFileSync(join(REPO, 'example/site.json'), 'utf8'));
  site.strings = { ...(site.strings || {}), en: { ...((site.strings || {}).en || {}), intro: ['Daniel was born on 12 March 1990.'] } };
  files['site.json'] = Buffer.from(JSON.stringify(site)).toString('base64');
  await seedFolder(page, 'leak', files);
  await page.click('text=Open a saved family');
  await page.click('#home-build');
  await page.click('#build');
  await page.waitForSelector('#findings', { timeout: 60000 });
  assert((await page.textContent('#findings')).includes('12 March 1990'), 'the finding does not name the date');
  const list = await folderList(page, 'leak');
  assert(!Object.keys(list).some((f) => f.startsWith('web/')), 'web/ was written despite the finding');
  // in words: whose date it looks like and where; the same date from several files is one item
  const said = await page.textContent('#findings > li > p:first-child');
  assert(/Daniel/.test(said) && /home page/.test(said) && !/\.html/.test(said), `the finding does not say whose date and where: ${said}`);
  // one item for the date, one for the name with the year: each button silences only what it shows
  assert(await page.locator('#findings > li').count() === 2, `two items, ${await page.locator('#findings > li').count()}: ${(await page.locator('#findings > li > p:first-child').allTextContents()).slice(0, 6).join(' | ')}`);
  assert(!said.includes('daniel was born'), 'the date item quotes the name finding');
  // an item said to be someone else goes away at once; the build runs again only after the last
  // one, so the list does not vanish and jump at every click
  await page.evaluate(() => {
    window.__bar = false;
    new MutationObserver(() => { if (document.getElementById('build-progress')) window.__bar = true; }).observe(document.body, { subtree: true, childList: true });
  });
  // (the page is not redrawn: the other item stays the same element, so nothing jumps)
  await page.evaluate(() => { document.querySelector('#findings > li:last-child').__kept = true; });
  await page.click('#findings > li:first-child .finding-ok');
  await page.waitForFunction(() => document.querySelectorAll('#findings > li').length === 1, null, { timeout: 5000 });
  assert(!(await page.evaluate(() => window.__bar)), 'the build ran again after the first of two items');
  assert(await page.evaluate(() => document.querySelector('#findings > li').__kept === true), 'the list was drawn again');
  await page.click('#findings > li:first-child .finding-ok');
  await page.waitForSelector('#saved', { timeout: 60000 });
  assert(await page.evaluate(() => window.__bar), 'no progress bar for the build after the last item');
  const site2 = JSON.parse((await folderList(page, 'leak'))['site.json']);
  assert(site2.check_exceptions.some((x) => x.text === '12 March 1990' && /Daniel/.test(x.reason)), 'the exception has no reason in words');
});

await scenario('living_step', chromium, async (page) => {
  // Ignaz (no dates, married 1880): marked deceased by the app, can be taken back; Tobias (no
  // dates, Daniel's brother): asked about; the town of a household is picked once
  const files = exampleFiles();
  let ged = readFileSync(join(REPO, 'example/family.ged'), 'utf8');
  ged = ged.replace('1 CHIL @I4@\n', '1 CHIL @I4@\n1 CHIL @X2@\n').replace('0 TRLR', '0 @X1@ INDI\n1 NAME Ignaz /Huber/\n1 SEX M\n1 FAMS @FX@\n'
    + '0 @X2@ INDI\n1 NAME Tobias /Huber/\n1 SEX M\n1 FAMC @F1@\n0 @FX@ FAM\n1 HUSB @X1@\n1 MARR\n2 DATE 1880\n0 TRLR');
  files['family.ged'] = Buffer.from(ged).toString('base64');
  await seedFolder(page, 'living', files);
  await page.click('text=Open a saved family');
  await page.click('#home-settings');
  await nextTo(page, 5);
  assert((await page.textContent('#living-inferred')).includes('Ignaz Huber'), 'Ignaz is not marked by his relatives');
  assert((await page.textContent('#living-unknown')).includes('Tobias Huber'), 'Tobias is not asked about');
  assert(!(await page.textContent('#living-unknown')).includes('Ignaz'), 'Ignaz is asked about although the app knows');
  // taken back: Ignaz lives, and stays so
  await page.evaluate(() => { document.querySelector('#living-inferred').open = true; });
  await page.click('[data-alive="X1"]');
  assert(!(await page.locator('#living-inferred').count()) || !(await page.textContent('#living-inferred')).includes('Ignaz'), 'Ignaz is still marked');
  assert((await page.textContent('#living-unknown')).includes('Ignaz Huber'), 'Ignaz taken back is not among the unknown');
  // a household (Daniel's parents and children without their own family) shares one town
  await page.evaluate(() => { document.querySelector('#living-towns').open = true; });
  const rows = await page.locator('#living-towns tr').count();
  const living = Number(await page.textContent('#living-count'));
  assert(rows < living, `one row per person: ${rows} rows for ${living} living`);
  const select = page.locator('#living-towns select').first();
  const options = await select.locator('option').allTextContents();
  assert(options.includes('Linz'), `the towns of the family are not offered: ${options.slice(0, 8)}`);
  await select.selectOption('Linz');
  await nextTo(page, 6);
  await page.click('#build');
  await page.waitForSelector('#saved, #findings, .error', { timeout: 60000 });
  assert(await page.isVisible('#saved'), `not saved: ${await page.textContent('#screen')}`);
  const site = JSON.parse((await folderList(page, 'living'))['site.json']);
  assert(site.living_extra.includes('X1') && !site.deceased_extra?.includes('X1'), 'taking Ignaz back is not saved');
  assert(Object.values(site.living_town).filter((v) => v === 'Linz').length >= 2, `the household town is not set for all: ${JSON.stringify(site.living_town)}`);
});

await scenario('places_step', chromium, async (page) => {
  // "Kelč - dýmkař" is Kelč with an alias; "VM - Zašová" is found by another name; "dýmkař" is left
  // for later, the home screen reminds, and then it is "not a place" (and can be taken back); a
  // save can be undone; Enter saves the pick
  await page.addInitScript(FAKE_PICKER, 'places');
  await page.goto(APP);
  await page.click('text=Start with your own GEDCOM');
  const path = gedcom('Ann /Smith/', 'VM - Zašová', 'Kelč - dýmkař').replace(/\.ged$/, '');
  writeFileSync(`${path}2.ged`, readFileSync(`${path}.ged`, 'utf8').replace('2 PLAC Linz\n1 DEAT', '2 PLAC dýmkař\n1 DEAT'));
  await page.setInputFiles('#ged-input', `${path}2.ged`);
  await page.waitForSelector('#gedcom-summary');
  await nextTo(page, 4);
  await page.waitForSelector('#places-panel');
  assert(await page.isVisible('#places-online-note'), 'no word that the step needs internet');
  assert(!(await towns(page, 'open')).some((x) => x.startsWith('Kelč')), 'Kelč with a note is asked about');
  const vm = await showPlace(page, 'VM - Zašová');
  assert((await vm.textContent()).includes('Ann Smith: birth 1990'), `no origin: ${await vm.textContent()}`);
  await page.fill('#place-search', 'Zašová');
  await page.press('#place-search', 'Enter');
  await page.locator('.place-cand').first().click();
  await page.click('#place-save');
  await page.waitForSelector('#places-toast:not([hidden])');
  await page.click('#places-undo');
  await showPlace(page, 'VM - Zašová');
  await page.fill('#place-search', 'Zašová');
  await page.press('#place-search', 'Enter');
  await page.locator('.place-cand').first().click();
  await page.click('#place-save');
  await showPlace(page, 'Linz');
  await page.locator('.place-cand >> text=Upper Austria').click();
  await page.keyboard.press('Enter');
  assert(!(await towns(page, 'open')).includes('Linz'), 'Enter did not save Linz');
  await showPlace(page, 'dýmkař');
  await page.click('#place-skip');
  assert((await page.textContent('#places-foot')).startsWith('1 '), await page.textContent('#places-foot'));
  await nextTo(page, 6);
  await page.click('#build');
  await page.waitForSelector('#choose-folder, #findings, .error', { timeout: 60000 });
  await page.click('#choose-folder');
  await page.waitForSelector('#saved', { timeout: 30000 });
  const places = JSON.parse((await folderList(page, 'places'))['places.json']);
  assert(places['Zašová'] && places['Zašová'].aliases.includes('VM - Zašová'), `Zašová: ${JSON.stringify(places['Zašová'])}`);
  assert(places['Kelč'] && places['Kelč'].aliases.includes('Kelč - dýmkař'), `Kelč: ${JSON.stringify(places['Kelč'])}`);
  assert(places.Linz && places.Linz.source === 'gazetteer' && places.Linz.coords[1] > 14, `Linz: ${JSON.stringify(places.Linz)}`);
  await page.click('#home');
  await page.waitForSelector('#home-places');
  assert((await page.textContent('#home-places')).startsWith('1 '), await page.textContent('#home-places'));
  await page.click('#home-places');
  await showPlace(page, 'dýmkař');
  await page.click('#place-ignore');
  await page.click('.place-tab[data-tab="ignored"]');
  assert((await page.textContent('#places-ignored')).includes('dýmkař'), 'dýmkař is not listed as not a place');
  await page.click('#places-ignored >> text=undo');
  await showPlace(page, 'dýmkař');
});

await scenario('places_saved_family', chromium, async (page) => {
  // a saved family: "Linz - Urfahr" is a new spelling of the saved Linz (alias only, coordinates
  // kept); "Xyzzy" searched as "Linz" and answered with Linz am Rhein must not overwrite Linz
  const files = exampleFiles();
  const ged = readFileSync(join(REPO, 'example/family.ged'), 'utf8').replace(/2 PLAC Linz\n/g, ((n) => (all) => (++n === 1 ? '2 PLAC Linz - Urfahr\n' : n === 2 ? '2 PLAC Xyzzy\n' : all))(0));
  files['family.ged'] = Buffer.from(ged).toString('base64');
  await seedFolder(page, 'saved-places', files);
  await page.click('text=Open a saved family');
  await page.click('#home-places');
  await page.waitForSelector('#places-panel');
  await showPlace(page, 'Xyzzy');
  await page.fill('#place-search', 'Linz');
  await page.press('#place-search', 'Enter');
  await page.locator('.place-cand >> text=Rheinland-Pfalz').click();
  await page.click('#place-save');
  await nextTo(page, 6);
  await page.click('#build');
  await page.waitForSelector('#saved, #findings, .error', { timeout: 60000 });
  assert(await page.isVisible('#saved'), `not saved: ${await page.textContent('#screen')}`);
  const places = JSON.parse((await folderList(page, 'saved-places'))['places.json']);
  assert(JSON.stringify(places.Linz.coords) === '[48.3069,14.2858]', `Linz was moved: ${JSON.stringify(places.Linz)}`);
  assert(places.Linz.aliases.includes('Linz - Urfahr'), `no alias for the new spelling: ${JSON.stringify(places.Linz)}`);
  assert(places.Xyzzy && places.Xyzzy.coords[1] < 10, `Xyzzy: ${JSON.stringify(places.Xyzzy)}`);
  await page.click('#home');
  // only Salzburg (several of them, none near) is left
  assert((await page.textContent('#home-places')).startsWith('1 '), await page.textContent('#home-places'));
});

await scenario('own_basemap', chromium, async (page) => {
  // a basemap made by hand under another name: step 4 makes a new one, the old one goes to history/
  const files = exampleFiles();
  const site = JSON.parse(readFileSync(join(REPO, 'example/site.json'), 'utf8'));
  site.basemap = 'my-map.geojson';
  files['site.json'] = Buffer.from(JSON.stringify(site)).toString('base64');
  const mine = JSON.parse(readFileSync(join(REPO, 'example/basemap.geojson'), 'utf8'));
  mine.name = 'made by hand';
  files['my-map.geojson'] = Buffer.from(JSON.stringify(mine)).toString('base64');
  delete files['basemap.geojson'];
  files['AGENTS.md'] = Buffer.from('mine').toString('base64');   // somebody's own AGENTS.md stays
  await seedFolder(page, 'own-map', files);
  await page.click('text=Open a saved family');
  await page.click('#home-settings');
  await nextTo(page, 6);
  await page.click('#build');
  await page.waitForSelector('#saved', { timeout: 60000 });
  const after = await folderList(page, 'own-map');
  const kept = Object.keys(after).find((f) => /^history\/\d{4}-\d\d-\d\d-\d{6}\/my-map\.geojson$/.test(f));
  assert(kept, `the hand-made basemap was not backed up: ${Object.keys(after).filter((f) => f.startsWith('history/')).join(', ')}`);
  assert(JSON.parse(after[kept]).name === 'made by hand', 'the backup is not the hand-made basemap');
  assert(JSON.parse(after['site.json']).basemap === 'my-map.geojson', 'the basemap key changed');
  assert(after['AGENTS.md'] === 4, 'an AGENTS.md of the family was overwritten');
});

await scenario('online_only_places', chromium, async (page) => {
  // a place the gazetteer does not know is looked up online when it is shown; the answer is a
  // suggestion, saved only with "Save"; a search that finds nothing in the gazetteer goes online
  const seen = [];
  await page.route('https://nominatim.openstreetmap.org/**', (route) => {
    seen.push({ url: route.request().url(), headers: route.request().headers(), at: Date.now() });
    const q = new URL(route.request().url()).searchParams.get('q');
    const body = q.startsWith('Xyzzy') ? [{ lat: '47.1', lon: '9.5', display_name: 'Xyzzy Hamlet, Nowhere', name: 'Xyzzy Hamlet' }] : [];
    route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
  });
  await page.goto(APP);
  await page.click('text=Start with your own GEDCOM');
  await page.setInputFiles('#ged-input', gedcom('Ann /Smith/', 'Xyzzy Hamlet, Neverland', 'Hlavní 12, Qwzz Dorf'));
  await page.waitForSelector('#gedcom-summary');
  await nextTo(page, 4);
  await page.waitForSelector('#places-panel');
  const xyzzy = await showPlace(page, 'Xyzzy Hamlet');
  await page.waitForSelector('.place-cand >> text=Xyzzy Hamlet', { timeout: 15000 });
  assert((await page.textContent('#place-chosen')).includes('Xyzzy Hamlet'), 'the only online answer is not picked');
  assert((await xyzzy.textContent()).includes('online'), 'the online answer is not marked');
  await showPlace(page, 'Hlavní');
  await page.waitForFunction(() => !document.querySelector('#place-note').textContent.includes('…'), null, { timeout: 15000 });
  // two searches at once: still at most one request a second
  await page.fill('#place-search', 'Xyzzy');
  await page.press('#place-search', 'Enter');
  await page.press('#place-search', 'Enter');
  await page.waitForSelector('.place-cand >> text=Xyzzy Hamlet', { timeout: 15000 });
  for (let i = 0; i < 50 && seen.length < 4; i++) await page.waitForTimeout(100);
  // only place strings of the GEDCOM or typed by the person go out, with the fixed parameters
  const places = new Set(['Xyzzy Hamlet, Neverland', 'Hlavní, Qwzz Dorf', 'Xyzzy']);
  assert(seen.some((x) => new URL(x.url).searchParams.get('q') === 'Xyzzy Hamlet, Neverland'), 'the unknown place was not looked up');
  assert(seen.length >= 4, `requests: ${seen.length}`);
  assert(!seen.some((x) => x.url.includes('12')), 'a house number went out');
  for (const [i, x] of seen.entries()) {
    const u = new URL(x.url);
    assert(JSON.stringify([...u.searchParams.keys()].sort()) === '["format","limit","q"]', `parameters: ${u.search}`);
    assert(places.has(u.searchParams.get('q')), `q: ${u.searchParams.get('q')}`);
    assert(!/ann|smith|1990/i.test(x.url), 'a name or a year went out');
    assert(!x.headers.referer, 'a referrer went out');
    if (i) assert(x.at - seen[i - 1].at >= 1000, 'two requests within a second');
  }
});

await scenario('firefox_backup_warning', firefox, async (page) => {
  await page.goto(APP);
  assert(await page.isVisible('text=This browser cannot save into a folder'), 'no banner about the folder');
  await page.click('text=Try it on the example');
  assert(!(await page.isVisible('.banner.warn')), 'warning before any change');
  await nextTo(page, 3);
  await page.fill('#branches input[type="text"] >> nth=0', 'Huber family');
  await page.press('#branches input[type="text"] >> nth=0', 'Tab');
  await page.waitForSelector('.banner.warn');
  assert((await page.textContent('.banner.warn')).includes('Download a backup'), 'the warning has no backup button');
  const [backup] = await Promise.all([page.waitForEvent('download'), page.click('.banner.warn button')]);
  const backupPath = join(TMP, 'backup.zip');
  await backup.saveAs(backupPath);
  execFileSync('unzip', ['-tq', backupPath]);
  assert(execFileSync('unzip', ['-p', backupPath, 'site.json'], { encoding: 'utf8' }).includes('Huber family'), 'the backup misses the change');
  assert(!(await page.isVisible('.banner.warn')), 'the warning stays after the backup');
  await nextTo(page, 6);
  await page.click('#build');
  await page.waitForSelector('#download-web', { timeout: 60000 });
  const [web] = await Promise.all([page.waitForEvent('download'), page.click('#download-web')]);
  const webPath = join(TMP, 'web.zip');
  await web.saveAs(webPath);
  execFileSync('unzip', ['-tq', webPath]);
  assert(execFileSync('unzip', ['-Z1', webPath], { encoding: 'utf8' }).includes('family/index.html'), 'the website ZIP has no index.html');
});

await scenario('firefox_saved_family', firefox, async (page) => {
  const keys = () => page.evaluate(() => new Promise((resolve) => {
    const r = indexedDB.open('fc-app', 1);
    r.onsuccess = () => { const q = r.result.transaction('projects').objectStore('projects').getAllKeys(); q.onsuccess = () => { r.result.close(); resolve(q.result); }; };
  }));
  const newFamily = async () => {
    await page.click('text=Start with your own GEDCOM');
    await page.setInputFiles('#ged-input', gedcom('Ann /Smith/'));
    await page.waitForSelector('#gedcom-summary');
    await nextTo(page, 6);
    await page.fill('#family-name', 'Smith');
    await page.click('#build');
    await page.waitForSelector('#choose-folder', { timeout: 60000 });
    assert((await page.textContent('#choose-folder')).includes('this browser'), 'Firefox offers a folder');
    await page.click('#choose-folder');
    await page.waitForSelector('#download-web', { timeout: 60000 });
  };
  await page.goto(APP);
  await newFamily();
  // saved only in the browser: the warning is there at once
  assert(await page.isVisible('.banner.warn'), 'no backup warning after saving into the browser');
  // saved again with a change: the old site.json is kept in history/ and goes into the backup
  await page.click('#home');
  await page.click('#home-settings');
  await page.check('input[type="checkbox"] >> nth=1');
  await nextTo(page, 6);
  await page.click('#build');
  await page.waitForSelector('#download-web', { timeout: 60000 });
  const [backup] = await Promise.all([page.waitForEvent('download'), page.click('.banner.warn button')]);
  const path = join(TMP, 'saved-backup.zip');
  await backup.saveAs(path);
  const names = execFileSync('unzip', ['-Z1', path], { encoding: 'utf8' });
  assert(/^history\/\d{4}-\d\d-\d\d-\d{6}\/site\.json$/m.test(names), `no history/ in the backup:\n${names}`);
  // built and saved again after the backup: the warning is back at once, not on the next screen
  assert(!(await page.isVisible('.banner.warn')), 'the warning stays after the backup');
  await page.click('#build');
  await page.waitForSelector('#download-web', { timeout: 60000 });
  assert(await page.isVisible('.banner.warn'), 'no warning right after saving again');
  // a second family of the same name does not replace the first one
  await page.click('#home');
  await page.click('text=Start screen');
  await newFamily();
  const k = await keys();
  assert(k.includes('Smith') && k.length === 2, `families in the browser: ${JSON.stringify(k)}`);
});

await scenario('firefox_suggested_root', firefox, async (page) => {
  // a saved family whose starting person is no longer in the GEDCOM: step 2 suggests one, and
  // that change is only in this browser until a backup, so the warning shows
  const dir = join(TMP, 'stale-root', 'Huber');
  for (const [path, b64] of Object.entries(exampleFiles())) {
    require('node:fs').mkdirSync(join(dir, path, '..'), { recursive: true });
    writeFileSync(join(dir, path), Buffer.from(b64, 'base64'));
  }
  const site = JSON.parse(readFileSync(join(dir, 'site.json'), 'utf8'));
  site.root = 'I999';
  writeFileSync(join(dir, 'site.json'), JSON.stringify(site));
  await page.goto(APP);
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('text=Open a saved family')]);
  await chooser.setFiles(dir);
  await page.waitForSelector('#home-settings');
  assert(!(await page.isVisible('.banner.warn')), 'warning before any change');
  await page.click('#home-settings');
  await nextTo(page, 2);
  await page.waitForSelector('#people');
  assert(await page.isVisible('.banner.warn'), 'no warning after the suggested starting person');
});

await scenario('new_gedcom_renumbered', chromium, async (page) => {
  // a saved family; the new GEDCOM has every id renumbered (I -> X), a second Karl Huber 1934 and a
  // second Franz Huber 1905 with the same parents, so both are questions
  // the Černý chronicle lives outside chronicles/
  const seeded = exampleFiles();
  seeded['texts/cerny.md'] = seeded['chronicles/cerny.md'];
  delete seeded['chronicles/cerny.md'];
  seeded['site.json'] = Buffer.from(Buffer.from(seeded['site.json'], 'base64').toString().replace('"chronicles/cerny.md"', '"texts/cerny.md"')).toString('base64');
  await seedFolder(page, 'renumbered', seeded);
  let ged = readFileSync(join(REPO, 'example/family.ged'), 'utf8').replace(/@I(\d+)@/g, '@X$1@');
  ged = ged.replace('1 CHIL @X5@\n', '1 CHIL @X5@\n1 CHIL @X99@\n').replace('1 CHIL @X14@\n', '1 CHIL @X14@\n1 CHIL @X98@\n')
    .replace('0 TRLR', '0 @X99@ INDI\n1 NAME Karl /Huber/\n1 SEX M\n1 BIRT\n2 DATE 1934\n1 DEAT\n2 DATE 1935\n1 FAMC @F4@\n'
      + '0 @X98@ INDI\n1 NAME Franz /Huber/\n1 SEX M\n1 BIRT\n2 DATE 1905\n1 DEAT\n2 DATE 1906\n1 FAMC @F8@\n0 TRLR');
  const path = join(TMP, 'renumbered.ged');
  writeFileSync(path, ged);
  await page.click('text=Open a saved family');
  await page.click('#home-new-gedcom');
  await page.setInputFiles('#ged-input', path);
  await page.waitForSelector('#questions');
  await page.click('#next');
  assert(await page.isVisible('.messages .error'), 'the next step opens with an open question');
  // a misclick can be changed; nothing is applied before the button
  await page.click('#questions input[name="q-I5"][value=""]');
  await page.click('#questions input[name="q-I5"][value="X5"]');
  assert(await page.locator('#questions input[name="q-I14"][value="X5"]').count() === 0, 'Karl is offered for Franz');
  assert(!(await page.isVisible('#changes')), 'the answers were applied before the button');
  await page.click('#questions input[name="q-I14"][value="X98"]');
  await page.click('#questions input[name="q-I14"][value="X14"]');
  await page.click('#update-apply');
  await page.waitForSelector('#changes');
  assert((await page.textContent('#changes')).includes('New people: 2'), `overview: ${await page.textContent('#changes')}`);
  await nextTo(page, 6);
  await page.click('#build');
  await page.waitForSelector('#saved, #findings, .error', { timeout: 60000 });
  assert(await page.isVisible('#saved'), `not saved: ${await page.textContent('#screen')}`);
  const files = await folderList(page, 'renumbered');
  const site = JSON.parse(files['site.json']);
  assert(site.root === 'X1', `root ${site.root}`);
  assert(site.branches.find((b) => b.key === 'huber').roots[0] === 'X5', 'the branch root is not X5');
  assert(!/"I\d+"/.test(files['documents.json']), 'documents.json keeps old ids');
  assert(!/"I\d+"/.test(files['events.json']), 'events.json keeps old ids');
  assert(JSON.parse(files['documents.json'])[0].people.includes('X14'), 'Franz is not X14 in the documents');
  const chron = await page.evaluate(() => new TextDecoder().decode(window.__folders.renumbered.dirs.get('chronicles').files.get('huber.md')));
  assert(chron.includes('<!-- person: X43; X44 -->'), 'the chronicle anchors keep old ids');
  const cerny = await page.evaluate(() => new TextDecoder().decode(window.__folders.renumbered.dirs.get('texts').files.get('cerny.md')));
  assert(cerny.includes('<!-- person: X37; X38 -->'), 'a chronicle outside chronicles/ keeps old ids');
  assert(Object.keys(files).some((f) => /^history\/[^/]+\/family\.ged$/.test(f)), 'the old family.ged is not in history/');
  assert(Object.keys(files).some((f) => /^history\/[^/]+\/chronicles\/huber\.md$/.test(f)), 'the old chronicle is not in history/');
});

await scenario('new_gedcom_same_answer_twice', chromium, async (page) => {
  // two people answered with the same new person: refused
  await seedFolder(page, 'twice', exampleFiles());
  let ged = readFileSync(join(REPO, 'example/family.ged'), 'utf8').replace(/@I(\d+)@/g, '@X$1@');
  ged = ged.replace('1 NAME Karl /Huber/\n2 GIVN Karl', '1 NAME Carl /Huber/\n2 GIVN Carl').replace('1 NAME Franz /Huber/\n2 GIVN Franz', '1 NAME Frank /Huber/\n2 GIVN Frank');
  const path = join(TMP, 'twice.ged');
  writeFileSync(path, ged);
  await page.click('text=Open a saved family');
  await page.click('#home-new-gedcom');
  await page.setInputFiles('#ged-input', path);
  await page.waitForSelector('#questions');
  for (const id of ['I5', 'I14']) {
    await page.fill(`#questions input[data-for="${id}"]`, 'Carl');
    await page.click(`#questions input[name="q-${id}"][value="X5"]`);
  }
  await page.click('#update-apply');
  assert((await page.textContent('#questions .error')).includes('more than one'), 'two answers with one person were accepted');
});

await scenario('chronicle_editor', chromium, async (page) => {
  await seedFolder(page, 'chron', exampleFiles());
  await page.click('text=Open a saved family');
  await page.click('[data-branch="kowalski"]');
  await page.waitForSelector('#chron-text');
  assert(await page.isVisible('#chron-draft-note'), 'no note that this is a draft');
  const drafted = await page.inputValue('#chron-text');
  assert(drafted.startsWith('# Kowalski and Szabó') && drafted.includes('<!-- person: I41; I42 -->'), 'the draft is not from the data');
  await page.fill('#chron-text', `${drafted}\nTheir trade was [Fill in: trade].\n`);
  await page.waitForSelector('#chron-preview mark.fill-in');
  assert((await page.textContent('#chron-marks')).includes('1'), 'the marks are not counted');
  // a link in the preview does not take the unsaved text away
  const marked = await page.inputValue('#chron-text');
  await page.fill('#chron-text', `${marked}\nSee [the parish](other.html).\n`);
  const url = page.url();
  const popup = page.context().waitForEvent('page', { timeout: 5000 }).catch(() => null);
  await page.click('#chron-preview a');
  const opened = await popup;
  if (opened) await opened.close();
  assert(page.url() === url && (await page.inputValue('#chron-text')).includes('See [the parish]'), `the preview link left the editor: ${page.url()}`);
  await page.fill('#chron-text', marked);
  await page.click('#chron-save');
  await page.waitForSelector('#chron-save:disabled');
  let files = await folderList(page, 'chron');
  assert(JSON.parse(files['site.json']).branches.find((b) => b.key === 'kowalski').chronicle === 'chronicles/kowalski.md', 'site.json has no chronicle for the branch');
  assert(files['chronicles/kowalski.md'] > 0, 'the chronicle was not written');
  assert(Object.keys(files).some((f) => /^history\/[^/]+\/site\.json$/.test(f)), 'the old site.json is not in history/');
  // a second save keeps the first text as a version
  await page.fill('#chron-text', `${drafted}\nWritten by hand.\n`);
  await page.click('#chron-save');
  await page.waitForSelector('#chron-save:disabled');
  files = await folderList(page, 'chron');
  assert(Object.keys(files).some((f) => /^chronicles\/\.versions\/kowalski-\d{4}-\d\d-\d\d-\d{6}\.md$/.test(f)), 'no version in chronicles/.versions/');
  await page.click('#chron-versions-btn');
  await page.waitForSelector('#chron-versions li');
  // the website: built with the new chronicle, no marks on it
  await page.click('#chron-home');
  await page.click('#home-build');
  await page.click('#build');
  await page.waitForSelector('#saved, #findings, .error', { timeout: 60000 });
  assert(await page.isVisible('#saved'), `not saved: ${await page.textContent('#screen')}`);
  const story = await page.evaluate(() => {
    let d = window.__folders.chron;
    for (const p of ['web', 'family', 'story']) d = d.dirs.get(p);
    return new TextDecoder().decode(d.files.get('kowalski.html'));
  });
  assert(story.includes('Written by hand.') && !story.includes('[Fill in'), 'the website chronicle is not the saved text');
});

await scenario('chronicle_xss_preview', chromium, async (page) => {
  await seedFolder(page, 'chron-xss', exampleFiles());
  await page.click('text=Open a saved family');
  await page.click('[data-branch="huber"]');
  await page.waitForSelector('#chron-text');
  await page.fill('#chron-text', '# T\n\nHello <img src=x onerror=window.__x=1> and <script>window.__x=2</script>\n');
  await page.waitForFunction(() => document.querySelector('#chron-preview').textContent.includes('<img'));
  assert(await page.locator('#chron-preview img, #chron-preview script').count() === 0, 'HTML of the text got into the preview');
  assert(await page.evaluate(() => window.__x) === undefined, 'a handler ran');
  page.once('dialog', (d) => d.accept());
  await page.click('#chron-home');
  await page.waitForSelector('#home-counts');
});

await scenario('firefox_chronicle', firefox, async (page) => {
  await page.goto(APP);
  await page.click('text=Try it on the example');
  await nextTo(page, 6);
  await page.click('#build');
  await page.waitForSelector('#home', { timeout: 60000 });
  await page.click('#home');
  await page.click('[data-branch="huber"]');
  await page.waitForSelector('#chron-text');
  assert(!(await page.isVisible('#chron-draft-note')), 'the existing chronicle is shown as a draft');
  await page.fill('#chron-text', `${await page.inputValue('#chron-text')}\nOne more line.\n`);
  await page.click('#chron-save');
  await page.waitForSelector('#chron-save:disabled');
  assert(await page.isVisible('.banner.warn'), 'no backup warning after saving the chronicle in this browser');
});

await scenario('ai_dialog', chromium, async (page) => {
  await seedFolder(page, 'ai', exampleFiles());
  await page.click('text=Open a saved family');
  await page.click('[data-branch="huber"]');
  await page.waitForSelector('#chron-text');
  await page.click('#chron-ai');
  await page.waitForSelector('#ai-prompt');
  const prompt = await page.inputValue('#ai-prompt');
  assert(prompt.includes('Johann Huber [I43]') && prompt.includes('born 1848, Vienna'), 'the facts are not in the request');
  assert(prompt.includes('<!-- person: I43; I44 -->'), 'the current text is not in the request');
  for (const line of prompt.split('\n').filter((l) => l.includes(': living,'))) assert(!/\d{4}/.test(line), `a living person with a year: ${line}`);
  await page.click('#ai-copy');
  await page.waitForFunction(() => document.querySelector('#ai-status').textContent.length > 0);
  await page.fill('#ai-answer', '```markdown\n# Huber\n\nNew text from the AI.\n```');
  await page.click('#ai-save');
  await page.waitForFunction(() => document.querySelector('#chron-text') && document.querySelector('#chron-text').value === '# Huber\n\nNew text from the AI.\n');
  const files = await folderList(page, 'ai');
  assert(Object.keys(files).some((f) => /^chronicles\/\.versions\/huber-\d{4}-\d\d-\d\d-\d{6}\.md$/.test(f)), 'the previous chronicle is not kept as a version');
});

for (const [name, status, note] of results) console.log(`${status.padEnd(4)} ${name}  ${note}`);
const failed = results.filter((r) => r[1] !== 'ok');
if (!failed.length) rmSync(TMP, { recursive: true, force: true });
else console.log(`screenshots and profiles: ${TMP}`);
process.exit(failed.length ? 1 : 0);
