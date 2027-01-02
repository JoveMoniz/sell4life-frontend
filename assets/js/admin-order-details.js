// ======================================================
// ADMIN ORDER DETAILS — per-item refund support
// ======================================================

const API = window.API_BASE;

function authFetch(url, opts = {}) {
  const token = localStorage.getItem('s4l_token');
  const headers = { ...(opts.headers || {}) };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  return fetch(url, { ...opts, credentials: 'include', headers });
}

const GOODWILL_REFUND_WINDOW_DAYS = 180;
function isGoodwillRefundWindowOpen(item, orderCreatedAt) {
  const anchor = item.deliveredAt || orderCreatedAt;
  if (!anchor) return true;
  const ageMs = Date.now() - new Date(anchor).getTime();
  return ageMs <= GOODWILL_REFUND_WINDOW_DAYS * 24 * 60 * 60 * 1000;
}

/* ================================
   GET ORDER ID
================================ */
const params = new URLSearchParams(window.location.search);
const orderId = params.get('id');

if (!orderId) {
  window.location.href = '/account/admin/orders.html';
  throw new Error('Missing order ID');
}

/* ================================
   ELEMENTS
================================ */
const statusSelect   = document.getElementById('statusSelect');
const updateBtn      = document.getElementById('updateStatus');
const result         = document.getElementById('result');
const historyList    = document.getElementById('statusHistory');
const productsTable  = document.getElementById('productsTable');
const refundBtn      = document.getElementById('refundBtn');
const cancelRefundBtn = document.getElementById('cancelRefundBtn');
const orderStatusEl  = document.getElementById('orderStatus');

/* ================================
   STATE
================================ */
let currentOrder = null;

// Every £ figure on admin pages for a converted order gets the same
// hover-only charge-currency equivalent, rather than a permanently visible
// parenthetical — keeps the page GBP-first (matches vendor payouts/HMRC)
// while still letting an admin reconcile against Stripe. Reads currentOrder
// so both loadOrder's own rendering and renderSellers (called from it) share
// one conversion, rather than each computing chargeRate/symbol separately.
function gbp(value) {
  const gbpAmount = Number(value) || 0;
  const text = '£' + gbpAmount.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const isInternational = currentOrder?.chargeCurrency && currentOrder.chargeCurrency !== 'GBP';
  if (!isInternational) return text;
  const chargeRate   = Number(currentOrder.chargeToGbpRate) || 1;
  const chargeSymbol = currentOrder.displayCurrencySymbol || '$';
  const chargeAmount = (gbpAmount * chargeRate).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `<span title="Charged ${chargeSymbol}${chargeAmount} ${currentOrder.chargeCurrency}" style="cursor:help;border-bottom:1px dotted #9ca3af">${text}</span>`;
}

