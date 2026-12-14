// "View the website": the files of a build, shown in a new tab straight from memory. A page
// opened from disk (file://) can neither open a file of the family folder nor use a service
// worker, so the tab is this app again, opened as "Family Chronicle.html#preview": it gets the
// files by postMessage from the app that opened it (again after a reload), puts every page of the
// website into a fresh iframe (no timers or globals of the previous page) with its files as blob:
// URLs, and a small script at the top of each page (SHIM) gives it its data and sends link clicks
// back to the tab. The tab is a real page, so Back and reload work (Chrome treats a tab written
// from outside as an empty one and keeps no history for it).
// The pages share the origin and the CSP of the app ('self' blob:); the CSP meta of the website
// itself is left out.
(function (g) {
  'use strict';

  const FCApp = g.FCApp;
  const dec = new TextDecoder();
  const TYPES = {
    css: 'text/css', js: 'text/javascript', json: 'application/json', geojson: 'application/json', html: 'text/html',
    svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif',
    pdf: 'application/pdf', ttf: 'font/ttf', otf: 'font/otf', woff: 'font/woff', woff2: 'font/woff2', xml: 'application/xml', txt: 'text/plain',
  };
  const typeOf = (path) => TYPES[(/\.([a-z0-9]+)$/i.exec(path) || [])[1]?.toLowerCase()] || 'application/octet-stream';
  // a URL inside the website (not "https:", "data:", "//host" or "#part")
  const RELATIVE = /^(?![a-z][a-z0-9+.-]*:|\/\/|#)/i;

  // "family/person/I5.html" + "../tree.html?x#y" -> {path: "family/tree.html", search: "?x", hash: "#y"}
  function resolve(from, rel) {
    const u = new URL(rel, `https://site.invalid/${from}`);
    let path = decodeURIComponent(u.pathname.slice(1));
    if (path === '' || path.endsWith('/')) path += 'index.html';
    return { path, search: u.search, hash: u.hash, inside: u.host === 'site.invalid' };
  }

  // Runs first in every page of the website, before its own scripts.
  const SHIM = `(function () {
  'use strict';
  var H = parent.FCPreviewHost;
  if (!H) return;
  var page = H.current;
  // the address the scripts read their parameters from (?from=, #colors=)
  try { var u = new URL(location.href); u.search = page.search; u.hash = page.hash; history.replaceState(null, '', u.href); } catch (e) { /* stays without */ }
  // data files: what the website would load from disk or the network
  self.FC_DATA = H.data();
  var fetch0 = self.fetch;
  self.fetch = function (url, opts) {
    var r = H.resolve(page.path, String(url));
    if (r.inside && H.has(r.path)) return Promise.resolve(new Response(H.bytes(r.path), { headers: { 'content-type': H.type(r.path) } }));
    return fetch0.call(self, url, opts);
  };
  // the view chooser reloads the page with another person in the middle
  self.FCPreviewReload = function (search, hash) { H.later(page.path, search || '', hash || '', false); };
  // pictures and links the scripts add later
  var fix = function (el) {
    var attr = el.tagName === 'LINK' ? 'href' : 'src';
    var v = el.getAttribute && el.getAttribute(attr);
    if (!v || !H.relative(v)) return;
    var r = H.resolve(page.path, v);
    var url = r.inside && H.asset(r.path);
    if (url) el.setAttribute(attr, url);
  };
  var SEL = 'img[src], source[src], script[src], link[href], video[src], audio[src]';
  new MutationObserver(function (list) {
    list.forEach(function (m) {
      if (m.type === 'attributes') { if (m.target.matches && m.target.matches(SEL)) fix(m.target); return; }
      m.addedNodes.forEach(function (n) {
        if (n.nodeType !== 1) return;
        if (n.matches(SEL)) fix(n);
        n.querySelectorAll(SEL).forEach(fix);
      });
    });
  }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['src', 'href'] });
  // links: pages of the website open in the tab, its files (scans) in a new one
  document.addEventListener('click', function (e) {
    if (e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    var a = e.target.closest && e.target.closest('a[href]');
    if (!a) return;
    var v = a.getAttribute('href');
    if (!H.relative(v)) return;
    var r = H.resolve(page.path, v);
    if (!r.inside) return;
    e.preventDefault();
    H.follow(r);
  });
})();`;

  const TAB = '#preview';
  let host = null;   // in the tab: the website shown

  // In the app: opens the tab at once (a pop-up is allowed only right after a click) and returns
  // {show(files, start), fail(message)}, or null when the browser blocked the tab.
  function open() {
    const w = g.open(location.href.split('#')[0] + TAB, '_blank');
    if (!w) return null;
    let payload = null, ready = false;
    const send = () => { if (ready && payload && !w.closed) w.postMessage(payload, '*'); };
    g.addEventListener('message', (e) => {
      if (e.source !== w || !e.data || e.data.type !== 'fc-preview-ready') return;
      ready = true;
      send();
    });
    return {
      show(files, start) { payload = { type: 'fc-preview', files, start }; send(); },
      fail(text) { payload = { type: 'fc-preview', error: text }; send(); },
    };
  }

  // In the tab: asks the app for the website and shows it.
  function runTab() {
    document.documentElement.classList.add('preview-tab');
    const message = (text) => {
      document.title = text;
      const p = document.createElement('p');
      p.id = 'preview-message';
      p.textContent = text;
      document.body.replaceChildren(p);
    };
    message(FCApp.t('preview_preparing'));
    if (!g.opener) { message(FCApp.t('preview_orphan')); return; }
    g.addEventListener('message', (e) => {
      if (e.source !== g.opener || !e.data || e.data.type !== 'fc-preview') return;
      if (e.data.error) { message(e.data.error); return; }
      if (host) for (const url of host.urls.values()) URL.revokeObjectURL(url);
      host = makeHost(g, e.data.files);
      // after a reload: the page that was open
      const s = history.state;
      if (s && s.path && e.data.files.has(s.path)) host.go(s.path, s.search, s.hash, false);
      else host.go(e.data.start, '', '', false);
    });
    g.addEventListener('popstate', (e) => { if (host && e.state && e.state.path) host.go(e.state.path, e.state.search, e.state.hash, false); });
    g.opener.postMessage({ type: 'fc-preview-ready' }, '*');
  }

  function makeHost(w, files) {
    const urls = new Map();   // path -> blob URL
    let data = null;
    const siteRoot = (path) => path.split('/')[0];
    const h = {
      urls,
      current: null,
      resolve,
      relative: (v) => RELATIVE.test(v),
      has: (path) => files.has(path),
      bytes: (path) => files.get(path),
      type: typeOf,
      // the data files of the website, as the website stores them when opened from disk:
      // {"data/people.123.json": {...}} (paths from the root of the website)
      data() {
        if (!data) {
          data = {};
          const root = siteRoot(h.current.path);
          for (const [path, bytes] of files) {
            if (!path.startsWith(`${root}/data/`) || !path.endsWith('.json')) continue;
            try { data[path.slice(root.length + 1)] = JSON.parse(dec.decode(bytes)); } catch (e) { /* the page reports it */ }
          }
        }
        return data;
      },
      // a file of the website as a blob: URL; a stylesheet with its url() pointing to blobs too
      asset(path) {
        if (urls.has(path)) return urls.get(path);
        if (!files.has(path) || path.endsWith('.html')) return null;
        let body = files.get(path);
        if (path.endsWith('.css')) {
          body = dec.decode(body).replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (all, q, v) => {
            if (!RELATIVE.test(v)) return all;
            const u = h.asset(resolve(path, v).path);
            return u ? `url("${u}")` : all;
          });
        }
        const url = URL.createObjectURL(new Blob([body], { type: typeOf(path) }));
        urls.set(path, url);
        return url;
      },
      // a page of the website, its files pointing to blobs and SHIM first in <head>
      html(path) {
        const doc = new DOMParser().parseFromString(dec.decode(files.get(path)), 'text/html');
        doc.querySelectorAll('meta[http-equiv]').forEach((m) => { if (/content-security-policy/i.test(m.getAttribute('http-equiv'))) m.remove(); });
        doc.querySelectorAll('img[src], source[src], script[src], link[href], video[src], audio[src]').forEach((el) => {
          const attr = el.tagName === 'LINK' ? 'href' : 'src';
          const v = el.getAttribute(attr);
          if (!RELATIVE.test(v)) return;
          const u = h.asset(resolve(path, v).path);
          if (u) el.setAttribute(attr, u);
        });
        const shim = doc.createElement('script');
        shim.src = h.shim;
        doc.head.prepend(shim);
        return `<!doctype html>\n${doc.documentElement.outerHTML}`;
      },
      shim: URL.createObjectURL(new Blob([SHIM], { type: 'text/javascript' })),
      // shows a page in a fresh iframe; `push` adds it to the history of the tab (Back)
      go(path, search, hash, push) {
        if (!files.has(path)) return;
        h.current = { path, search, hash };
        const frame = w.document.createElement('iframe');
        frame.id = 'preview';
        w.document.body.replaceChildren(frame);
        const d = frame.contentDocument;
        d.open();
        d.write(h.html(path));
        d.close();
        // the parser waits for SHIM, so <title> is there only later
        d.addEventListener('DOMContentLoaded', () => { w.document.title = d.title || path; });
        const state = { path, search, hash };
        try {
          if (push) w.history.pushState(state, '', `${TAB}/${encodeURI(path)}`);
          else w.history.replaceState(state, '', `${TAB}/${encodeURI(path)}`);
        } catch (e) { /* Back then leaves the preview */ }
      },
      // called from a page: the page is replaced only after its click handler has finished,
      // a frame removed while its own script runs stops that script in Chrome
      later(path, search, hash, push) { g.setTimeout(() => h.go(path, search, hash, push), 0); },
      follow(r) {
        if (r.path.endsWith('.html')) { if (files.has(r.path)) h.later(r.path, r.search, r.hash, true); return; }
        const url = h.asset(r.path);
        if (url) w.open(url, '_blank');
      },
    };
    urls.set('\0shim', h.shim);
    w.FCPreviewHost = h;
    return h;
  }

  // The first page: the website in the language of the app when it has it.
  function startPage(files, siteDir) {
    const own = `${siteDir}/${FCApp.lang}/index.html`;
    return files.has(own) ? own : `${siteDir}/index.html`;
  }

  FCApp.preview = {
    open,
    startPage,
    resolve,
    runTab,
    // a build result at hand: opens the tab and shows it
    show(files, siteDir) {
      const tab = open();
      if (!tab) return false;
      tab.show(files, startPage(files, siteDir));
      return true;
    },
  };
})(window);
