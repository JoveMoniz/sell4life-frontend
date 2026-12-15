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
      `#${t.tbody} > tr.s4l-row-open > td{background:#eef6f6}`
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

  const init = () => TABLES.forEach(setup);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