// Plain-text counterpart for native confirm()/alert() dialogs, which can't
// render the hover span above — spells the charge-currency amount out
// inline instead since a hover tooltip isn't possible there.
function gbpText(value) {
  const gbpAmount = Number(value) || 0;
  const text = '£' + gbpAmount.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const isInternational = currentOrder?.chargeCurrency && currentOrder.chargeCurrency !== 'GBP';
  if (!isInternational) return text;
  const chargeRate   = Number(currentOrder.chargeToGbpRate) || 1;
  const chargeSymbol = currentOrder.displayCurrencySymbol || '$';
  const chargeAmount = (gbpAmount * chargeRate).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${text} (${chargeSymbol}${chargeAmount} ${currentOrder.chargeCurrency})`;
}
let _refundTarget = { itemId: null, maxQty: 0, price: 0 };

/* ================================
   BADGE HELPERS
================================ */
// Badge rendering lives in the shared order-status.js so buyer/vendor/admin
// all show the exact same colors for the same status.
function badge(kind, status) {
  if (kind === 'return') return window.s4lReturnBadge ? window.s4lReturnBadge(status) : '';
  if (kind === 'refund') return window.s4lRefundBadge ? window.s4lRefundBadge(status) : '';
  return '';
}

/* ================================
   ITEM REFUND ELIGIBILITY
================================ */
function canItemRefund(item) {
  const refundable = Number(item.returnQuantity || 0) - Number(item.refundedQuantity || 0);
  return (
    ['partially_returned', 'returned'].includes(item.returnStatus) &&
    !['processing', 'processed'].includes(item.refundStatus) &&
    refundable > 0
  );
}

/* ================================
   PAYMENT LABEL (UNIFIED)
================================ */
function getPaymentLabel(state) {
  switch ((state || '').toLowerCase()) {
    case 'paid':               return 'Paid';
    case 'refund_scheduled':   return 'Refund Scheduled';
    case 'refunded':           return 'Refunded';
    case 'partially_refunded': return 'Partially Refunded';
    case 'failed':             return 'Failed';
    default:                   return 'Unpaid';
  }
}

function getAdminLabel(status) {
  const labels = {
    Cancelled:        'Force Cancel',
    'Return Approved': 'Override Approve Return',
    'Return Rejected': 'Override Reject Return',
  };
  return labels[status] || status;
}

/* ================================
   TABLE HEADER EXPANSION
================================ */
function ensureTableHeaders() {
  const table = productsTable?.closest('table');
  if (!table) return;
  const thead = table.querySelector('thead tr');
  if (!thead || thead.querySelector('[data-ext]')) return;
  ['Return', 'Refund', 'Actions'].forEach(label => {
    const th = document.createElement('th');
    th.setAttribute('data-ext', '1');
    th.textContent = label;
    thead.appendChild(th);
  });
}

/* ================================
   REFUND MODAL
================================ */
function ensureRefundModal() {
  if (document.getElementById('itemRefundModal')) return;

  const modal = document.createElement('div');
  modal.id = 'itemRefundModal';
  modal.style.cssText = 'display:none;position:fixed;inset:0;background:rgba(0,0,0,0.5);z-index:9999;align-items:center;justify-content:center';

  modal.innerHTML = `
    <div style="background:#fff;border-radius:8px;padding:24px;max-width:400px;width:90%;box-shadow:0 20px 60px rgba(0,0,0,0.3)">
      <h3 style="margin-top:0;margin-bottom:12px">Refund Item</h3>
      <p id="modalItemName" style="color:#374151;margin-bottom:12px;font-weight:500"></p>

      <label style="display:block;margin-bottom:4px;font-size:0.85rem">
        Quantity (max: <span id="modalMaxQty"></span>):
      </label>
      <input id="modalQtyInput" type="number" min="1"
        style="display:block;width:100%;padding:7px;border:1px solid #d1d5db;border-radius:4px;box-sizing:border-box;margin-bottom:8px;font-size:0.9rem" />

      <p id="modalRefundAmt" style="font-size:0.85rem;color:#6b7280;margin-bottom:8px"></p>

      <label style="display:block;margin-bottom:4px;font-size:0.85rem">Reason (required):</label>
      <input id="modalReasonInput" type="text" maxlength="500" placeholder="Why is this item being refunded?"
        style="display:block;width:100%;padding:7px;border:1px solid #d1d5db;border-radius:4px;box-sizing:border-box;margin-bottom:8px;font-size:0.9rem" />

      <p style="font-size:0.78rem;color:#92400e;background:#fff7ed;border:1px solid #fed7aa;border-radius:4px;padding:6px 8px;margin:0 0 16px">
        The refund is sent to the customer automatically in 24 hours. You can stop it until then.
      </p>

      <div style="display:flex;gap:8px">
        <button id="modalConfirmBtn"
          style="padding:8px 18px;background:#b91c1c;color:#fff;border:none;border-radius:4px;cursor:pointer;font-size:0.9rem">
          Schedule Refund
        </button>
        <button id="modalCancelBtn"
          style="padding:8px 18px;background:#f3f4f6;border:1px solid #d1d5db;border-radius:4px;cursor:pointer;font-size:0.9rem">
          Cancel
        </button>
      </div>
    </div>`;

  document.body.appendChild(modal);
}

function openRefundModal(itemId, itemName, maxQty, price, postageDeduction) {
  ensureRefundModal();
  _refundTarget = { itemId, maxQty, price, postageDeduction: Number(postageDeduction || 0) };

  document.getElementById('modalItemName').textContent = itemName;
  document.getElementById('modalMaxQty').textContent   = maxQty;

  const input = document.getElementById('modalQtyInput');
  input.value = maxQty;
  input.max   = maxQty;

  updateModalAmount();

  const modal = document.getElementById('itemRefundModal');
  modal.style.display = 'flex';
}

function updateModalAmount() {
  const qty = Number(document.getElementById('modalQtyInput')?.value || 0);
  const el  = document.getElementById('modalRefundAmt');
  if (el) {
    const deduction = _refundTarget.postageDeduction || 0;
    const amt = Math.max(0, qty * _refundTarget.price - deduction).toFixed(2);
    el.textContent = qty > 0
      ? `Refund amount: ${gbpText(amt)}` + (deduction > 0 ? ` (return postage of ${gbpText(deduction)} deducted — change of mind, no free returns)` : '')
      : '';
  }
}

/* ================================
   SELLERS SECTION
================================ */
const VENDOR_STATUS_STYLE = {
  approved:  { label: 'Approved',  bg: '#dcfce7', color: '#15803d' },
  pending:   { label: 'Pending',   bg: '#fef9c3', color: '#92400e' },
  suspended: { label: 'Suspended', bg: '#fee2e2', color: '#b91c1c' },
};

function renderSellers(vendorOrders) {
  const section = document.getElementById('sellersSection');
  const el      = document.getElementById('sellersBody');
  if (!section || !el) return;

  if (!vendorOrders.length) return;
  section.style.display = 'block';

  el.innerHTML = vendorOrders.map(vo => {
      const storeName  = vo.vendorStoreName || vo.vendorName || '';
      const shortVId   = '...' + String(vo.vendorId || '').slice(-6).toUpperCase();
      const subStatus  = vo.status || '—';
      const total     = Number(vo.total || 0).toFixed(2);
      const acct      = VENDOR_STATUS_STYLE[vo.accountStatus] || null;
      const verified  = vo.verified ? '<span title="Verified" style="color:#1d4ed8;font-size:0.75rem"><svg class="s4l-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-4px;flex-shrink:0;"><path d="M5 13l4 4L19 7"/></svg> Verified</span>' : '';
      const typeLabel = vo.accountType ? `<span style="font-size:0.75rem;color:#6b7280;text-transform:capitalize">${vo.accountType}</span>` : '';
      const acctBadge = acct
        ? `<span style="background:${acct.bg};color:${acct.color};padding:1px 7px;border-radius:10px;font-size:0.72rem;font-weight:600">${acct.label}</span>`
        : '';
      const emailLink = vo.email
        ? `<a href="mailto:${escHtml(vo.email)}" style="font-size:0.82rem;color:#1d4ed8">${escHtml(vo.email)}</a>`
        : '<span style="font-size:0.82rem;color:#9ca3af">No email</span>';

      return `
        <div style="display:flex;flex-wrap:wrap;gap:12px;align-items:flex-start;padding:10px 0;border-bottom:1px solid #e5e7eb">
          <div style="min-width:160px;flex:1">
            ${storeName ? `<div style="font-weight:600;font-size:0.9rem">${escHtml(storeName)}</div>` : ''}
            <div style="margin-top:${storeName ? 2 : 0}px"><strong style="font-family:monospace;font-size:0.78rem;color:#6b7280">${shortVId}</strong></div>
            <div style="display:flex;flex-wrap:wrap;gap:4px;align-items:center;margin-top:3px">
              ${acctBadge} ${verified} ${typeLabel}
            </div>
            <div style="margin-top:4px">${emailLink}</div>
          </div>
          <div style="min-width:120px">
            <div style="font-size:0.75rem;color:#6b7280;margin-bottom:2px">Sub-order status</div>
            ${window.s4lStatusBadge ? window.s4lStatusBadge(subStatus) : subStatus}
          </div>
          <div style="min-width:80px;text-align:right">
            <div style="font-size:0.75rem;color:#6b7280;margin-bottom:2px">Subtotal</div>
            <strong>${gbp(total)}</strong>
          </div>
        </div>`;
  }).join('');
}

/* ================================
   STATUS HISTORY (split per vendor)
================================ */
function renderStatusHistory(order) {
  historyList.innerHTML = '';

  // Global order activity
  const globalHistory = order.statusHistory || [];
  if (globalHistory.length) {
    const wrap = document.createElement('div');
    wrap.style.cssText = 'margin-bottom:16px';

    const label = document.createElement('div');
    label.style.cssText = 'font-size:0.75rem;font-weight:700;text-transform:uppercase;color:#6b7280;margin-bottom:6px';
    label.textContent = 'Order Activity';
    wrap.appendChild(label);

    // Oldest-first — matches the per-vendor item history below, and reads
    // in cause-then-effect order (e.g. Cancelled before the Refunded it
    // triggers), even though those two land a few ms apart so a pure
    // newest-first sort would otherwise put Refunded above Cancelled.
    globalHistory.slice()
      .sort((a, b) => {
        const diff = new Date(a.date) - new Date(b.date);
        if (diff !== 0) return diff;
        const rank = { Cancelled: 0, Refunded: 1, Refund: 2 };
        const ra = Object.keys(rank).find(k => String(a.status).includes(k));
        const rb = Object.keys(rank).find(k => String(b.status).includes(k));
        return (rank[ra] ?? 99) - (rank[rb] ?? 99);
      })
      .forEach(h => {
        const row = document.createElement('div');
        row.style.cssText = 'font-size:0.82rem;color:#374151;margin-bottom:3px';
        row.innerHTML = `<span style="color:#9ca3af">${new Date(h.date).toLocaleString()}</span> — ${h.status}`;
        wrap.appendChild(row);
      });

    historyList.appendChild(wrap);
  }

  // Per-vendor item return history
  const vendorOrders = order.vendorOrders || [];
  vendorOrders.forEach(vo => {
    const vendorItems = (order.items || []).filter(
      item => String(item.vendorId) === String(vo.vendorId)
    );

    const hasHistory = vendorItems.some(
      item => Array.isArray(item.returnHistory) && item.returnHistory.length
    );
    if (!hasHistory) return;

    const vendorName = vo.vendorStoreName || vo.vendorName || `Vendor …${String(vo.vendorId).slice(-6)}`;

    const section = document.createElement('div');
    section.style.cssText = 'margin-bottom:12px;padding:10px 12px;background:#f9fafb;border:1px solid #e5e7eb;border-radius:6px';

    const sectionLabel = document.createElement('div');
    sectionLabel.style.cssText = 'font-size:0.75rem;font-weight:700;text-transform:uppercase;color:#6b7280;margin-bottom:8px';
    sectionLabel.textContent = vendorName;
    section.appendChild(sectionLabel);

    vendorItems.forEach(item => {
      if (!Array.isArray(item.returnHistory) || !item.returnHistory.length) return;

      const itemWrap = document.createElement('div');
      itemWrap.style.cssText = 'margin-top:6px;padding-top:6px;border-top:1px solid #e5e7eb';

      const itemLabel = document.createElement('div');
      itemLabel.style.cssText = 'font-size:0.8rem;font-weight:500;color:#374151;margin-bottom:4px';
      itemLabel.textContent = item.name || 'Item';
      itemWrap.appendChild(itemLabel);

      item.returnHistory
        .slice()
        .sort((a, b) => new Date(a.at) - new Date(b.at))
        .forEach(h => {
          const row = document.createElement('div');
          row.style.cssText = 'font-size:0.78rem;color:#374151;margin-bottom:2px';
          row.innerHTML = `<span style="color:#9ca3af">${new Date(h.at).toLocaleString()}</span> — ${h.note || h.type}${h.quantity > 0 ? ` ×${h.quantity}` : ''}`;
          itemWrap.appendChild(row);
        });

      section.appendChild(itemWrap);
    });

    historyList.appendChild(section);
  });

  if (!historyList.innerHTML) {
    historyList.innerHTML = '<span style="color:#9ca3af;font-size:0.85rem">No history yet</span>';
  }
}

/* ================================
   LOAD ORDER
================================ */
// Serials for a return: sent by the seller, given by the buyer, and what
// the seller says arrived — with the wrong-item report when there is one.
function adminSerialReviewHTML(item) {
  const sent = item.shippedSerial || {};
  const ret = item.returnSerial || {};
  const ri = item.returnIssue || {};
  if (!sent.number && !ret.number && !ri.status) return '';
  const photo = (id, label) => id ? ` <button type="button" class="admin-serial-photo" data-item-id="${item._id}" data-photo-id="${id}" style="background:none;border:none;padding:0;color:#0b6b6a;text-decoration:underline;cursor:pointer;font-size:0.72rem">${label}</button>` : '';
  const rows = [];
  if (sent.number) rows.push(`Sent: <strong>${escHtml(sent.number)}</strong>${photo(sent.photoId, 'photo')}`);
  if (ret.number) rows.push(`Buyer gave: <strong>${escHtml(ret.number)}</strong> ${ret.match === true ? '<span style="color:#15803d">✓ match</span>' : ret.match === false ? '<span style="color:#b91c1c">✗ mismatch</span>' : ''}${photo(ret.photoId, 'photo')}`);
  if (ri.status) {
    const head = ri.status === 'open' ? '<strong style="color:#b91c1c">⚠ Wrong item reported: review needed</strong>'
      : `<strong>Wrong-item report: ${ri.status === 'refunded' ? 'buyer refunded' : 'seller upheld'}</strong>${ri.resolutionNote ? ` (${escHtml(ri.resolutionNote)})` : ''}`;
    rows.push(head);
    rows.push(`Arrived: <strong>${escHtml(ri.receivedSerial || 'no serial given')}</strong>${photo(ri.photoId, 'photo')}`);
    if (ri.note) rows.push(`Seller: ${escHtml(ri.note)}`);
  }
  return `<div style="font-size:0.72rem;color:#374151;margin-top:4px;white-space:normal;line-height:1.45;${ri.status === 'open' ? 'padding:4px 6px;background:#fef2f2;border:1px solid #fca5a5;border-radius:4px;' : ''}">${rows.join('<br>')}</div>`;
}

async function loadOrder() {
  try {
    const res = await authFetch(`${API_BASE}/admin/orders/${orderId}`);

    if (res.status === 401 || res.status === 403) {
      localStorage.setItem('postLoginRedirect', window.location.pathname + window.location.search);
      window.location.href = '/account/admin/signin.html';
      return;
    }
    if (!res.ok) throw new Error('Failed to load order');

    const order = await res.json();
    currentOrder = order;

    const id = order.id || order._id;

    /* ========= SUMMARY ========= */
    // A converted (non-GBP-charged) order is otherwise invisible here —
    // order.total is always GBP by design (matches vendor payouts/fees/
    // HMRC), but that means nothing on this page would otherwise show
    // that Stripe actually processed this one in a different currency,
    // which matters when reconciling against Stripe or issuing a refund.
    const isInternational = order.chargeCurrency && order.chargeCurrency !== 'GBP';
    const chargeSymbol = order.displayCurrencySymbol || '$';

    document.getElementById('orderId').innerHTML =
      `${order.shortId || `S4L-${id.slice(0, 10).toUpperCase()}`}` +
      (isInternational
        ? ` <span title="Charged ${chargeSymbol}${Number(order.chargeAmount).toFixed(2)} ${order.chargeCurrency}" style="cursor:help;display:inline-block;margin-left:6px;padding:2px 8px;background:#eff6ff;border:1px solid #93c5fd;color:#1d4ed8;border-radius:12px;font-size:0.72rem;font-weight:600;vertical-align:middle">🌍 International</span>`
        : '');
    document.getElementById('orderUser').textContent  = order.user?.email || '-';
    document.getElementById('orderDate').textContent  = new Date(order.createdAt).toLocaleString();
    // The main Total line is the one figure worth surfacing without a
    // hover — it's what an admin checks first when a buyer asks about a
    // charge — so it gets the real charge amount visible up front, unlike
    // every other GBP figure on this page which stays hover-only via gbp().
    document.getElementById('orderTotal').innerHTML = isInternational
      ? `${chargeSymbol}${Number(order.chargeAmount).toFixed(2)} ${order.chargeCurrency} <span style="color:#6b7280;font-size:0.85em">(${gbp(order.total)})</span>`
      : gbp(order.total);

    /* ========= STATUS + TIMER ========= */
    orderStatusEl.innerHTML = window.s4lStatusBadge ? window.s4lStatusBadge(order.status) : order.status;
    if (order.paymentStatus === 'refund_scheduled' && order.refundScheduledAt) {
      orderStatusEl.innerHTML += ` <span class="refund-badge" data-time="${order.refundScheduledAt}">refund pending<span class="refund-timer"></span></span>`;
    }

    /* ========= PAYMENT ========= */
    const paymentState  = (order.paymentStatus || 'pending').toLowerCase();
    const isFinalState  = order.isFinal;
    const paymentLabel  = getPaymentLabel(paymentState);

    const paymentStatusEl = document.getElementById('paymentStatus');
    const paymentMethodEl = document.getElementById('paymentMethod');

    if (paymentStatusEl) {
      paymentStatusEl.className = `payment-status ${paymentState}`;
      paymentStatusEl.innerHTML = `
        ${paymentLabel}
        ${order.paymentStatus === 'refund_scheduled' && order.refundScheduledAt
          ? `<span class="refund-badge" data-time="${order.refundScheduledAt}">
               <span class="refund-timer"></span>
             </span>`
          : ''}`;
    }

    if (paymentMethodEl) {
      paymentMethodEl.textContent = order.paymentIntentId
        ? `Stripe (${order.paymentIntentId.slice(0, 12)}...)`
        : 'Stripe';
    }

    /* ========= SHIPPING ADDRESS ========= */
    const shippingInfoEl = document.getElementById('shippingInfo');
    if (shippingInfoEl) {
      const addr = order.shippingAddress;
      shippingInfoEl.innerHTML = addr ? `
        <div style="font-weight:700;margin-bottom:2px">${escHtml(addr.name || '')}</div>
        ${addr.address1 ? `<div>${escHtml(addr.address1)}</div>` : ''}
        ${addr.address2 ? `<div>${escHtml(addr.address2)}</div>` : ''}
        <div>${escHtml([addr.city, addr.county, addr.postcode].filter(Boolean).join(', '))}</div>
        ${addr.country ? `<div>${escHtml(addr.country)}</div>` : ''}
        ${addr.phone ? `<div style="margin-top:4px;color:#6b7280"><svg class="s4l-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-4px;flex-shrink:0;"><path d="M5 4h3.5l1.5 4-2 1.5c1 2.2 2.8 4 5 5l1.5-2 4 1.5V17a1.5 1.5 0 01-1.6 1.5A15 15 0 015 5.6 1.5 1.5 0 015 4z"/></svg> ${escHtml(addr.phone)}</div>` : ''}
      ` : 'No shipping address on file';
    }

    /* ========= BLOCK / ENABLE ACTIONS ========= */
    const lockOrder = paymentState === 'pending' || paymentState === 'failed' || isFinalState;

    statusSelect.disabled = false;
    updateBtn.disabled    = false;

    if (lockOrder) {
      statusSelect.disabled = true;
      updateBtn.disabled    = true;
      result.textContent    = isFinalState
        ? 'Order is finalized'
        : 'Cannot change status — payment not completed';
      result.className = 'error';
    } else {
      result.textContent = '';
      result.className   = '';
    }

    /* ========= ORDER-LEVEL REFUND BUTTON (hidden — replaced by per-item) ========= */
    if (refundBtn) refundBtn.style.display = 'none';

    /* ========= CANCEL SCHEDULED REFUND ========= */
    if (cancelRefundBtn) {
      cancelRefundBtn.style.display = order.canCancelRefund ? 'block' : 'none';
    }

    /* ========= STATUS SELECT ========= */
    statusSelect.innerHTML = '';

    const currentOption   = document.createElement('option');
    currentOption.value   = order.status;
    currentOption.textContent = order.status;
    currentOption.selected = true;
    statusSelect.appendChild(currentOption);

    (order.allowedActions || []).forEach(s => {
      const option = document.createElement('option');
      option.value = s;
      option.textContent = getAdminLabel(s);
      statusSelect.appendChild(option);
    });

    /* ========= SELLERS SECTION ========= */
    renderSellers(order.vendorOrders || []);

    /* ========= PRODUCTS TABLE ========= */
    ensureTableHeaders();
    ensureRefundModal();

    productsTable.innerHTML = '';

    const items = order.items || [];

    if (!items.length) {
      productsTable.innerHTML = `<tr><td colspan="7">No products found</td></tr>`;
    } else {
      items.forEach(item => {
        const qty   = Number(item.quantity || 0);
        const price = Number(item.price || 0);

        const returnedQty   = Number(item.returnQuantity || 0);
        const refundableQty = returnedQty - Number(item.refundedQuantity || 0);
        const showRefund    = canItemRefund(item);
        const returnSt      = item.returnStatus || '';
        // A refund already scheduled/processed for this item (e.g. via a goodwill
        // refund) makes approving/rejecting the return moot — grey them out.
        const alreadyRefunded = ['scheduled', 'processing', 'partially_refunded', 'processed'].includes(item.refundStatus);

        const actionBtns = [];

        // ── Admin per-item cancel (total override — any non-cancelled, non-delivered
        // state; once delivered, the goods are already with the buyer, so "cancel"
        // doesn't make sense — Goodwill Refund is the right action instead) ──
        if (item.status !== 'Cancelled' && item.status !== 'Delivered') {
          const outstandingQty = Math.max(0, qty - Number(item.refundedQuantity || 0));
          const cancelPreview = Math.max(0,
            price * outstandingQty + Number(item.shippingCost || 0) - Number(item.discountAmount || 0)
          ).toFixed(2);
          const isPaidForCancel = ['paid', 'partially_refunded'].includes((order.paymentStatus || '').toLowerCase());
          const willRefundOnCancel = isPaidForCancel && outstandingQty > 0 && item.refundStatus !== 'processed';

          actionBtns.push(
            `<button class="admin-cancel-item-btn"
              data-item-id="${item._id}"
              data-item-name="${(item.name || '').replace(/"/g, '&quot;')}"
              data-refund-preview="${cancelPreview}"
              data-will-refund="${willRefundOnCancel ? '1' : '0'}"
              data-cj-status="${item.cjOrderId ? (item.cjOrderStatus || 'unknown') : ''}"
              style="padding:3px 8px;background:#fff;color:#b91c1c;border:1px solid #b91c1c;border-radius:4px;cursor:pointer;font-size:0.75rem;margin-right:4px;margin-top:2px">
              Cancel Item
            </button>`
          );
        }

        if (returnSt === 'requested' && alreadyRefunded) {
          actionBtns.push(
            `<button disabled title="Already refunded — approving/rejecting no longer applies"
              style="padding:3px 8px;background:#e5e7eb;color:#9ca3af;border:none;border-radius:4px;cursor:not-allowed;font-size:0.75rem;margin-right:4px">
              Approve
            </button>`,
            `<button disabled title="Already refunded — approving/rejecting no longer applies"
              style="padding:3px 8px;background:#e5e7eb;color:#9ca3af;border:none;border-radius:4px;cursor:not-allowed;font-size:0.75rem">
              Reject
            </button>`
          );
        } else if (returnSt === 'requested') {
          actionBtns.push(
            `<button class="approve-return-btn"
              data-item-id="${item._id}"
              data-qty="${Number(item.returnRequestedQuantity || qty)}"
              style="padding:3px 8px;background:#1d4ed8;color:#fff;border:none;border-radius:4px;cursor:pointer;font-size:0.75rem;margin-right:4px">
              Approve
            </button>`,
            `<button class="reject-return-btn"
              data-item-id="${item._id}"
              style="padding:3px 8px;background:#b91c1c;color:#fff;border:none;border-radius:4px;cursor:pointer;font-size:0.75rem">
              Reject
            </button>`
          );
        }

        if (returnSt === 'approved' && item.returnIssue && item.returnIssue.status === 'open') {
          actionBtns.push(
            `<button class="return-issue-btn" data-decision="refund" data-item-id="${item._id}"
              style="padding:3px 8px;background:#15803d;color:#fff;border:none;border-radius:4px;cursor:pointer;font-size:0.75rem;margin-right:4px">
              Refund buyer
            </button>`,
            `<button class="return-issue-btn" data-decision="uphold" data-item-id="${item._id}"
              style="padding:3px 8px;background:#b91c1c;color:#fff;border:none;border-radius:4px;cursor:pointer;font-size:0.75rem">
              Uphold seller
            </button>`
          );
        } else if (returnSt === 'approved') {
          const approvedQty = Number(item.returnApprovedQuantity || qty);
          const retQty      = Number(item.returnQuantity || 0);
          const remainingQty = Math.max(1, approvedQty - retQty);
          actionBtns.push(
            `<select class="mark-returned-condition" style="padding:3px;border:1px solid #d1d5db;border-radius:4px;font-size:0.75rem;margin-right:4px">
              <option value="used">Used</option>
              <option value="good">Good</option>
              <option value="new">New</option>
              <option value="damaged">Damaged</option>
            </select>`,
            `<button class="mark-returned-btn"
              data-item-id="${item._id}"
              data-item-name="${(item.name || '').replace(/"/g, '&quot;')}"
              data-amount="${price * remainingQty}"
              data-dispute-open="${item.cjDisputeStatus === 'opened' ? 1 : 0}"
              data-qty="${remainingQty}"
              style="padding:3px 8px;background:#111;color:#fff;border:none;border-radius:4px;cursor:pointer;font-size:0.75rem">
              Mark Returned
            </button>`
          );
        }

        const returnEligible = ['partially_returned', 'returned'].includes(item.returnStatus);
        if (returnEligible) {
          const fullyRefunded    = item.refundStatus === 'processed' || refundableQty <= 0;
          const refundProcessing = item.refundStatus === 'processing';

          if (fullyRefunded) {
            actionBtns.push(
              `<button disabled title="Already refunded"
                style="padding:3px 8px;background:#e5e7eb;color:#9ca3af;border:none;border-radius:4px;cursor:not-allowed;font-size:0.75rem;margin-top:2px">
                Refunded <svg class="s4l-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-4px;flex-shrink:0;"><path d="M5 13l4 4L19 7"/></svg>
              </button>`
            );
          } else if (refundProcessing) {
            actionBtns.push(
              `<button disabled title="Refund in progress"
                style="padding:3px 8px;background:#e5e7eb;color:#9ca3af;border:none;border-radius:4px;cursor:not-allowed;font-size:0.75rem;margin-top:2px">
                Processing…
              </button>`
            );
          } else if (item.refundStatus === 'scheduled') {
            // shown in the scheduled-refund box below; no manual refund meanwhile
          } else if (showRefund) {
            actionBtns.push(
              `<button class="refund-item-btn"
                data-item-id="${item._id}"
                data-item-name="${(item.name || '').replace(/"/g, '&quot;')}"
                data-max-qty="${refundableQty}"
                data-price="${price}"
                data-postage-deduction="${item.returnReasonCategory === 'change_of_mind' && !item.freeReturns ? Number(item.shippingCost || 0) : 0}"
                style="padding:3px 8px;background:#b91c1c;color:#fff;border:none;border-radius:4px;cursor:pointer;font-size:0.75rem;margin-top:2px">
                Refund
              </button>`
            );
          }
        }

        // ── Goodwill refund (no return required) ──────────────
        // item.shippingAmount is never populated (always 0) — the real
        // value lives in item.shippingCost. Gate on remaining money
        // (maxGoodwill), not refund history or cancelled status, since a
        // cancelled item or a return with shipping withheld can still have
        // real unrefunded value sitting on it.
        const maxGoodwill = Math.max(0,
          price * qty
          + Number(item.shippingCost || 0)
          - Number(item.discountAmount || 0)
          - Number(item.refundedAmount || 0)
        );
        const goodwillEligible = ['paid', 'partially_refunded', 'refunded'].includes(order.paymentStatus)
          && item.refundStatus !== 'scheduled'
          && maxGoodwill > 0
          && isGoodwillRefundWindowOpen(item, order.createdAt);

        if (goodwillEligible) {
          actionBtns.push(`
            <div style="margin-top:4px">
              <button class="btn-show-admin-goodwill-form" data-item-id="${item._id}"
                style="padding:3px 8px;background:#fff;color:#0b6b6a;border:1px solid #0b6b6a;border-radius:4px;cursor:pointer;font-size:0.75rem">
                Goodwill Refund
              </button>
              <div class="admin-goodwill-form" id="admin-goodwill-form-${item._id}" style="display:none;margin-top:6px;padding:8px;border:1px solid #e5e7eb;border-radius:6px;min-width:220px">
                <label style="display:block;margin-bottom:4px;font-size:0.75rem">
                  Amount (max £${maxGoodwill.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}):
                  <input class="admin-goodwill-amount-inp" type="number" min="0.01" max="${maxGoodwill.toFixed(2)}" step="0.01" value="${maxGoodwill.toFixed(2)}"
                    style="display:block;width:100%;margin-top:2px;padding:4px;border:1px solid #d1d5db;border-radius:4px;box-sizing:border-box;font-size:0.78rem" />
                </label>
                <label style="display:block;margin-bottom:4px;font-size:0.75rem">
                  Paid by:
                  <select class="admin-goodwill-paidby-sel" style="display:block;width:100%;margin-top:2px;padding:4px;border:1px solid #d1d5db;border-radius:4px;font-size:0.78rem">
                    <option value="platform" selected>Sell4Life (platform absorbs cost)</option>
                    <option value="vendor">Vendor (deducted from their payout)</option>
                  </select>
                </label>
                <label style="display:block;margin-bottom:6px;font-size:0.75rem">
                  Reason (required):
                  <input class="admin-goodwill-reason-inp" type="text" placeholder="e.g. goodwill gesture, dispute resolution"
                    style="display:block;width:100%;margin-top:2px;padding:4px;border:1px solid #d1d5db;border-radius:4px;box-sizing:border-box;font-size:0.78rem" />
                </label>
                <p style="font-size:0.7rem;color:#9ca3af;margin:0 0 6px">Scheduled 24h out — cancellable until then. No item return required.</p>
                <div style="display:flex;gap:6px">
                  <button class="btn-submit-admin-goodwill" data-item-id="${item._id}" data-max="${maxGoodwill.toFixed(2)}"
                    style="padding:4px 10px;background:#0b6b6a;color:#fff;border:none;border-radius:4px;cursor:pointer;font-size:0.75rem">
                    Schedule
                  </button>
                  <button class="btn-cancel-admin-goodwill-form" data-item-id="${item._id}"
                    style="padding:4px 10px;background:#f3f4f6;border:1px solid #d1d5db;border-radius:4px;cursor:pointer;font-size:0.75rem">
                    Cancel
                  </button>
                </div>
              </div>
            </div>`);
        }

        const cjCancelBtns = item.cjOrderStatus !== 'cancelled' ? `
              <button class="btn-retry-cj-cancel" data-item-id="${item._id}"
                style="margin-top:4px;margin-right:4px;padding:3px 8px;background:#fff;border:1px solid #92400e;color:#92400e;border-radius:4px;cursor:pointer;font-size:0.72rem">
                Retry CJ cancel
              </button>
              <button class="btn-abandon-cj-cancel" data-item-id="${item._id}"
                style="margin-top:4px;padding:3px 8px;background:#fff;border:1px solid #6b7280;color:#374151;border-radius:4px;cursor:pointer;font-size:0.72rem">
                Keep item — stop trying to cancel
              </button>` : '';

        if (item.cjCancelDenied && item.refundStatus === 'scheduled') {
          actionBtns.push(`
            <div style="margin-top:4px;padding:6px;background:#fffbeb;border:1px solid #f59e0b;border-radius:6px;font-size:0.72rem;color:#92400e;min-width:200px">
              Cancel requested, but CJ couldn't stop the shipment — it may already be on its way.
              <div style="margin-top:2px">No refund yet — retrying CJ automatically, refund fires as soon as they confirm the cancellation</div>
              <div style="font-size:0.68rem;color:#a16207;margin-top:2px">Next automatic retry: <strong class="goodwill-countdown" data-time="${item.refundScheduledAt}"></strong> (${new Date(item.refundScheduledAt).toLocaleString()})</div>
              <div>${cjCancelBtns}</div>
            </div>`);
        }

        if (item.cjCancelDenied && item.refundStatus === 'requested') {
          actionBtns.push(`
            <div style="margin-top:4px;padding:6px;background:#fee2e2;border:1px solid #ef4444;border-radius:6px;font-size:0.72rem;color:#991b1b;min-width:200px">
              CJ never confirmed this cancellation (or the item was delivered before it could) — automatic retry has stopped. Needs a manual decision: refund now, or leave as-is.
              <div>${cjCancelBtns}</div>
            </div>`);
        }

        if (item.goodwillRefund && item.refundStatus === 'scheduled') {
          actionBtns.push(`
            <div style="margin-top:4px;padding:6px;background:#fff7ed;border:1px solid #fed7aa;border-radius:6px;font-size:0.72rem;color:#92400e;min-width:200px">
              Goodwill ${gbp(item.goodwillRefundAmount || 0)} (${item.goodwillPaidBy || 'vendor'}) scheduled —
              <strong class="goodwill-countdown" data-time="${item.refundScheduledAt}"></strong>
              <div style="font-size:0.68rem;color:#a16207;margin-top:2px">Executes ${new Date(item.refundScheduledAt).toLocaleString()}</div>
              <button class="btn-cancel-admin-goodwill" data-item-id="${item._id}"
                style="display:block;margin-top:4px;padding:3px 8px;background:#fff;border:1px solid #b91c1c;color:#b91c1c;border-radius:4px;cursor:pointer;font-size:0.72rem">
                Cancel
              </button>
            </div>`);
        }

        if (item.returnRefundScheduled && item.refundStatus === 'scheduled') {
          actionBtns.push(`
            <div style="margin-top:4px;padding:6px;background:#fff7ed;border:1px solid #fed7aa;border-radius:6px;font-size:0.72rem;color:#92400e;min-width:200px">
              <strong>Refund of ${gbp(Number(item.scheduledRefundAmount) || price * Number(item.returnRefundQty || 0))}</strong> in
              <strong class="goodwill-countdown" data-time="${item.refundScheduledAt}"></strong>
              <div style="font-size:0.68rem;color:#a16207;margin-top:2px">${({ cancel: 'Cancellation', return: 'Return', manual: 'Manual refund' })[item.scheduledRefundKind] || 'Return'}${item.scheduledRefundBy ? ` · by ${item.scheduledRefundBy === 'vendor' ? 'seller' : 'admin'}` : ''} · executes ${new Date(item.refundScheduledAt).toLocaleString()}${item.refundReason ? ` · Reason: ${escHtml(item.refundReason)}` : ''}</div>
              <button class="btn-cancel-return-refund" data-item-id="${item._id}"
                style="display:block;margin-top:4px;padding:3px 8px;background:#fff;border:1px solid #b91c1c;color:#b91c1c;border-radius:4px;cursor:pointer;font-size:0.72rem">
                Stop refund
              </button>
            </div>`);
        }

        if (item.cjDisputeStatus === 'opened') {
          actionBtns.push(`
            <div style="margin-top:4px;padding:6px;background:#f0f9f8;border:1px solid #0b6b6a;border-radius:6px;font-size:0.72rem;color:#0b6b6a;min-width:200px">
              CJ dispute opened for this return — CJ support is reviewing it, no action needed right now.
            </div>`);
        }

        if (item.cjDisputeStatus === 'failed') {
          actionBtns.push(`
            <div style="margin-top:4px;padding:6px;background:#fef2f2;border:1px solid #fca5a5;border-radius:6px;font-size:0.72rem;color:#b91c1c;min-width:200px">
              Couldn't auto-open a CJ dispute for this return (${escHtml(item.cjDisputeError || 'unknown error')}) — the vendor needs to open one manually in their CJ dashboard.
            </div>`);
        }

        if (item.cjDisputeStatus === 'resolved') {
          const resolvedBg = item.cjDisputeOutcome === 'reject' ? '#fef2f2' : '#f0fdf4';
          const resolvedBorder = item.cjDisputeOutcome === 'reject' ? '#fca5a5' : '#86efac';
          const resolvedColor = item.cjDisputeOutcome === 'reject' ? '#b91c1c' : '#166534';
          const outcomeText = item.cjDisputeOutcome === 'refund'
            ? `refunded $${Number(item.cjDisputeRefundAmount || 0).toFixed(2)} to the vendor's CJ balance`
            : item.cjDisputeOutcome === 'reissue' ? 'CJ agreed to reissue a replacement'
            : item.cjDisputeOutcome === 'reject' ? 'CJ rejected this dispute'
            : 'see the vendor\'s CJ dashboard for details';
          actionBtns.push(`
            <div style="margin-top:4px;padding:6px;background:${resolvedBg};border:1px solid ${resolvedBorder};border-radius:6px;font-size:0.72rem;color:${resolvedColor};min-width:200px">
              CJ dispute resolved — ${outcomeText}.
            </div>`);
        }

        const itemHistory = Array.isArray(item.returnHistory) && item.returnHistory.length
          ? item.returnHistory.slice().sort((a, b) => new Date(a.at) - new Date(b.at))
              .map(h => `${new Date(h.at).toLocaleString()} — ${escHtml(h.note || h.type)}${h.quantity > 0 ? ` ×${h.quantity}` : ''}`)
              .join('<br>')
          : '';

        const titleHtml = `<div class="admin-title-wrap"><span class="admin-title">${escHtml(item.name)}</span></div>`;
        const nameCell = itemHistory
          ? `${titleHtml}<div style="margin-top:4px">
              <button type="button" class="s4l-collapse-toggle" style="font-size:0.75rem;color:#6b7280">
                History <span class="s4l-collapse-caret">▾</span>
              </button>
              <div class="s4l-collapse-body s4l-soft"><div class="s4l-soft-inner">${itemHistory}</div></div>
            </div>`
          : titleHtml;

        const tr = document.createElement('tr');
        tr.innerHTML = `
          <td>${nameCell}</td>
          <td>${qty}</td>
          <td>${gbp(price)}</td>
          <td>${gbp(qty * price)}</td>
          <td>${badge('return', item.returnStatus)}${item.returnShipment && item.returnShipment.postedAt && ['approved', 'partially_returned', 'returned'].includes(item.returnStatus)
            ? `<div style="font-size:0.72rem;color:#1e3a8a;margin-top:4px;white-space:normal">Posted back ${new Date(item.returnShipment.postedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}${item.returnShipment.trackingNumber ? ` · ${escHtml(item.returnShipment.trackingNumber)}${item.returnShipment.carrier ? ` (${escHtml(item.returnShipment.carrier)})` : ''}` : ' · no tracking'}</div>`
            : ''}${adminSerialReviewHTML(item)}</td>
          <td>${badge('refund', item.refundStatus)}</td>
          <td style="white-space:nowrap">
            <div class="order-actions-wrapper">
              <button type="button" class="order-actions-toggle" data-item-id="${item._id}" style="font-size:0.8rem;padding:4px 12px">
                Actions <span class="oat-caret">▾</span>
              </button>
              <div class="order-actions-menu" id="item-actions-menu-${item._id}">
                ${actionBtns.length ? actionBtns.join('') : '<p style="margin:0;font-size:0.78rem;color:#9ca3af">No actions available</p>'}
              </div>
            </div>
          </td>`;

        productsTable.appendChild(tr);
      });
    }

    /* ========= HISTORY ========= */
    renderStatusHistory(order);

    /* ========= TIMER ========= */
    initRefundTimers();
    initGoodwillTimers();

    /* ========= SCROLL LONG TITLES — same pattern as cart/checkout ========= */
    requestAnimationFrame(() => {
      document.querySelectorAll('.admin-title-wrap').forEach((wrap) => {
        const span = wrap.querySelector('.admin-title');
        if (span && span.scrollWidth > wrap.offsetWidth + 2) {
          span.classList.add('scrollable');
        }
      });
    });
  } catch (err) {
    console.error(err);
    result.textContent = 'Failed to load order';
    result.className   = 'error';
  }
}

