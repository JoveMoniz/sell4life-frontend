// ======================================================
// RESET FILTERS — one shared button for every list page.
//
// Mark the filter area(s) of a page with data-filter-reset. A
// "Reset filters" button appears (in the element marked
// data-filter-reset-here, else in the first marked area) as soon as
// any search box, dropdown, tick box or filter button in those areas
// differs from how the page first looked, or the address carries a
// filter (?q=, ?category=…). Clicking it reopens the page clean, so
// every filter, including ones the page keeps out of sight, goes back
// to its default. ?id= and ?slug= are kept (they pick the record the
// page is about, not a filter); add more with data-filter-keep="a,b"
// on <body>.
// ======================================================
(function () {
  if (window.__s4lFilterReset) return;
  window.__s4lFilterReset = true;

  const BTN_ATTRS = ['status', 'period', 'type', 'filter', 'cat'];

  function start() {
    const scopes = [...document.querySelectorAll('[data-filter-reset]')];
    if (!scopes.length) return;

    const keep = new Set(['id', 'slug', ...String(document.body.dataset.filterKeep || '').split(',').map((s) => s.trim()).filter(Boolean)]);
    const params = new URLSearchParams(location.search);
    const urlHasFilter = [...params.keys()].some((k) => !keep.has(k));

    const style = document.createElement('style');
    style.textContent = `
      button.s4l-filter-reset {
        display: inline-flex !important; align-items: center; gap: 5px;
        width: auto !important; margin: 0 !important; flex: 0 0 auto;
        padding: 6px 12px !important; border: 1px dashed #b91c1c !important; border-radius: 999px !important;
        background: #fff !important; color: #b91c1c !important;
        font: 600 13px/1.2 inherit !important; cursor: pointer; white-space: nowrap; box-shadow: none !important;
      }
      button.s4l-filter-reset:hover { background: #fef2f2 !important; }
      button.s4l-filter-reset[hidden] { display: none !important; }
    `;
    document.head.appendChild(style);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 's4l-filter-reset';
    btn.title = 'Clear the search and every filter on this page';
    btn.innerHTML = '<span aria-hidden="true">&#8634;</span> Reset filters';
    btn.hidden = true;
    (document.querySelector('[data-filter-reset-here]') || scopes[0]).appendChild(btn);

    function state() {
      const parts = [];
      for (const sc of scopes) {
        sc.querySelectorAll('input, select').forEach((el, i) => {
          if (['file', 'hidden', 'button', 'submit'].includes(el.type)) return;
          const v = el.type === 'checkbox' || el.type === 'radio' ? el.checked
            : el.multiple ? [...el.selectedOptions].map((o) => o.value).join(',') : el.value;
          parts.push((el.id || el.name || i) + '=' + v);
        });
        sc.querySelectorAll('.active').forEach((el) => {
          for (const a of BTN_ATTRS) if (el.dataset[a] !== undefined) parts.push(a + ':' + el.dataset[a]);
        });
      }
      return parts.join('|');
    }

    // The default look is read just before the first touch or key press,
    // after the page has finished setting itself up.
    let snapshot = null;
    const takeSnapshot = () => { if (snapshot === null) snapshot = state(); };
    ['pointerdown', 'keydown', 'focusin'].forEach((t) =>
      document.addEventListener(t, (e) => { if (e.isTrusted && e.target !== btn) takeSnapshot(); }, true));

    function check() {
      btn.hidden = !(urlHasFilter || (snapshot !== null && state() !== snapshot));
    }
    let t1, t2;
    const later = () => { clearTimeout(t1); clearTimeout(t2); t1 = setTimeout(check, 0); t2 = setTimeout(check, 700); };
    ['click', 'input', 'change', 'keyup'].forEach((t) => document.addEventListener(t, later));
    const mo = new MutationObserver(later);
    scopes.forEach((sc) => mo.observe(sc, { subtree: true, attributes: true, attributeFilter: ['class'] }));
    check();

    btn.addEventListener('click', () => {
      const kept = new URLSearchParams();
      params.forEach((v, k) => { if (keep.has(k)) kept.append(k, v); });
      const qs = kept.toString();
      location.href = location.pathname + (qs ? '?' + qs : '');
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
