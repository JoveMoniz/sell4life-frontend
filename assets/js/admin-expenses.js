// ======================================================
// ADMIN PLATFORM EXPENSES
// ======================================================

const API = window.API_BASE;
let currentPeriod = 'all';

function authFetch(url, opts = {}) {
  const token = localStorage.getItem('s4l_token');
  const headers = { ...(opts.headers || {}) };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  return fetch(url, { ...opts, credentials: 'include', headers });
}

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => `£${Number(n || 0).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function fmtDate(d) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

const TYPE_LABELS = {
  goodwill_refund: 'Goodwill Refund',
  stripe_refund_fee_loss: 'Stripe Fee (Refund)',
  dispute_fee: 'Dispute Fee',
  other: 'Other',
};

/* ======================================================
   LOAD
====================================================== */
async function loadExpenses() {
  const tbody = $('ex-table-body');
  if (tbody) tbody.innerHTML = '<tr><td colspan="7" class="ex-loading">Loading…</td></tr>';

  try {
    const params = new URLSearchParams({ period: currentPeriod });
    const res = await authFetch(`${API}/admin/expenses?${params.toString()}`);

    if (res.status === 401 || res.status === 403) {
      localStorage.setItem('postLoginRedirect', window.location.pathname + window.location.search);
      window.location.href = '/account/admin/signin.html';
      return;
    }
    if (!res.ok) throw new Error('Failed to load expenses');
    const data = await res.json();

    $('ex-grand-total').textContent = money(data.grandTotal);
    for (const type of ['goodwill_refund', 'stripe_refund_fee_loss', 'dispute_fee', 'other']) {
      $(`ex-total-${type}`).textContent = money(data.totals[type]);
      const count = data.counts[type] || 0;
      $(`ex-count-${type}`).textContent = `${count} entr${count === 1 ? 'y' : 'ies'}`;
    }

    renderTable(data.entries || []);

    const countEl = $('filterCount');
    if (countEl) {
      const n = Object.values(data.counts || {}).reduce((s, v) => s + v, 0);
      countEl.textContent = `${n} entr${n === 1 ? 'y' : 'ies'}`;
    }
  } catch (err) {
    console.error(err);
    if (tbody) tbody.innerHTML = '<tr><td colspan="7" class="ex-empty">Failed to load</td></tr>';
  }
}

function renderTable(entries) {
  const tbody = $('ex-table-body');
  if (!tbody) return;
  if (!entries.length) {
    tbody.innerHTML = '<tr><td colspan="7" class="ex-empty">No expenses in this period</td></tr>';
    return;
  }

  tbody.innerHTML = entries.map((e) => `
    <tr>
      <td>${fmtDate(e.occurredAt)}</td>
      <td><span class="ex-type-pill ${esc(e.type)}">${esc(TYPE_LABELS[e.type] || e.type)}</span></td>
      <td class="ex-num">${money(e.amount)}</td>
      <td>${e.orderShortId ? esc(e.orderShortId) : (e.orderId ? esc(String(e.orderId).slice(-8).toUpperCase()) : '—')}</td>
      <td>${e.vendorName ? esc(e.vendorName) : '—'}</td>
      <td>${esc(e.note) || '—'}</td>
      <td>${e.recordedByEmail ? esc(e.recordedByEmail) : '—'}</td>
    </tr>`).join('');
}

/* ======================================================
   PERIOD TABS
====================================================== */
document.querySelectorAll('.ex-tab-btn[data-period]').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.ex-tab-btn[data-period]').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    currentPeriod = btn.dataset.period;
    loadExpenses();
  });
});

/* ======================================================
   BACKFILL HISTORICAL DATA
====================================================== */
$('ex-backfill-btn')?.addEventListener('click', async () => {
  const btn = $('ex-backfill-btn');
  const msg = $('ex-backfill-msg');
  btn.disabled = true;
  msg.textContent = 'Running…';
  msg.style.color = '#6b7280';
  try {
    const res = await authFetch(`${API}/admin/expenses/backfill`, { method: 'POST' });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Backfill failed');

    msg.textContent = `Done — ${data.created} new entr${data.created === 1 ? 'y' : 'ies'} added (checked ${data.checked.stripeFeeChecked} refunded orders, ${data.checked.goodwillChecked} goodwill items, ${data.checked.disputeChecked} disputes).`;
    msg.style.color = '#166534';
    await loadExpenses();
  } catch (err) {
    msg.textContent = err.message;
    msg.style.color = '#b91c1c';
  } finally {
    btn.disabled = false;
  }
});

/* ======================================================
   MANUAL "OTHER" ENTRY
====================================================== */
$('ex-manual-toggle')?.addEventListener('click', () => {
  $('ex-manual-panel').classList.toggle('is-open');
});

$('ex-manual-submit')?.addEventListener('click', async () => {
  const btn = $('ex-manual-submit');
  const msg = $('ex-manual-msg');
  const amount = Number($('ex-manual-amount').value);
  const note = $('ex-manual-note-input').value.trim();

  if (!(amount > 0)) {
    msg.textContent = 'Enter a valid amount';
    msg.style.color = '#b91c1c';
    return;
  }
  if (!note) {
    msg.textContent = 'A note is required';
    msg.style.color = '#b91c1c';
    return;
  }

  btn.disabled = true;
  msg.textContent = '';
  try {
    const res = await authFetch(`${API}/admin/expenses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount, note }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to log cost');

    msg.textContent = 'Logged';
    msg.style.color = '#166534';
    $('ex-manual-amount').value = '';
    $('ex-manual-note-input').value = '';
    $('ex-manual-panel').classList.remove('is-open');
    await loadExpenses();
  } catch (err) {
    msg.textContent = err.message;
    msg.style.color = '#b91c1c';
  } finally {
    btn.disabled = false;
  }
});

loadExpenses();