/* ================================
   TIMER
================================ */
function initRefundTimers() {
  const elements = document.querySelectorAll('.refund-badge');
  if (!elements.length) return;

  function update() {
    const now = Date.now();
    elements.forEach(el => {
      const target  = new Date(el.dataset.time).getTime();
      const timerEl = el.querySelector('.refund-timer');
      if (!timerEl) return;
      const diff = target - now;
      if (diff <= 0) { timerEl.textContent = ' • processing...'; return; }
      const h = Math.floor(diff / (1000 * 60 * 60));
      const m = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
      const s = Math.floor((diff % (1000 * 60)) / 1000);
      timerEl.textContent = ` • ${h}h ${m}m ${s}s`;
    });
  }

  update();
  setInterval(update, 1000);
}

/* ======================================================
   GOODWILL REFUND COUNTDOWNS (one per scheduled item)
====================================================== */
let goodwillTimerInterval;

function initGoodwillTimers() {
  const els = document.querySelectorAll('.goodwill-countdown');
  if (!els.length) {
    if (goodwillTimerInterval) clearInterval(goodwillTimerInterval);
    return;
  }

  function update() {
    const now = Date.now();
    els.forEach((el) => {
      const target = new Date(el.dataset.time).getTime();
      const diff = target - now;
      if (diff <= 0) { el.textContent = 'Processing…'; return; }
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

/* ================================
   CLICK HANDLER (delegated)
================================ */
document.addEventListener('click', async (e) => {
  /* --- Actions dropdown: open/close (layer 1 of the 2-layer guard —
     an action can't even be reached without deliberately opening its menu
     first; the confirm dialog on each action is layer 2). Same pattern as
     the buyer-facing order-details page (orders-details.js/.order-actions-*). --- */
  const actionsToggle = e.target.closest('.order-actions-toggle');
  if (actionsToggle) {
    const menu = actionsToggle.parentElement.querySelector('.order-actions-menu');
    document.querySelectorAll('.order-actions-menu.open').forEach(m => { if (m !== menu) m.classList.remove('open'); });
    menu?.classList.toggle('open');
    return;
  }
  if (!e.target.closest('.order-actions-wrapper')) {
    document.querySelectorAll('.order-actions-menu.open').forEach(m => m.classList.remove('open'));
  }

  /* --- Item History collapsible — was a native <details>, which can't be
     CSS-animated; toggled the same way as the actions menu now. --- */
  const collapseToggle = e.target.closest('.s4l-collapse-toggle');
  if (collapseToggle) {
  // Only one open at a time: opening this one softly closes the others
  // (same as the admin Orders/Users/Vendors rows).
    const opening = !collapseToggle.classList.contains('open');
    if (opening && !collapseToggle.classList.contains('od-tools-toggle')) {
      document.querySelectorAll('.s4l-collapse-toggle.open:not(.od-tools-toggle)').forEach(t => {
        t.classList.remove('open');
        t.nextElementSibling?.classList.remove('open');
      });
    }
    collapseToggle.classList.toggle('open', opening);
    collapseToggle.nextElementSibling?.classList.toggle('open', opening);
    return;
  }

  /* --- Admin per-item cancel (total override) --- */
  const adminCancelBtn = e.target.closest('.admin-cancel-item-btn');
  if (adminCancelBtn) {
    const itemId  = adminCancelBtn.dataset.itemId;
    const name    = adminCancelBtn.dataset.itemName;
    const amt     = adminCancelBtn.dataset.refundPreview;
    const willRefund = adminCancelBtn.dataset.willRefund === '1';
    const cjStatus = adminCancelBtn.dataset.cjStatus;
    // Surfaces the item's cached cjOrderStatus so the confirm dialog doesn't
    // read as if CJ is being ignored — the actual cancel attempt always
    // re-checks live with CJ regardless of what's shown here, this is just
    // visibility into what we already know going in.
    const cjLine = cjStatus
      ? `\n\nLast known CJ status: ${cjStatus}. We'll confirm live with CJ before refunding — an already-dispatched item goes to manual review instead of being refunded.`
      : '';

    const msg = willRefund
      ? `Cancel "${name}"?\n\nA refund of ${gbpText(amt)} will be sent to the customer automatically in 24 hours. You can stop it until then.${cjLine}\n\nReason (required):`
      : `Cancel "${name}"?${cjLine}\n\nReason (required):`;

    const cancelReason = await showPrompt(msg, 'Why is this item being cancelled?');
    if (cancelReason === null) return;
    if (!String(cancelReason).trim()) { await showAlert('A reason is required — nothing was changed.'); return; }

    adminCancelBtn.disabled = true;
    adminCancelBtn.textContent = 'Cancelling...';
    try {
      const res = await authFetch(`${API_BASE}/admin/orders/${orderId}/items/${itemId}/cancel`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: String(cancelReason).trim() }),
      });
      const data = await res.json();
      if (!res.ok) { await showAlert(data.error || 'Cancel failed'); return; }
      loadOrder();
    } catch (err) {
      await showAlert('Something went wrong');
    } finally {
      adminCancelBtn.disabled = false;
      adminCancelBtn.textContent = 'Cancel Item';
    }
    return;
  }

  /* --- Retry a CJ order cancel on-demand --- */
  const retryCjBtn = e.target.closest('.btn-retry-cj-cancel');
  if (retryCjBtn) {
    const itemId = retryCjBtn.dataset.itemId;
    if (!(await showConfirm('Retry cancelling this item with CJ now?\n\nIf CJ accepts the cancellation, the customer is refunded automatically.'))) return;
    retryCjBtn.disabled = true;
    retryCjBtn.textContent = 'Retrying…';
    try {
      const res = await authFetch(`${API_BASE}/admin/orders/${orderId}/items/${itemId}/retry-cj-cancel`, {
        method: 'PATCH',
      });
      const data = await res.json();
      if (!res.ok) {
        await showAlert(data.error || 'CJ cancel failed');
        retryCjBtn.disabled = false;
        retryCjBtn.textContent = 'Retry CJ cancel';
        return;
      }
      loadOrder();
    } catch (err) {
      await showAlert('Something went wrong');
      retryCjBtn.disabled = false;
      retryCjBtn.textContent = 'Retry CJ cancel';
    }
    return;
  }

  /* --- Give up on the cancellation and let the shipment proceed --- */
  const abandonCjBtn = e.target.closest('.btn-abandon-cj-cancel');
  if (abandonCjBtn) {
    const itemId = abandonCjBtn.dataset.itemId;
    const confirmed = await showConfirm('Keep this item?\n\nThis stops the automatic cancellation retries — no refund will be issued and the order continues as normal.');
    if (!confirmed) return;

    abandonCjBtn.disabled = true;
    abandonCjBtn.textContent = 'Updating…';
    try {
      const res = await authFetch(`${API_BASE}/admin/orders/${orderId}/items/${itemId}/abandon-cj-cancel`, {
        method: 'PATCH',
      });
      const data = await res.json();
      if (!res.ok) {
        await showAlert(data.error || 'Failed to update');
        abandonCjBtn.disabled = false;
        abandonCjBtn.textContent = 'Keep item — stop trying to cancel';
        return;
      }
      loadOrder();
    } catch (err) {
      await showAlert('Something went wrong');
      abandonCjBtn.disabled = false;
      abandonCjBtn.textContent = 'Keep item — stop trying to cancel';
    }
    return;
  }

  /* --- Approve return --- */
  const approveBtn = e.target.closest('.approve-return-btn');
  if (approveBtn) {
    if (!(await showConfirm(`Approve this return (×${approveBtn.dataset.qty})? The buyer will be told to send the item back.`))) return;
    approveBtn.disabled = true;
    approveBtn.textContent = '...';
    try {
      const res = await authFetch(
        `${API_BASE}/admin/orders/${orderId}/items/${approveBtn.dataset.itemId}/approve-return`,
        { method: 'PATCH', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ quantity: Number(approveBtn.dataset.qty) }) }
      );
      const data = await res.json();
      if (!res.ok) { await showAlert(data.error || 'Failed'); return; }
      loadOrder();
    } catch (err) { showAlert('Something went wrong'); }
    finally { approveBtn.disabled = false; approveBtn.textContent = 'Approve'; }
    return;
  }

  /* --- Reject return --- */
  const rejectBtn = e.target.closest('.reject-return-btn');
  if (rejectBtn) {
    const reason = (await showPrompt('Rejection reason (optional):')) ?? '';
    rejectBtn.disabled = true;
    rejectBtn.textContent = '...';
    try {
      const res = await authFetch(
        `${API_BASE}/admin/orders/${orderId}/items/${rejectBtn.dataset.itemId}/reject-return`,
        { method: 'PATCH', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ reason }) }
      );
      const data = await res.json();
      if (!res.ok) { await showAlert(data.error || 'Failed'); return; }
      loadOrder();
    } catch (err) { showAlert('Something went wrong'); }
    finally { rejectBtn.disabled = false; rejectBtn.textContent = 'Reject'; }
    return;
  }

  /* --- Cancel scheduled return refund --- */
  const cancelRetRefundBtn = e.target.closest('.btn-cancel-return-refund');
  if (cancelRetRefundBtn) {
    const stopReason = await showPrompt('Stop this scheduled refund?\n\nThe customer will NOT be refunded unless someone refunds manually later. (If it was a cancellation of a non-CJ item, the cancellation is undone too.)\n\nReason (required):', 'Why are you stopping it?');
    if (stopReason === null) return;
    if (!String(stopReason).trim()) { await showAlert('A reason is required — nothing was changed.'); return; }
    cancelRetRefundBtn.disabled = true;
    try {
      const res = await authFetch(`${API_BASE}/admin/orders/${orderId}/items/${cancelRetRefundBtn.dataset.itemId}/return-refund/cancel`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reason: String(stopReason).trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { await showAlert(data.error || 'Failed to cancel'); return; }
      loadOrder();
    } catch (err) { showAlert('Something went wrong'); }
    finally { cancelRetRefundBtn.disabled = false; }
    return;
  }

  /* --- Serial photos --- */
  const serialPhotoBtn = e.target.closest('.admin-serial-photo');
  if (serialPhotoBtn) {
    const win = window.open('', '_blank');
    try {
      const res = await authFetch(`${API_BASE}/admin/orders/${orderId}/items/${serialPhotoBtn.dataset.itemId}/serial/photo/${serialPhotoBtn.dataset.photoId}`);
      if (!res.ok) throw new Error();
      const url = URL.createObjectURL(await res.blob());
      if (win) win.location.href = url; else window.location.href = url;
    } catch { win?.close(); showAlert('Could not open the photo'); }
    return;
  }

  /* --- Wrong-item review: refund buyer / uphold seller --- */
  const issueBtn = e.target.closest('.return-issue-btn');
  if (issueBtn) {
    const refund = issueBtn.dataset.decision === 'refund';
    const note = await showPrompt(
      refund
        ? 'Refund the buyer?\n\nThe item is marked returned and the usual refund is sent in 24 hours (you can still stop it until then).\n\nReason (shown to the buyer and seller):'
        : 'Uphold the seller?\n\nThe return is refused and the buyer is NOT refunded. Both are told.\n\nReason (shown to the buyer and seller):',
      refund ? 'e.g. the buyer showed proof it was the right unit' : 'e.g. photos show a different unit'
    );
    if (note === null) return;
    if (note.trim().length < 3) { await showAlert('A reason is required — nothing was changed.'); return; }
    issueBtn.disabled = true;
    try {
      const res = await authFetch(`${API_BASE}/admin/orders/${orderId}/items/${issueBtn.dataset.itemId}/return-issue`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision: issueBtn.dataset.decision, note: note.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { await showAlert(data.error || 'Failed'); return; }
      loadOrder();
    } catch { showAlert('Something went wrong'); }
    finally { issueBtn.disabled = false; }
    return;
  }

  /* --- Mark returned --- */
  const markReturnedBtn = e.target.closest('.mark-returned-btn');
  if (markReturnedBtn) {
    const td        = markReturnedBtn.closest('td');
    const condition = td?.querySelector('.mark-returned-condition')?.value || 'used';
    const mrQty  = Number(markReturnedBtn.dataset.qty);
    const mrName = markReturnedBtn.dataset.itemName || 'this item';
    const reason = await showPrompt(
      (markReturnedBtn.dataset.disputeOpen === '1'
        ? `⚠ The CJ dispute for this item is still open — CJ hasn't decided yet.\nOnly continue if the item has PHYSICALLY ARRIVED BACK.\n\n`
        : '') +
      `Mark "${escHtml(mrName)}" ×${mrQty} as returned (condition: ${escHtml(condition)})?\n\n` +
      `A refund of about ${gbpText(markReturnedBtn.dataset.amount)} will be sent to the buyer automatically in 24 hours. You can cancel it until then.\n\n` +
      `Reason (required):`,
      'e.g. item received back at warehouse'
    );
    if (reason === null) return;
    if (!reason.trim()) { await showAlert('A reason is required — nothing was changed.'); return; }
    markReturnedBtn.disabled = true;
    markReturnedBtn.textContent = '...';
    try {
      const res = await authFetch(
        `${API_BASE}/admin/orders/${orderId}/items/${markReturnedBtn.dataset.itemId}/mark-returned`,
        { method: 'PATCH', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ quantity: mrQty, condition, reason: reason.trim() }) }
      );
      const data = await res.json();
      if (!res.ok) { await showAlert(data.error || 'Failed'); return; }
      loadOrder();
    } catch (err) { showAlert('Something went wrong'); }
    finally { markReturnedBtn.disabled = false; markReturnedBtn.textContent = 'Mark Returned'; }
    return;
  }

  /* --- Goodwill refund: show/hide form --- */
  const showGoodwillBtn = e.target.closest('.btn-show-admin-goodwill-form');
  if (showGoodwillBtn) {
    const form = document.getElementById(`admin-goodwill-form-${showGoodwillBtn.dataset.itemId}`);
    if (form) form.style.display = 'block';
    return;
  }
  const cancelGoodwillFormBtn = e.target.closest('.btn-cancel-admin-goodwill-form');
  if (cancelGoodwillFormBtn) {
    const form = document.getElementById(`admin-goodwill-form-${cancelGoodwillFormBtn.dataset.itemId}`);
    if (form) form.style.display = 'none';
    return;
  }

  /* --- Goodwill refund: submit --- */
  const submitGoodwillBtn = e.target.closest('.btn-submit-admin-goodwill');
  if (submitGoodwillBtn) {
    const itemId = submitGoodwillBtn.dataset.itemId;
    const max    = Number(submitGoodwillBtn.dataset.max || 0);
    const form   = document.getElementById(`admin-goodwill-form-${itemId}`);
    const amount = Number(form?.querySelector('.admin-goodwill-amount-inp')?.value);
    const paidBy = form?.querySelector('.admin-goodwill-paidby-sel')?.value || 'platform';
    const reason = form?.querySelector('.admin-goodwill-reason-inp')?.value.trim();

    if (!Number.isFinite(amount) || amount <= 0 || amount > max + 0.001) {
      await showAlert(`Enter an amount between £0.01 and ${gbpText(max)}`);
      return;
    }
    if (!reason) {
      await showAlert('Please explain the reason for this goodwill refund');
      return;
    }

    const payerLabel = paidBy === 'vendor' ? "the vendor's payout" : 'Sell4Life (the platform)';
    const confirmed = await showConfirm(`Schedule a ${gbpText(amount)} goodwill refund, paid by ${payerLabel}? No item return required. Executes in 24h unless cancelled.`);
    if (!confirmed) return;

    submitGoodwillBtn.disabled = true;
    submitGoodwillBtn.textContent = '...';

    try {
      const res = await authFetch(`${API_BASE}/admin/orders/${orderId}/items/${itemId}/goodwill-refund`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ amount, reason, paidBy }),
      });
      const data = await res.json();
      if (!res.ok) { await showAlert(data.error || 'Failed to schedule goodwill refund'); return; }
      loadOrder();
    } catch (err) {
      await showAlert('Something went wrong');
    } finally {
      submitGoodwillBtn.disabled = false;
      submitGoodwillBtn.textContent = 'Schedule';
    }
    return;
  }

  /* --- Goodwill refund: cancel scheduled --- */
  const cancelGoodwillBtn = e.target.closest('.btn-cancel-admin-goodwill');
  if (cancelGoodwillBtn) {
    const itemId = cancelGoodwillBtn.dataset.itemId;

    const confirmed = await showConfirm('Cancel this scheduled goodwill refund?');
    if (!confirmed) return;

    cancelGoodwillBtn.disabled = true;
    cancelGoodwillBtn.textContent = '...';

    try {
      const res = await authFetch(`${API_BASE}/admin/orders/${orderId}/items/${itemId}/goodwill-refund/cancel`, {
        method: 'PATCH',
      });
      const data = await res.json();
      if (!res.ok) { await showAlert(data.error || 'Failed to cancel'); return; }
      loadOrder();
    } catch (err) {
      await showAlert('Something went wrong');
    } finally {
      cancelGoodwillBtn.disabled = false;
      cancelGoodwillBtn.textContent = 'Cancel';
    }
    return;
  }

  /* --- Open refund modal --- */
  const refundItemBtn = e.target.closest('.refund-item-btn');
  if (refundItemBtn) {
    openRefundModal(
      refundItemBtn.dataset.itemId,
      refundItemBtn.dataset.itemName,
      Number(refundItemBtn.dataset.maxQty),
      Number(refundItemBtn.dataset.price),
      Number(refundItemBtn.dataset.postageDeduction),
    );
    return;
  }

  /* --- Cancel modal --- */
  if (e.target.id === 'modalCancelBtn') {
    document.getElementById('itemRefundModal').style.display = 'none';
    return;
  }

  /* --- Close on backdrop click --- */
  if (e.target.id === 'itemRefundModal') {
    e.target.style.display = 'none';
    return;
  }

  /* --- Confirm refund --- */
  if (e.target.id === 'modalConfirmBtn') {
    const qty = Number(document.getElementById('modalQtyInput').value);

    if (!qty || qty < 1 || qty > _refundTarget.maxQty) {
      await showAlert(`Enter a quantity between 1 and ${_refundTarget.maxQty}`);
      return;
    }

    const refundReason = (document.getElementById('modalReasonInput')?.value || '').trim();
    if (!refundReason) {
      await showAlert('A reason is required — nothing was changed.');
      return;
    }

    const btn = e.target;
    btn.disabled    = true;
    btn.textContent = 'Processing...';

    try {
      const res = await authFetch(
        `${API_BASE}/admin/orders/${orderId}/items/${_refundTarget.itemId}/refund`,
        {
          method:  'POST',
          headers: { 'Content-Type': 'application/json' },
          body:    JSON.stringify({ quantity: qty, reason: refundReason }),
        }
      );

      const data = await res.json();

      if (!res.ok) {
        await showAlert(data.error || 'Refund failed');
        return;
      }

      document.getElementById('itemRefundModal').style.display = 'none';
      const modalReason = document.getElementById('modalReasonInput');
      if (modalReason) modalReason.value = '';
      await showAlert(data.scheduled
        ? `Refund of ${gbpText(data.amount || 0)} scheduled. It will be sent in 24 hours unless you stop it.`
        : `Refund of ${gbpText(data.refundedAmount || 0)} recorded.`);
      loadOrder();
    } catch (err) {
      console.error(err);
      await showAlert('Something went wrong. Please try again.');
    } finally {
      btn.disabled    = false;
      btn.textContent = 'Schedule Refund';
    }
  }
});

