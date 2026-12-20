// ======================================================
// ADMIN TABLES — click anywhere on a row to open/close its inline
// details (same as pressing its View button), and the View button
// reads "Close" while that row's details are open.
// Works on top of each page's own View handler: a row click just
// presses the row's View button, so opening/closing logic stays in
// admin-orders.js / admin-users.js / admin-vendors.js.
// ======================================================
(function () {
  const TABLES = [
    { tbody: 'ordersTable',  view: '.view-order' },
    { tbody: 'usersTable',   view: '.view-user-btn' },
    { tbody: 'vendorsTable', view: '.view-vendor-btn' },
  ];
  // Clicks on these keep doing their own job and never toggle the row.
  const INTERACTIVE = 'a, button, input, select, textarea, label, option, [contenteditable], [role="button"]';

  if (!document.getElementById('s4l-row-toggle-css')) {
    const css = document.createElement('style');
    css.id = 's4l-row-toggle-css';
    css.textContent = TABLES.map(t =>
      `#${t.tbody} > tr:not(.order-details-row){cursor:pointer}` +
      `#${t.tbody} > tr:not(.order-details-row):hover > td{background:#f3f6f9}` +
      `#${t.tbody} > tr.s4l-row-open > td{background:#eef6f6}` +
      // "Close" stands out from "View": solid teal (beats the buttons' inline white)
      `#${t.tbody} > tr.s4l-row-open ${t.view}{background:#0b6b6a!important;color:#fff!important;border-color:#0b6b6a!important}`
    ).join('');
    document.head.appendChild(css);
  }

  function setup({ tbody: id, view }) {
    const tbody = document.getElementById(id);
    if (!tbody) return;

    const detailsOf = row => {
      const next = row.nextElementSibling;
      return next && next.classList.contains('order-details-row') ? next : null;
    };
    const isOpen = row => {
      const d = detailsOf(row);
      return !!(d && !d.dataset.s4lClosing);
    };
    const setLabel = (row, open) => {
      const btn = row.querySelector(view);
      if (btn) btn.textContent = open ? 'Close' : 'View';
      row.classList.toggle('s4l-row-open', open);
    };
    const syncAll = () => {
      tbody.querySelectorAll(':scope > tr:not(.order-details-row)').forEach(r => setLabel(r, isOpen(r)));
    };

    // Before the page's own handler runs (capture phase): note whether this
    // press closes or opens, so the label flips immediately instead of
    // waiting for the close animation to remove the details row.
    tbody.addEventListener('click', e => {
      const btn = e.target.closest(view);
      if (!btn || !tbody.contains(btn)) return;
      const row = btn.closest('tr');
      const d = detailsOf(row);
      if (d && !d.dataset.s4lClosing) {
        d.dataset.s4lClosing = '1';
        setLabel(row, false);
      } else {
        // Opening this one closes any other open row.
        tbody.querySelectorAll(':scope > tr.order-details-row').forEach(x => { x.dataset.s4lClosing = '1'; });
        tbody.querySelectorAll(':scope > tr.s4l-row-open').forEach(r => setLabel(r, false));
        setLabel(row, true);
      }
    }, true);

    // Row click → press that row's View button.
    tbody.addEventListener('click', e => {
      if (e.target.closest(INTERACTIVE)) return;
      const row = e.target.closest('tr');
      if (!row || row.parentElement !== tbody || row.classList.contains('order-details-row')) return;
      // Don't fire when the admin was selecting text to copy.
      const sel = window.getSelection && window.getSelection();
      if (sel && String(sel).trim() && row.contains(sel.anchorNode)) return;
      row.querySelector(view)?.click();
    });

    // Rows re-rendered (filters, paging) or details rows added/removed.
    new MutationObserver(syncAll).observe(tbody, { childList: true });
  }

  // ── Hover hint: elements with data-s4l-hint="…" show a small bubble
  // beside the pointer after a short rest (same look as the shop's
  // "Shift + scroll" hint). Mouse/trackpad only.
  if (!document.getElementById('s4l-hint-css')) {
    const css = document.createElement('style');
    css.id = 's4l-hint-css';
    css.textContent =
      '.s4l-hint{position:fixed;left:0;top:0;z-index:9000;padding:6px 12px;border-radius:30px;' +
      'background:rgba(255,255,255,.88);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);' +
      'border:1px solid rgba(11,107,106,.18);box-shadow:0 2px 16px rgba(0,0,0,.13);color:#0b6b6a;' +
      'font:600 12.5px/1.3 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;white-space:nowrap;pointer-events:none;' +
      'opacity:0;transform:translateY(4px);transition:opacity .15s ease,transform .15s ease}' +
      '.s4l-hint.is-visible{opacity:1;transform:translateY(0)}' +
      'a.order-id-link{color:inherit;font-weight:700;text-decoration:none}' +
      'a.order-id-link:hover{color:#0b6b6a;text-decoration:underline}';
    document.head.appendChild(css);
  }
  if (window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
    const HINT_DELAY_MS = 600;
    let hintEl = null, hintTarget = null, hintTimer = null, lastX = 0, lastY = 0;
    const place = () => {
      if (!hintEl) return;
      const w = hintEl.offsetWidth, h = hintEl.offsetHeight;
      let x = lastX + 14, y = lastY + 18;
      if (x + w > window.innerWidth - 8) x = lastX - w - 10;
      if (y + h > window.innerHeight - 8) y = lastY - h - 10;
      hintEl.style.left = x + 'px';
      hintEl.style.top = y + 'px';
    };
    const hide = () => {
      clearTimeout(hintTimer);
      hintTarget = null;
      hintEl?.classList.remove('is-visible');
    };
    document.addEventListener('mousemove', e => {
      lastX = e.clientX; lastY = e.clientY;
      const t = e.target.closest && e.target.closest('[data-s4l-hint]');
      if (t !== hintTarget) {
        hide();
        if (!t) return;
        hintTarget = t;
        hintTimer = setTimeout(() => {
          if (!hintEl) { hintEl = document.createElement('div'); hintEl.className = 's4l-hint'; document.body.appendChild(hintEl); }
          hintEl.textContent = t.dataset.s4lHint;
          place();
          hintEl.classList.add('is-visible');
        }, HINT_DELAY_MS);
      } else if (hintEl?.classList.contains('is-visible')) {
        place();
      }
    }, { passive: true });
    ['scroll', 'mousedown', 'wheel'].forEach(ev => window.addEventListener(ev, hide, { passive: true, capture: true }));
    document.addEventListener('mouseleave', hide);
  }

  const init = () => TABLES.forEach(setup);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
