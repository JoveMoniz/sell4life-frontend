let currentPage = 1;
let currentQuery = '';
let currentStatus = 'all';
let vendorsController = null;

const API = window.API_BASE;

function authFetch(url, opts = {}) {
  const token = localStorage.getItem('s4l_token');
  const headers = { ...(opts.headers || {}) };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  return fetch(url, { ...opts, credentials: 'include', headers });
}

/* =========================================
   LOAD VENDORS
========================================= */
async function loadVendors(page = 1, q = '', status = 'all') {
  const tbody = document.getElementById('vendorsTable');

  currentPage = page;
  currentQuery = q;
  currentStatus = status;

  if (vendorsController) vendorsController.abort();
  vendorsController = new AbortController();

  let url = `${API}/admin/vendors?page=${page}`;
  if (q) url += `&q=${encodeURIComponent(q)}`;
  if (status !== 'all') url += `&status=${status}`;

  if (tbody) tbody.innerHTML = '<tr><td colspan="10">Loading vendors...</td></tr>';

  try {
    const res = await authFetch(url, { signal: vendorsController.signal });

    if (res.status === 401 || res.status === 403) {
      localStorage.setItem('postLoginRedirect', window.location.pathname + window.location.search);
      window.location.href = '/account/admin/signin.html';
      return;
    }

    const data = await res.json();

    renderVendorsTable(data.vendors || []);
    renderPagination(data.pagination);

    const countEl = document.getElementById('filterCount');
    if (countEl) {
      const n = data.pagination?.total ?? 0;
      countEl.textContent = `${n} vendor${n === 1 ? '' : 's'}`;
    }
  } catch (err) {
    if (err.name === 'AbortError') return;
    console.error(err);
    if (tbody) tbody.innerHTML = '<tr><td colspan="10">Failed to load vendors</td></tr>';
  }
}

/* =========================================
   TABLE RENDER
========================================= */
function renderVendorsTable(vendors) {
  lastVendors = vendors || [];
  const tbody = document.getElementById('vendorsTable');
  if (!tbody) return;

  tbody.innerHTML = '';

  if (!vendors.length) {
    tbody.innerHTML = '<tr><td colspan="10">No vendors found</td></tr>';
    return;
  }

  vendors.forEach((v) => {
    const tr = document.createElement('tr');
    tr.dataset.vendor = JSON.stringify(v);

    const created = v.createdAt ? new Date(v.createdAt).toLocaleDateString('en-GB') : '—';
    const commissionRate = v.commissionRate || 0.08;
    const commission = Number(v.commission || 0).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const shortVId =
      '...' +
      String(v._id || '')
        .slice(-6)
        .toUpperCase();
    tr.innerHTML = `
      <td>
        ${escHtml(v.storeName || 'No Name')}
        <strong style="font-family:monospace;font-size:0.72rem;color:#6b7280;margin-left:4px">${shortVId}</strong>
      </td>
      <td>${escHtml(v.userId?.email || 'No email')}${v.userId?.role === 'admin' ? ' <span title="This account is on the admin team. Staff can&#39;t be sellers: remove them from the team or close this store." style="display:inline-block;padding:1px 7px;border-radius:10px;background:#fee2e2;color:#991b1b;font-size:11px;font-weight:700;white-space:nowrap">staff account</span>' : ''}${(v.staffMatches || []).length ? ` <span title="${escHtml(v.staffMatches.map((m) => `${m.staffEmail}: ${m.reasons.join(', ')}`).join(' | '))}. Staff can&#39;t be sellers: check with them." style="display:inline-block;padding:1px 7px;border-radius:10px;background:#fef3c7;color:#92400e;font-size:11px;font-weight:700;white-space:nowrap;cursor:help">possible staff match</span>` : ''}</td>
      <td><span class="status status-${v.status}">${v.status}</span></td>
      <td>${v.orders || 0}</td>
      <td>£${(v.grossRevenue || 0).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
      <td>£${(v.refunds || 0).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
      <td style="color:#1d4ed8;font-weight:600">£${commission}</td>
      <td>£${Number(v.netAfterCommission || 0).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
      <td>${created}</td>
      <td>
        ${renderVendorActions(v)}
        <button class="view-vendor-btn" data-id="${v._id}"
          style="margin-left:6px;padding:4px 10px;border:1px solid #d1d5db;border-radius:4px;background:#fff;cursor:pointer;font-size:0.8rem">
          View
        </button>
      </td>`;

    tbody.appendChild(tr);
  });
}