/* ================================
   QTY INPUT → live amount preview
================================ */
document.addEventListener('input', e => {
  if (e.target.id === 'modalQtyInput') updateModalAmount();
});

/* ================================
   INIT
================================ */
loadOrder();

updateBtn.addEventListener('click', async () => {
  const newStatus = statusSelect.value;
  if (!newStatus) return;

  if (newStatus === 'Cancelled') {
    // Mirrors the backend's shouldScheduleRefund gate (routes/adminOrders.js)
    // so the preview only claims a refund will fire when one actually will.
    const alreadyScheduled = currentOrder?.refundStatus === 'scheduled'
      || currentOrder?.paymentStatus === 'refund_scheduled'
      || !!currentOrder?.refundScheduledAt;
    const alreadyRefunded = currentOrder?.paymentStatus === 'refunded' || currentOrder?.refundStatus === 'processed';
    const willRefund = currentOrder?.paymentStatus === 'paid' && !alreadyScheduled && !alreadyRefunded;

    const msg = willRefund
      ? `Force cancel this order?\n\nThis schedules a full refund of ${gbpText(currentOrder.total || 0)} for the ENTIRE order (all items/vendors) and cannot be undone.`
      : 'Force cancel this order?\n\nThis cannot be undone.';

    const confirmed = await showConfirm(msg);
    if (!confirmed) return;
  }

  try {
    updateBtn.disabled    = true;
    updateBtn.textContent = 'Updating...';

    const res = await authFetch(`${API_BASE}/admin/orders/${orderId}/status`, {
      method:  'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ status: newStatus }),
    });

    const data = await res.json();

    if (!res.ok) {
      await showAlert(data.error || 'Update failed');
      return;
    }

    loadOrder();
  } catch (err) {
    console.error(err);
    await showAlert('Something went wrong');
  } finally {
    updateBtn.textContent = 'Update Status';
  }
});

