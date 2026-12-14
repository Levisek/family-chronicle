// The home of a family: what is in it, where it is kept, build / open the website, settings
// (any step of the wizard), and in Firefox/Safari the backup download.
(function (g) {
  'use strict';

  const FCApp = g.FCApp;
  const { h } = FCApp.dom;
  const t = FCApp.t;
  const E = () => g.FCEngine;
  const dec = new TextDecoder();

  function readJson(p, path) {
    try { return path && p.files.has(path) ? JSON.parse(dec.decode(p.files.get(path))) : null; } catch (e) { return null; }
  }

  // the website is not kept in the app (only in the folder or a ZIP): built again in memory and shown
  async function preview(p, cfg, info) {
    info.textContent = p.mode === 'folder' ? t('home_open_where', { folder: p.name, site: cfg.site_dir || 'family' }) : '';
    const tab = FCApp.preview.open();
    if (!tab) { info.textContent = t('preview_blocked'); return; }
    const bar = FCApp.progress.bar();
    info.after(bar);
    try {
      const result = await E().build.build({ files: p.files, configPath: 'site.json', assets: FCApp.data.assets(), today: new Date(), images: FCApp.images.adapter, progress: FCApp.progress.tracker() });
      if (result.ok) tab.show(result.files, FCApp.preview.startPage(result.files, cfg.site_dir || 'family'));
      else tab.fail(t('preview_failed'));
    } catch (e) {
      tab.fail(t('build_error', { error: e.message }));
    } finally {
      bar.remove();
    }
  }

  FCApp.ui = FCApp.ui || {};
  FCApp.ui.home = (el) => {
    const p = FCApp.project;
    const cfg = readJson(p, 'site.json') || {};
    const places = readJson(p, cfg.places || 'places.json') || {};
    let people = 0, missing = 0;
    try {
      const tree = E().gedcom.load(p.files.get(cfg.gedcom || 'family.ged'));
      people = tree.people.size;
      missing = FCApp.placesMissing(tree, places, cfg.ignore_places);
    } catch (e) { /* shown by the wizard */ }
    const where = p.mode === 'folder' ? t('home_saved_in', { name: p.name }) : p.example ? t('home_example') : t('home_browser');
    const info = h('p', { class: 'note', id: 'open-info', role: 'status' });
    const nPlaces = Object.values(places).filter((x) => x && x.coords).length;
    el.appendChild(h('section', { class: 'page home' },
      h('h1', {}, p.name),
      h('p', { class: 'lead', id: 'home-counts' }, `${t('home_counts', { people, branches: (cfg.branches || []).length, places: nPlaces })} · ${where}`),
      h('div', { class: 'home-actions' },
        h('button', { type: 'button', class: 'primary-button', id: 'home-build', onclick: () => FCApp.wizard.open(p, 6) }, t('home_build')),
        h('button', { type: 'button', class: 'button', id: 'home-open', onclick: () => preview(p, cfg, info) }, t('home_open')),
        missing ? h('button', { type: 'button', class: 'button', id: 'home-places', onclick: () => FCApp.wizard.open(p, 4) }, t('home_places_missing', { n: missing })) : null,
        h('button', { type: 'button', class: 'button', id: 'home-new-gedcom', onclick: () => FCApp.wizard.open(p, 1) }, t('home_new_gedcom')),
        h('button', { type: 'button', class: 'button', id: 'home-settings', onclick: () => FCApp.wizard.open(p, 1) }, t('home_settings')),
        p.mode === 'browser' ? h('button', { type: 'button', class: 'button', id: 'home-backup', onclick: () => { p.downloadBackup(); FCApp.refreshBanners(); } }, t('home_backup')) : null),
      info,
      (cfg.branches || []).length ? h('div', { class: 'home-chronicles' }, h('h2', {}, t('home_chronicles')),
        h('div', { class: 'home-actions' }, cfg.branches.map((b) => {
          const name = b.name[FCApp.lang] || b.name[cfg.default_language] || Object.values(b.name)[0] || b.key;
          return h('button', { type: 'button', class: 'button', 'data-branch': b.key, onclick: () => FCApp.show('chronicle', b.key) },
            t(b.chronicle && p.files.has(b.chronicle) ? 'home_chronicle' : 'home_chronicle_new', { name }));
        }))) : null,
      h('p', {}, h('button', { type: 'button', class: 'link', onclick: () => { FCApp.project = null; FCApp.show('start'); } }, t('home_start')))));
  };
})(window);
