// A progress bar for the build (and the saving after it). The build runs on the page's only thread:
// between its reports the page gets a moment to repaint, at most every ~100 ms, so the build is not slowed.
(function (g) {
  'use strict';

  const FCApp = g.FCApp;
  const { h } = FCApp.dom;
  const t = FCApp.t;

  // a frame to paint; in a background tab there are no frames, then a short timeout
  const paint = () => new Promise((resolve) => {
    const timer = g.setTimeout(resolve, 50);
    g.requestAnimationFrame(() => { g.clearTimeout(timer); g.setTimeout(resolve); });
  });

  function bar() {
    // not a live region: a screen reader would read out every number; the bar itself is labelled
    return h('div', { class: 'build-progress' },
      h('progress', { id: 'build-progress', max: '1', value: '0', 'aria-labelledby': 'build-progress-label' }),
      h('span', { id: 'build-progress-label' }, t('progress_read')));
  }

  // a callback for build({progress}) or for the saving: {stage, done, total, fraction};
  // the bar covers [from, from + share] of its length
  function tracker(from = 0, share = 1) {
    let last = 0;
    return async ({ stage, done, total, fraction }) => {
      const el = g.document.getElementById('build-progress');
      if (el) el.value = String(from + share * fraction);
      const label = g.document.getElementById('build-progress-label');
      if (label) label.textContent = t(`progress_${stage}`, { done, total });
      const now = g.performance.now();
      if (now - last < 100) return;
      await paint();
      last = g.performance.now();
    };
  }

  FCApp.progress = { bar, tracker };
})(window);