/* ================================
   TEMPORARY — FORCE CJ ORDER STATUS SYNC
   Runs the cjOrderStatusSyncWorker's sync on demand for this order,
   instead of waiting up to 2h for its next tick. Remove once the
   worker has been confirmed working for a while.
================================ */
const cjSyncBtn    = document.getElementById('cjSyncNowBtn');
const cjSyncResult = document.getElementById('cjSyncResult');

if (cjSyncBtn) {
  cjSyncBtn.addEventListener('click', async () => {
    try {
      cjSyncBtn.disabled    = true;
      cjSyncBtn.textContent = 'Syncing...';
      cjSyncResult.style.display = 'none';

      const res  = await authFetch(`${API_BASE}/admin/orders/cj-status-sync-run`, { method: 'POST' });
      const data = await res.json();

      cjSyncResult.style.display = 'block';
      cjSyncResult.textContent = JSON.stringify(data, null, 2);

      if (res.ok && data.updated > 0) loadOrder();
    } catch (err) {
      console.error(err);
      cjSyncResult.style.display = 'block';
      cjSyncResult.textContent = 'Request failed: ' + err.message;
    } finally {
      cjSyncBtn.disabled    = false;
      cjSyncBtn.textContent = 'Force CJ Sync Now';
    }
  });
}