function renderVendorActions(v) {
  if (v.status === 'pending')
    return `<button class="action-btn" data-id="${v._id}" data-action="approve">Approve</button>
            <button class="action-btn" data-id="${v._id}" data-action="reject" style="background:#fee2e2;color:#b91c1c;border-color:#fca5a5;margin-left:4px">Reject</button>`;
  if (v.status === 'approved')
    return `<button class="action-btn" data-id="${v._id}" data-action="suspend">Suspend</button>`;
  if (v.status === 'suspended')
    return `<button class="action-btn" data-id="${v._id}" data-action="reactivate">Reactivate</button>`;
  return '';
}

/* =========================================
   INLINE VENDOR PANEL
========================================= */
function buildVendorPanel(v) {
  const shortVId =
    '...' +
    String(v._id || '')
      .slice(-6)
      .toUpperCase();
  const email = v.userId?.email || '—';
  const created = v.createdAt ? new Date(v.createdAt).toLocaleString() : '—';
  const approved = v.approvedAt ? new Date(v.approvedAt).toLocaleString() : '—';
  const suspended = v.suspendedAt ? new Date(v.suspendedAt).toLocaleString() : null;

  const verifiedBadge = v.verified
    ? '<span style="background:#dbeafe;color:#1d4ed8;padding:1px 7px;border-radius:10px;font-size:0.72rem;font-weight:600"><svg class="s4l-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-4px;flex-shrink:0;"><path d="M5 13l4 4L19 7"/></svg> Verified</span>'
    : '';
  const featuredBadge = v.featured
    ? '<span style="background:#fef9c3;color:#92400e;padding:1px 7px;border-radius:10px;font-size:0.72rem;font-weight:600">Featured</span>'
    : '';

  const stripeInfo = v.stripeAccountId
    ? `<div><strong>Stripe account:</strong> <code style="font-size:0.78rem">${v.stripeAccountId}</code></div>
       <div><strong>Payouts:</strong> ${v.payoutEnabled ? '<span style="color:#15803d">Enabled <svg class="s4l-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-4px;flex-shrink:0;"><path d="M5 13l4 4L19 7"/></svg></span>' : '<span style="color:#b91c1c">Not enabled</span>'}</div>
       <div><strong>Country:</strong> ${v.country || '<span style="color:#9ca3af">not set</span>'}</div>
       <button class="action-btn reset-stripe-btn" data-id="${v._id}"
         style="margin-top:6px;font-size:0.72rem;padding:2px 8px;background:#fef2f2;color:#b91c1c;border-color:#fecaca">
         Reset Stripe connection
       </button>
       <span class="reset-stripe-msg" data-id="${v._id}" style="font-size:0.72rem;color:#15803d;margin-left:6px"></span>`
    : `<div style="color:#9ca3af">No Stripe account connected</div>
       <div><strong>Country:</strong> ${v.country ? escHtml(v.country) : '<span style="color:#9ca3af">not set</span>'}</div>`;

  return `
    <div style="padding:16px 0">
      <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-bottom:14px">
        <strong style="font-size:1rem">${escHtml(v.storeName || '—')}</strong>
        <strong style="font-family:monospace;font-size:0.78rem;color:#6b7280">${shortVId}</strong>
        <span class="status status-${v.status}" style="font-size:0.78rem">${escHtml(v.status)}</span>
        ${v.type ? `<span style="background:#f3f4f6;color:#374151;padding:1px 7px;border-radius:10px;font-size:0.72rem;text-transform:capitalize">${escHtml(v.type)}</span>` : ''}
        ${verifiedBadge} ${featuredBadge}
      </div>

      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:16px;margin-bottom:16px">

        <div>
          <div style="font-size:0.72rem;font-weight:700;text-transform:uppercase;color:#6b7280;margin-bottom:6px">Store</div>
          <div><strong>Slug:</strong> ${escHtml(v.storeSlug || '—')}</div>
          <div><strong>Type:</strong> ${escHtml(v.type || '—')}</div>
          ${v.storeDescription ? `<div style="margin-top:4px;color:#374151;font-size:0.85rem">${escHtml(v.storeDescription)}</div>` : ''}
        </div>

        <div>
          <div style="font-size:0.72rem;font-weight:700;text-transform:uppercase;color:#6b7280;margin-bottom:6px">Financials</div>
          <div><strong>Orders:</strong> ${v.orders || 0}</div>
          <div><strong>Gross:</strong> £${(v.grossRevenue || 0).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
          <div><strong>Refunds:</strong> £${(v.refunds || 0).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
          <div><strong>Commission:</strong> <span style="color:#1d4ed8;font-weight:600">£${Number(v.commission || 0).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>
          <div><strong>Current rate:</strong> <span style="color:#6b7280;font-weight:600">${Math.round((v.commissionRate || 0.08) * 100)}%</span> <span style="font-size:0.72rem;color:#9ca3af">applies to new orders</span></div>
          <div><strong>Net to Vendor:</strong> £${Number(v.netAfterCommission || 0).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
          <div><strong>VAT:</strong> ${v.vatRegistered ? `Registered${v.vatNumber ? ` · <code style="font-size:0.78rem">${v.vatNumber}</code>` : ''}` : 'Not registered'}</div>
        </div>

        <div>
          <div style="font-size:0.72rem;font-weight:700;text-transform:uppercase;color:#6b7280;margin-bottom:6px">Payout / Bank</div>
          ${stripeInfo}
        </div>

        <div>
          <div style="font-size:0.72rem;font-weight:700;text-transform:uppercase;color:#6b7280;margin-bottom:6px">Account</div>
          <div><strong>Email:</strong> <a href="mailto:${escHtml(email)}" style="color:#1d4ed8">${escHtml(email)}</a></div>
          <div><strong>Created:</strong> ${created}</div>
          ${approved !== '—' ? `<div><strong>Approved:</strong> ${approved}</div>` : ''}
          ${suspended ? `<div><strong>Suspended:</strong> ${suspended}</div>` : ''}
          ${v.suspendedReason ? `<div><strong>${v.status === 'suspended' ? 'Reason' : 'Last suspension reason'}:</strong> ${escHtml(v.suspendedReason)}</div>` : ''}
        </div>

      </div>

      <div style="display:flex;gap:8px;flex-wrap:wrap;padding-top:12px;border-top:1px solid #e5e7eb;align-items:center">
        ${renderVendorActions(v)}
        <a href="/account/admin/vendor-ledger.html?id=${v._id}" target="_blank"
          style="padding:4px 10px;border:1px solid #d1d5db;border-radius:4px;background:#fff;font-size:0.8rem;color:#374151;text-decoration:none">
          View Ledger ↗
        </a>
        <a href="/account/admin/vendor-products.html?id=${v._id}" target="_blank"
          style="padding:4px 10px;border:1px solid #d1d5db;border-radius:4px;background:#fff;font-size:0.8rem;color:#374151;text-decoration:none">
          View Products ↗
        </a>
        <a href="/account/admin/vendor-performance.html?id=${v._id}" target="_blank"
          style="padding:4px 10px;border:1px solid #d1d5db;border-radius:4px;background:#fff;font-size:0.8rem;color:#374151;text-decoration:none">
          View Performance ↗
        </a>
        <a href="/account/admin/financials.html" target="_blank"
          style="padding:4px 10px;border:1px solid #d1d5db;border-radius:4px;background:#fff;font-size:0.8rem;color:#374151;text-decoration:none">
          Platform Financials ↗
        </a>
      </div>

      ${v.type === 'refurbished' ? `
      <div style="display:flex;gap:8px;align-items:center;padding-top:10px;margin-top:4px;border-top:1px solid #f3f4f6">
        <label style="font-size:0.78rem;display:flex;align-items:center;gap:4px;cursor:pointer">
          <input type="checkbox" class="refurb-badge-check" data-id="${v._id}" ${v.refurbishedBadge ? 'checked' : ''} />
          Verified Badge
        </label>
        <span class="badge-msg" data-id="${v._id}" style="font-size:0.78rem;color:#15803d"></span>
      </div>` : ''}
    </div>`;
}

