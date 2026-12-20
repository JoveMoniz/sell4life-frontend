const API = window.API_BASE;

/* =================================
   AUTH FETCH — cookie + Authorization header (fallback)
================================= */
function authFetch(url, opts = {}) {
  const token = localStorage.getItem('s4l_token');
  const headers = { ...(opts.headers || {}) };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  return fetch(url, { ...opts, credentials: 'include', headers });
}

/* =================================
   STATE
================================= */
let currentPage = 1;
let currentQuery = '';
let currentStatus = 'all';
let currentPeriod = 'all';

let searchInput;
let searchTimer;
let searchController;

/* =================================
   HELPERS
================================= */

function getAdminLabel(status) {
  const labels = {
    Cancelled: 'Force Cancel',

    'Return Approved': 'Override Approve Return',

    'Return Rejected': 'Override Reject Return',
  };

  return labels[status] || status;
}

/* =================================
   SEARCH HANDLER (ONLY ONE SOURCE)
================================= */
function attachSearchHandlers() {
  searchInput.addEventListener('input', (e) => {
    let raw = e.target.value;

    const isEmail = /[a-z]/i.test(raw);

    if (isEmail) {
      currentQuery = raw.replace(/^S4L-/i, '');
    } else {
      // ID MODE — auto-prefix with S4L-
      let clean = raw.replace(/^S4L-/i, '').toUpperCase();
      currentQuery = clean;

      const cursorPos = searchInput.selectionStart;
      const newValue = clean ? `S4L-${clean}` : '';
      searchInput.value = newValue;
      const offset = newValue.length - raw.length;
      searchInput.setSelectionRange(cursorPos + offset, cursorPos + offset);
    }

    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      currentPage = 1;
      loadOrders(1, currentQuery, currentStatus);
    }, 300);
  });

  searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      clearTimeout(searchTimer);
      currentPage = 1;
      loadOrders(1, currentQuery, currentStatus);
    }
  });
}