/* ================================
   TEMPORARY — ONE-OFF BACKFILLS (platform-wide, not scoped to this order)
   Remove once run.
================================ */
const backfillVendorStatusBtn = document.getElementById('backfillVendorStatusBtn');

if (backfillVendorStatusBtn) {
  backfillVendorStatusBtn.addEventListener('click', async () => {
    if (!(await window.s4lConfirm('Recompute vendorOrders[].status for every order on the platform? Safe to run more than once.'))) return;
    try {
      backfillVendorStatusBtn.disabled    = true;
      backfillVendorStatusBtn.textContent = 'Running...';
      cjSyncResult.style.display = 'none';

      const res  = await authFetch(`${API_BASE}/admin/orders/backfill-vendor-status`, { method: 'POST' });
      const data = await res.json();

      cjSyncResult.style.display = 'block';
      cjSyncResult.textContent = JSON.stringify(data, null, 2);

      if (res.ok && data.ordersUpdated > 0) loadOrder();
    } catch (err) {
      console.error(err);
      cjSyncResult.style.display = 'block';
      cjSyncResult.textContent = 'Request failed: ' + err.message;
    } finally {
      backfillVendorStatusBtn.disabled    = false;
      backfillVendorStatusBtn.textContent = 'Backfill Vendor Status (All Orders)';
    }
  });
}