/* =========================================
   CLICK HANDLER
========================================= */
/* =========================================
   SUSPEND — confirmation with a required reason
   (the reason is saved and emailed to the seller)
========================================= */
function askSuspendReason(storeName) {
  return new Promise((resolve) => {
    const ov = document.createElement('div');
    ov.className = 's4l-dialog-overlay';
    ov.innerHTML = `<div class="s4l-dialog" style="max-width:460px">
      <p class="s4l-dialog-msg"><strong>Suspend ${escHtml(storeName)}?</strong><br><span style="font-size:13px;color:#6b7280">They won't be able to sell until you reactivate them. They will get an email with the reason below.</span></p>
      <textarea class="s4l-dialog-input s4l-suspend-reason" rows="4" maxlength="1000" placeholder="Reason for suspending (required)" style="width:100%;box-sizing:border-box;resize:vertical;font:inherit"></textarea>
      <div class="s4l-suspend-hint" style="font-size:12px;color:#9ca3af;margin:4px 0 0">At least 5 characters</div>
      <div class="s4l-dialog-actions">
        <button class="s4l-dialog-secondary s4l-no">Cancel</button>
        <button class="s4l-dialog-primary s4l-yes" style="background:#b91c1c;border-color:#b91c1c" disabled>Suspend seller</button>
      </div>
    </div>`;
    document.body.appendChild(ov);
    const ta = ov.querySelector('.s4l-suspend-reason');
    const yes = ov.querySelector('.s4l-yes');
    const close = (val) => { ov.remove(); resolve(val); };
    ta.addEventListener('input', () => { yes.disabled = ta.value.trim().length < 5; });
    yes.onclick = () => { const r = ta.value.trim(); if (r.length >= 5) close(r); };
    ov.querySelector('.s4l-no').onclick = () => close(null);
    ov.addEventListener('click', (e) => { if (e.target === ov) close(null); });
    ta.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(null); });
    ta.focus();
  });
}