/* =================================
   LOAD ORDERS
================================= */
async function loadOrders(page = 1, q = '', status = 'all') {
  if (searchController) searchController.abort();
  searchController = new AbortController();

  let url = `${API}/admin/orders?page=${page}`;
  if (q) url += `&q=${encodeURIComponent(q)}`;
  if (status !== 'all') url += `&status=${status}`;
  if (currentPeriod !== 'all') url += `&period=${currentPeriod}`;

  const tbody = document.getElementById('ordersTable');
  tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:24px;color:#6b7280">Loading…</td></tr>';

  try {
    const res = await authFetch(url, { signal: searchController.signal });

    if (res.status === 401 || res.status === 403) {
      localStorage.setItem('postLoginRedirect', window.location.pathname + window.location.search);
      window.location.href = '/account/admin/signin.html';
      return;
    }

    const data = await res.json();
    tbody.innerHTML = '';

  data.orders.forEach((order) => {
    const tr = document.createElement('tr');
    tr.dataset.order = JSON.stringify(order);

    const paymentStatus = order.paymentStatus || 'pending';

    const paymentLabelMap = {
      paid: 'Paid',
      refund_scheduled: 'Refund Scheduled',
      refunded: 'Refunded',
      partially_refunded: 'Partially Refunded',
      failed: 'Failed',
    };

    const paymentLabel = paymentLabelMap[paymentStatus] || 'Unpaid';

    // Goodwill refunds don't change order.paymentStatus (it's item-level), so
    // surface it separately here with its own countdown.
    const goodwillItem = (order.items || []).find((i) => i.goodwillRefund && i.refundStatus === 'scheduled');
    const goodwillNote = (goodwillItem
      ? ` <span class="goodwill-pending-note" style="color:#92400e">+ Goodwill scheduled <span class="refund-timer" data-time="${goodwillItem.refundScheduledAt}"></span></span>`
      : '') + (() => {
      // Item-level scheduled refunds (cancel / return / manual) — 24h, stoppable.
      const next = (order.items || []).filter((i) => i.returnRefundScheduled && i.refundStatus === 'scheduled' && i.refundScheduledAt)
      .sort((a, b) => new Date(a.refundScheduledAt) - new Date(b.refundScheduledAt))[0];
      return next
        ? ` <span class="goodwill-pending-note" style="color:#92400e">+ Refund scheduled <span class="refund-timer" data-time="${next.refundScheduledAt}"></span></span>`
        : '';
    })();

    const realId = order._id;

    let displayId =
      order.displayId ||
      (order.shortId
        ? `S4L-${order.shortId}`
        : `S4L-${(order._id || order.id).slice(0, 10).toUpperCase()}`);

    const cleanId = displayId.replace('S4L-', '');

    const activeDisputes = (order.disputes || []).filter(d =>
      d.status !== 'won' && d.status !== 'charge_refunded' && d.status !== 'warning_closed'
    );
    const disputeBadge = activeDisputes.length
      ? `<span class="dispute-badge" title="Chargeback: ${activeDisputes[0].status}"><svg class="s4l-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-4px;flex-shrink:0;"><path d="M12 3l9 16H3L12 3z"/><path d="M12 10v4M12 17h.01"/></svg> dispute</span>`
      : '';

    tr.innerHTML = `
<td>
  <a class="order-id-link" href="/account/admin/order-details.html?id=${realId}" data-s4l-hint="Go to order details →">
    ${displayId}
  </a>
  ${disputeBadge}
</td>

<td>
  ${
    order.user?.email
      ? `<button class="quick-search-email" data-email="${order.user.email}">
           ${order.user.email}
         </button>`
      : '-'
  }
</td>

<td>${
  order.chargeCurrency && order.chargeCurrency !== 'GBP'
    ? `${order.displayCurrencySymbol || '$'}${Number(order.chargeAmount || 0).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${order.chargeCurrency} <span style="color:#6b7280;font-size:0.85em">(£${Number(order.total || 0).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })})</span>`
    : `£${Number(order.total || 0).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}</td>

<td>
  ${window.s4lStatusBadge ? window.s4lStatusBadge(order.status) : order.status}
</td>

<td>
  <span class="payment-status ${paymentStatus}">
    ${paymentLabel}
  </span>${goodwillNote}
</td>

<td>${new Date(order.createdAt).toLocaleString()}</td>

<td>
  <button class="view-order" data-id="${realId}">
    View
  </button>
</td>
`;

    tbody.appendChild(tr);
  });

    renderPagination(data.page, data.totalPages);
    initGoodwillTimers();

    const countEl = document.getElementById('filterCount');
    if (countEl) {
      const n = data.totalOrders ?? 0;
      countEl.textContent = `${n} order${n === 1 ? '' : 's'}`;
    }
  } catch (err) {
    if (err.name === 'AbortError') return;
    tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:24px;color:#e53e3e">Failed to load orders.</td></tr>';
  }
}

/* =================================
   GOODWILL REFUND COUNTDOWNS
================================= */
let goodwillTimerInterval;

function initGoodwillTimers() {
  const els = document.querySelectorAll('.refund-timer');
  if (!els.length) {
    if (goodwillTimerInterval) clearInterval(goodwillTimerInterval);
    return;
  }

  function update() {
    const now = Date.now();
    els.forEach((el) => {
      const target = new Date(el.dataset.time).getTime();
      const diff = target - now;
      if (diff <= 0) { el.textContent = 'processing…'; return; }
      const h = Math.floor(diff / 3600000);
      const m = Math.floor((diff % 3600000) / 60000);
      const s = Math.floor((diff % 60000) / 1000);
      el.textContent = `${h}h ${m}m ${s}s`;
    });
  }

  update();
  if (goodwillTimerInterval) clearInterval(goodwillTimerInterval);
  goodwillTimerInterval = setInterval(update, 1000);
}

/* =================================
   PAGINATION
================================= */
function renderPagination(current, total) {
  const container = document.getElementById('pagination');
  container.innerHTML = '';

  if (total <= 1) return;

  for (let i = 1; i <= total; i++) {
    const btn = document.createElement('button');
    btn.textContent = i;

    if (i === current) btn.classList.add('active');

    btn.addEventListener('click', () => {
      currentPage = i;
      loadOrders(i, currentQuery, currentStatus);
    });

    container.appendChild(btn);
  }
}

/* =================================
   TABLE CLICK HANDLER (FINAL CLEAN)
================================= */
document.getElementById('ordersTable').addEventListener('click', async (e) => {
  // ===============================
  // LET LINKS WORK
  // ===============================
  if (e.target.closest('.inline-details-link')) {
    return;
  }

  // ===============================
  // STATUS BUTTON CLICK
  // ===============================
  const statusBtn = e.target.closest('.status-btn');
  if (statusBtn) {
    const orderId = statusBtn.dataset.id;
    const newStatus = statusBtn.dataset.status;

    if (newStatus === 'Cancelled') {
      const confirmed = await window.showConfirm(
        'Force cancel this order?\n\nThis schedules a refund if the order was paid and cannot be undone.'
      );
      if (!confirmed) return;
    }

    updateOrderStatus(orderId, newStatus);
    return;
  }
  const viewBtn = e.target.closest('.view-order');
  if (!viewBtn) return;

  const row = viewBtn.closest('tr');
  const orderId = viewBtn.dataset.id;

  let detailsRow = row.nextElementSibling;

  // ===============================
  // CLOSE
  // ===============================
  if (detailsRow && detailsRow.classList.contains('order-details-row')) {
    const wrapper = detailsRow.querySelector('.inline-order-wrapper');

    if (wrapper) {
      // lock current height
      wrapper.style.height = wrapper.scrollHeight + 'px';

      requestAnimationFrame(() => {
        wrapper.style.height = '0px';
      });

      setTimeout(() => {
        detailsRow.remove();
      }, 450);
    }

    return;
  }

  // ===============================
  // CLOSE ANY OPEN ROW (SMOOTH, NOT INSTANT)
  // ===============================
  const openRow = document.querySelector('.order-details-row');

  if (openRow && openRow !== detailsRow) {
    const openWrapper = openRow.querySelector('.inline-order-wrapper');

    if (openWrapper) {
      // lock current height
      openWrapper.style.height = openWrapper.scrollHeight + 'px';

      requestAnimationFrame(() => {
        openWrapper.style.height = '0px';
      });

      // remove AFTER animation
      setTimeout(() => {
        openRow.remove();
      }, 450);
    }
  }

  const backendStatus = row.children[3].innerText.trim();
  const order = JSON.parse(row.dataset.order);

  const allowedStatuses = Array.isArray(order.allowedActions) ? order.allowedActions : [];
  const paymentState = row.querySelector('.payment-status')?.textContent.trim().toLowerCase();

  const isFinalState = Boolean(order.isFinal);
  // ===============================
  // CREATE ROW
  // ===============================
  detailsRow = document.createElement('tr');
  detailsRow.className = 'order-details-row';

  const cell = document.createElement('td');
  cell.colSpan = 7;

  const vendorOrders = Array.isArray(order.vendorOrders) ? order.vendorOrders : [];

  const vendorChips = vendorOrders.map(vo => {
    const name     = vo.vendorStoreName || vo.vendorName || '';
    const shortVId = '...' + String(vo.vendorId || '').slice(-6).toUpperCase();
    const nameHtml = name
      ? `<strong>${name}</strong> <strong style="font-family:monospace;font-size:0.72rem;color:#6b7280">${shortVId}</strong>`
      : `<strong style="font-family:monospace;font-size:0.78rem">${shortVId}</strong>`;
    const status = vo.status || 'Pending';
    const total  = Number(vo.total || 0);
    const totalFmt = total.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const isIntl = order.chargeCurrency && order.chargeCurrency !== 'GBP';
    const totalHtml = isIntl
      ? `<span title="Charged ${order.displayCurrencySymbol || '$'}${(total * (Number(order.chargeToGbpRate) || 1)).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${order.chargeCurrency}" style="cursor:help;border-bottom:1px dotted #9ca3af">£${totalFmt}</span>`
      : `£${totalFmt}`;
    return `
      <div style="display:inline-flex;align-items:center;gap:6px;background:#f9fafb;border:1px solid #e5e7eb;border-radius:6px;padding:4px 10px;font-size:0.78rem;margin:2px 4px 2px 0">
        ${nameHtml}
        ${window.s4lStatusBadge ? window.s4lStatusBadge(status) : status}
        <span style="color:#6b7280">${totalHtml}</span>
      </div>`;
  }).join('');

  cell.innerHTML = `
<div class="inline-order-wrapper">
  <div class="inline-order-content">

    <div class="inline-status-line">
      <strong>Status</strong>
      ${window.s4lStatusBadge ? window.s4lStatusBadge(backendStatus) : backendStatus}
      ${order.paymentStatus === 'refund_scheduled' && order.refundScheduledAt
        ? `<span class="refund-timer" data-time="${order.refundScheduledAt}"></span>`
        : ''}
    </div>

    ${vendorChips ? `<div style="margin:6px 0 4px"><strong style="font-size:0.8rem;color:#6b7280">Sellers</strong><div style="margin-top:4px">${vendorChips}</div></div>` : ''}

<div class="inline-status-buttons">
  ${
    isFinalState
      ? `<div class="final-state-message">Order is finalized</div>`
      : allowedStatuses
          .map(
            (status) => `
        <button class="status-btn" data-id="${orderId}" data-status="${status}">
          ${getAdminLabel(status)}
        </button>
      `
          )
          .join('')
  }
    </div>

    <a class="inline-details-link"
       href="/account/admin/order-details.html?id=${orderId}">
      View full details →
    </a>

  </div>
</div>
`;

  detailsRow.appendChild(cell);
  row.after(detailsRow);
  initRefundTimer(detailsRow);

  // ===============================
  // OPEN (SMOOTH + FULL HEIGHT)
  // ===============================
  const wrapper = detailsRow.querySelector('.inline-order-wrapper');

  // measure real height
  wrapper.style.height = 'auto';
  const fullHeight = wrapper.scrollHeight + 'px';

  // collapse
  wrapper.style.height = '0px';
  wrapper.offsetHeight;

  // animate open
  requestAnimationFrame(() => {
    wrapper.style.height = fullHeight;
  });
});

/* ======================================================
   REFUND TIMER — inline row, self-clearing when the row closes
   (the details row is removed on close/re-open rather than reused,
   so checking isConnected each tick is simpler than hooking every
   close path individually).
====================================================== */
function initRefundTimer(scopeEl) {
  const el = scopeEl.querySelector('.refund-timer');
  if (!el) return;

  const target = new Date(el.dataset.time).getTime();

  const interval = setInterval(() => {
    if (!el.isConnected) { clearInterval(interval); return; }
    const diff = target - Date.now();
    if (diff <= 0) { el.textContent = ' • processing...'; clearInterval(interval); return; }
    const h = Math.floor(diff / 3600000);
    const m = Math.floor((diff % 3600000) / 60000);
    const s = Math.floor((diff % 60000) / 1000);
    el.textContent = ` • ${h}h ${m}m ${s}s`;
  }, 1000);
}

async function updateOrderStatus(orderId, status) {
  try {
    const res = await authFetch(`${API_BASE}/admin/orders/${orderId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });

    const data = await res.json();

    if (!res.ok) {
      showAlert(data.error || 'Update failed');
      return;
    }

    // reload updated data
    loadOrders(currentPage, currentQuery, currentStatus);
  } catch (err) {
    console.error(err);
    showAlert('Something went wrong');
  }
}
/* =================================
   FILTERS
================================= */
document.addEventListener('click', (e) => {
  const btn = e.target.closest('.filter-btn[data-status]');
  if (!btn) return;

  currentStatus = btn.dataset.status;
  currentPage = 1;

  document.querySelectorAll('.filter-btn[data-status]').forEach((b) => b.classList.remove('active'));
  btn.classList.add('active');

  loadOrders(currentPage, currentQuery, currentStatus);
});

