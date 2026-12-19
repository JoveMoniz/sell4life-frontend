// ======================================================
// ADMIN PAYOUTS PAGE
// ======================================================

const API = window.API_BASE;
let currentStatus = 'all';
let currentPeriod = 'all';
let searchTimer = null;

function authFetch(url, opts = {}) {
  const token = localStorage.getItem('s4l_token');
  const headers = { ...(opts.headers || {}) };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  return fetch(url, { ...opts, credentials: 'include', headers });
}

function fmtDate(d) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

let lastPayouts = [];

function fmtGBP(n) {
  return '£' + Number(n || 0).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/* ======================================================
   OWED TO SELLERS SUMMARY
   Heavier than the list (it works out every seller's balance), so it is
   loaded on page open, after payout actions, and on Refresh — not on
   every filter click.
====================================================== */
let summaryLoading = false;
async function loadSummary() {
  if (summaryLoading) return;
  summaryLoading = true;
  const timeEl = document.getElementById('py-summary-time');
  const btn = document.getElementById('py-summary-refresh');
  if (timeEl) timeEl.textContent = 'Updating…';
  if (btn) btn.disabled = true;
  try {
    const res = await authFetch(`${API}/admin/vendors/payouts/summary`);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    renderSummary(await res.json());
  } catch (err) {
    console.error('Payouts summary error:', err);
    if (timeEl) timeEl.textContent = 'Could not load the summary';
  } finally {
    summaryLoading = false;
    if (btn) btn.disabled = false;
  }
}

let lastSummary = null;
function renderSummary(d) {
  lastSummary = d;
  const t = d.totals || {};
  const sellers = d.sellers || [];
  const min = Number(d.minimumPayout || 20);
  const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };

  set('pys-available', fmtGBP(t.available));
  set('pys-requested', fmtGBP(t.requested));
  set('pys-clearing', fmtGBP(t.clearing));
  set('pys-reserve', fmtGBP(t.reserve));

  const withAvail = sellers.filter(s => s.available > 0);
  const lowCount = withAvail.filter(s => s.belowMinimum).length;
  const notReady = withAvail.filter(s => !s.payoutReady).length;
  const availBits = [`${t.sellersWithAvailable || 0} seller${t.sellersWithAvailable === 1 ? '' : 's'}`];
  if (lowCount) availBits.push(`${lowCount} under ${fmtGBP(min).replace('.00', '')}`);
  if (notReady) availBits.push(`${notReady} not set up for payouts`);
  set('pys-available-sub', availBits.join(' · '));
  const reqCount = sellers.filter(s => s.requested > 0).length;
  set('pys-requested-sub', reqCount ? `${reqCount} seller${reqCount === 1 ? '' : 's'} waiting` : 'Nothing waiting');
  set('pys-clearing-sub', d.nextClearance ? `Next clears ${fmtDate(d.nextClearance)}` : 'Nothing clearing');
  set('pys-reserve-sub', d.nextReserveRelease ? `Next release ${fmtDate(d.nextReserveRelease)}` : 'Nothing held');

  const when = d.computedAt ? new Date(d.computedAt) : new Date();
  set('py-summary-time', 'as of ' + when.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }));
  if (currentStatus === 'available') renderAvailable();
  else if (currentStatus === 'all') { renderTable(lastPayouts); renderCount(); }
}

/* ======================================================
   "AVAILABLE TO PAY" TAB — sellers, not payout records.
   Built from the summary; the period buttons don't apply.
====================================================== */
const tableHead = document.getElementById('py-table-head');
const PAYOUT_HEAD = tableHead ? tableHead.innerHTML : '';
const AVAIL_HEAD = `<tr><th>Seller</th><th class="py-num">Available</th><th class="py-num">Requested</th><th class="py-num">Clearing</th><th class="py-num">Reserve</th><th>Status</th><th>Action</th></tr>`;
let availRows = [];

