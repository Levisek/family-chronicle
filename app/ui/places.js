// Step 4: coordinates of the places. Order: places.json as it is, the coordinates in the GEDCOM,
// the bundled gazetteer (the district "okres X" and the places already found narrow it; a pick by
// nearness is shown for checking). Then one place at a time, in tabs (open, to check, done, not
// places): the candidates nearest to the family first, one search field (the gazetteer, online when
// it knows nothing), a click into the map picks the nearest town; nothing counts before "Save", and
// every save or "not a place" can be undone. The map is OpenStreetMap through Leaflet (needs
// internet), else the plain offline map. Open places are looked up online when shown (Nominatim,
// only the place string). Nothing is lost by going on: the home screen says how many places are not
// on the map.
(function (g) {
  'use strict';

  const FCApp = g.FCApp;
  const { h } = FCApp.dom;
  const t = FCApp.t;
  const E = () => g.FCEngine;
  const Z = () => g.FCEngine.gazetteer;
  const EUROPE = [-12, 42, 34, 62];
  const ONLINE_GAP_MS = 1100;   // Nominatim: at most one request per second
  const NEAR_LABEL_KM = 300;    // farther than this, "x km from y" says nothing
  let lastRequestAt = 0;        // over every lookup of the session, also a repeated click
  // openstreetmap.org itself blocks tiles for a page opened from a file (no Referer), so:
  const MAPS = [
    { label: 'places_map_topo', url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', subdomains: 'abc', maxZoom: 17,
      attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>, SRTM · <a href="https://opentopomap.org">OpenTopoMap</a> (CC-BY-SA)' },
    { label: 'places_map_streets', url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', maxZoom: 18,
      attribution: 'Tiles © Esri · Esri, HERE, Garmin, USGS, NGA' },
  ];
  const TILE_FAILURES = 4;      // so many tiles failed and none loaded: no internet, the plain map
  const CLICK_PX = 25;          // a click picks the nearest town within so many pixels
  const CLICK_MIN_KM = 1.5;     // and never less: a town is a town, not the exact spot of the click
  const FOCUS_ZOOM = 13;
  const FAMILY_LABELS = 30;     // more places of the family: their names only on hover
  const TOAST_MS = 8000;
  let leafletFailed = false;

  function placeStrings(tree) {
    const out = new Set();
    for (const p of tree.people.values()) for (const ev of p.events) if (ev.place) out.add(ev.place);
    for (const f of tree.families.values()) for (const ev of f.events) if (ev.place) out.add(ev.place);
    return [...out];
  }

  // place string -> [{id, type, year}]: who it comes from
  function sourcesOf(tree) {
    const out = new Map();
    const add = (place, id, ev) => {
      if (!place) return;
      if (!out.has(place)) out.set(place, []);
      out.get(place).push({ id, type: ev.type, year: ev.date && ev.date.year != null ? ev.date.year : null });
    };
    for (const p of tree.people.values()) for (const ev of p.events) add(ev.place, p.id, ev);
    for (const f of tree.families.values()) for (const ev of f.events) add(ev.place, f.husband || f.wife, ev);
    return out;
  }

  function prepare(s) {
    const known = new (E().places.Places)(s.places, s.cfg.ignore_places || []);
    const all = placeStrings(s.tree);
    const regions = all.filter((p) => !known.town(p) && Z().isRegion(p, g.FC_GAZ));
    const strings = all.filter((p) => !known.isIgnored(p) && !regions.includes(p));
    const res = Z().resolveAll(strings, s.tree, g.FC_GAZ, s.places);
    const towns = Z().nearFamily(Z().groupTowns(strings, res));
    for (const x of towns) {
      if (x.existing) {
        // a new spelling of a town already saved ("Kelč - dýmkař" next to Kelč): only the alias
        if (x.coords) addAliases(s, x);
        if (x.source === 'guess') x.check = true;   // picked by the app earlier, not checked yet
      } else if (x.status !== 'pending') {
        setPlace(s, x, x.coords, x.check ? 'guess' : x.source, x.guess ? countryOf(x.guess.cc) : x.country);
      }
    }
    return { towns, regions, sources: sourcesOf(s.tree), tab: null, idx: 0, sel: undefined, own: null, view: null };
  }

  // The place strings of a town that would not find it by name become its aliases (and no longer
  // aliases of another town).
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  function addAliases(s, x, carry = []) {
    const key = E().places.key;
    const entry = s.places[x.town];
    const aliases = new Set([...(entry.aliases || []), ...carry]);
    for (const p of x.strings) {
      const town = E().places.toTown(p);
      if (key(p) !== key(x.town) && key(town || '') !== key(x.town)) aliases.add(p);
    }
    aliases.delete(x.town);
    entry.aliases = [...aliases];
    for (const [k, e] of Object.entries(s.places)) {
      if (k !== x.town && e && (e.aliases || []).some((a) => x.strings.includes(a))) e.aliases = e.aliases.filter((a) => !x.strings.includes(a));
    }
  }

  // The coordinates of a town. `name`: a new places.json key (a search under another name); when
  // that key is another town more than SAME_KM away, the old key stays (nothing is overwritten).
  // source 'guess': picked by the app, to be checked (kept so across sessions).
  const SAME_KM = 5;
  function setPlace(s, x, coords, source, country, name) {
    let carry = [];
    if (name && name !== x.town) {
      const other = own(s.places, name) ? s.places[name] : null;
      if (!other || !other.coords || Z().distanceKm(other.coords, coords) <= SAME_KM) {
        const mine = own(s.places, x.town) ? s.places[x.town] : null;
        if (mine) { carry = mine.aliases || []; delete s.places[x.town]; }
        x.town = name;
        x.existing = false;
      }
    }
    const old = own(s.places, x.town) ? s.places[x.town] : {};
    s.places[x.town] = { ...old, coords, country: country || old.country || {}, aliases: old.aliases || [], source };
    addAliases(s, x, carry);
    x.coords = coords;
    x.source = source;
  }

  const countryOf = (cc) => (g.FC_GAZ && g.FC_GAZ.countryNames && g.FC_GAZ.countryNames[cc]) || {};

  // Nominatim: one request at a time, at most one a second (over every lookup of the session)
  let queue = Promise.resolve();
  function nominatim(query) {
    const run = queue.then(async () => {
      const wait = lastRequestAt + ONLINE_GAP_MS - Date.now();
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      lastRequestAt = Date.now();
      const r = await fetch(Z().nominatimUrl(query), { headers: { 'Accept-Language': FCApp.lang }, referrerPolicy: 'no-referrer', credentials: 'omit' });
      return Z().parseNominatim(await r.json()).map((c) => ({ ...c, origin: 'online' }));
    });
    queue = run.catch(() => {});
    return run;
  }

  const online = (ps) => !ps.offline && g.navigator.onLine !== false;
  const useLeaflet = (ps) => online(ps) && !!g.L;

  function candidateLabel(c) {
    return [c.name, c.admin1 && c.admin1 !== c.name ? c.admin1 : null, c.cc].filter(Boolean).join(', ');
  }

  // where a place comes from: "Josef Bauer – birth 1902", and how many more
  function origin(s, ps, x) {
    const list = x.strings.flatMap((p) => ps.sources.get(p) || []);
    if (!list.length) return null;
    const first = list[0];
    const i = first.id && E().project.personInfo(s.tree, first.id, {});
    const ev = t(`place_ev_${first.type}`) === `place_ev_${first.type}` ? t('place_ev_other') : t(`place_ev_${first.type}`);
    const text = `${i ? i.label : '–'}: ${ev}${first.year !== null ? ` ${first.year}` : ''}`;
    return h('div', { class: 'place-who' }, list.length > 1 ? t('places_origin_more', { first: text, n: list.length - 1 }) : text);
  }

  // The tabs: open (not on the map), to check (picked by the app), done, not places.
  const TABS = ['open', 'check', 'done', 'ignored'];
  function listOf(s, ps, tab) {
    if (tab === 'open') return ps.towns.filter((x) => x.status === 'pending');
    if (tab === 'check') return ps.towns.filter((x) => x.status !== 'pending' && x.check);
    if (tab === 'done') return ps.towns.filter((x) => x.status !== 'pending' && !x.check && x.coords).sort((a, b) => a.town.localeCompare(b.town, FCApp.lang));
    return (s.cfg.ignore_places || []).filter((p) => ps.sources.has(p));
  }
  function current(s, ps) {
    if (ps.tab === 'ignored') return null;
    const list = listOf(s, ps, ps.tab);
    if (!list.length) return null;
    ps.idx = Math.min(Math.max(0, ps.idx), list.length - 1);
    return list[ps.idx];
  }
  const family = (ps, x) => ps.towns.filter((y) => y !== x && y.coords && !y.check && y.status !== 'pending');

  // What can be picked for a place: what is saved (or the app's pick), the search results or the
  // candidates nearest to the family first, and a point from the map. Each with the nearest place
  // of the family.
  const key = (c) => `${c.lat},${c.lon}`;
  function shown(ps, x) {
    const out = [], seen = new Set();
    const others = family(ps, x);
    const add = (c) => {
      if (seen.has(key(c))) return;
      seen.add(key(c));
      out.push({ ...c, near: Z().closest([c.lat, c.lon], others) });
    };
    if (x.coords && x.status !== 'pending') {
      const saved = { name: x.town, cc: '', admin1: '', lat: x.coords[0], lon: x.coords[1], origin: 'saved' };
      add(x.check && x.guess ? { ...x.guess, lat: x.coords[0], lon: x.coords[1], origin: x.guess.origin || 'gazetteer' } : saved);
    }
    const rest = x.search && x.search.results.length ? x.search.results
      : [...(x.online || []), ...(x.candidates || []).map((c) => ({ ...c, origin: c.origin || 'gazetteer' }))];
    rest.map((c) => { const n = Z().closest([c.lat, c.lon], others); return [c, n ? n.km : 1e9]; })
      .sort((a, b) => a[1] - b[1]).slice(0, Z().MAX_CANDIDATES).forEach(([c]) => add(c));
    if (ps.own) add(ps.own);
    return out;
  }
  const isOwn = (c) => c.origin === 'map' || c.origin === 'point';
  const pinLabel = (c, i) => (isOwn(c) ? '★' : String(i + 1));
  const nameOf = (c) => (c.origin === 'point' ? t('places_point') : candidateLabel(c));
  const distance = (c) => (!c.near || c.near.km > NEAR_LABEL_KM ? '' : c.near.km < 1 ? t('places_at_family')
    : t('places_near', { km: Math.round(c.near.km), town: c.near.town }));
  const where = (c) => { const d = distance(c); return d ? `${nameOf(c)} (${d})` : nameOf(c); };

  function defaultPick(ps, list) {
    if (ps.tab !== 'open') return list[0] || null;
    return list.length === 1 ? list[0] : null;
  }

  // Undo: everything a save or "not a place" changes.
  function snapshot(s, ps) {
    return { places: JSON.stringify(s.places), ignore: s.cfg.ignore_places ? [...s.cfg.ignore_places] : null,
      towns: ps.towns.slice(), fields: ps.towns.map((x) => ({ ...x })), tab: ps.tab, idx: ps.idx };
  }
  function restore(s, ps, b) {
    for (const k of Object.keys(s.places)) delete s.places[k];
    Object.assign(s.places, JSON.parse(b.places));
    if (b.ignore) s.cfg.ignore_places = b.ignore; else delete s.cfg.ignore_places;
    ps.towns = b.towns;
    b.towns.forEach((x, i) => { for (const k of Object.keys(x)) delete x[k]; Object.assign(x, b.fields[i]); });
    ps.tab = b.tab;
    ps.idx = b.idx;
  }

  function toast(ps, text, undo) {
    const el = ps.ui.toast;
    el.replaceChildren(text, undo ? h('button', { type: 'button', class: 'link', id: 'places-undo', onclick: () => { el.hidden = true; undo(); } }, t('places_undo')) : '');
    el.hidden = false;
    clearTimeout(ps.toastTimer);
    ps.toastTimer = setTimeout(() => { el.hidden = true; }, TOAST_MS);
  }

  function go(ps, tab, idx) {
    Object.assign(ps, { tab, idx, sel: undefined, own: null });
    refresh(ps, { fit: true });
  }
  function choose(ps, c, focus) {
    ps.sel = c;
    refresh(ps, { focus: focus ? c : null });
  }
  // a click into the map: the nearest town of the gazetteer within reach, else the point itself
  function pickAt(ps, lat, lon, km) {
    if (!current(ps.ui.w.state, ps)) return;
    const v = Z().villageAt(g.FC_GAZ, lat, lon, km);
    ps.own = v ? { ...v, origin: 'map' } : { name: '', cc: '', admin1: '', lat: Math.round(lat * 1e4) / 1e4, lon: Math.round(lon * 1e4) / 1e4, origin: 'point' };
    choose(ps, ps.own, false);
  }

  function save(ps) {
    const w = ps.ui.w, s = w.state, x = current(s, ps), c = ps.sel;
    if (!x || !c) return;
    const undo = snapshot(s, ps);
    const source = c.origin === 'online' ? 'online' : c.origin === 'point' ? 'manual'
      : c.origin === 'saved' ? (x.source && x.source !== 'guess' ? x.source : 'manual') : 'gazetteer';
    setPlace(s, x, [c.lat, c.lon], source, c.origin === 'saved' ? null : countryOf(c.cc), c.searchName);
    Object.assign(x, { status: 'found', check: false, search: null, note: '', guess: c.origin === 'saved' ? x.guess : c });
    w.changed();
    const town = x.town;
    go(ps, ps.tab, ps.idx);
    toast(ps, t('places_saved_toast', { town, where: where(c) }), () => { restore(s, ps, undo); w.changed(); go(ps, ps.tab, ps.idx); });
  }
  function ignore(ps) {
    const w = ps.ui.w, s = w.state, x = current(s, ps);
    if (!x) return;
    const undo = snapshot(s, ps);
    s.cfg.ignore_places = [...new Set([...(s.cfg.ignore_places || []), ...x.strings])];
    if (!x.existing) delete s.places[x.town];
    ps.towns = ps.towns.filter((y) => y !== x);
    w.changed();
    go(ps, ps.tab, ps.idx);
    toast(ps, t('places_ignored_toast', { text: x.strings[0] }), () => { restore(s, ps, undo); w.changed(); go(ps, ps.tab, ps.idx); });
  }
  function unignore(ps, p) {
    const w = ps.ui.w, s = w.state;
    s.cfg.ignore_places = s.cfg.ignore_places.filter((y) => y !== p);
    if (!s.cfg.ignore_places.length) delete s.cfg.ignore_places;
    if (ps.view) ps.view.map.remove();
    s.placeState = null;
    s.placeTab = 'ignored';
    w.changed();
    w.rerender();
  }

  // One field: the gazetteer first, online when it knows nothing.
  async function search(ps, x, text) {
    text = text.trim();
    if (!text) return;
    const name = Z().townName(text, g.FC_GAZ);
    const local = Z().lookup(text, g.FC_GAZ, Infinity).candidates.map((c) => ({ ...c, origin: 'gazetteer', searchName: name }));
    Object.assign(ps, { sel: undefined, own: null });
    if (local.length || !online(ps)) {
      x.search = { text, results: local };
      x.note = local.length ? '' : t('places_nothing', { text });
      refresh(ps, { fit: true });
      return;
    }
    x.search = { text, results: [] };
    x.note = t('places_searching_online');
    refresh(ps);
    try {
      const found = (await nominatim(text)).map((c) => ({ ...c, searchName: name }));
      x.search = { text, results: found };
      x.note = found.length ? '' : t('places_nothing', { text });
    } catch (e) {
      x.note = t('places_online_failed', { error: e.message });
    }
    if (FCApp.steps.current === 4 && current(ps.ui.w.state, ps) === x) { ps.sel = undefined; refresh(ps, { fit: true }); }
  }
  // An open place the gazetteer does not know is looked up online as soon as it is shown.
  async function lookupOne(ps, x) {
    x.triedOnline = true;
    x.looking = true;
    try {
      x.online = await nominatim(Z().onlineQuery(x.strings[0]));
    } catch (e) {
      x.note = t('places_online_failed', { error: e.message });
    }
    x.looking = false;
    if (FCApp.steps.current === 4 && current(ps.ui.w.state, ps) === x) { ps.sel = undefined; refresh(ps, { fit: true }); }
  }

  function tabs(s, ps) {
    return h('div', { class: 'place-tabs', role: 'tablist' }, TABS.map((k) => h('button', {
      type: 'button', role: 'tab', class: ['place-tab', ps.tab === k && 'on'], 'aria-selected': String(ps.tab === k), 'data-tab': k,
      onclick: () => go(ps, k, 0),
    }, `${t(`places_tab_${k}`)} ${listOf(s, ps, k).length}`)));
  }

  function card(s, ps, x, list) {
    const n = listOf(s, ps, ps.tab).length;
    const sel = ps.sel;
    const input = h('input', { type: 'search', id: 'place-search', class: 'place-search', placeholder: t('places_other_name'), 'aria-label': `${t('places_other_name')}: ${x.town}`, value: (x.search && x.search.text) || '' });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); search(ps, x, input.value); } });
    const intro = ps.tab === 'check' && list[0] ? t('places_tip', { where: where(list[0]) })
      : ps.tab === 'done' ? t('places_saved_hint')
        : list.length > 1 ? t('places_which', { town: x.town })
          : list.length ? t('places_one') : x.looking ? null : t('places_no_cands', { town: x.town });
    const tag = (c, i) => {
      const k = c.origin === 'saved' ? 'saved' : c.origin === 'online' ? 'online' : isOwn(c) ? 'map' : i === 0 && list.length > 1 && ps.tab === 'open' ? 'nearest' : null;
      return k ? h('span', { class: 'place-tag' }, t(`places_tag_${k}`)) : null;
    };
    return h('div', { class: 'place-card', 'data-town': x.town },
      h('div', { class: 'place-count' }, h('span', {}, t('places_position', { i: ps.idx + 1, n })),
        h('span', {}, h('button', { type: 'button', class: 'link', id: 'place-prev', disabled: ps.idx === 0, onclick: () => go(ps, ps.tab, ps.idx - 1) }, t('places_prev')), ' · ',
          h('button', { type: 'button', class: 'link', id: 'place-next', disabled: ps.idx >= n - 1, onclick: () => go(ps, ps.tab, ps.idx + 1) }, t('places_next')))),
      h('h2', { class: 'place-name' }, x.town),
      x.strings[0] !== x.town ? h('div', { class: 'note' }, t('places_in_tree', { text: x.strings[0] })) : null,
      origin(s, ps, x),
      intro ? h('p', { class: ps.tab === 'check' ? 'place-tip' : 'note' }, intro) : null,
      list.length ? h('ol', { class: 'place-cands' }, list.map((c, i) => h('li', {}, h('button', {
        type: 'button', class: ['place-cand', sel && key(sel) === key(c) && 'sel'], 'aria-pressed': String(!!(sel && key(sel) === key(c))),
        onclick: () => choose(ps, c, true),
      }, h('span', { class: 'pin' }, pinLabel(c, i)), h('span', { class: 'place-cand-text' }, nameOf(c), h('br'), h('span', { class: 'note' }, distance(c))), tag(c, i))))) : null,
      h('div', { class: 'place-search-row' }, input, h('button', { type: 'button', class: 'button', id: 'place-search-go', onclick: () => search(ps, x, input.value) }, t('places_search'))),
      h('p', { class: 'note', id: 'place-note', role: 'status' }, x.looking ? t('places_looking_online') : x.note || t(online(ps) ? 'places_search_hint' : 'places_search_hint_offline')));
  }

  function bar(ps) {
    const sel = ps.sel;
    return h('div', { class: 'place-bar' },
      h('p', { class: 'place-chosen', id: 'place-chosen' }, sel ? [t('places_chosen'), ' ', h('b', {}, where(sel))] : h('span', { class: 'note' }, t('places_choose_hint'))),
      h('div', { class: 'place-bar-row' },
        h('button', { type: 'button', class: 'primary-button place-save', id: 'place-save', disabled: !sel, onclick: () => save(ps) },
          t(ps.tab === 'done' ? 'places_save_fix' : 'places_save'), ' ', h('small', {}, t('places_enter'))),
        h('button', { type: 'button', class: 'button', id: 'place-skip', onclick: () => go(ps, ps.tab, ps.idx + 1 >= listOf(ps.ui.w.state, ps, ps.tab).length ? 0 : ps.idx + 1) }, t('places_skip')),
        h('button', { type: 'button', class: 'button', id: 'place-ignore', onclick: () => ignore(ps) }, t('places_not_place'))));
  }

  function emptyTab(s, ps) {
    if (ps.tab === 'ignored') {
      const list = listOf(s, ps, 'ignored');
      return h('div', { class: 'place-card', id: 'places-ignored' }, h('h2', {}, t('places_tab_ignored')), h('p', { class: 'note' }, t('places_ignored_note')),
        list.length ? h('ul', { class: 'place-list' }, list.map((p) => h('li', {}, h('span', {}, p), ' ',
          h('button', { type: 'button', class: 'link', onclick: () => unignore(ps, p) }, t('places_undo'))))) : h('p', { class: 'note' }, t('places_ignored_none')),
        ps.regions.length ? h('p', { class: 'note', id: 'regions' }, t('places_regions', { list: ps.regions.join(', ') })) : null);
    }
    const title = ps.tab === 'open' ? 'places_all_done' : ps.tab === 'check' ? 'places_nothing_to_check' : 'places_ignored_none';
    return h('div', { class: 'place-card place-empty' }, h('h2', {}, t(title)), h('p', { class: 'note' }, t('places_empty_note')));
  }

  // The map: OpenStreetMap through Leaflet (kept over re-renders), else the plain offline map.
  function leafletView(ps, box) {
    const L = g.L;
    const el = h('div', { class: 'places-map', id: 'places-map' });
    box.appendChild(el);
    const map = L.map(el, { zoomSnap: 0.5 });
    map.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');
    let loaded = 0, failed = 0;
    const layers = {};
    MAPS.forEach((m, i) => {
      const layer = L.tileLayer(m.url, { maxZoom: m.maxZoom, subdomains: m.subdomains || 'abc', attribution: m.attribution });
      layer.on('tileload', () => { loaded++; });
      layer.on('tileerror', () => {
        if (++failed < TILE_FAILURES || loaded || ps.offline) return;
        ps.offline = true;   // no internet after all: the plain map
        setTimeout(() => { if (ps.view) { ps.view.map.remove(); ps.view = null; } if (FCApp.steps.current === 4) ps.ui.w.rerender(); }, 0);
      });
      if (!i) layer.addTo(map);
      layers[t(m.label)] = layer;
    });
    L.control.layers(layers, null, { position: 'topright' }).addTo(map);
    map.setView([50, 10], 4);
    map.on('click', (e) => {
      // what is "near the click" grows with the zoom: CLICK_PX pixels
      const mpp = 40075016.686 * Math.cos(e.latlng.lat * Math.PI / 180) / 2 ** (map.getZoom() + 8);
      pickAt(ps, e.latlng.lat, e.latlng.lng, Math.min(Math.max(CLICK_PX * mpp / 1000, CLICK_MIN_KM), 20));
    });
    return { el, map, family: L.layerGroup().addTo(map), marks: L.layerGroup().addTo(map) };
  }

  function drawMap(ps, x, list, opts) {
    const s = ps.ui.w.state;
    const fam = family(ps, x);
    if (!ps.view) {
      const known = [...fam.map((y) => [y.town, y.coords]), ...list.map((c, i) => [`${pinLabel(c, i)} ${isOwn(c) && c.origin === 'point' ? t('places_point') : c.name}`, [c.lat, c.lon]])];
      const box = fam.length ? E().basemap.bboxFromPlaces(s.places, 3) : EUROPE;
      const reach = (box[1] - box[0]) * 111 * Math.cos(((box[2] + box[3]) / 2) * Math.PI / 180) / 900 * CLICK_PX + CLICK_MIN_KM;
      ps.ui.mapBox.replaceChildren(FCApp.mapclick(box, known, ([lat, lon]) => pickAt(ps, lat, lon, reach)));
      return;
    }
    const L = g.L, v = ps.view;
    v.family.clearLayers();
    v.marks.clearLayers();
    const labels = fam.length <= FAMILY_LABELS;
    for (const y of fam) {
      L.circleMarker(y.coords, { radius: 6, weight: 2, fillOpacity: 1, className: 'fam-dot' })
        .bindTooltip(document.createTextNode(y.town), { permanent: labels, direction: 'right', className: 'fam-tip', offset: [6, 0] }).addTo(v.family);
    }
    list.forEach((c, i) => {
      const sel = ps.sel && key(ps.sel) === key(c);
      const m = L.marker([c.lat, c.lon], { icon: L.divIcon({ className: '', html: h('div', { class: ['lpin', sel && 'sel'] }, pinLabel(c, i)), iconSize: [26, 26], iconAnchor: [13, 13] }), zIndexOffset: sel ? 1000 : 0, keyboard: false });
      m.on('click', () => choose(ps, c, false));
      m.bindTooltip(document.createTextNode(nameOf(c)));
      m.addTo(v.marks);
    });
    if (opts.focus) v.map.setView([opts.focus.lat, opts.focus.lon], Math.max(v.map.getZoom(), FOCUS_ZOOM));
    else if (opts.fit) {
      const pts = [];
      for (const c of list.slice(0, 5)) {
        pts.push([c.lat, c.lon]);
        const n = c.near && c.near.km <= NEAR_LABEL_KM && fam.find((y) => y.town === c.near.town);
        if (n) pts.push(n.coords);
      }
      if (ps.tab === 'done' && list[0]) v.map.setView([list[0].lat, list[0].lon], FOCUS_ZOOM);
      else if (pts.length) v.map.fitBounds(pts, { padding: [40, 40], maxZoom: FOCUS_ZOOM });
      else if (fam.length) v.map.fitBounds(fam.map((y) => y.coords), { padding: [40, 40], maxZoom: 11 });
    }
  }

  function refresh(ps, opts = {}) {
    const { w, aside, foot } = ps.ui;
    const s = w.state;
    const x = current(s, ps);
    if (x && ps.tab === 'open' && !(x.candidates || []).length && !x.online && !x.search && !x.triedOnline && online(ps)) lookupOne(ps, x);
    const list = x ? shown(ps, x) : [];
    if (x && ps.sel === undefined) ps.sel = defaultPick(ps, list);
    if (ps.sel) ps.sel = list.find((c) => key(c) === key(ps.sel)) || ps.sel;   // with its distance to the family
    aside.replaceChildren(tabs(s, ps), ...(x ? [card(s, ps, x, list), bar(ps)] : [emptyTab(s, ps)]));
    const open = listOf(s, ps, 'open').length;
    foot.textContent = open ? t('places_foot_open', { n: open }) : t('places_foot_done');
    drawMap(ps, x, list, opts);
  }

  let active = null;   // the places on screen, for the keys
  function onKey(e) {
    const ps = active;
    if (!ps || FCApp.steps.current !== 4 || e.altKey || e.ctrlKey || e.metaKey) return;
    if (['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'A'].includes(e.target && e.target.tagName)) return;
    const x = current(ps.ui.w.state, ps);
    if (!x) return;
    if (e.key === 'Enter') { e.preventDefault(); save(ps); return; }
    if (/^[1-9]$/.test(e.key)) {
      const c = shown(ps, x)[Number(e.key) - 1];
      if (c) { e.preventDefault(); choose(ps, c, true); }
    }
  }
  g.document.addEventListener('keydown', onKey);

  FCApp.steps[4] = {
    wide: true,
    skip: true,
    render(el, w) {
      const s = w.state;
      const entering = FCApp.steps.current !== 4;
      FCApp.steps.current = 4;
      el.append(h('h1', {}, t('places_title')));
      const wantLeaflet = g.navigator.onLine !== false && !g.L && !leafletFailed;
      if (!g.FC_GAZ || !g.FC_WORLD || wantLeaflet) {
        el.appendChild(h('p', { class: 'progress', role: 'status' }, t('places_loading')));
        const leaflet = wantLeaflet ? FCApp.dom.loadScript('app/vendor/leaflet/leaflet.js').catch(() => { leafletFailed = true; }) : null;
        Promise.all([FCApp.dom.loadScript('app/data/gazetteer.js'), FCApp.dom.loadScript('app/data/world.js'), leaflet])
          .then(() => FCApp.steps.current === 4 && w.rerender(), (e) => FCApp.error(el, e.message));
        return;
      }
      if (!s.placeState || s.placeState.tree !== s.tree) { s.placeState = prepare(s); s.placeState.tree = s.tree; }
      const ps = s.placeState;
      if (entering || !ps.tab) {
        ps.tab = s.placeTab || ['open', 'check', 'done'].find((k) => listOf(s, ps, k).length) || 'open';
        Object.assign(ps, { idx: 0, sel: undefined, own: null });
        s.placeTab = null;
      }
      if (!ps.towns.length && !ps.regions.length) { el.appendChild(h('p', { class: 'lead' }, t('places_none'))); return; }
      el.appendChild(h('p', { class: 'note', id: 'places-online-note' }, t('places_need_online')));
      if (!useLeaflet(ps)) el.appendChild(h('p', { class: 'banner warn', id: 'places-offline' }, t('places_offline')));
      const mapBox = h('div', { class: 'places-map-box' });
      const aside = h('aside', { class: 'places-side', id: 'places-panel' });
      const foot = h('p', { class: 'note', id: 'places-foot' });
      const toastEl = h('div', { class: 'places-toast', id: 'places-toast', role: 'status', hidden: true });
      el.append(h('div', { class: 'places-layout' }, mapBox, aside), foot, toastEl);
      ps.ui = { w, aside, foot, mapBox, toast: toastEl };
      active = ps;
      if (useLeaflet(ps)) {
        if (ps.view) { mapBox.appendChild(ps.view.el); ps.view.map.invalidateSize(); } else ps.view = leafletView(ps, mapBox);
        mapBox.appendChild(h('p', { class: 'places-legend' }, t('places_legend')));
      } else if (ps.view) { ps.view.map.remove(); ps.view = null; }
      refresh(ps, { fit: true });
    },
    leave(w) {
      const s = w.state;
      FCApp.steps.current = null;
      active = null;
      if (!g.FC_WORLD) return;
      const any = Object.values(s.places).some((e) => e && e.coords);
      if (any) {
        s.basemap = E().basemap.build(g.FC_WORLD, s.places, 2);
        s.cfg.basemap = s.cfg.basemap || 'basemap.geojson';
      } else {
        s.basemap = null;
        if (!(s.cfg.basemap && s.project.files.has(s.cfg.basemap))) delete s.cfg.basemap;   // keep a basemap of one's own
      }
    },
  };

  // For the home screen: how many towns of the family tree are neither on the map nor set aside.
  FCApp.placesMissing = (tree, places, ignore) => {
    const known = new (E().places.Places)(places || {}, ignore || []);
    const out = new Set();
    for (const p of placeStrings(tree)) {
      if (known.town(p) || known.isIgnored(p) || Z().isRegion(p, g.FC_GAZ || null)) continue;
      out.add(E().places.toTown(p) || p);
    }
    return out.size;
  };
})(window);