/* =================================
   PERIOD FILTER
================================= */
document.addEventListener('click', (e) => {
  const btn = e.target.closest('.filter-btn[data-period]');
  if (!btn) return;

  currentPeriod = btn.dataset.period;
  currentPage = 1;

  document.querySelectorAll('.filter-btn[data-period]').forEach((b) => b.classList.remove('active'));
  btn.classList.add('active');

  loadOrders(currentPage, currentQuery, currentStatus);
});

/* =================================
   QUICK SEARCH
================================= */
document.addEventListener('click', (e) => {
  const idBtn = e.target.closest('.quick-search-id');
  if (idBtn) {
    currentQuery = idBtn.dataset.id;
    if (searchInput) searchInput.value = 'S4L-' + String(currentQuery).replace(/^S4L-/i, '');
    currentPage = 1;
    loadOrders(currentPage, currentQuery, currentStatus);
    return;
  }

  const emailBtn = e.target.closest('.quick-search-email');
  if (emailBtn) {
    currentQuery = emailBtn.dataset.email;
    if (searchInput) searchInput.value = currentQuery;
    currentPage = 1;
    loadOrders(currentPage, currentQuery, currentStatus);
  }
});

/* =================================
   INIT
================================= */
document.addEventListener('DOMContentLoaded', () => {
  searchInput = document.getElementById('orderSearch');

  if (!searchInput) {
    console.error('❌ Search input not found');
    return;
  }

  attachSearchHandlers();
  loadOrders();
});

/* =================================
   LIVE UPDATES
   Disabled for now — the 20s auto-refresh was causing the table to flash to
   "Loading…" and back every cycle, especially noticeable when the backend is
   slow. Re-enable by uncommenting once backend speed is no longer an issue.
================================= */
// startLiveUpdates(() => {
//   const openRow = document.querySelector('.order-details-row');
//   if (openRow) return;
//
//   loadOrders(currentPage, currentQuery, currentStatus);
// });