function setAvailableMode(on) {
  if (tableHead) tableHead.innerHTML = on ? AVAIL_HEAD : PAYOUT_HEAD;
  const pt = document.getElementById('py-period-tabs');
  if (pt) pt.style.display = on ? 'none' : '';
  const note = document.getElementById('py-avail-note');
  if (note) note.hidden = !on;
}

function renderAvailable() {
  const tbody = document.getElementById('py-table-body');
  const countEl = document.getElementById('filterCount');
  if (!tbody) return;
  if (!lastSummary) {
    tbody.innerHTML = '<tr><td colspan="7" class="py-loading">Loading…</td></tr>';
    if (countEl) countEl.textContent = '';
    return;
  }
  const min = Number(lastSummary.minimumPayout || 20);
  const minTxt = fmtGBP(min).replace('.00', '');
  const q = (document.getElementById('py-search')?.value || '').trim().toLowerCase();
  availRows = (lastSummary.sellers || []).filter(s => s.available > 0)
    .filter(s => !q || (s.storeName || '').toLowerCase().includes(q) || (s.email || '').toLowerCase().includes(q));

  if (countEl) {
    const n = availRows.length;
    const sum = availRows.reduce((t, s) => t + s.available, 0);
    countEl.innerHTML = `${n} seller${n === 1 ? '' : 's'} · <span class="py-total-amt">${fmtGBP(sum)}</span> available`;
  }
  if (!availRows.length) {
    tbody.innerHTML = '<tr><td colspan="7" class="py-loading">No seller has money available right now</td></tr>';
    return;
  }
  const dash = (v) => v > 0 ? fmtGBP(v) : '<span style="color:#d1d5db">—</span>';
  tbody.innerHTML = availRows.map((s) => {
    const flags = [];
    if (!s.payoutReady) flags.push('<span class="py-flag bad" title="No Stripe payout account: pay by bank transfer">Payouts not set up</span>');
    if (s.belowMinimum) flags.push(`<span class="py-flag low">Under ${minTxt}</span>`);
    if (s.payoutReady && !s.belowMinimum) flags.push('<span class="py-flag ok">Can be paid</span>');
    const action = s.requested > 0
      ? '<span style="color:#9ca3af;font-size:12px">Request pending</span>'
      : `<button type="button" class="py-pay-btn" data-avail-pay="${escHtml(String(s.vendorId))}" data-name="${escHtml(s.storeName || '')}" data-amount="${s.available}">Create payout request</button>`;
    return `<tr>
      <td><strong>${escHtml(s.storeName || '—')}</strong>${s.email ? `<br><small style="color:#6b7280">${escHtml(s.email)}</small>` : ''}</td>
      <td class="py-num"><strong>${fmtGBP(s.available)}</strong></td>
      <td class="py-num">${dash(s.requested)}</td>
      <td class="py-num">${dash(s.clearing)}</td>
      <td class="py-num">${dash(s.reserve)}</td>
      <td>${flags.join('')}</td>
      <td>${action}</td>
    </tr>`;
  }).join('');
}

function openAvailableTab() {
  document.querySelector('.py-tab-btn[data-status="available"]')?.click();
}
document.getElementById('pys-available-card')?.addEventListener('click', openAvailableTab);
document.getElementById('pys-available-card')?.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openAvailableTab(); }
});

document.getElementById('py-table-body')?.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-avail-pay]');
  if (!btn) return;
  const name = btn.dataset.name || 'this seller';
  const amount = fmtGBP(btn.dataset.amount);
  if (!await window.showConfirm(`Create a payout request for ${name}'s available balance (about ${amount})? It will appear in the Requested tab for you to pay.`)) return;
  btn.disabled = true;
  try {
    const res = await authFetch(`${API}/admin/vendors/payouts/manual`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ vendorId: btn.dataset.availPay, note: 'Payout request created by admin from the seller\'s available balance' }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      window.showAlert(data.error || 'Could not create the payout request');
      btn.disabled = false;
      return;
    }
    window.showAlert(`Payout request for ${fmtGBP(data.payout?.amount)} created. You'll find it in the Requested tab.`);
    loadSummary();
    if (currentStatus !== 'available') loadPayouts();
  } catch (err) {
    window.showAlert('Network error');
    btn.disabled = false;
  }
});

