// ======================================================
// VENDOR PAYOUTS — v3
// ======================================================

const API = window.API_BASE;

const PERIOD_LABELS = {
  all: 'All Time', today: 'Today', week: 'This Week',
  month: 'This Month', rolling12: 'Last 12 Months', year: 'Year to Date',
};
const PERIOD_SUBLABELS = {
  all: 'all time', today: 'today', week: 'this week',
  month: 'this month', rolling12: 'last 12 months', year: 'year to date',
};

function authFetch(url, opts = {}) {
  const token = localStorage.getItem('s4l_token');
  const headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  return fetch(url, { ...opts, credentials: 'include', headers });
}

// fmtVendorMoney (from vendor-currency-display.js) shows dollar-only for a
// US vendor, pound-only for everyone else — no plain fmt() left here.

async function load(period = 'all') {
  const wrap = document.getElementById('payouts-wrap');
  if (!wrap) return;
  const url = period && period !== 'all'
    ? `${API}/vendor/payouts?period=${encodeURIComponent(period)}`
    : `${API}/vendor/payouts`;
  try {
    const res = await authFetch(url);
    if (res.status === 401) {
      localStorage.setItem('postLoginRedirect', window.location.pathname + window.location.search);
      window.location.href = '/account/signin.html';
      return;
    }
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      wrap.innerHTML = `<p style="color:#b91c1c">${err.error || 'Failed to load payouts.'}</p>`;
      return;
    }
    const data = await res.json();
    render(data, wrap);
  } catch (err) {
    console.error('Payouts load error:', err);
    if (wrap) wrap.innerHTML = '<p style="color:#b91c1c">Failed to load payouts.</p>';
  }
}

