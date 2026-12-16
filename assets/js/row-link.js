// ======================================================
// Whole-row click for list rows whose details open on their own page
// (vendor Orders, vendor Dashboard "recent orders"): clicking anywhere on
// a row follows that row's View link. Ctrl/Cmd/Shift-click or middle-click
// opens it in a new tab, like a normal link.
// ======================================================
(function () {
  const ROWS = [
    { row: '.order-row', link: 'a.btn-view-order' },
  ];
  // Clicks on these keep doing their own job.
  const INTERACTIVE = 'a, button, input, select, textarea, label, [contenteditable], [role="button"], .email-link';

  if (!document.getElementById('s4l-row-link-css')) {
    const css = document.createElement('style');
    css.id = 's4l-row-link-css';
    css.textContent = ROWS.map(r =>
      `${r.row}.s4l-row-link{cursor:pointer}${r.row}.s4l-row-link:hover{background:#f3f6f9}`
    ).join('');
    document.head.appendChild(css);
  }

  // Mark rows that actually have a link, so only those get the pointer.
  function mark() {
    ROWS.forEach(r => document.querySelectorAll(r.row).forEach(el => {
      el.classList.toggle('s4l-row-link', !!el.querySelector(r.link));
    }));
  }
  new MutationObserver(mark).observe(document.documentElement, { childList: true, subtree: true });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mark);
  else mark();

  function rowLink(e) {
    if (e.target.closest(INTERACTIVE)) return null;
    for (const r of ROWS) {
      const row = e.target.closest(r.row);
      const a = row && row.querySelector(r.link);
      if (a && a.href) return { row, a };
    }
    return null;
  }
  const selecting = row => {
    const sel = window.getSelection && window.getSelection();
    return !!(sel && String(sel).trim() && row.contains(sel.anchorNode));
  };

  document.addEventListener('click', e => {
    if (e.button !== 0) return;
    const hit = rowLink(e);
    if (!hit || selecting(hit.row)) return;
    if (e.ctrlKey || e.metaKey || e.shiftKey) window.open(hit.a.href, '_blank');
    else window.location.href = hit.a.href;
  });
  // Middle-click → new tab.
  document.addEventListener('auxclick', e => {
    if (e.button !== 1) return;
    const hit = rowLink(e);
    if (hit) { e.preventDefault(); window.open(hit.a.href, '_blank'); }
  });
})();