document.getElementById('py-summary-refresh')?.addEventListener('click', loadSummary);

/* ======================================================
   LOAD
====================================================== */
async function loadPayouts() {
  setAvailableMode(currentStatus === 'available');
  if (currentStatus === 'available') {
    renderAvailable();
    return;
  }
  const tbody = document.getElementById('py-table-body');
  if (tbody) tbody.innerHTML = '<tr><td colspan="7" class="py-loading">Loading…</td></tr>';

  const q = document.getElementById('py-search')?.value?.trim() || '';

  try {
    const params = new URLSearchParams({ status: currentStatus, period: currentPeriod });
    if (q) params.set('q', q);
    const res = await authFetch(`${API}/admin/vendors/payouts?${params.toString()}`);

    if (res.status === 401 || res.status === 403) {
      localStorage.setItem('postLoginRedirect', window.location.pathname + window.location.search);
      window.location.href = '/account/admin/signin.html';
      return;
    }

    const data = await res.json();
    lastPayouts = data.payouts || [];
    renderTable(lastPayouts);

    // Totals come from the server over every payout matching the filters
    // (the table shows at most 300); fall back to the rows if absent.
    lastTotals = data.totals || { count: lastPayouts.length, amount: lastPayouts.reduce((s, p) => s + Number(p.amount || 0), 0) };
    renderCount();
  } catch (err) {
    console.error('Payouts load error:', err);
    if (tbody) tbody.innerHTML = '<tr><td colspan="7" class="py-loading">Failed to load data</td></tr>';
  }
}

/* ======================================================
   RENDER
====================================================== */
let lastTotals = null;
function renderCount() {
  const countEl = document.getElementById('filterCount');
  if (!countEl || !lastTotals) return;
  const n = Number(lastTotals.count || 0);
  let html = `${n} payout${n === 1 ? '' : 's'} · <span class="py-total-amt">${fmtGBP(lastTotals.amount)}</span>` +
    (n > lastPayouts.length ? ` <span style="color:#9ca3af">(showing ${lastPayouts.length})</span>` : '');
  const av = availableForAll();
  if (av.length) {
    const sum = av.reduce((t, s) => t + s.available, 0);
    html += ` <span style="color:#d1d5db">|</span> ${av.length} seller${av.length === 1 ? '' : 's'} · <span class="py-total-amt">${fmtGBP(sum)}</span> available to pay`;
  }
  countEl.innerHTML = html;
}

// On the All tab, sellers with money available (not yet a payout) are listed
// first. A balance is "now", so they show for every period that includes
// today — not for Yesterday.
function availableForAll() {
  if (currentStatus !== 'all' || currentPeriod === 'yesterday' || !lastSummary) return [];
  const q = (document.getElementById('py-search')?.value || '').trim().toLowerCase();
  return (lastSummary.sellers || []).filter(s => s.available > 0 && !(s.requested > 0))
    .filter(s => !q || (s.storeName || '').toLowerCase().includes(q) || (s.email || '').toLowerCase().includes(q));
}

function availableRowsHtml() {
  const min = fmtGBP(Number(lastSummary?.minimumPayout || 20)).replace('.00', '');
  return availableForAll().map((s) => {
    const note = !s.payoutReady
      ? '<div style="margin-top:3px"><span style="color:#b91c1c;font-size:0.72rem">Payouts not set up — pay manually</span></div>'
      : (s.belowMinimum ? `<div style="margin-top:3px"><span style="color:#92400e;font-size:0.72rem">Under ${min} minimum</span></div>` : '');
    return `<tr>
      <td><strong>${escHtml(s.storeName || '—')}</strong><br><small style="color:#6b7280">${escHtml(s.email || '—')}</small>${note}</td>
      <td class="py-num"><strong>${fmtGBP(s.available)}</strong></td>
      <td><span class="py-status available">available</span></td>
      <td>—</td><td>—</td><td>—</td>
      <td><button type="button" class="py-pay-btn" data-avail-pay="${escHtml(String(s.vendorId))}" data-name="${escHtml(s.storeName || '')}" data-amount="${s.available}">Create payout request</button></td>
    </tr>`;
  }).join('');
}