function buildScheduleSection(schedule, dc) {
  if (!schedule || !schedule.length) return '';
  const rows = schedule.map(r => {
    const label = new Date(r.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
    return '<div style="display:flex;justify-content:space-between;align-items:center;padding:8px 12px;background:#fff;border-radius:6px;border:1px solid #fef3c7;font-size:0.88rem;margin-bottom:4px">'
      + '<span style="color:#374151;font-weight:500">' + label + '</span>'
      + '<span style="color:#059669;font-weight:700">+' + fmtVendorMoney(r.amount, dc) + '</span>'
      + '</div>';
  }).join('');
  return '<div style="background:#fffbeb;border:1px solid #fde68a;border-radius:10px;padding:16px 20px;margin-bottom:24px">'
    + '<div style="font-size:0.9rem;font-weight:700;color:#92400e;margin-bottom:4px">Upcoming Reserve Releases</div>'
    + '<p style="font-size:0.78rem;color:#b45309;margin:0 0 12px">Your 10% reserve releases automatically — here\'s exactly when each amount becomes available:</p>'
    + rows
    + '</div>';
}

function buildReleasedHistorySection(schedule, dc) {
  if (!schedule || !schedule.length) return '';
  const rows = schedule.map(r => {
    const label = new Date(r.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
    return '<div style="display:flex;justify-content:space-between;align-items:center;padding:8px 12px;background:#fff;border-radius:6px;border:1px solid #bbf7d0;font-size:0.88rem;margin-bottom:4px">'
      + '<span style="color:#374151;font-weight:500">' + label + '</span>'
      + '<span style="color:#059669;font-weight:700">+' + fmtVendorMoney(r.amount, dc) + '</span>'
      + '</div>';
  }).join('');
  return '<div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:10px;padding:16px 20px;margin-bottom:24px">'
    + '<div style="font-size:0.9rem;font-weight:700;color:#166534;margin-bottom:4px">Released Reserves</div>'
    + '<p style="font-size:0.78rem;color:#15803d;margin:0 0 12px">Already released into your available balance:</p>'
    + rows
    + '</div>';
}

function render(data, wrap) {
  const b = data;
  const dc = data.displayCurrency;
  const payouts = data.payouts || [];
  const period = data.period || 'all';
  const ps = data.periodStats;
  const subLabel = PERIOD_SUBLABELS[period] || 'all time';

  const holdDays = data.holdDays || 30;
  const holdLabel = holdDays < 1/24
    ? `${Math.round(holdDays * 24 * 60)} minute${Math.round(holdDays * 24 * 60) !== 1 ? 's' : ''}`
    : holdDays < 1
    ? `${Math.round(holdDays * 24)} hour${Math.round(holdDays * 24) !== 1 ? 's' : ''}`
    : `${holdDays} day${holdDays !== 1 ? 's' : ''}`;
  const nextDate = data.nextClearanceDate
    ? new Date(data.nextClearanceDate).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
    : null;

  const holdNote = b.pendingBalance === 0 && nextDate
    ? `<p style="font-size:12px;color:#6b7280;margin:8px 0 0">
        Funds are held for ${holdLabel} after delivery. Next release: <strong>${nextDate}</strong>.
       </p>`
    : b.pendingBalance === 0
    ? `<p style="font-size:12px;color:#6b7280;margin:8px 0 0">
        No delivered orders yet. Funds are released ${holdLabel} after delivery.
       </p>`
    : '';

  const hmrcBlocked = data.reportingStatus === 'required' && !data.taxInfoCompletedAt;

  const requestSection = data.hasPendingRequest
    ? `<div class="payout-pending-note">
        You have a payout request pending. Once processed by admin it will appear in the history below.
       </div>`
    : hmrcBlocked
    ? `<div class="payout-request-box">
        <h3>Request a Payout</h3>
        <div style="background:#fef2f2;border-left:4px solid #ef4444;border-radius:6px;padding:12px 16px;margin-bottom:14px;font-size:13px;color:#991b1b">
          <strong>Payout requests are paused.</strong> Your store has crossed the HMRC reporting threshold and you must submit your tax information before requesting a payout.
          <a href="/account/vendor/settings.html" style="display:block;margin-top:6px;color:#7f1d1d;font-weight:600;text-decoration:underline">Submit tax information in Settings →</a>
        </div>
        <button type="button" class="payout-request-btn" disabled title="Submit your tax information to unlock payouts">
          Request ${fmtVendorMoney(b.pendingBalance, dc)}
        </button>
       </div>`
    : `<div class="payout-request-box">
        <h3>Request a Payout</h3>
        <p style="font-size:13px;color:#374151;margin:0 0 12px">
          Available balance: <strong>${fmtVendorMoney(b.pendingBalance, dc)}</strong>
          ${b.pendingBalance > 0 && b.pendingBalance < data.minimumPayout
            ? `<span style="color:#9ca3af;margin-left:6px">(minimum ${fmtVendorMoney(data.minimumPayout, dc)})</span>`
            : ''}
        </p>
        <button type="button" class="payout-request-btn" id="request-btn"
          ${b.pendingBalance < data.minimumPayout ? 'disabled' : ''}>
          Request ${fmtVendorMoney(b.pendingBalance, dc)}
        </button>
        ${holdNote}
        <div class="payout-msg" id="payout-msg"></div>
       </div>`;

  const historyRows = payouts.length
    ? payouts.map(p => {
        const date = new Date(p.requestedAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
        const paidDate = p.paidAt ? new Date(p.paidAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
        // A 'paid' payout has its REAL transferred currency/amount stored —
        // use that instead of re-estimating at today's (possibly different) rate.
        const amountDisplay = p.status === 'paid' && p.payoutCurrency && p.payoutCurrency !== 'GBP'
          ? fmtVendorMoney(p.amount, { currency: p.payoutCurrency, rate: p.payoutAmount / p.amount })
          : fmtVendorMoney(p.amount, dc);
        // Context, not a literal earmark — balance is pooled, so this is how
        // much reserve released between this payout and the previous one,
        // not "these specific funds".
        const reserveNote = p.reserveReleasedSinceLastPayout > 0
          ? `<div style="font-size:11px;color:#b45309;margin-top:2px">incl. ${fmtVendorMoney(p.reserveReleasedSinceLastPayout, dc)} from reserve</div>`
          : '';
        return `<tr>
          <td>${date}</td>
          <td><strong>${amountDisplay}</strong>${reserveNote}</td>
          <td><span class="payout-status ${p.status}">${p.status}</span></td>
          <td>${paidDate}</td>
          <td style="font-size:11px;color:#6b7280">${p.reference || '—'}</td>
        </tr>`;
      }).join('')
    : `<tr><td colspan="5" class="payout-empty">${period === 'all' ? 'No payout history yet.' : `No payouts ${subLabel}.`}</td></tr>`;

  // Net sales + commission are period-sensitive; reserve is always an all-time total
  const netSalesVal   = ps ? ps.netAfterFees   : b.netAfterFeesAllTime;
  const commissionVal = ps ? ps.commissionPaid : b.commissionAllTime;
  const reserveReleasedVal = ps ? ps.reserveReleased : b.lifetimeReserveReleased;
  const paidOutVal         = ps ? ps.paidOut         : b.totalPaidOut;

  const fs = b.foundingSeller;
  const foundingRatePct = fs ? Math.round(fs.rate * 100) : 0;
  const foundingJoinedText = fs?.joinedAt
    ? ` Joined the program ${new Date(fs.joinedAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}.`
    : '';
  const foundingBannerHtml = fs?.active
    ? `<div class="txn-founding-banner"><svg class="s4l-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-4px;flex-shrink:0;"><circle cx="12" cy="8" r="5"/><path d="M9 12.5L7 21l5-3 5 3-2-8.5"/></svg> Founding Seller — ${foundingRatePct === 0 ? "you're paying 0% platform fee" : `you're paying a discounted ${foundingRatePct}% platform fee`}. ${fs.remaining} free sale${fs.remaining !== 1 ? 's' : ''} left (${fs.used}/${fs.limit} used, normally ${Math.round(b.normalCommissionRate * 100)}%).${foundingJoinedText}</div>`
    : fs?.enrolled
      ? `<div class="txn-founding-banner">Your Founding Seller sales have all been used (${fs.used}/${fs.limit}) — the normal ${Math.round(b.normalCommissionRate * 100)}% rate now applies.${foundingJoinedText}</div>`
      : '';

  wrap.innerHTML = `
    ${foundingBannerHtml}
    <div class="payout-cards">
      <div class="payout-card">
        <div class="payout-card-label">Available</div>
        <div class="payout-card-value highlight">${fmtVendorMoney(b.pendingBalance, dc)}</div>
        <div class="payout-card-sub">ready to request</div>
      </div>
      <div class="payout-card">
        <div class="payout-card-label">Net Sales</div>
        <div class="payout-card-value">${fmtVendorMoney(netSalesVal, dc)}</div>
        <div class="payout-card-sub">${subLabel}, after commission</div>
      </div>
      <div class="payout-card">
        <div class="payout-card-label">Shipping Collected</div>
        <div class="payout-card-value">${fmtVendorMoney(b.shippingAllTime || 0, dc)}</div>
        <div class="payout-card-sub">all time, passes through to you</div>
      </div>
      <div class="payout-card">
        <div class="payout-card-label">Total Paid Out</div>
        <div class="payout-card-value">${fmtVendorMoney(b.totalPaidOut, dc)}</div>
        <div class="payout-card-sub">received so far</div>
      </div>
      <div class="payout-card">
        <div class="payout-card-label">Commission Paid</div>
        <div class="payout-card-value negative">${fmtVendorMoney(commissionVal, dc)}</div>
        <div class="payout-card-sub">platform fee, ${subLabel}</div>
      </div>
      ${b.vendorType === 'casual' ? `
      <div class="payout-card">
        <div class="payout-card-label">Your Rate</div>
        <div class="payout-card-value" style="${fs?.active ? 'color:#854d0e' : ''}">${fs?.active ? (foundingRatePct === 0 ? `Free ${window.s4lIcon ? window.s4lIcon('award') : ''}` : `${foundingRatePct}% ${window.s4lIcon ? window.s4lIcon('award') : ''}`) : Math.round((b.commissionRate || 0.08) * 100) + '%'}</div>
        <div class="payout-card-sub">${fs?.active ? `${fs.remaining} free sale${fs.remaining !== 1 ? 's' : ''} left` : 'current platform fee'}</div>
      </div>` : ''}
      <div class="payout-card">
        <div class="payout-card-label">In Reserve</div>
        <div class="payout-card-value" style="color:#f59e0b">${fmtVendorMoney(b.reservedBalance, dc)}</div>
        <div class="payout-card-sub">current total · releases at 90 days</div>
      </div>
      <div class="payout-card">
        <div class="payout-card-label">Reserve Released</div>
        <div class="payout-card-value" style="color:#059669">${fmtVendorMoney(reserveReleasedVal, dc)}</div>
        <div class="payout-card-sub">${subLabel}</div>
      </div>
      <div class="payout-card">
        <div class="payout-card-label">Paid Out</div>
        <div class="payout-card-value">${fmtVendorMoney(paidOutVal, dc)}</div>
        <div class="payout-card-sub">${subLabel}</div>
      </div>
      ${b.vendorType === 'casual' ? `
      <div class="payout-card">
        <div class="payout-card-label">Reserve Rate</div>
        <div class="payout-card-value">${Math.round((b.reserveRate || 0.10) * 100)}%</div>
        <div class="payout-card-sub">current reserve hold${b.trustedSeller ? ' · <svg class="s4l-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-4px;flex-shrink:0;"><path d="M5 13l4 4L19 7"/></svg> Trusted' : ''}</div>
      </div>` : ''}
    </div>

    ${requestSection}

    ${buildScheduleSection(b.reserveSchedule, dc)}

    ${buildReleasedHistorySection(b.releasedReserveSchedule, dc)}

    <div class="payout-history-title">Payout History</div>
    <div class="filter-count">${data.payoutsTotal ?? payouts.length} payout${(data.payoutsTotal ?? payouts.length) === 1 ? '' : 's'}</div>
    <table class="payout-table">
      <thead>
        <tr>
          <th>Requested</th>
          <th>Amount</th>
          <th>Status</th>
          <th>Paid On</th>
          <th>Reference</th>
        </tr>
      </thead>
      <tbody>${historyRows}</tbody>
    </table>
  `;

  const btn = document.getElementById('request-btn');
  if (btn) {
    btn.addEventListener('click', async () => {
      if (!await showConfirm(`Request a payout of ${fmtVendorMoney(b.pendingBalance, dc)}?`)) return;
      btn.disabled = true;
      btn.textContent = 'Requesting…';
      const msgEl = document.getElementById('payout-msg');
      try {
        const res = await authFetch(`${API}/vendor/payouts/request`, { method: 'POST' });
        const json = await res.json();
        if (!res.ok) {
          msgEl.textContent = json.error || 'Request failed.';
          msgEl.className = 'payout-msg error';
          btn.disabled = false;
          btn.textContent = `Request ${fmtVendorMoney(b.pendingBalance, dc)}`;
        } else {
          msgEl.textContent = 'Payout request submitted. Admin will process it shortly.';
          msgEl.className = 'payout-msg success';
          const activePeriod = document.querySelector('.period-btn.active')?.dataset.period || 'all';
          setTimeout(() => load(activePeriod), 1500);
        }
      } catch {
        msgEl.textContent = 'Network error.';
        msgEl.className = 'payout-msg error';
        btn.disabled = false;
        btn.textContent = `Request ${fmtVendorMoney(b.pendingBalance, dc)}`;
      }
    });
  }
}

// Wire up period filter buttons (the bar is sticky — see .txn-filter-sticky
// in vendor.css — so it stays visible without needing a second copy further
// down the page).
document.addEventListener('click', e => {
  const btn = e.target.closest('.period-btn');
  if (!btn) return;
  const period = btn.dataset.period;
  document.querySelectorAll('.period-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.period === period);
  });
  load(period);
});

load();