const backfillDeliveredNotifyBtn = document.getElementById('backfillDeliveredNotifyBtn');

if (backfillDeliveredNotifyBtn) {
  backfillDeliveredNotifyBtn.addEventListener('click', async () => {
    if (!(await window.s4lConfirm('Send the "Delivered" email + message to every buyer whose item is already Delivered but never got notified? Only run this ONCE — running it again after the live flow has since notified some buyers will re-notify them.'))) return;
    try {
      backfillDeliveredNotifyBtn.disabled    = true;
      backfillDeliveredNotifyBtn.textContent = 'Sending...';
      cjSyncResult.style.display = 'none';

      const res  = await authFetch(`${API_BASE}/admin/orders/backfill-delivered-notifications`, { method: 'POST' });
      const data = await res.json();

      cjSyncResult.style.display = 'block';
      cjSyncResult.textContent = JSON.stringify(data, null, 2);
    } catch (err) {
      console.error(err);
      cjSyncResult.style.display = 'block';
      cjSyncResult.textContent = 'Request failed: ' + err.message;
    } finally {
      backfillDeliveredNotifyBtn.disabled    = false;
      backfillDeliveredNotifyBtn.textContent = 'Send Missed Delivered Notifications (All Orders)';
    }
  });
}

const cjEligibilityBtn = document.getElementById('cjEligibilityBtn');

if (cjEligibilityBtn) {
  cjEligibilityBtn.addEventListener('click', async () => {
    try {
      cjEligibilityBtn.disabled    = true;
      cjEligibilityBtn.textContent = 'Checking...';
      cjSyncResult.style.display = 'none';

      const res  = await authFetch(`${API_BASE}/admin/orders/${orderId}/debug-cj-eligibility`);
      const data = await res.json();

      cjSyncResult.style.display = 'block';
      cjSyncResult.textContent = JSON.stringify(data, null, 2);
    } catch (err) {
      console.error(err);
      cjSyncResult.style.display = 'block';
      cjSyncResult.textContent = 'Request failed: ' + err.message;
    } finally {
      cjEligibilityBtn.disabled    = false;
      cjEligibilityBtn.textContent = 'Check CJ Eligibility';
    }
  });
}