function renderTable(payouts) {
  const tbody = document.getElementById('py-table-body');
  if (!tbody) return;
  const availHtml = availableRowsHtml();

  if (!payouts.length && !availHtml) {
    tbody.innerHTML = '<tr><td colspan="7" class="py-loading">No payouts found</td></tr>';
    return;
  }

  tbody.innerHTML = availHtml + payouts.map((p) => {
    const vendor = p.vendorId || {};
    const storeName = vendor.storeName || '—';
    const email = vendor.userId?.email || '—';
    const estimate = p.payoutEstimate
      ? ` <span style="color:#6b7280;font-weight:500;font-size:0.85em">(≈ ${escHtml(p.payoutEstimate.symbol || '$')}${Number(p.payoutEstimate.amount || 0).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })})</span>`
      : '';

    const reference = p.reference || p.stripeTransferId || '—';
    const processedDate = p.status === 'requested' ? '—' : fmtDate(p.paidAt || p.updatedAt);

    const autoTransfer = !!(vendor.stripeAccountId && vendor.payoutEnabled);
    const transferBadge = p.status === 'requested'
      ? (autoTransfer
          ? '<div style="margin-top:3px"><span style="background:#f0fdf4;color:#15803d;padding:1px 7px;border-radius:10px;font-size:0.7rem;font-weight:600">⚡ Auto via Stripe</span></div>'
          : '<div style="margin-top:3px"><span style="color:#9ca3af;font-size:0.72rem">No Stripe account — pay manually</span></div>')
      : '';

    const action = p.status === 'requested'
      ? `<div class="py-actions">
           <input type="text" class="py-ref-input" placeholder="Bank ref (optional)">
           <button class="py-btn-paid" data-id="${p._id}" data-action="paid">Mark Paid</button>
           <button class="py-btn-reject" data-id="${p._id}" data-action="rejected">Reject</button>
         </div>`
      : p.status === 'paid'
        ? `<button class="py-btn-reject" data-id="${p._id}" data-resend="1">Resend email</button>`
        : '—';

    return `<tr>
      <td><strong>${escHtml(storeName)}</strong><br><small style="color:#6b7280">${escHtml(email)}</small>${transferBadge}</td>
      <td class="py-num"><strong>£${Number(p.amount).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>${estimate}</td>
      <td><span class="py-status ${escHtml(p.status)}">${escHtml(p.status)}</span></td>
      <td>${fmtDate(p.requestedAt)}</td>
      <td>${processedDate}</td>
      <td>${escHtml(reference)}</td>
      <td>${action}</td>
    </tr>`;
  }).join('');
}

/* ======================================================
   TAB SWITCHING (status and period are two separate groups,
   distinguished by which data attribute the button carries)
====================================================== */
document.querySelectorAll('.py-tab-btn[data-status]').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.py-tab-btn[data-status]').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    currentStatus = btn.dataset.status;
    loadPayouts();
  });
});

document.querySelectorAll('.py-tab-btn[data-period]').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.py-tab-btn[data-period]').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    currentPeriod = btn.dataset.period;
    loadPayouts();
  });
});

/* ======================================================
   SEARCH (debounced)
====================================================== */
document.getElementById('py-search')?.addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(loadPayouts, 300);
});

/* ======================================================
   RUN PAYOUT WORKER
====================================================== */
document.getElementById('btn-run-worker')?.addEventListener('click', async () => {
  const btn = document.getElementById('btn-run-worker');
  const msg = document.getElementById('py-worker-msg');
  btn.disabled = true;
  msg.textContent = 'Running…';
  try {
    const res = await authFetch(`${API}/admin/vendors/payouts/run-worker`, { method: 'POST' });
    const data = await res.json();
    if (!res.ok) {
      msg.textContent = data.error || 'Failed to run worker';
    } else {
      msg.textContent = `Checked ${data.checked}, paid ${data.paid}, skipped ${data.skipped}, errors ${data.errors}`;
      loadPayouts();
      loadSummary();
    }
  } catch (err) {
    msg.textContent = 'Network error';
  } finally {
    btn.disabled = false;
  }
});