/* =========================================
   REFURBISHED VERIFIED BADGE — saves on tick
   (A seller's type itself is fixed at signup.)
========================================= */
document.getElementById('vendorsTable').addEventListener('change', async (e) => {
  const box = e.target.closest('.refurb-badge-check');
  if (!box) return;
  const id = box.dataset.id;
  const on = box.checked;
  const msg = document.querySelector(`.badge-msg[data-id="${id}"]`);
  const ok = window.showConfirm
    ? await window.showConfirm(on ? 'Give this seller the Verified badge?' : 'Remove the Verified badge from this seller?')
    : window.confirm(on ? 'Give this seller the Verified badge?' : 'Remove the Verified badge from this seller?');
  if (!ok) { box.checked = !on; return; }
  box.disabled = true;
  if (msg) { msg.textContent = 'Saving…'; msg.style.color = '#374151'; }
  try {
    const res = await authFetch(`${API}/admin/vendors/${id}/refurbished-badge`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refurbishedBadge: on }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      box.checked = !on;
      if (msg) { msg.textContent = data.message || 'Failed'; msg.style.color = '#b91c1c'; }
    } else if (msg) {
      msg.textContent = on ? 'Saved — badge on' : 'Saved — badge off';
      msg.style.color = '#15803d';
      setTimeout(() => { msg.textContent = ''; }, 3000);
    }
  } catch {
    box.checked = !on;
    if (msg) { msg.textContent = 'Network error'; msg.style.color = '#b91c1c'; }
  } finally {
    box.disabled = false;
  }
});