const cjSyncMatchBtn = document.getElementById('cjSyncMatchBtn');

if (cjSyncMatchBtn) {
  cjSyncMatchBtn.addEventListener('click', async () => {
    try {
      cjSyncMatchBtn.disabled    = true;
      cjSyncMatchBtn.textContent = 'Tracing...';
      cjSyncResult.style.display = 'none';

      const res  = await authFetch(`${API_BASE}/admin/orders/${orderId}/debug-cj-sync-match`);
      const data = await res.json();

      cjSyncResult.style.display = 'block';
      cjSyncResult.textContent = JSON.stringify(data, null, 2);
    } catch (err) {
      console.error(err);
      cjSyncResult.style.display = 'block';
      cjSyncResult.textContent = 'Request failed: ' + err.message;
    } finally {
      cjSyncMatchBtn.disabled    = false;
      cjSyncMatchBtn.textContent = 'Trace Sync Match';
    }
  });
}

const cjBackfillCarrierBtn = document.getElementById('cjBackfillCarrierBtn');

if (cjBackfillCarrierBtn) {
  cjBackfillCarrierBtn.addEventListener('click', async () => {
    try {
      const itemId = currentOrder?.items?.[0]?._id;
      if (!itemId) { cjSyncResult.style.display = 'block'; cjSyncResult.textContent = 'No item loaded yet'; return; }

      cjBackfillCarrierBtn.disabled    = true;
      cjBackfillCarrierBtn.textContent = 'Backfilling...';
      cjSyncResult.style.display = 'none';

      const res  = await authFetch(`${API_BASE}/admin/orders/${orderId}/items/${itemId}/backfill-cj-carrier`, { method: 'POST' });
      const data = await res.json();

      cjSyncResult.style.display = 'block';
      cjSyncResult.textContent = JSON.stringify(data, null, 2);
    } catch (err) {
      console.error(err);
      cjSyncResult.style.display = 'block';
      cjSyncResult.textContent = 'Request failed: ' + err.message;
    } finally {
      cjBackfillCarrierBtn.disabled    = false;
      cjBackfillCarrierBtn.textContent = 'Backfill Carrier (first item)';
    }
  });
}

const cjResendNotifyBtn = document.getElementById('cjResendNotifyBtn');

if (cjResendNotifyBtn) {
  cjResendNotifyBtn.addEventListener('click', async () => {
    try {
      const itemId = currentOrder?.items?.[0]?._id;
      if (!itemId) { cjSyncResult.style.display = 'block'; cjSyncResult.textContent = 'No item loaded yet'; return; }

      cjResendNotifyBtn.disabled    = true;
      cjResendNotifyBtn.textContent = 'Resending...';
      cjSyncResult.style.display = 'none';

      const res  = await authFetch(`${API_BASE}/admin/orders/${orderId}/items/${itemId}/resend-shipped-notification`, { method: 'POST' });
      const data = await res.json();

      cjSyncResult.style.display = 'block';
      cjSyncResult.textContent = JSON.stringify(data, null, 2);
    } catch (err) {
      console.error(err);
      cjSyncResult.style.display = 'block';
      cjSyncResult.textContent = 'Request failed: ' + err.message;
    } finally {
      cjResendNotifyBtn.disabled    = false;
      cjResendNotifyBtn.textContent = 'Resend Shipped Notification (first item)';
    }
  });
}

const resendConfirmationBtn = document.getElementById('resendConfirmationBtn');

if (resendConfirmationBtn) {
  resendConfirmationBtn.addEventListener('click', async () => {
    try {
      resendConfirmationBtn.disabled    = true;
      resendConfirmationBtn.textContent = 'Resending...';
      cjSyncResult.style.display = 'none';

      const res  = await authFetch(`${API_BASE}/admin/orders/${orderId}/resend-confirmation-email`, { method: 'POST' });
      const data = await res.json();

      cjSyncResult.style.display = 'block';
      cjSyncResult.textContent = JSON.stringify(data, null, 2);
    } catch (err) {
      console.error(err);
      cjSyncResult.style.display = 'block';
      cjSyncResult.textContent = 'Request failed: ' + err.message;
    } finally {
      resendConfirmationBtn.disabled    = false;
      resendConfirmationBtn.textContent = 'Resend Order Confirmation Email';
    }
  });
}

const resendCancellationBtn = document.getElementById('resendCancellationBtn');

if (resendCancellationBtn) {
  resendCancellationBtn.addEventListener('click', async () => {
    try {
      resendCancellationBtn.disabled    = true;
      resendCancellationBtn.textContent = 'Resending...';
      cjSyncResult.style.display = 'none';

      const res  = await authFetch(`${API_BASE}/admin/orders/${orderId}/resend-cancellation-email`, { method: 'POST' });
      const data = await res.json();

      cjSyncResult.style.display = 'block';
      cjSyncResult.textContent = JSON.stringify(data, null, 2);
    } catch (err) {
      console.error(err);
      cjSyncResult.style.display = 'block';
      cjSyncResult.textContent = 'Request failed: ' + err.message;
    } finally {
      resendCancellationBtn.disabled    = false;
      resendCancellationBtn.textContent = 'Resend Cancellation Email';
    }
  });
}

const resendRefundBtn = document.getElementById('resendRefundBtn');

if (resendRefundBtn) {
  resendRefundBtn.addEventListener('click', async () => {
    try {
      resendRefundBtn.disabled    = true;
      resendRefundBtn.textContent = 'Resending...';
      cjSyncResult.style.display = 'none';

      const res  = await authFetch(`${API_BASE}/admin/orders/${orderId}/resend-refund-email`, { method: 'POST' });
      const data = await res.json();

      cjSyncResult.style.display = 'block';
      cjSyncResult.textContent = JSON.stringify(data, null, 2);
    } catch (err) {
      console.error(err);
      cjSyncResult.style.display = 'block';
      cjSyncResult.textContent = 'Request failed: ' + err.message;
    } finally {
      resendRefundBtn.disabled    = false;
      resendRefundBtn.textContent = 'Resend Refund Confirmation Email';
    }
  });
}

const resendDeliveredBtn = document.getElementById('resendDeliveredBtn');

if (resendDeliveredBtn) {
  resendDeliveredBtn.addEventListener('click', async () => {
    try {
      resendDeliveredBtn.disabled    = true;
      resendDeliveredBtn.textContent = 'Resending...';
      cjSyncResult.style.display = 'none';

      const res  = await authFetch(`${API_BASE}/admin/orders/${orderId}/resend-delivered-email`, { method: 'POST' });
      const data = await res.json();

      cjSyncResult.style.display = 'block';
      cjSyncResult.textContent = JSON.stringify(data, null, 2);
    } catch (err) {
      console.error(err);
      cjSyncResult.style.display = 'block';
      cjSyncResult.textContent = 'Request failed: ' + err.message;
    } finally {
      resendDeliveredBtn.disabled    = false;
      resendDeliveredBtn.textContent = 'Resend Delivered Notification';
    }
  });
}

const cjTestUsShippingBtn = document.getElementById('cjTestUsShippingBtn');

// Sequential, not Promise.all — concurrent calls raced on the per-vendor
// token cache and one came back "auth-failed" even though the credential
// was fine (see GB result during the first US-only test on 2026-08-24).
if (cjTestUsShippingBtn) {
  cjTestUsShippingBtn.addEventListener('click', async () => {
    try {
      const productId = currentOrder?.items?.[0]?.productId;
      if (!productId) { cjSyncResult.style.display = 'block'; cjSyncResult.textContent = 'No product loaded yet'; return; }

      cjTestUsShippingBtn.disabled    = true;
      cjSyncResult.style.display = 'none';

      const countries = ['PT', 'BR', 'CV', 'CH', 'GB', 'US', 'DE', 'FR', 'ES', 'IT', 'NL', 'PL', 'IE', 'SE'];
      const out = {};
      for (const c of countries) {
        cjTestUsShippingBtn.textContent = `Testing ${c}...`;
        const res  = await authFetch(`${API_BASE}/admin/vendors/check-cj-shipping/${productId}/diagnostic?country=${c}`);
        out[c] = await res.json();
        cjSyncResult.style.display = 'block';
        cjSyncResult.textContent = JSON.stringify(out, null, 2);
      }
    } catch (err) {
      console.error(err);
      cjSyncResult.style.display = 'block';
      cjSyncResult.textContent = 'Request failed: ' + err.message;
    } finally {
      cjTestUsShippingBtn.disabled    = false;
      cjTestUsShippingBtn.textContent = 'Test Shipping Quote (first item, multi-country)';
    }
  });
}

/* ================================
   CANCEL REFUND SCHEDULE
================================ */
if (cancelRefundBtn) {
  cancelRefundBtn.addEventListener('click', async () => {
    const orderStopReason = await showPrompt('Stop the scheduled refund for this whole order?\n\nThe order is reactivated and the customer will NOT be refunded unless someone refunds manually later.\n\nReason (required):', 'Why are you stopping it?');
    if (orderStopReason === null) return;
    if (!String(orderStopReason).trim()) { await showAlert('A reason is required — nothing was changed.'); return; }
    try {
      cancelRefundBtn.disabled    = true;
      cancelRefundBtn.textContent = 'Cancelling...';

      const res = await authFetch(`${API_BASE}/admin/orders/${orderId}/cancel-refund`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: String(orderStopReason).trim() }),
      });

      const data = await res.json();

      if (!res.ok) {
        await showAlert(data.error || 'Failed to cancel refund');
        return;
      }

      await showAlert('Refund schedule cancelled');
      loadOrder();
    } catch (err) {
      console.error(err);
      await showAlert('Something went wrong');
    } finally {
      cancelRefundBtn.disabled    = false;
      cancelRefundBtn.textContent = 'Cancel Refund';
    }
  });
}

// Disabled for now — 20s auto-refresh was causing the page to flash/reset
// every cycle, especially noticeable when the backend is slow. Re-enable by
// uncommenting once backend speed is no longer an issue.
// startLiveUpdates(() => {
//   loadOrder();
// });