/* ======================================================
   APPROVE / REJECT (event delegation)
====================================================== */
document.getElementById('py-table-body')?.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-action]');
  if (!btn) return;

  const id = btn.dataset.id;
  const action = btn.dataset.action;
  const row = btn.closest('tr');
  const ref = row?.querySelector('.py-ref-input')?.value?.trim() || '';

  const label = action === 'paid' ? 'Mark this payout as paid?' : 'Reject this payout request?';
  if (!await window.showConfirm(label)) return;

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
      window.showAlert(data.error || 'Action failed');
      btn.disabled = false;
      return;
    }
    loadPayouts();
    loadSummary();
  } catch (err) {
    window.showAlert('Network error');
    btn.disabled = false;
  }
});

/* ======================================================
   RESEND PAYOUT CONFIRMATION EMAIL
====================================================== */
document.getElementById('py-table-body')?.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-resend]');
  if (!btn) return;

  const id = btn.dataset.id;
  btn.disabled = true;
  const original = btn.textContent;
  btn.textContent = 'Sending…';
  try {
    const res = await authFetch(`${API}/admin/vendors/payouts/${id}/resend-email`, { method: 'POST' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      window.showAlert(`Email failed to send: ${data.error || 'unknown error'}`);
      btn.textContent = original;
      btn.disabled = false;
      return;
    }
    window.showAlert(`Email sent to ${data.sentTo}`);
    btn.textContent = original;
    btn.disabled = false;
  } catch (err) {
    window.showAlert('Network error');
    btn.textContent = original;
    btn.disabled = false;
  }
});

