// ======================================================
// ADMIN PLATFORM FINANCIALS
// ======================================================

const API = window.API_BASE;
let currentPeriod = 'all';
let lastVendors = [];

function authFetch(url, opts = {}) {
  const token = localStorage.getItem('s4l_token');
  const headers = { ...(opts.headers || {}) };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  return fetch(url, { ...opts, credentials: 'include', headers });
}

function fmt(n) {
  return '£' + Number(n || 0).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/* ======================================================
   LOAD FINANCIALS
====================================================== */
async function loadFinancials(period = 'all') {
  const cardsEl = document.getElementById('fin-cards');
  const tableEl = document.getElementById('fin-vendor-table');
  const countEl = document.getElementById('vendor-count');

  if (cardsEl) cardsEl.innerHTML = '<div class="fin-loading">Loading…</div>';
  if (tableEl) tableEl.innerHTML = '<tr><td colspan="9" class="fin-loading">Loading…</td></tr>';

  try {
    const url = `${API}/admin/vendors/financials${period !== 'all' ? '?period=' + period : ''}`;
    const res = await authFetch(url);

    if (res.status === 401 || res.status === 403) {
      localStorage.setItem('postLoginRedirect', window.location.pathname + window.location.search);
      window.location.href = '/account/admin/signin.html';
      return;
    }

    const data = await res.json();
    const s = data.summary || {};
    lastVendors = data.vendors || [];

    renderCards(s);
    renderVendorTable(lastVendors);
    if (countEl)
      countEl.textContent = `${lastVendors.length} vendor${lastVendors.length !== 1 ? 's' : ''}`;
  } catch (err) {
    console.error('Financials load error:', err);
    if (cardsEl) cardsEl.innerHTML = '<div class="fin-loading">Failed to load data</div>';
  }
}

/* ======================================================
   SUMMARY CARDS
====================================================== */
function renderCards(s) {
  const el = document.getElementById('fin-cards');
  if (!el) return;

  const profit = Number(s.netProfit || 0);
  const profitClass = profit >= 0 ? 'positive' : 'negative';
  const effectiveRate =
    s.totalGross > 0
      ? ((Number(s.totalCommission) / Number(s.totalGross)) * 100).toFixed(1).replace(/\.0$/, '')
      : 0;

  el.innerHTML = `
    <div class="fin-card">
      <div class="fin-card-label">Gross Sales</div>
      <div class="fin-card-value">${fmt(s.totalGross)}</div>
      <div class="fin-card-sub">${s.orderCount || 0} paid orders · products only</div>
    </div>
    <div class="fin-card">
      <div class="fin-card-label">Total Shipping</div>
      <div class="fin-card-value">${fmt(s.totalShipping)}</div>
      <div class="fin-card-sub">paid by buyers · passes to vendors</div>
    </div>
    <div class="fin-card">
      <div class="fin-card-label">Total Refunds</div>
      <div class="fin-card-value negative">${fmt(s.totalRefunds)}</div>
      <div class="fin-card-sub">returned to buyers</div>
    </div>
    <div class="fin-card">
      <div class="fin-card-label">Goodwill Refunds (Platform-Paid)</div>
      <div class="fin-card-value negative">${fmt(s.totalGoodwillPlatform)}</div>
      <div class="fin-card-sub">${Number(s.totalGoodwillVendor) > 0 ? `+ ${fmt(s.totalGoodwillVendor)} vendor-paid goodwill` : 'absorbed by Sell4Life, not vendors'}</div>
    </div>
    <div class="fin-card">
      <div class="fin-card-label">Platform Revenue</div>
      <div class="fin-card-value positive">${fmt(s.totalCommission)}</div>
      <div class="fin-card-sub">${effectiveRate}% effective commission</div>
    </div>
    <div class="fin-card">
      <div class="fin-card-label">Stripe Costs</div>
      <div class="fin-card-value negative">${fmt(s.totalStripe)}</div>
      <div class="fin-card-sub">paid to Stripe${Number(s.totalStripeOnRefundedOrders) > 0 ? ` · ${fmt(s.totalStripeOnRefundedOrders)} on refunded/cancelled orders` : ''}</div>
    </div>
    <div class="fin-card">
      <div class="fin-card-label">Net Profit</div>
      <div class="fin-card-value ${profitClass}">${fmt(s.netProfit)}</div>
      <div class="fin-card-sub">revenue − Stripe − platform goodwill</div>
    </div>
    <div class="fin-card">
      <div class="fin-card-label">Payouts Pending</div>
      <div class="fin-card-value ${s.pendingCount > 0 ? 'warn' : ''}">${fmt(s.pendingPayouts)}</div>
      <div class="fin-card-sub">${s.pendingCount || 0} request${s.pendingCount !== 1 ? 's' : ''} awaiting</div>
    </div>
    <div class="fin-card">
      <div class="fin-card-label">Total Paid Out</div>
      <div class="fin-card-value">${fmt(s.paidPayouts)}</div>
      <div class="fin-card-sub">sent to vendors</div>
    </div>
    <div class="fin-card">
      <div class="fin-card-label">Active Vendors</div>
      <div class="fin-card-value">${s.vendorCount || 0}</div>
      <div class="fin-card-sub">with paid orders</div>
    </div>
    <div class="fin-card">
      <div class="fin-card-label">Funds in Reserve</div>
      <div class="fin-card-value" style="color:#f59e0b">${fmt(s.totalReserved)}</div>
      <div class="fin-card-sub">10% held · releases at 90 days</div>
    </div>
    <div class="fin-card">
      <div class="fin-card-label">Founding Seller Sales</div>
      <div class="fin-card-value">${s.foundingFreeOrderCount || 0}</div>
      <div class="fin-card-sub">${fmt(s.foundingFreeGross)} gross · ${s.foundingSellersActiveCount || 0} seller${s.foundingSellersActiveCount === 1 ? '' : 's'} still in free window</div>
    </div>
    <div class="fin-card">
      <div class="fin-card-label">Founding Seller Fee Coverage</div>
      <div class="fin-card-value">${fmt(s.foundingFreeCommission)}</div>
      <div class="fin-card-sub">collected from free-window sales to cover Stripe's cut — 0% platform margin on these</div>
    </div>
  `;
}

/* ======================================================
   VENDOR TABLE
====================================================== */
function renderVendorTable(vendors) {
  const tbody = document.getElementById('fin-vendor-table');
  if (!tbody) return;

  if (!vendors.length) {
    tbody.innerHTML =
      '<tr><td colspan="9" class="fin-loading">No vendor data for this period</td></tr>';
    return;
  }

  tbody.innerHTML = vendors
    .map((v) => {
      const statusCls =
        v.status === 'approved' ? 'approved' : v.status === 'suspended' ? 'suspended' : 'pending';
      const vatBadge = v.vatRegistered
        ? '<span style="font-size:10px;background:#dbeafe;color:#1d4ed8;padding:1px 5px;border-radius:8px;margin-left:4px">VAT</span>'
        : '';
      const tierColors = {
        casual: '#6b7280',
        refurbished: '#0369a1',
        professional: '#e07b00',
        enterprise: '#7c3aed',
      };
      const tierBg = {
        casual: '#f3f4f6',
        refurbished: '#e0f2fe',
        professional: '#fff3e0',
        enterprise: '#ede9fe',
      };
      const tier = v.type || 'casual';
      const tierBadge = `<span style="font-size:10px;background:${tierBg[tier] || '#f3f4f6'};color:${tierColors[tier] || '#6b7280'};padding:1px 6px;border-radius:8px;margin-left:4px;text-transform:capitalize">${tier}</span>`;
      const fs = v.foundingSeller;
      const foundingBadge = fs?.enrolled
        ? `<span style="font-size:10px;background:#fef3c7;color:#92400e;padding:1px 6px;border-radius:8px;margin-left:4px" title="${fs.used}/${fs.limit} free sales used">${fs.active ? `Founding · ${fs.remaining} left` : 'Founding · used up'}</span>`
        : '';
      const reserveCell =
        v.reservedBalance > 0
          ? `<span style="color:#f59e0b;font-weight:600">${fmt(v.reservedBalance)}</span>`
          : `<span style="color:#9ca3af">${fmt(0)}</span>`;
      return `<tr>
      <td>
        <strong>${escHtml(v.storeName)}</strong>${vatBadge}${tierBadge}${foundingBadge}
        ${v.storeSlug ? `<div style="font-size:11px;color:#9ca3af">@${escHtml(v.storeSlug)}</div>` : ''}
      </td>
      <td style="color:#6b7280;font-size:12px">${escHtml(v.email)}</td>
      <td><span class="fin-status ${statusCls}">${escHtml(v.status)}</span></td>
      <td class="fin-num">${v.orderCount}</td>
      <td class="fin-num">${fmt(v.gross)}</td>
      <td class="fin-num" style="color:#b91c1c">${fmt(v.refunds)}</td>
      <td class="fin-num">${fmt(v.netToVendor)}</td>
      <td class="fin-num fin-commission">${fmt(v.commission)}</td>
      <td class="fin-num">${reserveCell}</td>
    </tr>`;
    })
    .join('');
}

/* ======================================================
   PERIOD FILTER
====================================================== */
document.addEventListener('click', (e) => {
  const btn = e.target.closest('.fin-period-btn');
  if (!btn) return;
  document.querySelectorAll('.fin-period-btn').forEach((b) => b.classList.remove('active'));
  btn.classList.add('active');
  currentPeriod = btn.dataset.period;
  loadFinancials(currentPeriod);
});

/* ======================================================
   CSV EXPORT
====================================================== */
document.addEventListener('click', (e) => {
  if (!e.target.closest('#btn-export-csv')) return;
  if (!lastVendors.length) {
    showAlert('No data to export.');
    return;
  }

  const header = [
    'Vendor',
    'Email',
    'Status',
    'VAT',
    'Orders',
    'Gross (£)',
    'Refunds (£)',
    'Net to Vendor (£)',
    'Commission (£)',
    'In Reserve (£)',
  ];
  const rows = lastVendors.map((v) =>
    [
      `"${v.storeName}"`,
      v.email,
      v.status,
      v.vatRegistered ? 'Yes' : 'No',
      v.orderCount,
      Number(v.gross).toFixed(2),
      Number(v.refunds).toFixed(2),
      Number(v.netToVendor).toFixed(2),
      Number(v.commission).toFixed(2),
      Number(v.reservedBalance || 0).toFixed(2),
    ].join(',')
  );

  const csv = [header.join(','), ...rows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const label = currentPeriod !== 'all' ? `-${currentPeriod}` : '';
  const a = document.createElement('a');
  a.href = url;
  a.download = `platform-financials${label}-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
});

/* ======================================================
   INIT
====================================================== */
loadFinancials();

const refreshEl = document.getElementById('fin-refresh-indicator');
if (refreshEl) refreshEl.textContent = '';
