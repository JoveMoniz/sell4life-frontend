// ======================================================
// VENDOR TRANSACTIONS LEDGER
// ======================================================

function authFetch(url, opts = {}) {
  const token = localStorage.getItem('s4l_token');
  const headers = { ...(opts.headers || {}) };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  return fetch(url, { ...opts, credentials: 'include', headers });
}

let currentPeriod = 'all';
let currentType = 'all';
let lastTransactions = [];
let lastRows = [];
let txnPage = 1;
const TXN_PER_PAGE = 25;
let txnDisplayCurrency = null; // set from /vendor/transactions, reused by row rendering

/* ======================================================
   LOAD TRANSACTIONS
====================================================== */
async function loadTransactions() {
  const tbody = document.getElementById('txn-body');
  if (!tbody) return;

  tbody.innerHTML = '<tr><td colspan="6" class="txn-loading">Loading...</td></tr>';

  try {
    const params = [];
    if (currentPeriod && currentPeriod !== 'all') params.push(`period=${currentPeriod}`);
    if (currentType && currentType !== 'all') params.push(`type=${currentType}`);

    const url = `${API_BASE}/vendor/transactions${params.length ? '?' + params.join('&') : ''}`;
    const res = await authFetch(url);

    if (!res.ok) {
      tbody.innerHTML = '<tr><td colspan="6">Failed to load transactions</td></tr>';
      return;
    }

    const data = await res.json();
    const txns = data.transactions || [];
    const summary = data.summary || {};
    const dc = data.displayCurrency;
    txnDisplayCurrency = dc;
    const reserveRate = Number(summary.reserveRate || 0.10);
    const commissionRate = Number(summary.commissionRate || 0.08);
    const commissionPct = Math.round(commissionRate * 100);

    const commissionLabelEl = document.getElementById('txn-commission-label');
    if (commissionLabelEl) commissionLabelEl.textContent = `Platform Fee (${commissionPct}%)`;

    lastTransactions = txns;

    const banner = document.getElementById('txn-truncation-banner');
    if (banner) {
      if (data.truncated) {
        banner.textContent = `Showing ${data.showing} of ${data.totalOrders} orders. Use period filters to narrow the range, or export CSV for complete data.`;
        banner.hidden = false;
      } else {
        banner.hidden = true;
      }
    }

    document.getElementById('txn-sales').textContent = fmtVendorMoney(summary.totalSales || 0, dc);
    document.getElementById('txn-refunds').textContent = fmtVendorMoney(summary.totalRefunds || 0, dc);

    const founding = summary.foundingSeller || null;

    const foundingRatePct = founding ? Math.round(founding.rate * 100) : 0;
    const foundingJoinedText = founding?.joinedAt
      ? ` Joined the program ${new Date(founding.joinedAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}.`
      : '';
    const foundingBanner = document.getElementById('txn-founding-banner');
    if (foundingBanner) {
      if (founding?.active) {
        foundingBanner.hidden = false;
        const rateNote = foundingRatePct === 0 ? "you're paying 0% platform commission" : `you're paying a discounted ${foundingRatePct}% platform commission`;
        const stripeNote = "Stripe's own payment-processing fee (currently ~1.4% + £0.20 per sale) is never waived and is already included in the Platform Fee figure below.";
        foundingBanner.innerHTML = `<svg class="s4l-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-4px;flex-shrink:0;"><circle cx="12" cy="8" r="5"/><path d="M9 12.5L7 21l5-3 5 3-2-8.5"/></svg> Founding Seller — ${rateNote}. ${stripeNote} ${founding.remaining} free sale${founding.remaining !== 1 ? 's' : ''} left (${founding.used}/${founding.limit} used, normally ${Math.round(summary.normalCommissionRate * 100)}%).${foundingJoinedText}`;
      } else if (founding?.enrolled) {
        foundingBanner.hidden = false;
        foundingBanner.textContent = `Your Founding Seller sales have all been used (${founding.used}/${founding.limit}) — the normal ${Math.round(summary.normalCommissionRate * 100)}% rate now applies.${foundingJoinedText}`;
      } else {
        foundingBanner.hidden = true;
      }
    }

    const rateEl = document.getElementById('txn-commission-rate');
    const rateCard = rateEl?.closest('.stat-card');
    if (rateEl) {
      rateEl.innerHTML = founding?.active
        ? (foundingRatePct === 0 ? `Free ${window.s4lIcon ? window.s4lIcon('award') : ''}` : `${foundingRatePct}% ${window.s4lIcon ? window.s4lIcon('award') : ''}`)
        : Math.round((summary.commissionRate || commissionRate) * 100) + '%';
      rateCard?.classList.toggle('txn-founding-active', !!founding?.active);
    }
    const resRateEl = document.getElementById('txn-reserve-rate');
    if (resRateEl) resRateEl.textContent = Math.round((summary.reserveRate || reserveRate) * 100) + '%';

    const feeEl = document.getElementById('txn-commission');
    if (feeEl) feeEl.textContent = fmtVendorMoney(summary.totalCommission || 0, dc);

    const feeSubEl = document.getElementById('txn-commission-sub');
    if (feeSubEl) {
      if (founding?.active) {
        feeSubEl.textContent = `${foundingRatePct}% + (1.4% + £0.20)`;
        feeSubEl.hidden = false;
      } else {
        feeSubEl.hidden = true;
      }
    }

    const shippingCard = document.getElementById('txn-shipping-card');
    const shippingEl   = document.getElementById('txn-shipping');
    if (shippingCard && shippingEl) {
      if (summary.totalShipping > 0) {
        shippingEl.textContent = fmtVendorMoney(summary.totalShipping, dc);
        shippingCard.hidden = false;
      } else {
        shippingCard.hidden = true;
      }
    }

    const vatCard = document.getElementById('txn-vat-card');
    const vatEl   = document.getElementById('txn-vat');
    if (vatCard && vatEl) {
      if (summary.vatRegistered) {
        vatEl.textContent = fmtVendorMoney(summary.totalVat || 0, dc);
        vatCard.hidden = false;
      } else {
        vatCard.hidden = true;
      }
    }

    const vatBar = document.getElementById('vat-status-bar');
    if (vatBar) vatBar.dataset.vatRegistered = String(summary.vatRegistered === true);
    updateVatStatusBar(summary);

    const net = Number(summary.netAfterFees ?? summary.net ?? 0);
    const netEl = document.getElementById('txn-net');
    netEl.textContent = fmtVendorMoney(net, dc);
    netEl.className = net < 0 ? 'txn-negative' : '';

    if (!txns.length) {
      tbody.innerHTML = '<tr><td colspan="6" class="txn-empty">No transactions for this period</td></tr>';
      lastRows = [];
      renderTxnPagination();
      return;
    }

    // Each entry = all <tr>s for one transaction (so pagination cuts cleanly between transactions)
    const rows = [];
    txns.forEach(t => {
      const date = new Date(t.date).toLocaleDateString('en-GB', {
        day: '2-digit', month: 'short', year: 'numeric',
      });

      const isSale = t.type === 'sale';
      const isChargeback = t.type === 'chargeback';
      const isPending = t.pending === true;

      let amountClass, amountSign, rowClass;
      if (isSale) {
        amountClass = 'txn-positive'; amountSign = '+'; rowClass = 'txn-row-sale';
      } else if (isChargeback && isPending) {
        amountClass = 'txn-chargeback-pending'; amountSign = ''; rowClass = 'txn-row-chargeback-pending';
      } else if (isChargeback) {
        amountClass = 'txn-negative'; amountSign = '-'; rowClass = 'txn-row-chargeback';
      } else if (isPending) {
        amountClass = 'txn-pending'; amountSign = '-'; rowClass = 'txn-row-refund txn-row-pending';
      } else {
        amountClass = 'txn-negative'; amountSign = '-'; rowClass = 'txn-row-refund';
      }

      const amount = fmtVendorMoney(Math.abs(t.amount) || 0, dc);
      const displayId = t.displayId || t.orderId;

      let dueByNote = '';
      if (isChargeback && isPending && t.evidenceDueBy) {
        const due = new Date(t.evidenceDueBy).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
        dueByNote = ` <span class="txn-chargeback-due">Evidence due ${due}</span>`;
      }

      const txnRows = [];
      txnRows.push(`
<tr class="txn-row ${rowClass}">
  <td class="txn-date">${date}</td>
  <td class="txn-order">
    <a href="/account/vendor/order-details.html?id=${t.orderId}">${displayId}</a>
  </td>
  <td class="txn-desc">${t.description || ''}${dueByNote}</td>
  <td class="txn-item">${t.itemName || '-'}</td>
  <td class="txn-qty">${t.qty != null ? t.qty : '-'}</td>
  <td class="txn-amount ${amountClass}">${isPending && isChargeback ? '<svg class="s4l-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-4px;flex-shrink:0;"><path d="M12 3l9 16H3L12 3z"/><path d="M12 10v4M12 17h.01"/></svg> pending' : amountSign + amount}</td>
</tr>`);

      if (isSale && t.foundingFree) {
        const rowPct = t.commissionRate != null ? Math.round(t.commissionRate * 100) : 0;
        const label = rowPct === 0
          ? `<svg class="s4l-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-4px;flex-shrink:0;"><circle cx="12" cy="8" r="5"/><path d="M9 12.5L7 21l5-3 5 3-2-8.5"/></svg> Founding Seller — platform fee waived`
          : `<svg class="s4l-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-4px;flex-shrink:0;"><circle cx="12" cy="8" r="5"/><path d="M9 12.5L7 21l5-3 5 3-2-8.5"/></svg> Founding Seller rate (${rowPct}%, discounted)`;
        txnRows.push(`
<tr class="txn-row txn-row-commission">
  <td class="txn-date"></td>
  <td class="txn-order"></td>
  <td class="txn-desc txn-commission-label" colspan="3" style="color:#854d0e">${label}</td>
  <td class="txn-amount txn-commission-amount">${Number(t.commission) > 0 ? '-' + fmtVendorMoney(t.commission, dc) : fmtVendorMoney(0, dc)}</td>
</tr>`);
      } else if (isSale && Number(t.commission) > 0) {
        const rowPct = t.commissionRate != null ? Math.round(t.commissionRate * 100) : commissionPct;
        txnRows.push(`
<tr class="txn-row txn-row-commission">
  <td class="txn-date"></td>
  <td class="txn-order"></td>
  <td class="txn-desc txn-commission-label" colspan="3">Platform fee (${rowPct}%)</td>
  <td class="txn-amount txn-commission-amount">-${fmtVendorMoney(t.commission, dc)}</td>
</tr>`);
      }

      if (isSale && Number(t.amount) > 0 && t.allDelivered) {
        const rowReserveRate = t.reserveRate != null ? t.reserveRate : reserveRate;
        const reserveAmt = Number((Math.abs(t.amount) * rowReserveRate).toFixed(2));
        const reservePct = Math.round(rowReserveRate * 100);
        txnRows.push(`
<tr class="txn-row txn-row-reserve">
  <td class="txn-date"></td>
  <td class="txn-order"></td>
  <td class="txn-desc txn-reserve-label" colspan="3">Reserve held (${reservePct}%) <span class="txn-reserve-note">releases at 90 days</span></td>
  <td class="txn-amount txn-reserve-amount">-${fmtVendorMoney(reserveAmt, dc)}</td>
</tr>`);
      } else if (isSale && Number(t.amount) > 0) {
        txnRows.push(`
<tr class="txn-row txn-row-reserve">
  <td class="txn-date"></td>
  <td class="txn-order"></td>
  <td class="txn-desc txn-reserve-label" colspan="3" style="color:#9ca3af">Hold &amp; reserve apply once delivered</td>
  <td class="txn-amount"></td>
</tr>`);
      }

      if (!isSale && Number(t.shippingKept) > 0) {
        txnRows.push(`
<tr class="txn-row txn-row-shipping">
  <td class="txn-date"></td>
  <td class="txn-order"></td>
  <td class="txn-desc txn-shipping-label" colspan="3">Shipping collected <span class="txn-stripe-note">non-refundable</span></td>
  <td class="txn-amount txn-shipping-amount">+${fmtVendorMoney(t.shippingKept, dc)}</td>
</tr>`);
      }

      if (!isSale && Number(t.shippingRefunded) > 0) {
        const withNote = t.type === 'cancelled' ? 'with the cancellation above' : 'with the return above';
        txnRows.push(`
<tr class="txn-row txn-row-shipping">
  <td class="txn-date"></td>
  <td class="txn-order"></td>
  <td class="txn-desc txn-shipping-label" colspan="3">Shipping refunded <span class="txn-stripe-note">${withNote}</span></td>
  <td class="txn-amount txn-shipping-amount">-${fmtVendorMoney(t.shippingRefunded, dc)}</td>
</tr>`);
      }

      if (isSale && Number(t.shippingAmount) > 0) {
        txnRows.push(`
<tr class="txn-row txn-row-shipping">
  <td class="txn-date"></td>
  <td class="txn-order"></td>
  <td class="txn-desc txn-shipping-label" colspan="3">Shipping collected</td>
  <td class="txn-amount txn-shipping-amount">+${fmtVendorMoney(t.shippingAmount, dc)}</td>
</tr>`);
      }

      if (isSale && Number(t.vatAmount) > 0) {
        txnRows.push(`
<tr class="txn-row txn-row-vat">
  <td class="txn-date"></td>
  <td class="txn-order"></td>
  <td class="txn-desc txn-vat-label" colspan="3">VAT to HMRC (20%) <span class="txn-vat-info">not deducted from payout</span></td>
  <td class="txn-amount txn-vat-amount">${fmtVendorMoney(t.vatAmount, dc)}</td>
</tr>`);
      }

      rows.push(txnRows.join(''));
    });
    lastRows = rows;
    txnPage = 1;
    renderTxnPage(1);

  } catch (err) {
    console.error('Transactions load error:', err);
    tbody.innerHTML = '<tr><td colspan="6">Could not load transactions</td></tr>';
  }
}