/* ======================================================
   CSV EXPORT
====================================================== */
document.getElementById('btn-export-csv')?.addEventListener('click', () => {
  if (currentStatus === 'available') {
    if (!availRows.length) { window.showAlert('No data to export.'); return; }
    const head = ['Seller', 'Email', 'Available (£)', 'Requested (£)', 'Clearing (£)', 'Reserve (£)', 'Payouts set up', 'Under minimum'];
    const lines = availRows.map(s => [`"${(s.storeName || '').replace(/"/g, '""')}"`, s.email || '', s.available.toFixed(2), s.requested.toFixed(2), s.clearing.toFixed(2), s.reserve.toFixed(2), s.payoutReady ? 'yes' : 'no', s.belowMinimum ? 'yes' : 'no'].join(','));
    const blob = new Blob([[head.join(','), ...lines].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sellers-available-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    return;
  }
  if (!lastPayouts.length && !availableForAll().length) {
    window.showAlert('No data to export.');
    return;
  }

  const header = ['Vendor', 'Email', 'Amount (£)', 'Status', 'Requested', 'Processed', 'Reference'];
  const availCsv = availableForAll().map(s => [`"${(s.storeName || '').replace(/"/g, '""')}"`, s.email || '', s.available.toFixed(2), 'available', '', '', ''].join(','));
  const rows = lastPayouts.map((p) => {
    const vendor = p.vendorId || {};
    return [
      `"${vendor.storeName || ''}"`,
      vendor.userId?.email || '',
      Number(p.amount).toFixed(2),
      p.status,
      p.requestedAt ? new Date(p.requestedAt).toISOString().slice(0, 10) : '',
      (p.paidAt || p.updatedAt) ? new Date(p.paidAt || p.updatedAt).toISOString().slice(0, 10) : '',
      `"${p.reference || p.stripeTransferId || ''}"`,
    ].join(',');
  });

  const csv = [header.join(','), ...availCsv, ...rows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `payouts-${currentStatus}-${currentPeriod}-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
});

/* ======================================================
   MANUAL PAYOUT OVERRIDE (below the £20 minimum)
====================================================== */
let manualSelectedVendor = null;
let manualSearchTimer = null;

document.getElementById('py-manual-toggle')?.addEventListener('click', () => {
  document.getElementById('py-manual-panel')?.classList.toggle('is-open');
});

document.getElementById('py-manual-search')?.addEventListener('input', (e) => {
  clearTimeout(manualSearchTimer);
  const term = e.target.value.trim();
  const resultsEl = document.getElementById('py-manual-results');
  if (!term) {
    resultsEl.classList.remove('is-open');
    resultsEl.innerHTML = '';
    return;
  }
  manualSearchTimer = setTimeout(async () => {
    try {
      const res = await authFetch(`${API}/admin/vendors?q=${encodeURIComponent(term)}`);
      if (!res.ok) return;
      const data = await res.json();
      const vendors = (data.vendors || []).slice(0, 8);
      if (!vendors.length) {
        resultsEl.innerHTML = '<div class="py-manual-result-item" style="color:#9ca3af">No vendors found</div>';
        resultsEl.classList.add('is-open');
        return;
      }
      resultsEl.innerHTML = vendors.map(v =>
        `<div class="py-manual-result-item" data-id="${v._id}" data-name="${escHtml(v.storeName || '')}" data-email="${escHtml(v.userId?.email || '')}">
          <strong>${escHtml(v.storeName || '—')}</strong>
          <small>${escHtml(v.userId?.email || '—')}</small>
        </div>`
      ).join('');
      resultsEl.classList.add('is-open');
    } catch (err) {
      console.error('Vendor search error:', err);
    }
  }, 300);
});

document.getElementById('py-manual-results')?.addEventListener('click', (e) => {
  const item = e.target.closest('[data-id]');
  if (!item) return;
  manualSelectedVendor = { id: item.dataset.id, name: item.dataset.name, email: item.dataset.email };

  const selectedEl = document.getElementById('py-manual-selected');
  selectedEl.textContent = `Selected: ${manualSelectedVendor.name} (${manualSelectedVendor.email})`;
  selectedEl.classList.add('is-open');

  document.getElementById('py-manual-results').classList.remove('is-open');
  document.getElementById('py-manual-search').value = '';
  document.getElementById('py-manual-submit').disabled = false;
});

document.getElementById('py-manual-submit')?.addEventListener('click', async () => {
  if (!manualSelectedVendor) return;
  const btn = document.getElementById('py-manual-submit');
  const msg = document.getElementById('py-manual-msg');
  const note = document.getElementById('py-manual-note-input')?.value?.trim() || '';

  const confirmed = await window.showConfirm(`Create a manual payout for ${manualSelectedVendor.name}'s full current balance?`);
  if (!confirmed) return;

  btn.disabled = true;
  msg.textContent = 'Creating…';
  try {
    const res = await authFetch(`${API}/admin/vendors/payouts/manual`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ vendorId: manualSelectedVendor.id, note }),
    });
    const data = await res.json();
    if (!res.ok) {
      msg.textContent = data.error || 'Failed to create payout';
      btn.disabled = false;
      return;
    }
    msg.textContent = `Created — £${Number(data.payout.amount).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} payout request added below.`;
    manualSelectedVendor = null;
    document.getElementById('py-manual-selected').classList.remove('is-open');
    document.getElementById('py-manual-note-input').value = '';
    btn.disabled = true;
    // Switch to the Requested tab so the new request is immediately visible
    document.querySelectorAll('.py-tab-btn[data-status]').forEach(b => b.classList.remove('active'));
    document.querySelector('.py-tab-btn[data-status="requested"]')?.classList.add('active');
    currentStatus = 'requested';
    loadPayouts();
    loadSummary();
  } catch (err) {
    msg.textContent = 'Network error';
    btn.disabled = false;
  }
});

/* ======================================================
   INIT
====================================================== */
loadPayouts();
loadSummary();