document.getElementById('vendorsTable').addEventListener('click', async (e) => {
  // Reset Stripe connection — checked before the generic .action-btn
  // handler below since this one is a POST, not a PATCH, and has no
  // simple /:action URL suffix to reuse.
  const resetBtn = e.target.closest('.reset-stripe-btn');
  if (resetBtn) {
    const id = resetBtn.dataset.id;
    const msg = document.querySelector(`.reset-stripe-msg[data-id="${id}"]`);
    if (!(await window.s4lConfirm('Reset this vendor\'s Stripe connection? They\'ll need to reconnect a bank account from scratch.'))) return;
    resetBtn.disabled = true;
    try {
      const res = await authFetch(`${API}/admin/vendors/${id}/reset-stripe`, { method: 'POST' });
      if (!res.ok) {
        if (msg) { msg.textContent = 'Failed'; msg.style.color = '#b91c1c'; }
        resetBtn.disabled = false;
        return;
      }
      loadVendors(currentPage, currentQuery, currentStatus);
    } catch (err) {
      console.error(err);
      if (msg) { msg.textContent = 'Error'; msg.style.color = '#b91c1c'; }
      resetBtn.disabled = false;
    }
    return;
  }

  // Existing action buttons
  const actionBtn = e.target.closest('.action-btn');
  if (actionBtn) {
    const id = actionBtn.dataset.id;
    const action = actionBtn.dataset.action;
    const vendor = (lastVendors || []).find(x => String(x._id) === String(id)) || {};
    const name = vendor.storeName || 'this seller';
    let body = null;
    if (action === 'reject' && !(await window.showConfirm('Reject this vendor application? They will be notified by email.'))) return;
    if (action === 'reactivate' && !(await window.showConfirm(`Reactivate ${escHtml(name)}? They will be able to sell again and will be notified by email.`))) return;
    if (action === 'suspend') {
      const reason = await askSuspendReason(name);
      if (!reason) return;
      body = JSON.stringify({ reason });
    }
    try {
      const res = await authFetch(`${API}/admin/vendors/${id}/${action}`, {
        method: 'PATCH',
        ...(body ? { headers: { 'Content-Type': 'application/json' }, body } : {}),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        showAlert(escHtml(data.message || 'Action failed'));
        return;
      }
      loadVendors(currentPage, currentQuery, currentStatus);
    } catch (err) {
      console.error(err);
    }
    return;
  }

  // View button — inline panel
  const viewBtn = e.target.closest('.view-vendor-btn');
  if (!viewBtn) return;

  const row = viewBtn.closest('tr');
  const vendor = JSON.parse(row.dataset.vendor || '{}');

  let detailsRow = row.nextElementSibling;

  // Close if already open
  if (detailsRow && detailsRow.classList.contains('order-details-row')) {
    const wrapper = detailsRow.querySelector('.inline-order-wrapper');
    if (wrapper) {
      wrapper.style.height = wrapper.scrollHeight + 'px';
      requestAnimationFrame(() => {
        wrapper.style.height = '0px';
      });
      setTimeout(() => detailsRow.remove(), 450);
    }
    return;
  }

  // Close any other open panel
  const openRow = document.querySelector('#vendorsTable .order-details-row');
  if (openRow) {
    const openWrapper = openRow.querySelector('.inline-order-wrapper');
    if (openWrapper) {
      openWrapper.style.height = openWrapper.scrollHeight + 'px';
      requestAnimationFrame(() => {
        openWrapper.style.height = '0px';
      });
      setTimeout(() => openRow.remove(), 450);
    }
  }

  // Create panel
  detailsRow = document.createElement('tr');
  detailsRow.className = 'order-details-row';

  const cell = document.createElement('td');
  cell.colSpan = 10;
  cell.innerHTML = `<div class="inline-order-wrapper">${buildVendorPanel(vendor)}</div>`;
  detailsRow.appendChild(cell);
  row.after(detailsRow);

  // Animate open
  const wrapper = detailsRow.querySelector('.inline-order-wrapper');
  wrapper.style.height = 'auto';
  const fullHeight = wrapper.scrollHeight + 'px';
  wrapper.style.height = '0px';
  wrapper.offsetHeight;
  requestAnimationFrame(() => {
    wrapper.style.height = fullHeight;
  });
});

/* =========================================
   PAGINATION
========================================= */
function renderPagination(pagination) {
  const container = document.getElementById('pagination');
  if (!container || !pagination) return;

  const { page, pages } = pagination;
  container.innerHTML = '';
  if (pages <= 1) return;

  const prev = document.createElement('button');
  prev.textContent = '← Prev';
  prev.disabled = page <= 1;
  prev.onclick = () => loadVendors(page - 1, currentQuery, currentStatus);
  container.appendChild(prev);

  const info = document.createElement('span');
  info.textContent = ` Page ${page} of ${pages} `;
  container.appendChild(info);

  const next = document.createElement('button');
  next.textContent = 'Next →';
  next.disabled = page >= pages;
  next.onclick = () => loadVendors(page + 1, currentQuery, currentStatus);
  container.appendChild(next);
}

/* =========================================
   SEARCH
========================================= */
const searchInput = document.getElementById('vendorSearch');
if (searchInput) {
  let timer;
  let vendorSearchWasEmpty = true;
  searchInput.addEventListener('input', () => {
    clearTimeout(timer);
    const q = searchInput.value.trim();
    // Fire immediately on the first character of a new search — otherwise a
    // fast typist cancels every debounce timer before it fires, and results
    // only appear once they happen to pause, at whatever character count
    // that lands on.
    if (!q) {
      vendorSearchWasEmpty = true;
      currentQuery = '';
      loadVendors(1, '', currentStatus);
      return;
    }
    if (vendorSearchWasEmpty) {
      vendorSearchWasEmpty = false;
      currentQuery = q;
      loadVendors(1, q, currentStatus);
      return;
    }
    timer = setTimeout(() => {
      currentQuery = searchInput.value.trim();
      loadVendors(1, currentQuery, currentStatus);
    }, 300);
  });
}

/* =========================================
   FILTERS
========================================= */
document.addEventListener('click', (e) => {
  const btn = e.target.closest('.filter-btn');
  if (!btn) return;
  currentStatus = btn.dataset.status;
  currentPage = 1;
  document.querySelectorAll('.filter-btn').forEach((b) => b.classList.remove('active'));
  btn.classList.add('active');
  loadVendors(currentPage, currentQuery, currentStatus);
});

/* =========================================
   PAYOUT PANEL
========================================= */
async function loadPayoutRequests() {
  const tbody = document.getElementById('payout-requests-body');
  const badge = document.getElementById('payout-badge');
  if (!tbody) return;

  try {
    const res = await authFetch(`${API}/admin/vendors/payouts?status=requested`);
    if (!res.ok) return;
    const data = await res.json();
    const payouts = data.payouts || [];

    if (badge) {
      badge.textContent = payouts.length;
      badge.style.display = payouts.length ? 'inline-block' : 'none';
    }

    if (!payouts.length) {
      tbody.innerHTML =
        '<tr><td colspan="4" class="admin-payout-empty">No pending payout requests</td></tr>';
      return;
    }

    tbody.innerHTML = payouts
      .map((p) => {
        const vendor = p.vendorId || {};
        const storeName = vendor.storeName || '—';
        const email = vendor.userId?.email || '—';
        const date = new Date(p.requestedAt).toLocaleDateString('en-GB', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
        });
        const autoTransfer = !!(vendor.stripeAccountId && vendor.payoutEnabled);
        const transferBadge = autoTransfer
          ? '<div style="margin-top:3px"><span style="background:#f0fdf4;color:#15803d;padding:1px 7px;border-radius:10px;font-size:0.7rem;font-weight:600"><svg class="s4l-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-4px;flex-shrink:0;"><path d="M13 3L4 14h6l-1 7 9-11h-6l1-7z"/></svg> Auto via Stripe</span></div>'
          : '<div style="margin-top:3px"><span style="color:#9ca3af;font-size:0.72rem">No Stripe account — pay manually</span></div>';
        const countryBadge = vendor.country && vendor.country !== 'GB'
          ? `<div style="margin-top:3px"><span style="background:#eff6ff;color:#1d4ed8;padding:1px 7px;border-radius:10px;font-size:0.7rem;font-weight:600">${escHtml(vendor.country)}</span></div>`
          : '';
        const estimate = p.payoutEstimate
          ? ` <span style="color:#6b7280;font-weight:500;font-size:0.85em">(≈ ${escHtml(p.payoutEstimate.symbol || '$')}${Number(p.payoutEstimate.amount || 0).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })})</span>`
          : '';
        return `<tr data-payout-id="${p._id}">
  <td><strong>${escHtml(storeName)}</strong><br><small style="color:#6b7280">${escHtml(email)}</small>${transferBadge}${countryBadge}</td>
  <td><strong>£${Number(p.amount).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>${estimate}</td>
  <td>${date}</td>
  <td>
    <div class="payout-actions">
      <input type="text" class="payout-ref-input" placeholder="Bank ref (optional)">
      <button class="btn-payout-paid" data-id="${p._id}" data-action="paid">Mark Paid</button>
      <button class="btn-payout-reject" data-id="${p._id}" data-action="rejected">Reject</button>
    </div>
  </td>
</tr>`;
      })
      .join('');
  } catch (err) {
    console.error('Payout requests error:', err);
  }
}