/* ======================================================
   PAGINATION
====================================================== */
function renderTxnPage(page) {
  const tbody = document.getElementById('txn-body');
  if (!tbody) return;

  const start = (page - 1) * TXN_PER_PAGE;
  const end = start + TXN_PER_PAGE;
  tbody.innerHTML = lastRows.slice(start, end).join('');
  txnPage = page;
  renderTxnPagination();
}

function renderTxnPagination() {
  const container = document.getElementById('txn-pagination');
  if (!container) return;

  const totalPages = Math.ceil(lastRows.length / TXN_PER_PAGE);
  if (totalPages <= 1) { container.innerHTML = ''; return; }

  const parts = [];
  parts.push(`<span class="txn-page-info">Page ${txnPage} of ${totalPages}</span>`);

  const prev = txnPage > 1;
  parts.push(`<button class="txn-pg-btn" data-pg="${txnPage - 1}" ${prev ? '' : 'disabled'}>‹ Prev</button>`);

  for (let p = 1; p <= totalPages; p++) {
    if (p === 1 || p === totalPages || Math.abs(p - txnPage) <= 1) {
      parts.push(`<button class="txn-pg-btn ${p === txnPage ? 'active' : ''}" data-pg="${p}">${p}</button>`);
    } else if (Math.abs(p - txnPage) === 2) {
      parts.push(`<span class="txn-pg-ellipsis">…</span>`);
    }
  }

  const next = txnPage < totalPages;
  parts.push(`<button class="txn-pg-btn" data-pg="${txnPage + 1}" ${next ? '' : 'disabled'}>Next ›</button>`);

  container.innerHTML = parts.join('');
}

