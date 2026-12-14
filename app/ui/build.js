// Step 6: build the website, check it, save it. A finding of the privacy check means nothing is
// saved; every finding with a text can get an exception, which needs a reason. A new family is
// put into a folder only here (Chrome/Edge: the folder picker; Firefox/Safari: this browser).
// Files a person wrote (site.json, places.json, family.ged, the basemap) are copied to history/<stamp>/ before
// they are overwritten.
(function (g) {
  'use strict';

  const FCApp = g.FCApp;
  const { h } = FCApp.dom;
  const t = FCApp.t;
  const E = () => g.FCEngine;

  const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

  // "family/index.html: date of a living person "5. 1. 1995"" -> {file, what, text}
  function parseFinding(f) {
    const m = /^(.*?): (.*?)(?: "(.*)")?$/s.exec(f);
    return m ? { file: m[1], what: m[2], text: m[3] || null } : { file: '', what: f, text: null };
  }

  async function run(w) {
    const s = w.state;
    s.build = { phase: 'running' };
    w.rerender();
    const files = new Map(s.project.files);
    for (const [k, v] of w.pending()) files.set(k, v);
    const t0 = performance.now();
    try {
      // when the folder or the browser storage is written after the build, the saving gets the last part of the bar
      const saving = s.project.mode === 'folder' || s.project.mode === 'browser';
      const result = await E().build.build({ files, configPath: 'site.json', assets: FCApp.data.assets(), today: new Date(), images: FCApp.images.adapter, progress: FCApp.progress.tracker(0, saving ? 0.85 : 1) });
      const ms = performance.now() - t0;
      s.build = result.ok ? { phase: 'ok', result, ms } : { phase: 'failed', findings: result.findings, ms };
    } catch (e) {
      s.build = { phase: 'error', message: e.message };
    }
    if (s.build.phase === 'ok' && (s.project.mode === 'folder' || s.project.mode === 'browser')) await save(w, s.project);
    FCApp.refreshBanners();   // saving into this browser makes the backup warning due
    w.rerender();
  }

  // `bar`: the part of the progress bar the saving fills, [from, share]
  async function save(w, project, bar = [0.85, 0.15]) {
    const s = w.state;
    const result = s.build.result;
    const plan = E().output.plan(project.paths, result, s.cfg.site_dir);
    if (plan.refused) { s.build = { ...s.build, phase: 'refused', reason: plan.refused }; return; }
    const pend = w.pending();
    // also the basemap: it may have been made by hand
    const changed = [...pend.keys()].filter((k) => project.files.has(k) && !same(project.files.get(k), pend.get(k)));
    const backups = E().output.backup(project.files, changed, E().output.stamp(new Date()));
    const writes = [...backups, ...pend, ...(project.mode === 'folder' ? plan.writes : [])];
    const progress = FCApp.progress.tracker(...bar);
    try {
      for (let i = 0; i < writes.length; i++) {
        if (i % 20 === 0) await progress({ stage: 'save', done: i, total: writes.length, fraction: i / writes.length });
        await project.write(writes[i][0], writes[i][1]);
      }
      if (project.mode === 'folder') for (const k of plan.deletes) await project.remove(k);
      s.ged = null;
      s.remapped = null;
      s.build = { ...s.build, phase: 'saved' };
    } catch (e) {
      s.build = { ...s.build, phase: 'error', message: e.message };
    }
  }

  // A new family (or the example in Chrome) gets its folder now.
  async function chooseFolder(w) {
    const s = w.state;
    let p;
    try {
      p = await FCApp.store.persist(s.project, (s.familyName || '').trim() || 'Family');
    } catch (e) {
      if (e.name !== 'AbortError') w.message(e.message);
      return;
    }
    if (p.mode === 'folder' && p.paths.size) {
      const question = p.files.has('site.json') ? t('build_other_family', { name: p.name }) : t('build_foreign_folder', { name: p.name });
      if (!g.confirm(question)) return;
    }
    // writing can take a while (a large tree, many documents): the progress bar instead of the buttons
    s.build = { ...s.build, phase: 'saving' };
    w.rerender();
    // the example's chronicles and documents come along into the new folder
    const copies = [...s.project.files].filter(([k]) => !p.files.has(k));
    const progress = FCApp.progress.tracker(0, 0.3);
    for (let i = 0; i < copies.length; i++) {
      if (i % 20 === 0) await progress({ stage: 'save', done: i, total: copies.length, fraction: i / copies.length });
      await p.write(copies[i][0], copies[i][1]);
    }
    s.project = p;
    FCApp.project = p;
    await save(w, p, [0.3, 0.7]);
    FCApp.refreshBanners();
    w.rerender();
  }

  // The findings in words: whose date or name it looks like, on which page; the same thing from
  // several files (both languages, the page and the data) is one item. "It is someone else" saves
  // the quoted texts as exceptions (with the reason said in words) and builds again.
  const KINDS = { 'date of a living person': 'date', 'year of a living person next to the name': 'name', 'e-mail': 'email', 'phone number': 'phone', 'document not allowed': 'document' };

  function where(s, file) {
    const m = /(?:^|\/)person\/([^/]+)\.html$/.exec(file);
    if (m) {
      const i = E().project.personInfo(s.tree, m[1], {});
      return i ? `${i.label || m[1]}${i.years ? ` (${i.years})` : ''}` : m[1];
    }
    if (/(?:^|\/)index\.html$/.test(file)) return t('finding_page_home');
    if (/(?:^|\/)story\//.test(file)) return t('finding_page_story');
    const page = /(?:^|\/)(fan|map|tree)\.html$/.exec(file);
    if (page) return t(`finding_page_${page[1]}`);
    if (/^data\//.test(file)) return null;
    return file;
  }

  function groupFindings(s, list) {
    const scope = E().scope.determineScope(s.tree, s.cfg, new Date());
    let ext = null;
    try { ext = E().privacy.localeExtensions(s.cfg.languages || ['en'], FCApp.data.assets().locales, s.cfg.strings); } catch (e) { /* the build reported it */ }
    const groups = new Map();
    for (const f of list) {
      const x = parseFinding(f);
      const kind = KINDS[x.what] || 'other';
      const who = x.text && (kind === 'date' || kind === 'name') ? E().privacy.whoseFinding(x.text, s.tree, scope, ext) : [];
      const page = where(s, x.file);
      // one item per living person and kind (dates / name with a year), over all pages: the button
      // of an item saves only the texts that item shows
      const key = who.length ? `${kind}|${who.join(',')}` : `${kind}|${x.text || x.file}`;
      if (!groups.has(key)) groups.set(key, { kind, who, pages: new Set(), texts: new Set(), raw: [], file: x.file });
      const g_ = groups.get(key);
      if (page) g_.pages.add(page);
      if (x.text) g_.texts.add(x.text);
      g_.raw.push(f);
    }
    return [...groups.values()];
  }

  // the same exceptions only once
  // the item goes away at once; the build runs again after the last one (not at every click: the
  // list would vanish under the bar and the page jump)
  function except(w, group, li, reason) {
    const s = w.state;
    const texts = [...group.texts];
    const have = new Set((s.cfg.check_exceptions || []).map((v) => (typeof v === 'string' ? v : v.text)));
    s.cfg.check_exceptions = [...(s.cfg.check_exceptions || []), ...texts.filter((q) => !have.has(q)).map((q) => ({ text: q, reason }))];
    w.changed();
    s.build.groups = s.build.groups.filter((x) => x !== group);
    if (!s.build.groups.length) run(w);
    else li.remove();
  }

  function findings(w, list) {
    const s = w.state;
    // worked out once per build, not at every redraw
    if (!s.build.groups) s.build.groups = groupFindings(s, list);
    const nameOf = (id) => { const i = E().project.personInfo(s.tree, id, {}); return (i && i.label) || id; };
    return h('ul', { class: 'findings', id: 'findings' }, s.build.groups.map((x) => {
      const living = x.who.length ? x.who.map(nameOf).join(', ') : t('finding_someone');
      const all = [...x.pages];
      const pages = all.length > 3 ? `${all.slice(0, 3).join(', ')} ${t('finding_more', { n: all.length - 3 })}` : all.join(', ') || t('finding_page_data');
      const quoted = [...x.texts].map((q) => `„${q.trim()}“`).join(' / ');
      const text = x.kind === 'date' ? t('finding_date', { pages, texts: quoted, living })
        : x.kind === 'name' ? t('finding_name', { pages, living, texts: quoted })
        : x.kind === 'email' ? t('finding_email', { texts: quoted, pages })
        : x.kind === 'phone' ? t('finding_phone', { texts: quoted, pages })
        : x.kind === 'document' ? t('finding_document', { file: x.file })
        : x.raw.join('; ');
      const li = h('li', { class: 'finding' }, h('p', {}, text));
      if (x.texts.size && (x.kind === 'date' || x.kind === 'name')) {
        li.appendChild(h('p', {}, h('button', { type: 'button', class: 'button finding-ok', onclick: () => except(w, x, li, t('finding_reason_other', { pages, living })) }, t('finding_ok_other'))));
      } else if (x.texts.size) {
        // an e-mail or a phone number: the person says why in their own words
        const reason = h('textarea', { 'aria-label': t('finding_reason'), placeholder: t('finding_reason') });
        const ok = h('button', { type: 'button', class: 'button finding-ok', disabled: true, onclick: () => { if (reason.value.trim()) except(w, x, li, reason.value.trim()); } }, t('finding_ok_plain'));
        reason.addEventListener('input', () => { ok.disabled = !reason.value.trim(); });
        li.append(reason, h('p', {}, ok));
      }
      li.appendChild(h('details', { class: 'note' }, h('summary', {}, t('finding_details')), h('ul', {}, x.raw.map((r) => h('li', {}, h('code', {}, r))))));
      return li;
    }));
  }

  FCApp.steps[6] = {
    render(el, w) {
      const s = w.state, cfg = s.cfg, b = s.build || { phase: 'idle' };
      const project = s.project;
      const isExample = !!project.example;
      el.append(h('h1', {}, t('build_title')), h('p', { class: 'lead' }, t('build_lead')));
      if (project.mode === 'memory' && !isExample && !FCApp.store.canFolder()) {
        if (s.familyName === undefined) {
          const r = s.tree && cfg.root && s.tree.people.get(cfg.root);
          s.familyName = (r && r.surname) || '';
        }
        el.appendChild(h('label', {}, t('build_family_name'), h('input', { type: 'text', id: 'family-name', value: s.familyName, oninput: (e) => { s.familyName = e.target.value; } })));
      }
      el.appendChild(h('p', {}, h('button', { type: 'button', class: 'primary-button', id: 'build', disabled: b.phase === 'running' || b.phase === 'saving', onclick: () => run(w) }, t('build_start'))));
      if (b.phase === 'running' || b.phase === 'saving') el.appendChild(FCApp.progress.bar());
      if (b.phase === 'error') FCApp.error(el, t('build_error', { error: b.message }));
      if (b.phase === 'failed') {
        FCApp.error(el, t('build_failed'));
        el.appendChild(findings(w, b.findings));
      }
      if (b.phase === 'refused') FCApp.error(el, t('build_refused', { reason: b.reason }));
      if (['ok', 'saved', 'refused'].includes(b.phase)) {
        el.appendChild(h('p', { class: 'ok', id: 'build-ok', role: 'status' }, t(b.phase === 'ok' && project.mode === 'memory' && !isExample ? 'build_ok_unsaved' : 'build_ok', { files: b.result.files.size }), ' ', t('build_time', { seconds: (b.ms / 1000).toLocaleString(FCApp.lang, { maximumFractionDigits: 1 }) })));
      }
      if (['ok', 'saved', 'refused'].includes(b.phase) && (b.result.fillIns || []).length) {
        el.appendChild(h('ul', { class: 'note', id: 'fill-ins' }, b.result.fillIns.map((x) => h('li', {}, t('build_fill_ins', { file: x.file, n: x.count })))));
      }
      if (b.phase === 'saved' && project.mode === 'folder') {
        el.append(h('p', { class: 'ok', id: 'saved' }, t('build_saved', { name: project.name })),
          h('p', { class: 'lead', id: 'open-how' }, t('build_open_how', { folder: project.name, site: cfg.site_dir || 'family' })));
      }
      if (b.phase === 'ok' && project.mode === 'memory' && !isExample) {
        el.append(h('p', { class: 'lead', id: 'save-step' }, t('build_save_step')), h('p', {}, h('button', { type: 'button', class: 'primary-button', id: 'choose-folder', onclick: () => chooseFolder(w) }, FCApp.store.canFolder() ? t('build_choose_folder') : t('build_save_browser'))),
          FCApp.store.canFolder() ? h('p', { class: 'note' }, t('build_folder_note')) : null);
      }
      if (['ok', 'saved'].includes(b.phase)) {
        const preview = h('p', {}, h('button', { type: 'button', class: b.phase === 'saved' || isExample ? 'primary-button' : 'button', id: 'preview-web', onclick: () => {
          if (!FCApp.preview.show(b.result.files, cfg.site_dir || 'family')) w.message(t('preview_blocked'));
        } }, t('preview_open')));
        el.appendChild(preview);
      }
      if ((b.phase === 'ok' && isExample) || (b.phase === 'saved' && project.mode === 'browser')) {
        el.appendChild(h('p', {}, h('button', { type: 'button', class: 'button', id: 'download-web', onclick: () => project.downloadWeb(b.result.files) }, t('build_download_web'))));
      }
      if (b.phase === 'saved' || (b.phase === 'ok' && isExample)) {
        el.appendChild(h('p', {}, h('button', { type: 'button', class: 'button', id: 'home', onclick: () => FCApp.show('home') }, t('to_home'))));
      }
      // optional, so it comes after the steps that matter
      el.appendChild(h('details', { class: 'later', open: !!cfg.base_url }, h('summary', {}, t('build_later')),
        h('label', {}, t('build_base_url'),
          h('input', { type: 'url', id: 'base-url', value: cfg.base_url || '', placeholder: 'https://', onchange: (e) => { cfg.base_url = e.target.value.trim(); w.changed(); } })),
        h('p', { class: 'note' }, t('build_base_url_note'))));
    },
  };
})(window);