document.getElementById('payout-panel-toggle').addEventListener('click', () => {
  document.getElementById('payout-panel-body')?.classList.toggle('is-open');
});

document.getElementById('settings-panel-toggle').addEventListener('click', () => {
  document.getElementById('settings-panel-body')?.classList.toggle('is-open');
});

document.getElementById('btn-run-payout-worker').addEventListener('click', async () => {
  const btn = document.getElementById('btn-run-payout-worker');
  const msg = document.getElementById('payout-worker-msg');
  btn.disabled = true;
  msg.textContent = 'Running…';
  try {
    const res = await authFetch(`${API}/admin/vendors/payouts/run-worker`, { method: 'POST' });
    const data = await res.json();
    if (!res.ok) {
      msg.textContent = data.error || 'Failed to run worker';
    } else {
      msg.textContent = `Checked ${data.checked}, paid ${data.paid}, skipped ${data.skipped}, errors ${data.errors}`;
      loadPayoutRequests();
    }
  } catch (err) {
    msg.textContent = 'Network error';
  } finally {
    btn.disabled = false;
  }
});

document.getElementById('payout-requests-body').addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-action]');
  if (!btn) return;

  const id = btn.dataset.id;
  const action = btn.dataset.action;
  const row = btn.closest('tr');
  const ref = row?.querySelector('.payout-ref-input')?.value?.trim() || '';

  const label = action === 'paid' ? 'Mark this payout as paid?' : 'Reject this payout request?';
  if (!await showConfirm(label)) return;

  btn.disabled = true;
  try {
    const body = { status: action };
    if (ref) body.reference = ref;
    const res = await authFetch(`${API}/admin/vendors/payouts/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      showAlert(data.error || 'Action failed');
      btn.disabled = false;
      return;
    }
    loadPayoutRequests();
  } catch (err) {
    showAlert('Network error');
    btn.disabled = false;
  }
});

/* =========================================
   CSV EXPORT
========================================= */
let lastVendors = [];

document.addEventListener('click', (e) => {
  if (!e.target.closest('#vendors-export-csv')) return;
  if (!lastVendors.length) {
    showAlert('No vendors loaded to export.');
    return;
  }

  const header = [
    'Vendor',
    'Short ID',
    'Email',
    'Status',
    'Orders',
    'Gross (£)',
    'Refunds (£)',
    'Commission (£)',
    'Net to Vendor (£)',
    'Created',
  ];
  const rows = lastVendors.map((v) => {
    const shortId =
      '...' +
      String(v._id || '')
        .slice(-6)
        .toUpperCase();
    const commission = Number(v.commission || 0).toFixed(2);
    const netToVendor = Number(v.netAfterCommission || 0).toFixed(2);
    const created = v.createdAt ? new Date(v.createdAt).toLocaleDateString('en-GB') : '';
    return [
      `"${(v.storeName || '').replace(/"/g, '""')}"`,
      shortId,
      v.userId?.email || '',
      v.status || '',
      v.orders || 0,
      Number(v.grossRevenue || 0).toFixed(2),
      Number(v.refunds || 0).toFixed(2),
      commission,
      netToVendor,
      created,
    ].join(',');
  });

  const csv = [header.join(','), ...rows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `vendors-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
});

/* =========================================
   INIT
========================================= */
// ?q= opens the page with a search already filled in (linked from the Team page).
{
  const initialQ = (new URLSearchParams(location.search).get('q') || '').trim();
  if (initialQ && searchInput) searchInput.value = initialQ;
  loadVendors(1, initialQ, currentStatus);
}
loadPayoutRequests();

/* =========================================
   EU SELLING GATE
========================================= */
async function loadEuSellingToggle() {
  const toggle = document.getElementById('eu-selling-toggle');
  const statusTxt = document.getElementById('eu-selling-status-text');
  if (!toggle) return;
  try {
    const res = await authFetch(`${API}/admin/config/eu-selling`);
    const data = await res.json();
    toggle.checked = !!data.euSellingEnabled;
    statusTxt.textContent = toggle.checked ? 'On' : 'Off';
    statusTxt.className = `arv-status-text ${toggle.checked ? 'on' : ''}`;
  } catch (err) {
    console.error('Load EU selling config failed:', err);
  }

  toggle.addEventListener('change', async () => {
    const enabled = toggle.checked;
    toggle.disabled = true;
    const label = enabled
      ? 'Turn ON real sales from non-UK sellers? Only do this once DAC7 registration is actually complete.'
      : 'Turn OFF real sales from non-UK sellers?';
    if (!(await window.s4lConfirm(label))) {
      toggle.checked = !enabled;
      toggle.disabled = false;
      return;
    }
    try {
      const res = await authFetch(`${API}/admin/config/eu-selling`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ euSellingEnabled: enabled }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Save failed');
      statusTxt.textContent = data.euSellingEnabled ? 'On' : 'Off';
      statusTxt.className = `arv-status-text ${data.euSellingEnabled ? 'on' : ''}`;
    } catch (err) {
      console.error(err);
      toggle.checked = !enabled;
      showAlert('Could not save — please try again.');
    } finally {
      toggle.disabled = false;
    }
  });
}
loadEuSellingToggle();

/* =========================================
   US SELLING GATE
========================================= */
async function loadUsSellingToggle() {
  const toggle = document.getElementById('us-selling-toggle');
  const statusTxt = document.getElementById('us-selling-status-text');
  if (!toggle) return;
  try {
    const res = await authFetch(`${API}/admin/config/us-selling`);
    const data = await res.json();
    toggle.checked = !!data.usSellingEnabled;
    statusTxt.textContent = toggle.checked ? 'On' : 'Off';
    statusTxt.className = `arv-status-text ${toggle.checked ? 'on' : ''}`;
  } catch (err) {
    console.error('Load US selling config failed:', err);
  }

  toggle.addEventListener('change', async () => {
    const enabled = toggle.checked;
    toggle.disabled = true;
    const label = enabled
      ? 'Turn ON real sales from US sellers?'
      : 'Turn OFF real sales from US sellers?';
    if (!(await window.s4lConfirm(label))) {
      toggle.checked = !enabled;
      toggle.disabled = false;
      return;
    }
    try {
      const res = await authFetch(`${API}/admin/config/us-selling`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ usSellingEnabled: enabled }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Save failed');
      statusTxt.textContent = data.usSellingEnabled ? 'On' : 'Off';
      statusTxt.className = `arv-status-text ${data.usSellingEnabled ? 'on' : ''}`;
    } catch (err) {
      console.error(err);
      toggle.checked = !enabled;
      showAlert('Could not save — please try again.');
    } finally {
      toggle.disabled = false;
    }
  });
}
loadUsSellingToggle();