document.addEventListener('click', (e) => {
  const btn = e.target.closest('.txn-pg-btn');
  if (!btn || btn.disabled) return;
  const pg = parseInt(btn.dataset.pg, 10);
  if (pg && pg !== txnPage) {
    renderTxnPage(pg);
    document.querySelector('.txn-table-wrap')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
});

/* ======================================================
   PERIOD FILTER
====================================================== */
document.addEventListener('click', (e) => {
  const btn = e.target.closest('.period-btn');
  if (!btn) return;

  document.querySelectorAll('.period-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  currentPeriod = btn.dataset.period;
  txnPage = 1;
  loadTransactions();
});

/* ======================================================
   TYPE FILTER
====================================================== */
document.addEventListener('click', (e) => {
  const btn = e.target.closest('.type-btn');
  if (!btn) return;

  document.querySelectorAll('.type-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  currentType = btn.dataset.type;
  txnPage = 1;
  loadTransactions();
});

/* ======================================================
   CSV EXPORT — kept in GBP always: internal accounting is GBP-canonical,
   and a CSV is a formal record best left unambiguous rather than switched
   per viewer's currency.
====================================================== */
document.addEventListener('click', (e) => {
  if (!e.target.closest('#btn-export-csv')) return;

  if (!lastTransactions.length) {
    showAlert('No transactions to export.');
    return;
  }

  const header = ['Date', 'Order ID', 'Type', 'Description', 'Item', 'Qty', 'Amount (£)'];

  const rows = [];
  lastTransactions.forEach(t => {
    const date = new Date(t.date).toLocaleDateString('en-GB');
    const sign = t.type === 'sale' ? '' : '-';
    rows.push([
      date,
      t.displayId || t.orderId,
      t.type,
      `"${(t.description || '').replace(/"/g, '""')}"`,
      `"${(t.itemName || '').replace(/"/g, '""')}"`,
      t.qty != null ? t.qty : '',
      `${sign}${Number(t.amount || 0).toFixed(2)}`,
    ].join(','));

    if (t.type === 'sale' && Number(t.commission) > 0) {
      rows.push([
        date,
        t.displayId || t.orderId,
        'commission',
        `"Platform fee (${commissionPct}%)"`,
        '',
        '',
        `-${Number(t.commission).toFixed(2)}`,
      ].join(','));
    }

  });

  const csv = [header.join(','), ...rows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);

  const label = currentPeriod !== 'all' ? `-${currentPeriod}` : '';
  const a = document.createElement('a');
  a.href = url;
  a.download = `transactions${label}-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
});

/* ======================================================
   VAT STATUS BAR
====================================================== */
function updateVatStatusBar(summary) {
  const bar    = document.getElementById('vat-status-bar');
  const text   = document.getElementById('vat-status-text');
  const btn    = document.getElementById('btn-vat-toggle');
  const numWrap = document.getElementById('vat-number-wrap');
  const numInput = document.getElementById('vat-number-input');
  if (!bar || !text || !btn) return;

  bar.hidden = false;

  if (summary.vatRegistered) {
    text.textContent = `VAT registered${summary.vatNumber ? ` · ${summary.vatNumber}` : ''}.`;
    btn.textContent = 'Remove VAT registration';
    if (numWrap) numWrap.hidden = true;
  } else {
    text.textContent = 'Not VAT registered.';
    btn.textContent = 'I am VAT registered';
    if (numWrap) numWrap.hidden = false;
    if (numInput && summary.vatNumber) numInput.value = summary.vatNumber;
  }
}

document.addEventListener('click', async (e) => {
  if (!e.target.closest('#btn-vat-toggle')) return;
  const bar    = document.getElementById('vat-status-bar');
  const numInput = document.getElementById('vat-number-input');
  const isCurrentlyRegistered = bar?.dataset.vatRegistered === 'true';

  const newStatus = !isCurrentlyRegistered;
  const vatNumber = (!isCurrentlyRegistered && numInput) ? numInput.value.trim() : '';

  try {
    const res = await authFetch(`${API_BASE}/vendor/vat`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ vatRegistered: newStatus, vatNumber }),
    });
    const data = await res.json();
    if (!res.ok) { showToast(data.error || 'Failed to update VAT status', 'error'); return; }
    if (bar) bar.dataset.vatRegistered = String(data.vatRegistered);
    loadTransactions();
  } catch (err) {
    showToast('Network error. Please try again.', 'error');
  }
});

document.addEventListener('click', async (e) => {
  if (!e.target.closest('#btn-vat-save')) return;
  const numInput = document.getElementById('vat-number-input');
  const vatNumber = numInput ? numInput.value.trim() : '';

  try {
    const res = await authFetch(`${API_BASE}/vendor/vat`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ vatRegistered: true, vatNumber }),
    });
    const data = await res.json();
    if (!res.ok) { showToast(data.error || 'Invalid VAT number', 'error'); return; }
    const bar = document.getElementById('vat-status-bar');
    if (bar) bar.dataset.vatRegistered = 'true';
    loadTransactions();
  } catch (err) {
    showToast('Network error. Please try again.', 'error');
  }
});

/* ======================================================
   PAYOUTS
====================================================== */
async function loadPayouts() {
  const balanceEl = document.getElementById('payout-balance');
  const noteEl    = document.getElementById('payout-balance-note');
  const btn       = document.getElementById('btn-request-payout');
  const tbody     = document.getElementById('payout-history-body');

  try {
    const res = await authFetch(`${API_BASE}/vendor/payouts`);
    const data = res.ok ? await res.json() : {};
    const dc = data.displayCurrency;

    if (balanceEl) {
      balanceEl.textContent = fmtVendorMoney(data.pendingBalance || 0, dc);
    }

    // Reserve summary card — always visible
    const reserveCard  = document.getElementById('txn-reserve-card');
    const reserveVal   = document.getElementById('txn-reserve');
    const reserveLabel = document.getElementById('txn-reserve-label');
    if (reserveCard) {
      if (reserveVal) reserveVal.textContent = fmtVendorMoney(data.reservedBalance || 0, dc);
      if (reserveLabel) {
        const rate    = Math.round((data.reserveRate || 0.10) * 100);
        const trusted = data.trustedSeller ? ' · <svg class="s4l-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-4px;flex-shrink:0;"><path d="M5 13l4 4L19 7"/></svg> Trusted' : '';
        reserveLabel.innerHTML = `In Reserve (${rate}%${trusted})`;
      }
      reserveCard.hidden = false;
    }

    // Reserved balance + trusted seller display
    const reserveEl = document.getElementById('payout-reserved');
    if (reserveEl) {
      const rate    = Math.round((data.reserveRate || 0.10) * 100);
      const held    = fmtVendorMoney(data.reservedBalance || 0, dc);
      const releaseDate = data.nextReserveReleaseDate
        ? new Date(data.nextReserveReleaseDate).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
        : null;
      const trustedText = data.trustedSeller
        ? '<span style="color:#15803d;font-weight:600"><svg class="s4l-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-4px;flex-shrink:0;"><path d="M5 13l4 4L19 7"/></svg> Trusted Seller — 5% rate</span>'
        : `<span style="color:#9ca3af">6 months clean → 5% rate</span>`;
      reserveEl.innerHTML = `<span style="font-size:0.78rem;color:#6b7280">
        ${held} in reserve (${rate}%)${releaseDate ? ` · next release ${releaseDate}` : ''} · ${trustedText}
      </span>`;
      reserveEl.style.display = 'block';
    }

    if (btn && noteEl) {
      if (data.hasPendingRequest) {
        btn.disabled = true;
        btn.textContent = 'Request Pending…';
        noteEl.textContent = 'Your request has been received. We will process it shortly.';
      } else if (data.pendingBalance < data.minimumPayout) {
        btn.disabled = true;
        noteEl.textContent = `Minimum payout is ${fmtVendorMoney(data.minimumPayout, dc)}. Keep selling!`;
      } else {
        btn.disabled = false;
        noteEl.textContent = '';
      }
    }

    if (tbody) {
      if (!data.payouts || !data.payouts.length) {
        tbody.innerHTML = '<tr><td colspan="4" class="txn-empty">No payouts yet</td></tr>';
      } else {
        tbody.innerHTML = data.payouts.map(p => {
          const date = new Date(p.paidAt || p.requestedAt).toLocaleDateString('en-GB', {
            day: '2-digit', month: 'short', year: 'numeric',
          });
          const statusClass = p.status === 'paid' ? 'payout-status-paid'
            : p.status === 'rejected' ? 'payout-status-rejected'
            : 'payout-status-pending';
          const ref = p.reference ? escHtml(p.reference) : (p.note ? `<em>${escHtml(p.note)}</em>` : '—');
          // A 'paid' payout has its REAL transferred currency/amount stored.
          const amountDisplay = p.status === 'paid' && p.payoutCurrency && p.payoutCurrency !== 'GBP'
            ? fmtVendorMoney(p.amount, { currency: p.payoutCurrency, rate: p.payoutAmount / p.amount })
            : fmtVendorMoney(p.amount, dc);
          return `<tr>
  <td>${date}</td>
  <td>${amountDisplay}</td>
  <td><span class="payout-status ${statusClass}">${p.status}</span></td>
  <td>${ref}</td>
</tr>`;
        }).join('');
      }
    }
  } catch (err) {
    console.error('Payout load error:', err);
  }
}

document.addEventListener('click', async (e) => {
  if (!e.target.closest('#btn-request-payout')) return;
  const btn = document.getElementById('btn-request-payout');
  if (!btn || btn.disabled) return;

  if (!await showConfirm('Request a payout for your full available balance?\n\nWe will process it via bank transfer within 3–5 business days.')) return;

  btn.disabled = true;
  btn.textContent = 'Sending…';

  try {
    const res = await authFetch(`${API_BASE}/vendor/payouts/request`, { method: 'POST' });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || 'Payout request failed.', 'error');
      btn.disabled = false;
      btn.textContent = 'Request Payout';
      return;
    }
    loadPayouts();
  } catch (err) {
    showToast('Network error. Please try again.', 'error');
    btn.disabled = false;
    btn.textContent = 'Request Payout';
  }
});

/* ======================================================
   INIT
====================================================== */
loadTransactions();
loadPayouts();
