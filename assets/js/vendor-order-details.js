// ======================================================
// VENDOR ORDER DETAILS — per-item return processing
// ======================================================

console.log('vendor-order-details loaded');

function authFetch(url, opts = {}) {
  const token = localStorage.getItem('s4l_token');
  const headers = { ...(opts.headers || {}) };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  return fetch(url, { ...opts, credentials: 'include', headers });
}

let timerInterval;

// The vendor's own figure shows in their real payout currency (dollar-only
// for a US vendor, pound-only otherwise — see vendor-currency-display.js).
// The hover tooltip / parenthetical is separate: what the BUYER was
// actually charged, which can be a different currency again — purely
// informational context, unrelated to the vendor's own currency preference.
function gbp(value) {
  const order = window._currentOrder;
  const gbpAmount = Number(value) || 0;
  const text = fmtVendorMoney(gbpAmount, order?.displayCurrency);
  const isInternational = order?.chargeCurrency && order.chargeCurrency !== 'GBP';
  if (!isInternational) return text;
  const chargeRate   = Number(order.chargeToGbpRate) || 1;
  const chargeSymbol = order.displayCurrencySymbol || '$';
  const chargeAmount = (gbpAmount * chargeRate).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `<span title="Buyer charged ${chargeSymbol}${chargeAmount} ${order.chargeCurrency}" style="cursor:help;border-bottom:1px dotted #9ca3af">${text}</span>`;
}

function gbpText(value) {
  const order = window._currentOrder;
  const gbpAmount = Number(value) || 0;
  const text = fmtVendorMoney(gbpAmount, order?.displayCurrency);
  const isInternational = order?.chargeCurrency && order.chargeCurrency !== 'GBP';
  if (!isInternational) return text;
  const chargeRate   = Number(order.chargeToGbpRate) || 1;
  const chargeSymbol = order.displayCurrencySymbol || '$';
  const chargeAmount = (gbpAmount * chargeRate).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${text} (buyer charged ${chargeSymbol}${chargeAmount} ${order.chargeCurrency})`;
}

const params = new URLSearchParams(window.location.search);
const orderId = params.get('id');
const container = document.getElementById('vendor-order-details');

if (!container || !orderId) {
  if (container) container.innerHTML = '<p>Invalid access</p>';
  throw new Error('Missing order ID');
}

/* ======================================================
   BADGE CONFIGS
====================================================== */
// Badge rendering lives in the shared order-status.js so buyer/vendor/admin
// all show the exact same colors for the same status.
function badge(kind, status) {
  if (kind === 'return') return window.s4lReturnBadge ? window.s4lReturnBadge(status) : '';
  if (kind === 'refund') return window.s4lRefundBadge ? window.s4lRefundBadge(status) : '';
  return '';
}

/* ======================================================
   LABELS
====================================================== */
function getVendorLabel(type) {
  const map = {
    Processing:       'Start Processing',
    Shipped:          'Mark Shipped',
    Delivered:        'Mark Delivered',
    'Return Approved': 'Approve Return',
    'Return Rejected': 'Reject Return',
    Returned:         'Mark Returned',
    Cancelled:        'Cancel Order',
    'Cancel Approved': 'Approve Cancellation',
  };
  return map[type] || type;
}

/* ======================================================
   PAYMENT LABEL
====================================================== */
function getPaymentLabel(paymentStatus) {
  switch ((paymentStatus || '').toLowerCase()) {
    case 'paid':                return 'Paid';
    case 'refund_scheduled':    return 'Refund Scheduled';
    case 'refunded':            return 'Refunded';
    case 'partially_refunded':  return 'Partially Refunded';
    case 'failed':              return 'Failed';
    default:                    return 'Pending';
  }
}

/* ======================================================
   DISPLAY STATUS
====================================================== */
function getDisplayStatus(order) {
  const payment = (order.paymentStatus || '').toLowerCase();
  const statusBadge = window.s4lStatusBadge ? window.s4lStatusBadge(order.status) : order.status;
  if (payment === 'refunded') {
    return `${statusBadge} ${window.s4lRefundBadge ? window.s4lRefundBadge('processed') : '• Refunded'}`;
  }
  return statusBadge;
}

/* ======================================================
   BUILD ORDER-LEVEL ACTIONS (no itemId)
====================================================== */
function buildOrderActions(actions, id, vendorPayment) {
  if (!['paid', 'partially_refunded', 'refund_scheduled'].includes(vendorPayment)) {
    return '<p>Payment not completed.</p>';
  }
  if (vendorPayment === 'refund_scheduled') return '<p>Refund in progress. No actions available.</p>';
  if (vendorPayment === 'refunded') return '<p>Order fully refunded.</p>';

  const buttons = actions.map(a => `
    <button class="vendor-order-btn"
      data-type="${a.type}"
      data-order-id="${id}"
      style="padding:8px 16px;margin-right:8px;margin-bottom:8px;cursor:pointer;border-radius:4px;border:1px solid #d1d5db">
      ${getVendorLabel(a.type)}
    </button>
  `).join('');

  return buttons || '<p>No actions available</p>';
}

/* ======================================================
   BUILD PER-ITEM HTML
====================================================== */
const GOODWILL_REFUND_WINDOW_DAYS = 180;
function isGoodwillRefundWindowOpen(item, orderCreatedAt) {
  const anchor = item.deliveredAt || orderCreatedAt;
  if (!anchor) return true;
  const ageMs = Date.now() - new Date(anchor).getTime();
  return ageMs <= GOODWILL_REFUND_WINDOW_DAYS * 24 * 60 * 60 * 1000;
}

function buildItemHTML(item, itemActions, id, paymentStatus, orderCreatedAt) {
  const qty      = Number(item.quantity || 1);
  const price    = Number(item.price || 0);
  const reqQty   = Number(item.returnRequestedQuantity || 0);
  const appQty   = Number(item.returnApprovedQuantity || 0);
  const retQty   = Number(item.returnQuantity || 0);
  const refQty   = Number(item.refundedQuantity || 0);

  const STATUS_BADGE = {
    'Pending':          { label: 'Pending',          color: '#92400e', bg: '#fef3c7' },
    'Processing':       { label: 'Processing',       color: '#1d4ed8', bg: '#dbeafe' },
    'Shipped':          { label: 'Shipped',           color: '#6d28d9', bg: '#ede9fe' },
    'Delivered':        { label: 'Delivered',         color: '#15803d', bg: '#dcfce7' },
    'Cancel Requested': { label: 'Cancel Requested', color: '#92400e', bg: '#fef3c7' },
    'Cancelled':        { label: 'Cancelled',         color: '#b91c1c', bg: '#fee2e2' },
  };
  const badges = [
    badge(STATUS_BADGE, item.status || 'Pending'),
    badge('return', item.returnStatus),
    badge('refund', item.refundStatus),
    item.returnSerial && item.returnSerial.match === false
      ? '<span style="display:inline-block;padding:2px 8px;border-radius:10px;font-size:0.72rem;font-weight:600;background:#fee2e2;color:#b91c1c">Serial mismatch</span>'
      : '',
  ].filter(Boolean).join(' ');

  const qtyDetail = [
    reqQty > 0 ? `${reqQty} requested` : '',
    retQty > 0 ? `${retQty} returned`  : '',
    refQty > 0 ? `${refQty} refunded`  : '',
  ].filter(Boolean).join(' · ');

  // Preview amount shown in the cancel confirm dialogs below — mirrors the
  // backend's calculateItemRefundAmount() for a cancel (no postage deduction;
  // that only applies to change-of-mind returns). Purely informational: the
  // actual Stripe refund is capped server-side against the real remaining
  // charge balance regardless of what's shown here.
  const cancelQty = Math.max(0, Number(item.quantity || 0) - Number(item.refundedQuantity || 0));
  const cancelRefundPreview = Math.max(0,
    (Number(item.price || 0) * cancelQty) + Number(item.shippingCost || 0) - Number(item.discountAmount || 0)
  ).toFixed(2);
  const cjStatusAttr = item.cjOrderId ? ` data-cj-status="${item.cjOrderStatus || 'unknown'}"` : '';

  const actionsHTML = itemActions.map(a => {
    // ── Fulfillment ──────────────────────────────────────
    if (a.type === 'Processing') {
      return `
        <button class="vendor-item-btn"
          data-type="Processing" data-order-id="${id}" data-item-id="${a.itemId}"
          style="margin-top:6px;padding:5px 12px;background:#1d4ed8;color:#fff;border:none;border-radius:4px;cursor:pointer;font-size:0.82rem">
          Start Processing
        </button>`;
    }
    if (a.type === 'Shipped') {
      return `
        <button class="vendor-item-btn"
          data-type="Shipped" data-order-id="${id}" data-item-id="${a.itemId}"
          style="margin-top:6px;padding:5px 12px;background:#6d28d9;color:#fff;border:none;border-radius:4px;cursor:pointer;font-size:0.82rem">
          Mark Shipped
        </button>`;
    }
    if (a.type === 'Delivered') {
      return `
        <button class="vendor-item-btn"
          data-type="Delivered" data-order-id="${id}" data-item-id="${a.itemId}"
          style="margin-top:6px;padding:5px 12px;background:#15803d;color:#fff;border:none;border-radius:4px;cursor:pointer;font-size:0.82rem">
          Mark Delivered
        </button>`;
    }
    // ── Vendor-initiated cancel ───────────────────────────
    if (a.type === 'Vendor Cancel') {
      return `
        <button class="vendor-item-btn vendor-cancel-btn"
          data-type="Vendor Cancel" data-order-id="${id}" data-item-id="${a.itemId}" data-refund-preview="${cancelRefundPreview}"${cjStatusAttr}
          style="margin-top:6px;padding:5px 12px;background:#fff;color:#b91c1c;border:1px solid #b91c1c;border-radius:4px;cursor:pointer;font-size:0.82rem">
          Cancel Item
        </button>`;
    }
    // ── Customer cancel approval ──────────────────────────
    if (a.type === 'Cancel Approved') {
      return `
        <button class="vendor-item-btn"
          data-type="Cancel Approved" data-order-id="${id}" data-item-id="${a.itemId}" data-refund-preview="${cancelRefundPreview}"${cjStatusAttr}
          style="margin-top:6px;padding:5px 12px;background:#b91c1c;color:#fff;border:none;border-radius:4px;cursor:pointer;font-size:0.82rem">
          Approve Cancellation
        </button>`;
    }
    // ── Return handling ───────────────────────────────────
    if (a.type === 'Return Approved') {
      return `
        <button class="vendor-item-btn"
          data-type="Return Approved" data-order-id="${id}" data-item-id="${a.itemId}" data-qty="${reqQty || qty}"
          style="margin-top:6px;padding:5px 12px;background:#1d4ed8;color:#fff;border:none;border-radius:4px;cursor:pointer;font-size:0.82rem">
          Approve Return
        </button>`;
    }
    if (a.type === 'Return Rejected') {
      return `
        <button class="vendor-item-btn"
          data-type="Return Rejected" data-order-id="${id}" data-item-id="${a.itemId}"${item.returnSerial && item.returnSerial.match === false ? ' data-reject-reason="Serial number doesn’t match the item that was sent"' : ''}
          style="margin-top:6px;padding:5px 12px;background:#b91c1c;color:#fff;border:none;border-radius:4px;cursor:pointer;font-size:0.82rem">
          Reject Return
        </button>`;
    }
    if (a.type === 'Returned') {
      const remainingQty = Math.max(1, appQty - retQty) || qty;
      return `
        <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin-top:8px">
          <select class="condition-select"
            style="padding:4px 6px;border:1px solid #d1d5db;border-radius:4px;font-size:0.8rem">
            <option value="used">Used</option>
            <option value="good">Good</option>
            <option value="new">New</option>
            <option value="damaged">Damaged</option>
          </select>
          <button class="vendor-item-btn"
            data-type="Returned" data-order-id="${id}" data-item-id="${a.itemId}" data-qty="${remainingQty}"
            data-amount="${(Number(item.price || 0) * remainingQty).toFixed(2)}" data-item-name="${escHtml(item.name || 'this item')}"
            style="padding:5px 12px;background:#111;color:#fff;border:none;border-radius:4px;cursor:pointer;font-size:0.82rem">
            Mark Returned
          </button>
        </div>`;
    }
    return '';
  }).join('');

  // ── Goodwill refund (no return required) ────────────────────
  const maxGoodwill = Math.max(0,
    price * qty
    + Number(item.shippingCost || 0)
    - Number(item.discountAmount || 0)
    - Number(item.refundedAmount || 0)
  );
  // Gate on whether money is actually left to refund (maxGoodwill), not on
  // whether a refund has happened before or the item was cancelled — a
  // cancelled item or a return with shipping withheld can still have real
  // unrefunded value (e.g. the withheld/underpaid shipping) sitting on it.
  const goodwillEligible = ['paid', 'partially_refunded', 'refunded'].includes(paymentStatus)
    && item.refundStatus !== 'scheduled'
    && maxGoodwill > 0
    && isGoodwillRefundWindowOpen(item, orderCreatedAt);

  const goodwillHTML = goodwillEligible ? `
    <div style="margin-top:8px">
      <button class="btn-show-goodwill-form" data-item-id="${item._id}"
        style="padding:5px 12px;background:#fff;color:#0b6b6a;border:1px solid #0b6b6a;border-radius:4px;cursor:pointer;font-size:0.82rem">
        Goodwill Refund (no return required)
      </button>
      <div class="goodwill-form" id="goodwill-form-${item._id}" style="display:none;margin-top:8px;padding:10px;border:1px solid #e5e7eb;border-radius:6px;max-width:320px">
        <label style="display:block;margin-bottom:6px;font-size:0.85rem">
          Refund amount (max £${maxGoodwill.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}):
          <input class="goodwill-amount-inp" type="number" min="0.01" max="${maxGoodwill.toFixed(2)}" step="0.01" value="${maxGoodwill.toFixed(2)}"
            style="display:block;width:100%;margin-top:4px;padding:6px;border:1px solid #d1d5db;border-radius:4px;box-sizing:border-box" />
        </label>
        <label style="display:block;margin-bottom:8px;font-size:0.85rem">
          Reason (required):
          <input class="goodwill-reason-inp" type="text" placeholder="e.g. low-value item, return postage not worth it"
            style="display:block;width:100%;margin-top:4px;padding:6px;border:1px solid #d1d5db;border-radius:4px;box-sizing:border-box" />
        </label>
        <p style="font-size:0.75rem;color:#9ca3af;margin:0 0 8px">Scheduled 24h out so you can cancel it if needed. No item return required.</p>
        <div style="display:flex;gap:8px">
          <button class="btn-submit-goodwill" data-item-id="${item._id}" data-order-id="${id}" data-max="${maxGoodwill.toFixed(2)}"
            style="padding:6px 14px;background:#0b6b6a;color:#fff;border:none;border-radius:4px;cursor:pointer;font-size:0.85rem">
            Schedule Refund
          </button>
          <button class="btn-cancel-goodwill-form" data-item-id="${item._id}"
            style="padding:6px 14px;background:#f3f4f6;border:1px solid #d1d5db;border-radius:4px;cursor:pointer;font-size:0.85rem">
            Cancel
          </button>
        </div>
      </div>
    </div>` : '';

  const retryRefundHTML = item.refundStatus === 'failed' ? `
    <button class="btn-retry-refund" data-order-id="${id}" data-item-id="${item._id}"
      style="padding:5px 12px;background:#fff;color:#b91c1c;border:1px solid #b91c1c;border-radius:4px;cursor:pointer;font-size:0.82rem">
      ↻ Retry Refund
    </button>` : '';

  const goodwillScheduledHTML = (item.goodwillRefund && item.refundStatus === 'scheduled') ? `
    <div style="margin-top:8px;padding:8px;background:#fff7ed;border:1px solid #fed7aa;border-radius:6px;font-size:0.8rem;color:#92400e">
      Goodwill refund of ${gbp(item.goodwillRefundAmount || 0)} scheduled —
      <strong class="goodwill-countdown" data-time="${item.refundScheduledAt}"></strong>
      <div style="font-size:0.72rem;color:#a16207;margin-top:2px">Executes ${new Date(item.refundScheduledAt).toLocaleString()}</div>
      <button class="btn-cancel-goodwill" data-item-id="${item._id}" data-order-id="${id}"
        style="margin-top:6px;padding:3px 8px;background:#fff;border:1px solid #b91c1c;color:#b91c1c;border-radius:4px;cursor:pointer;font-size:0.78rem">
        Cancel
      </button>
    </div>` : '';

  // Every person-triggered refund (cancel / return / admin manual) waits 24h
  // and can be stopped — sellers can't stop Sell4Life's manual refunds or a
  // cancellation already confirmed with CJ (server enforces the same rule).
  const itemRefundScheduled = item.returnRefundScheduled && item.refundStatus === 'scheduled';
  const sellerCanStop = itemRefundScheduled
    && item.scheduledRefundKind !== 'manual'
    && !(item.scheduledRefundKind === 'cancel' && item.cjOrderId);
  const kindLabel = ({ cancel: 'Cancellation', return: 'Return', manual: 'Refund by Sell4Life' })[item.scheduledRefundKind] || 'Return';
  const scheduledRefundHTML = itemRefundScheduled ? `
    <div class="s4l-scheduled-refund" style="margin-top:10px;padding:8px 10px;background:#fff7ed;border:1px solid #fed7aa;border-radius:6px;font-size:0.8rem;color:#92400e;max-width:420px">
      <strong>Refund of ${gbp(Number(item.scheduledRefundAmount) || price * Number(item.returnRefundQty || 0))}</strong> to the customer in
      <strong class="goodwill-countdown" data-time="${item.refundScheduledAt}"></strong>
      <div style="font-size:0.72rem;color:#a16207;margin-top:2px">${kindLabel} · executes ${new Date(item.refundScheduledAt).toLocaleString()}${item.refundReason ? ` · ${escHtml(item.refundReason)}` : ''}</div>
      ${sellerCanStop ? `
      <button class="btn-stop-item-refund" data-item-id="${item._id}" data-order-id="${id}" data-kind="${item.scheduledRefundKind || 'return'}"
        style="margin-top:6px;padding:3px 10px;background:#fff;border:1px solid #b91c1c;color:#b91c1c;border-radius:4px;cursor:pointer;font-size:0.78rem">
        Stop refund
      </button>` : `
      <div style="font-size:0.72rem;margin-top:4px">To change this refund, contact Sell4Life support.</div>`}
    </div>` : '';

  const img = typeof item.image === 'string'
    ? item.image
    : '/assets/images/products/sell4life-placeholder.png';

  const historyHTML = Array.isArray(item.returnHistory) && item.returnHistory.length
    ? `<div style="margin-top:12px">
        <button type="button" class="s4l-collapse-toggle" style="font-size:0.75rem;color:#6b7280">
          History (${item.returnHistory.length}) <span class="s4l-collapse-caret">▾</span>
        </button>
        <div class="s4l-collapse-body s4l-soft"><div class="s4l-soft-inner"><ul style="padding-left:16px;margin:0;font-size:0.75rem;color:#374151">
          ${item.returnHistory.slice().sort((a, b) => new Date(a.at) - new Date(b.at)).map(h =>
            `<li>${new Date(h.at).toLocaleString()} — ${escHtml(h.note || h.type)}${h.quantity > 0 ? ` ×${h.quantity}` : ''}</li>`
          ).join('')}
        </ul></div></div>
      </div>`
    : '';

  // Shipped items stay selectable too, so tracking can be added/updated
  // after the fact — the fulfillment status just won't be re-sent for them
  // since Processing -> Shipped is the only valid forward transition.
  const trackable = ['Processing', 'Shipped'].includes(item.status);

  return `
    <div class="order-item order-item--selectable">
      ${trackable
        ? `<input type="checkbox" class="item-select-cb" data-item-id="${item._id}" data-status="${item.status}" />`
        : `<span></span>`
      }
      <img src="${img}" width="60" height="60"
        onerror="this.src='/assets/images/products/sell4life-placeholder.png'" />
      <div style="flex:1">
        <div>${escHtml(item.name || 'Unnamed product')}</div>
        ${window.s4lVariantLabel && window.s4lVariantLabel(item.attributes)
          ? `<div style="font-size:0.8rem;color:#0b6b6a;font-weight:600;margin-top:2px">${window.s4lVariantLabel(item.attributes)}</div>`
          : ''}
        <div style="font-size:0.85rem;color:#6b7280">Qty: ${qty} × ${gbp(price)}</div>
        ${item.supplierUrl ? `
          <a href="${item.supplierUrl}" target="_blank" rel="noopener"
            style="display:inline-flex;align-items:center;gap:4px;margin-top:4px;padding:3px 10px;background:#f0f9f8;border:1px solid #0b6b6a;color:#0b6b6a;border-radius:4px;font-size:0.75rem;font-weight:600;text-decoration:none">
            <svg class="s4l-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-4px;flex-shrink:0;"><path d="M9 15l6-6"/><path d="M13 5l1.5-1.5a3.5 3.5 0 015 5L18 10"/><path d="M11 19l-1.5 1.5a3.5 3.5 0 01-5-5L6 14"/></svg> ${item.supplier ? `Open ${item.supplier}` : 'Open supplier listing'}
          </a>` : ''}
        ${item.cjOrderId && item.status === 'Pending' && (!item.cjOrderStatus || item.cjOrderStatus === 'CREATED') ? `
          <div style="margin-top:4px;padding:3px 10px;background:#fffbeb;border:1px solid #f59e0b;color:#92400e;border-radius:4px;font-size:0.75rem;font-weight:600;display:inline-block">
            <svg class="s4l-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-4px;flex-shrink:0;"><path d="M12 3l9 16H3L12 3z"/><path d="M12 10v4M12 17h.01"/></svg> CJ order created (${item.cjOrderNumber || item.cjOrderId}) —
            <a href="https://cjdropshipping.com/mine/dropshipping/orderList?orderType=3&childType=1" target="_blank" rel="noopener"
              style="color:#92400e;text-decoration:underline">go pay for it in your CJ dashboard</a>
            (sorted newest first — it'll be at the top)
          </div>` : ''}
        ${item.cjOrderId && item.status === 'Pending' && item.cjOrderStatus && item.cjOrderStatus !== 'CREATED' && item.cjOrderStatus !== 'failed' ? `
          <div style="margin-top:4px;padding:3px 10px;background:#f0f9f8;border:1px solid #0b6b6a;color:#0b6b6a;border-radius:4px;font-size:0.75rem;font-weight:600;display:inline-block">
            <svg class="s4l-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-4px;flex-shrink:0;"><path d="M5 13l4 4L19 7"/></svg> Paid on CJ (${item.cjOrderNumber || item.cjOrderId}) — waiting for the supplier to dispatch it
          </div>` : ''}
        ${item.cjOrderStatus === 'failed' && item.status === 'Pending' ? `
          <div style="margin-top:4px;padding:3px 10px;background:#fef2f2;border:1px solid #fca5a5;color:#b91c1c;border-radius:4px;font-size:0.75rem;font-weight:600;display:inline-block">
            <svg class="s4l-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-4px;flex-shrink:0;"><path d="M12 3l9 16H3L12 3z"/><path d="M12 10v4M12 17h.01"/></svg> CJ auto-order failed — place this order manually (${item.cjOrderError || 'unknown error'})
          </div>` : ''}
        ${item.cjCancelDenied ? `
          <div style="margin-top:4px;padding:3px 10px;background:${item.refundStatus === 'requested' ? '#fef2f2' : '#fffbeb'};border:1px solid ${item.refundStatus === 'requested' ? '#ef4444' : '#f59e0b'};color:${item.refundStatus === 'requested' ? '#991b1b' : '#92400e'};border-radius:4px;font-size:0.75rem;font-weight:600;display:inline-block">
            <svg class="s4l-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-4px;flex-shrink:0;"><path d="M12 3l9 16H3L12 3z"/><path d="M12 10v4M12 17h.01"/></svg> ${
              item.refundStatus === 'requested'
                ? "Cancellation requested, but CJ never confirmed it and automatic retry has stopped — needs your decision (retry below, or contact admin about a manual refund)."
                : "Cancellation requested, but CJ couldn't stop the shipment — it may already be on its way. We keep asking CJ automatically; the refund fires as soon as they confirm the cancellation."
            }
            ${item.cjOrderStatus !== 'cancelled' ? `
              <button class="btn-retry-cj-cancel" data-item-id="${item._id}"
                style="display:block;margin-top:4px;padding:3px 8px;background:#fff;border:1px solid #92400e;color:#92400e;border-radius:4px;cursor:pointer;font-size:0.72rem">
                Retry CJ cancel
              </button>
              <button class="btn-abandon-cj-cancel" data-item-id="${item._id}"
                style="display:block;margin-top:4px;padding:3px 8px;background:#fff;border:1px solid #6b7280;color:#374151;border-radius:4px;cursor:pointer;font-size:0.72rem">
                Keep item — stop trying to cancel
              </button>` : ''}
          </div>` : ''}
        ${item.cjOrderId && item.cjOrderStatus !== 'failed' && item.cjOrderStatus !== 'cancelled' && (item.status === 'Cancelled' || item.returnStatus === 'returned') ? `
          <div style="margin-top:4px;padding:3px 10px;background:#fffbeb;border:1px solid #f59e0b;color:#92400e;border-radius:4px;font-size:0.75rem;font-weight:600;display:inline-block">
            <svg class="s4l-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-4px;flex-shrink:0;"><path d="M12 3l9 16H3L12 3z"/><path d="M12 10v4M12 17h.01"/></svg> ${item.status === 'Cancelled' ? 'Cancelled' : 'Returned'} on Sell4Life, but a CJ order (${item.cjOrderNumber || item.cjOrderId}) was already created —
            <a href="https://cjdropshipping.com/mine/dropshipping/orderList?orderType=3&childType=1" target="_blank" rel="noopener"
              style="color:#92400e;text-decoration:underline">check/cancel it in your CJ dashboard</a>
            <button class="btn-retry-cj-cancel" data-item-id="${item._id}"
              style="display:block;margin-top:4px;padding:3px 8px;background:#fff;border:1px solid #92400e;color:#92400e;border-radius:4px;cursor:pointer;font-size:0.72rem">
              Retry CJ cancel
            </button>
          </div>` : ''}
        ${item.cjDisputeStatus === 'opened' ? `
          <div style="margin-top:4px;padding:3px 10px;background:#f0f9f8;border:1px solid #0b6b6a;color:#0b6b6a;border-radius:4px;font-size:0.75rem;font-weight:600;display:inline-block">
            <svg class="s4l-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-4px;flex-shrink:0;"><path d="M12 3l9 16H3L12 3z"/><path d="M12 10v4M12 17h.01"/></svg> CJ dispute opened for this return — CJ support is reviewing it, no action needed from you right now.
          </div>` : ''}
        ${item.cjDisputeStatus === 'failed' ? `
          <div style="margin-top:4px;padding:3px 10px;background:#fef2f2;border:1px solid #fca5a5;color:#b91c1c;border-radius:4px;font-size:0.75rem;font-weight:600;display:inline-block">
            <svg class="s4l-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-4px;flex-shrink:0;"><path d="M12 3l9 16H3L12 3z"/><path d="M12 10v4M12 17h.01"/></svg> Couldn't auto-open a CJ dispute for this return (${item.cjDisputeError || 'unknown error'}) —
            <a href="https://cjdropshipping.com/mine/dropshipping/orderList?orderType=3&childType=1" target="_blank" rel="noopener"
              style="color:#b91c1c;text-decoration:underline">open one manually in your CJ dashboard</a>
          </div>` : ''}
        ${item.cjDisputeStatus === 'resolved' ? `
          <div style="margin-top:4px;padding:3px 10px;background:${item.cjDisputeOutcome === 'reject' ? '#fef2f2' : '#f0fdf4'};border:1px solid ${item.cjDisputeOutcome === 'reject' ? '#fca5a5' : '#86efac'};color:${item.cjDisputeOutcome === 'reject' ? '#b91c1c' : '#166534'};border-radius:4px;font-size:0.75rem;font-weight:600;display:inline-block">
            <svg class="s4l-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-4px;flex-shrink:0;"><path d="M5 13l4 4L19 7"/></svg> CJ dispute resolved — ${
              item.cjDisputeOutcome === 'refund' ? `refunded $${Number(item.cjDisputeRefundAmount || 0).toFixed(2)} to your CJ balance`
              : item.cjDisputeOutcome === 'reissue' ? 'CJ agreed to reissue a replacement'
              : item.cjDisputeOutcome === 'reject' ? 'CJ rejected this dispute'
              : 'see your CJ dashboard for details'
            }
          </div>` : ''}
        ${badges    ? `<div style="margin-top:10px;display:flex;flex-wrap:wrap;gap:4px">${badges}</div>` : ''}
        ${qtyDetail ? `<div style="font-size:0.75rem;color:#9ca3af;margin-top:6px">${qtyDetail}</div>` : ''}
        ${item.trackingNumber
          ? `<div style="font-size:0.78rem;color:#374151;margin-top:10px">
               <span style="color:#15803d"><svg class="s4l-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-4px;flex-shrink:0;"><path d="M5 13l4 4L19 7"/></svg></span>
               <strong>${item.trackingNumber}</strong>${item.carrier ? ` via ${item.carrier}` : ''}
             </div>`
          : ''}
        ${returnPostedSellerHTML(item)}
        ${returnCheckSellerHTML(item, id)}
        ${serialBlockHTML(item, id)}
        ${historyHTML}
        ${scheduledRefundHTML}
        <div class="order-actions-wrapper" style="margin-top:14px">
          <button class="order-actions-toggle" data-item-id="${item._id}" style="font-size:0.8rem;padding:4px 12px">Actions <span class="oat-caret">▾</span></button>
          <div class="order-actions-menu" id="item-actions-menu-${item._id}">
            ${(actionsHTML || goodwillHTML || goodwillScheduledHTML || retryRefundHTML) ? `
              ${actionsHTML}
              ${retryRefundHTML}
              ${goodwillHTML}
              ${goodwillScheduledHTML}
            ` : '<p style="margin:0;font-size:0.78rem;color:#9ca3af">No actions available</p>'}
          </div>
        </div>
      </div>
      <div class="order-price">${gbp(qty * price)}</div>
    </div>`;
}

/* ======================================================
   SERIAL NUMBER AT SHIPPING — private to this seller.
   Photo the label: the phone's barcode reader tries first,
   then Sell4Life reads the photo; the seller checks and saves.
====================================================== */
const SERIAL_SOURCE_LABEL = { barcode: 'scanned barcode', photo: 'read from photo', typed: 'typed' };
// Where an approved return is: waiting for the buyer, or posted (tracking).
function returnPostedSellerHTML(item) {
  const waiting = Number(item.returnApprovedQuantity || 0) - Number(item.returnQuantity || 0);
  if (!['approved', 'partially_returned'].includes(item.returnStatus) || waiting <= 0) return '';
  const rs = item.returnShipment || {};
  if (!rs.postedAt) {
    return '<div class="rp-seller rp-wait">Waiting for the buyer to post it back. You\'ll get a message when they do.</div>';
  }
  const when = new Date(rs.postedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  return `<div class="rp-seller rp-posted">📦 Buyer posted it back on <strong>${when}</strong> · ${rs.trackingNumber
    ? `Tracking <strong class="sn-value">${escHtml(rs.trackingNumber)}</strong>${rs.carrier ? ` via ${escHtml(rs.carrier)}` : ''}`
    : 'no tracking number given'}
    <div class="rp-seller-help">When it arrives, check it${item.shippedSerial && item.shippedSerial.number ? ' and its serial number' : ''}, then use Actions → Mark Returned.</div>
  </div>`;
}

// When an approved return arrives: check it's the unit that was sent, and
// report it if not (the refund is then held for Sell4Life to review).
const snKey = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
function returnCheckSellerHTML(item, orderId) {
  const ri = item.returnIssue || {};
  if (ri.status === 'open') {
    return `<div class="wi-box wi-open">
      <strong>⏸ On hold: you reported the wrong item came back.</strong> Sell4Life is reviewing it. The buyer isn't refunded until then.
      <div class="wi-detail">${ri.receivedSerial ? `Serial on what arrived: <strong class="sn-value">${escHtml(ri.receivedSerial)}</strong>` : 'No serial given'}${ri.photoId ? ` · <button type="button" class="sn-link wi-photo" data-order-id="${orderId}" data-item-id="${item._id}" data-photo-id="${ri.photoId}">View photo</button>` : ''}</div>
      <div class="wi-detail">Your note: ${escHtml(ri.note || '')}</div>
    </div>`;
  }
  if (ri.status === 'refunded' || ri.status === 'upheld') {
    return `<div class="wi-box wi-closed">Sell4Life reviewed your wrong-item report: ${ri.status === 'refunded' ? 'the buyer was refunded' : 'your report was upheld and the return refused'}.${ri.resolutionNote ? ` Note: ${escHtml(ri.resolutionNote)}` : ''}</div>`;
  }
  if (item.returnStatus !== 'approved' || ['scheduled', 'processing', 'processed'].includes(item.refundStatus)) return '';
  const sent = item.shippedSerial && item.shippedSerial.number;
  return `<div class="wi-box" data-order-id="${orderId}" data-item-id="${item._id}" data-sent="${escHtml(snKey(sent))}">
    <div class="wi-title">When it arrives: check it's the unit you sent</div>
    ${sent ? `<div class="sn-form">
        <input type="text" class="sn-input wi-input" maxlength="64" placeholder="Serial on the item that arrived" autocomplete="off" spellcheck="false">
        <button type="button" class="sn-btn wi-scan">📷 Scan label</button>
        <input type="file" class="wi-file" accept="image/*" capture="environment" hidden>
      </div>
      <div class="wi-result" aria-live="polite"></div>` : ''}
    <button type="button" class="sn-link wi-report-open">Wrong item received?</button>
    <div class="wi-form" hidden>
      <textarea class="wi-note" rows="3" maxlength="1000" placeholder="What arrived? e.g. a different model, a different serial, a unit that isn't yours"></textarea>
      <div class="wi-btns"><button type="button" class="wi-submit">Report to Sell4Life</button> <button type="button" class="sn-btn wi-cancel">Cancel</button></div>
      <div class="sn-note">The buyer's refund is held while Sell4Life reviews your report. Keep the item and its packaging.</div>
      <div class="sn-msg wi-msg" aria-live="polite"></div>
    </div>
  </div>`;
}
function wiCompare(box) {
  const input = box.querySelector('.wi-input');
  const out = box.querySelector('.wi-result');
  if (!input || !out) return;
  const v = snKey(input.value);
  if (v.length < 3) { out.textContent = ''; out.className = 'wi-result'; return; }
  if (v === box.dataset.sent) {
    out.className = 'wi-result wi-ok';
    out.textContent = '✓ Matches the serial you sent. Use Actions → Mark Returned.';
  } else {
    out.className = 'wi-result wi-bad';
    out.textContent = "⚠ This doesn't match the serial you sent. If it isn't your unit, report it below.";
    box.querySelector('.wi-form').hidden = false;
  }
}

function serialBlockHTML(item, orderId) {
  if (item.cjOrderId) return '';
  if (!['Processing', 'Shipped', 'Delivered'].includes(item.status)) return '';
  const rs = item.returnStatus && item.returnStatus !== 'none' ? item.returnStatus : '';
  const s = item.shippedSerial || {};
  const ids = `data-order-id="${orderId}" data-item-id="${item._id}"`;
  const note = '<div class="sn-note">Only you can see this. Never shown to buyers. If the item comes back, check the serial matches.</div>';
  if (s.number) {
    return `<div class="sn-box" ${ids}>
      <div class="sn-row"><span class="sn-title">Serial sent:</span> <strong class="sn-value">${escHtml(s.number)}</strong>
        <span class="sn-src">(${SERIAL_SOURCE_LABEL[s.source] || 'recorded'})</span>
        ${s.photoId ? `<button type="button" class="sn-link sn-view" data-photo-id="${s.photoId}">View photo</button>` : ''}
        ${rs ? '<span class="sn-src">· locked, a return has started</span>' : '<button type="button" class="sn-link sn-change">Change</button>'}
      </div>
      <div class="sn-edit" hidden>${serialEditHTML(s.number)}</div>
      ${returnSerialHTML(item)}
      ${note}
    </div>`;
  }
  if (rs) return '';
  return `<div class="sn-box" ${ids}>
    <div class="sn-title">Serial number of the item you're sending <span class="sn-opt">(recommended)</span></div>
    <div class="sn-edit">${serialEditHTML(item.listingSerial || '')}</div>
    ${item.listingSerial ? '<div class="sn-note">Filled in from your listing. Check it matches the item in the box.</div>' : ''}
    ${note}
  </div>`;
}
// What the buyer entered on the return form, checked against the serial sent.
function returnSerialHTML(item) {
  const r = item.returnSerial;
  if (!r || !r.number) return '';
  const photo = r.photoId ? ` <button type="button" class="sn-link sn-view" data-photo-id="${r.photoId}">View buyer's photo</button>` : '';
  if (r.match) {
    return `<div class="sn-ret sn-ret-ok">✓ Buyer's serial matches: <strong class="sn-value">${escHtml(r.number)}</strong>${photo}</div>`;
  }
  return `<div class="sn-ret sn-ret-bad">
      <strong>⚠ Serial doesn't match.</strong> The buyer gave <strong class="sn-value">${escHtml(r.number)}</strong>${photo}
      <div class="sn-ret-help">They were warned and sent the request anyway. It could be a typo, or a different unit. ${item.returnStatus === 'requested'
        ? 'You can ask them in Messages, or use Actions → Reject Return, which gives the reason "Serial number doesn\'t match".'
        : 'When it arrives, check the serial on the item against the one you sent.'}</div>
    </div>`;
}
function serialEditHTML(value) {
  return `<div class="sn-form">
      <input type="text" class="sn-input" maxlength="64" placeholder="e.g. IMEI or S/N" value="${escHtml(value)}" autocomplete="off" spellcheck="false">
      <button type="button" class="sn-btn sn-scan">📷 Scan label</button>
      <button type="button" class="sn-btn sn-save">Save</button>
      <input type="file" class="sn-file" accept="image/*" capture="environment" hidden>
    </div>
    <div class="sn-msg" aria-live="polite"></div>`;
}

function snMsg(box, text, kind) {
  const el = box.querySelector('.sn-msg');
  if (!el) return;
  el.textContent = text || '';
  el.className = 'sn-msg' + (kind ? ' sn-' + kind : '');
}

document.addEventListener('click', async (e) => {
  const box = e.target.closest('.sn-box');
  if (!box) return;
  const { orderId: oid, itemId } = box.dataset;

  if (e.target.closest('.sn-change')) {
    const edit = box.querySelector('.sn-edit');
    edit.hidden = !edit.hidden;
    if (!edit.hidden) edit.querySelector('.sn-input')?.focus();
    return;
  }
  if (e.target.closest('.sn-scan')) {
    box.querySelector('.sn-file')?.click();
    return;
  }
  const view = e.target.closest('.sn-view');
  if (view) {
    const win = window.open('', '_blank');
    try {
      const res = await authFetch(`${API_BASE}/vendor/orders/${oid}/items/${itemId}/serial/photo/${view.dataset.photoId}`);
      if (!res.ok) throw new Error();
      const url = URL.createObjectURL(await res.blob());
      if (win) win.location.href = url; else window.location.href = url;
    } catch {
      win?.close();
      alert('Could not open the photo.');
    }
    return;
  }
  const save = e.target.closest('.sn-save');
  if (save) {
    const input = box.querySelector('.sn-input');
    const number = input.value.trim();
    if (number.length < 3) { snMsg(box, 'Enter the serial number (at least 3 characters).', 'err'); input.focus(); return; }
    // A value the scan filled and the seller didn't touch keeps its source.
    const scanned = box.dataset.scanValue && box.dataset.scanValue === number;
    const body = { number, source: scanned ? box.dataset.scanSource : 'typed' };
    if (box.dataset.photoId) body.photoId = box.dataset.photoId;
    save.disabled = true;
    snMsg(box, 'Saving…');
    try {
      const res = await authFetch(`${API_BASE}/vendor/orders/${oid}/items/${itemId}/serial`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || 'Could not save the serial number');
      loadOrder();
    } catch (err) {
      snMsg(box, err.message, 'err');
      save.disabled = false;
    }
  }
});

document.addEventListener('change', async (e) => {
  if (!e.target.classList.contains('sn-file')) return;
  const box = e.target.closest('.sn-box');
  const file = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!box || !file) return;
  const { orderId: oid, itemId } = box.dataset;
  const input = box.querySelector('.sn-input');
  const scanBtn = box.querySelector('.sn-scan');
  scanBtn.disabled = true;
  snMsg(box, 'Reading the label…');
  try {
    const { image, barcode } = await window.s4lSerialPhoto(file);
    const res = await authFetch(`${API_BASE}/vendor/orders/${oid}/items/${itemId}/serial/photo`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image, read: !barcode }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || 'Could not upload the photo');
    box.dataset.photoId = data.photoId;
    const found = barcode || (data.read && data.read.serial) || '';
    if (found) {
      input.value = found;
      box.dataset.scanValue = found;
      box.dataset.scanSource = barcode ? 'barcode' : 'photo';
      snMsg(box, 'Check it matches the label, then press Save. The photo is kept as your proof.', 'ok');
    } else {
      delete box.dataset.scanValue;
      snMsg(box, "Couldn't read a serial from the photo. Type it in, then press Save. The photo is still kept as your proof.", 'warn');
      input.focus();
    }
  } catch (err) {
    snMsg(box, err.message || 'Could not read the photo', 'err');
  } finally {
    scanBtn.disabled = false;
  }
});

/* ======================================================
   LOAD ORDER
====================================================== */
async function loadOrder() {
  try {
    const [orderRes, vendorRes] = await Promise.all([
      authFetch(`${API_BASE}/vendor/orders/${orderId}`),
      authFetch(`${API_BASE}/vendor/me`),
    ]);

    if (orderRes.status === 401 || orderRes.status === 403) {
      localStorage.setItem('postLoginRedirect', window.location.pathname + window.location.search);
      window.location.href = '/account/signin.html';
      return;
    }
    if (!orderRes.ok) throw new Error('Order not found');

    const order      = await orderRes.json();
    const vendorData = await vendorRes.json();
    const vendor     = vendorData.vendor;

    if (!vendor) { container.innerHTML = '<p>Create your store first</p>'; return; }
    if (vendor.status === 'pending')   { container.innerHTML = '<p>Your store is under review</p>'; return; }
    if (vendor.status === 'suspended') { container.innerHTML = '<p>Your store is suspended</p>'; return; }

    window._currentOrder = order;

    const id        = order._id || order.id;
    const displayId = order.shortId || `S4L-${id.slice(0, 10).toUpperCase()}`;
    const vendorId  = vendor._id;

    const vendorOrder = (order.vendorOrders || []).find(
      vo => String(vo.vendorId) === String(vendorId)
    );

    const vendorRefundScheduledAt = vendorOrder?.refundScheduledAt || order.refundScheduledAt || null;

    const vendorItems = (order.items || []).filter(
      item => String(item.vendorId) === String(vendorId)
    );

    // Derive payment status from this vendor's items only so one vendor's refund
    // doesn't bleed into the other vendor's payment display.
    const orderPayment = (order.paymentStatus || 'pending').toLowerCase();
    const vendorRefundStatuses = vendorItems.map(i => i.refundStatus || 'none');
    // Covers both a Return-triggered refund AND a Cancel-triggered refund —
    // item.refundStatus is set to 'scheduled' by both flows on the backend,
    // whereas returnStatus is only ever set by the Return flow. Checking
    // returnStatus alone (the original condition) meant a cancelled item's
    // scheduled refund never flipped paymentStatus to 'refund_scheduled'
    // here, silently hiding the countdown timer below for every cancel.
    const vendorHasScheduledRefund = vendorRefundStatuses.some(s => s === 'scheduled');
    const paymentStatus = !['paid', 'partially_refunded', 'refunded', 'refund_scheduled'].includes(orderPayment)
      ? orderPayment
      : vendorRefundStatuses.every(s => s === 'processed')
        ? 'refunded'
        : vendorRefundStatuses.some(s => ['processed', 'partially_refunded'].includes(s))
          ? 'partially_refunded'
          : (orderPayment === 'refund_scheduled' && vendorHasScheduledRefund)
            ? 'refund_scheduled'
            : 'paid';
    const paymentLabel = getPaymentLabel(paymentStatus);

    const vendorSubtotal = vendorItems.reduce(
      (sum, item) => sum + Number(item.price) * Number(item.quantity), 0
    );
    const vendorShipping = vendorOrder?.shipping
      ?? vendorItems.reduce((sum, item) => sum + Number(item.shippingCost || 0), 0);
    const vendorTotal = vendorSubtotal + vendorShipping;

    // All actions are now per-item — build itemActionsMap only
    const allowed = Array.isArray(order.allowedActions) ? order.allowedActions : [];

    const itemActionsMap = {};
    allowed.forEach(a => {
      if (!a.itemId) return;
      const key = String(a.itemId);
      if (!itemActionsMap[key]) itemActionsMap[key] = [];
      itemActionsMap[key].push(a);
    });

    const vendorStatus = order.status || vendorOrder?.status || 'Unknown';
    const hasTrackable = vendorItems.some(i => i.status === 'Processing');

    const placedAt = order.createdAt
      ? new Date(order.createdAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
      : '';

    const statusHistoryHTML = Array.isArray(order.statusHistory) && order.statusHistory.length
      ? `<div style="margin-top:8px">
          <button type="button" class="s4l-collapse-toggle" style="font-size:0.75rem;color:#6b7280">
            Status history (${order.statusHistory.length}) <span class="s4l-collapse-caret">▾</span>
          </button>
          <div class="s4l-collapse-body s4l-soft"><div class="s4l-soft-inner"><ul style="padding-left:16px;margin:0;font-size:0.75rem;color:#374151">
            ${order.statusHistory.slice().sort((a, b) => new Date(a.date) - new Date(b.date)).map(h =>
              `<li>${new Date(h.date).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })} — ${escHtml(h.status)}${h.note ? ` (${escHtml(h.note)})` : ''}</li>`
            ).join('')}
          </ul></div></div>
        </div>`
      : '';

    // Dispute is order-level (Stripe disputes the whole charge, not one
    // item) so every vendor on this order sees it, same as the proportional
    // deduction vendorBalance.js already applies if it's lost.
    const disputeHTML = Array.isArray(order.disputes) && order.disputes.length
      ? order.disputes.map(d => {
          const isWon = d.status === 'won';
          const isLost = d.status === 'lost';
          const color  = isWon ? '#0b6b6a' : isLost ? '#b91c1c' : '#b45309';
          const bg     = isWon ? '#f0fafa' : isLost ? '#fef2f2' : '#fffbeb';
          const border = isWon ? '#0b6b6a' : isLost ? '#fecaca'  : '#f59e0b';
          const label  = isWon ? 'Dispute won — no impact on your balance'
            : isLost ? 'Dispute lost — amount deducted from your balance'
            : 'Dispute open — your share of this order is held pending resolution';
          return `<div style="margin:-10px 0 14px;padding:8px 12px;background:${bg};border:1px solid ${border};color:${color};border-radius:6px;font-size:0.82rem">
            <strong>${label}</strong><br>
            Reason: ${escHtml((d.reason || 'unknown').replace(/_/g, ' '))} · Amount: ${gbp(d.amount)}
          </div>`;
        }).join('')
      : '';

    const addr = order.shippingAddress;
    const shippingAddressHTML = addr ? `
      <div class="shipping-address-block" style="margin-bottom:14px;padding:10px 12px;background:#f9fafb;border:1px solid #e5e7eb;border-radius:6px;font-size:0.85rem;line-height:1.5">
        <div style="font-weight:700;margin-bottom:2px">${escHtml(addr.name || '')}</div>
        ${addr.address1 ? `<div>${escHtml(addr.address1)}</div>` : ''}
        ${addr.address2 ? `<div>${escHtml(addr.address2)}</div>` : ''}
        <div>${escHtml([addr.city, addr.county, addr.postcode].filter(Boolean).join(', '))}</div>
        ${addr.country ? `<div>${escHtml(addr.country)}</div>` : ''}
        ${addr.phone ? `<div style="margin-top:4px;color:#6b7280"><svg class="s4l-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-4px;flex-shrink:0;"><path d="M5 4h3.5l1.5 4-2 1.5c1 2.2 2.8 4 5 5l1.5-2 4 1.5V17a1.5 1.5 0 01-1.6 1.5A15 15 0 015 5.6 1.5 1.5 0 015 4z"/></svg> ${escHtml(addr.phone)}</div>` : ''}
      </div>` : '<p style="font-size:0.85rem;color:#9ca3af">No shipping address on file</p>';

    container.innerHTML = `
      <div class="order-details-card">
        <h2>Order ${displayId}</h2>
        ${placedAt ? `<div class="order-placed-date">Placed ${placedAt}</div>` : ''}

        <div class="order-status">
          <div>Status: <strong>${getDisplayStatus({ ...order, status: vendorStatus, refundScheduledAt: vendorRefundScheduledAt, paymentStatus })}</strong></div>
          <div>Payment: <strong>${paymentLabel}</strong></div>
        </div>
        ${paymentStatus === 'refund_scheduled' && vendorRefundScheduledAt ? `
          <div class="refund-info" style="margin:-10px 0 14px;padding:6px 10px;background:#fffbeb;border:1px solid #f59e0b;color:#92400e;border-radius:6px;font-size:0.82rem;display:inline-block">
            Refund scheduled for ${new Date(order.refundScheduledAt).toLocaleString()}
            <span id="refund-timer" data-time="${order.refundScheduledAt}"></span>
            ${(order.items || []).every(i => String(i.vendorId) === String(vendorId)) && !(order.items || []).some(i => i.cjOrderId && i.status === 'Cancelled') ? `
            <button class="btn-stop-order-refund" data-order-id="${id}"
              style="margin-left:8px;padding:2px 10px;background:#fff;border:1px solid #b91c1c;color:#b91c1c;border-radius:4px;cursor:pointer;font-size:0.78rem">
              Stop refund
            </button>` : ''}
          </div>` : ''}
        ${disputeHTML}
        ${statusHistoryHTML}

        <div class="order-items">
          ${vendorItems.length === 0
            ? '<p>No items for this vendor</p>'
            : vendorItems.map(item =>
                buildItemHTML(item, itemActionsMap[String(item._id)] || [], id, paymentStatus, order.createdAt)
              ).join('')}
        </div>

        <div class="order-total">
          ${vendorShipping > 0 ? `<div style="font-size:0.88rem;color:#6b7280;font-weight:400;text-align:right;margin-bottom:4px">Items: ${gbp(vendorSubtotal)} + Shipping: ${gbp(vendorShipping)}</div>` : ''}
          Total: ${gbp(vendorTotal)}
        </div>

        <div class="tracking-card">
          <div class="select-all-row">
            <h3>Shipping &amp; Tracking</h3>
            ${hasTrackable ? `
            <label class="select-all-label">
              <input type="checkbox" id="select-all-items" style="cursor:pointer;accent-color:#0b6b6a" />
              Select all
            </label>` : ''}
          </div>
          ${shippingAddressHTML}
          ${hasTrackable ? `<p class="tracking-hint">Tick the items above that share this shipment, then enter the tracking details.</p>` : ''}
          <div class="tracking-fields">
            <div>
              <label style="display:block;font-size:0.8rem;color:#6b7280;margin-bottom:4px">Tracking number</label>
              <input id="tracking-number" type="text" placeholder="e.g. JD123456789GB" style="width:200px" />
            </div>
            <div>
              <label style="display:block;font-size:0.8rem;color:#6b7280;margin-bottom:4px">Carrier (optional)</label>
              <input id="tracking-carrier" type="text" placeholder="e.g. Royal Mail" style="width:160px" />
            </div>
            <button id="save-tracking-btn" class="btn-save-tracking">Save &amp; Notify Buyer</button>
          </div>
          <p id="tracking-msg" class="tracking-msg"></p>
        </div>

      </div>`;

    initTimer();
    initGoodwillTimers();
  } catch (err) {
    console.error(err);
    container.innerHTML = '<p>Could not load order</p>';
  }
}

/* ======================================================
   TIMER
====================================================== */
function initTimer() {
  const el = document.getElementById('refund-timer');
  if (!el) return;

  const target = new Date(el.dataset.time).getTime();

  function update() {
    const diff = target - Date.now();
    if (diff <= 0) { el.textContent = 'Refund processing...'; return; }
    const h = Math.floor(diff / 3600000);
    const m = Math.floor((diff % 3600000) / 60000);
    const s = Math.floor((diff % 60000) / 1000);
    el.textContent = `Refund in: ${h}h ${m}m ${s}s`;
  }

  update();
  if (timerInterval) clearInterval(timerInterval);
  timerInterval = setInterval(update, 1000);
}

/* ======================================================
   GOODWILL REFUND COUNTDOWNS (one per scheduled item)
====================================================== */
let goodwillTimerInterval;

function formatCountdown(diffMs) {
  if (diffMs <= 0) return 'Processing…';
  const h = Math.floor(diffMs / 3600000);
  const m = Math.floor((diffMs % 3600000) / 60000);
  const s = Math.floor((diffMs % 60000) / 1000);
  return `${h}h ${m}m ${s}s`;
}

function initGoodwillTimers() {
  const els = document.querySelectorAll('.goodwill-countdown');
  if (!els.length) {
    if (goodwillTimerInterval) clearInterval(goodwillTimerInterval);
    return;
  }

  function update() {
    els.forEach((el) => {
      const target = new Date(el.dataset.time).getTime();
      el.textContent = formatCountdown(target - Date.now());
    });
  }

  update();
  if (goodwillTimerInterval) clearInterval(goodwillTimerInterval);
  goodwillTimerInterval = setInterval(update, 1000);
}

/* ======================================================
   UPDATE ITEM STATUS (per-item endpoints)
====================================================== */
async function updateItemStatus(oid, itemId, type, qty, condition, rejectReason) {
  let url, body;

  if (['Processing', 'Shipped', 'Delivered'].includes(type)) {
    url  = `${API_BASE}/vendor/orders/${oid}/items/${itemId}/fulfillment`;
    body = { status: type };
  } else if (type === 'Vendor Cancel') {
    url  = `${API_BASE}/vendor/orders/${oid}/items/${itemId}/vendor-cancel`;
    body = {};
  } else if (type === 'Return Approved') {
    url  = `${API_BASE}/vendor/orders/${oid}/items/${itemId}/approve-return`;
    body = { quantity: qty };
  } else if (type === 'Return Rejected') {
    url  = `${API_BASE}/vendor/orders/${oid}/items/${itemId}/reject-return`;
    body = { reason: rejectReason || 'Rejected by vendor' };
  } else if (type === 'Returned') {
    url  = `${API_BASE}/vendor/orders/${oid}/items/${itemId}/mark-returned`;
    body = { quantity: qty, condition };
  } else if (type === 'Cancel Approved') {
    url  = `${API_BASE}/vendor/orders/${oid}/items/${itemId}/approve-cancel`;
    body = {};
  } else {
    throw new Error(`Unknown item action: ${type}`);
  }

  const res = await authFetch(url, {
    method:  'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body:    JSON.stringify(body),
  });

  if (!res.ok) {
    const data = await res.json();
    throw new Error(data.error || 'Action failed');
  }
}

/* ======================================================
   UPDATE ORDER STATUS (order-level endpoints)
====================================================== */
async function updateOrderStatus(oid, type) {
  const res = await authFetch(`${API_BASE}/vendor/orders/${oid}/status`, {
    method:  'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body:    JSON.stringify({ status: type }),
  });

  if (!res.ok) {
    const data = await res.json();
    throw new Error(data.error || 'Update failed');
  }
}

/* ======================================================
   CLICK HANDLER (DELEGATED)
====================================================== */
document.addEventListener('click', async (e) => {
  // Actions dropdown: open/close (layer 1 of the 2-layer guard — an action
  // can't even be reached without deliberately opening its menu first; the
  // confirm dialog on each action is layer 2). Same pattern as the buyer-
  // facing order-details page (orders-details.js/.order-actions-*).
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

  // History / Status history collapsibles — was a native <details>, which
  // can't be CSS-animated; toggled the same way as the actions menu now.
  const collapseToggle = e.target.closest('.s4l-collapse-toggle');
  if (collapseToggle) {
  // Only one open at a time: opening this one softly closes the others
  // (same as the admin Orders/Users/Vendors rows).
    const opening = !collapseToggle.classList.contains('open');
    if (opening) {
      document.querySelectorAll('.s4l-collapse-toggle.open').forEach(t => {
        t.classList.remove('open');
        t.nextElementSibling?.classList.remove('open');
      });
    }
    collapseToggle.classList.toggle('open', opening);
    collapseToggle.nextElementSibling?.classList.toggle('open', opening);
    return;
  }

  // Select-all checkbox
  if (e.target.id === 'select-all-items') {
    document.querySelectorAll('.item-select-cb').forEach(cb => { cb.checked = e.target.checked; });
    return;
  }
  // Deselect "select all" when any individual checkbox is unchecked
  if (e.target.classList.contains('item-select-cb') && !e.target.checked) {
    const selectAll = document.getElementById('select-all-items');
    if (selectAll) selectAll.checked = false;
  }

  // Save tracking to all checked items
  const saveBtn = e.target.closest('#save-tracking-btn');
  if (saveBtn) {
    const checked = [...document.querySelectorAll('.item-select-cb:checked')];
    const msg     = document.getElementById('tracking-msg');
    const trackingNumber = document.getElementById('tracking-number')?.value.trim();
    const carrier        = document.getElementById('tracking-carrier')?.value.trim();

    if (!trackingNumber) {
      if (msg) { msg.style.color = '#dc2626'; msg.textContent = 'Enter a tracking number first.'; }
      return;
    }
    if (!checked.length) {
      if (msg) { msg.style.color = '#dc2626'; msg.textContent = 'Select at least one item above.'; }
      return;
    }

    saveBtn.disabled    = true;
    saveBtn.textContent = 'Saving…';
    if (msg) msg.textContent = '';

    try {
      await Promise.all(checked.map(async cb => {
        const itemId = cb.dataset.itemId;

        // 1. Save tracking number
        const tr = await authFetch(`${API_BASE}/vendor/orders/${orderId}/items/${itemId}/tracking`, {
          method:  'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body:    JSON.stringify({ trackingNumber, carrier }),
        });
        if (!tr.ok) throw new Error('Failed to save tracking');

        // Already-Shipped items just needed the tracking number updated —
        // Processing -> Shipped is the only valid forward transition, so
        // re-sending "Shipped" for one that's already there would be rejected.
        if (cb.dataset.status === 'Shipped') return;

        // 2. Mark as Shipped (tracking = shipped, same action for dropshipping)
        const sh = await authFetch(`${API_BASE}/vendor/orders/${orderId}/items/${itemId}/fulfillment`, {
          method:  'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body:    JSON.stringify({ status: 'Shipped' }),
        });
        if (!sh.ok) throw new Error('Failed to mark as shipped');
      }));
      if (msg) { msg.style.color = '#15803d'; msg.textContent = `Shipped ${checked.length} item${checked.length > 1 ? 's' : ''}. Buyer notified.`; }
      saveBtn.innerHTML = 'Saved <svg class="s4l-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-4px;flex-shrink:0;"><path d="M5 13l4 4L19 7"/></svg>';
      setTimeout(() => location.reload(), 1500);
    } catch (err) {
      if (msg) { msg.style.color = '#dc2626'; msg.textContent = 'Save failed — please try again.'; }
      saveBtn.disabled    = false;
      saveBtn.textContent = 'Save & Notify Buyer';
    }
    return;
  }

  // Retry cancelling the matching CJ order (for items cancelled before
  // this feature existed, or whose first live attempt failed)
  const retryCjBtn = e.target.closest('.btn-retry-cj-cancel');
  if (retryCjBtn) {
    const itemId = retryCjBtn.dataset.itemId;
    retryCjBtn.disabled = true;
    retryCjBtn.textContent = 'Retrying…';
    try {
      const res = await authFetch(`${API_BASE}/vendor/orders/${orderId}/items/${itemId}/retry-cj-cancel`, {
        method: 'PATCH',
      });
      const data = await res.json();
      if (!res.ok) {
        window.showToast?.(data.error || 'CJ cancel failed', 'error');
        retryCjBtn.disabled = false;
        retryCjBtn.textContent = 'Retry CJ cancel';
        return;
      }
      window.showToast?.('CJ order cancelled');
      loadOrder();
    } catch (err) {
      window.showToast?.('Something went wrong', 'error');
      retryCjBtn.disabled = false;
      retryCjBtn.textContent = 'Retry CJ cancel';
    }
    return;
  }

  // Give up on the cancellation and let the shipment proceed — no refund
  // has fired yet at this point, this just clears the hold/retry state.
  const abandonCjBtn = e.target.closest('.btn-abandon-cj-cancel');
  if (abandonCjBtn) {
    const itemId = abandonCjBtn.dataset.itemId;
    const confirmed = await showConfirm('Keep this item?\n\nThis stops the automatic cancellation retries — no refund will be issued and the order continues as normal.');
    if (!confirmed) return;

    abandonCjBtn.disabled = true;
    abandonCjBtn.textContent = 'Updating…';
    try {
      const res = await authFetch(`${API_BASE}/vendor/orders/${orderId}/items/${itemId}/abandon-cj-cancel`, {
        method: 'PATCH',
      });
      const data = await res.json();
      if (!res.ok) {
        window.showToast?.(data.error || 'Failed to update', 'error');
        abandonCjBtn.disabled = false;
        abandonCjBtn.textContent = 'Keep item — stop trying to cancel';
        return;
      }
      window.showToast?.('Item kept — cancellation abandoned');
      loadOrder();
    } catch (err) {
      window.showToast?.('Something went wrong', 'error');
      abandonCjBtn.disabled = false;
      abandonCjBtn.textContent = 'Keep item — stop trying to cancel';
    }
    return;
  }

  // Per-item action buttons
  const itemBtn = e.target.closest('.vendor-item-btn');
  if (itemBtn) {
    const type   = itemBtn.dataset.type;
    const oid    = itemBtn.dataset.orderId;
    const itemId = itemBtn.dataset.itemId;
    const qty    = Number(itemBtn.dataset.qty || 1);

    // Surfaces the item's cached cjOrderStatus so the confirm dialog doesn't
    // read as if CJ is being ignored — the actual cancel attempt always
    // re-checks live with CJ regardless of what's shown here, this is just
    // visibility into what we already know going in.
    const cjStatus = itemBtn.dataset.cjStatus;
    const cjLine = cjStatus
      ? `\n\nLast known CJ status: ${cjStatus}. We'll confirm live with CJ before refunding — an already-dispatched item goes to manual review instead of being refunded.`
      : '';

    if (type === 'Vendor Cancel') {
      const amt = itemBtn.dataset.refundPreview;
      const confirmed = await showConfirm(`Cancel this item?\n\nA refund of ${gbpText(amt)} will be sent to the customer automatically in 24 hours. You can stop it until then (except when the CJ order has already been cancelled).\n\nOnly proceed if you are certain you cannot fulfil this item.${cjLine}`);
      if (!confirmed) return;
    }

    if (type === 'Cancel Approved') {
      const amt = itemBtn.dataset.refundPreview;
      const confirmed = await showConfirm(`Approve this cancellation?\n\nA refund of ${gbpText(amt)} will be sent to the customer automatically in 24 hours. You can stop it until then.${cjLine}`);
      if (!confirmed) return;
    }

    let condition = 'used';
    if (type === 'Returned') {
      const wrapper = itemBtn.closest('div');
      const sel = wrapper?.querySelector('.condition-select');
      if (sel) condition = sel.value;
    }

    // Guard every action that moves money or decides a return.
    if (type === 'Returned') {
      const name = escHtml(itemBtn.dataset.itemName || 'this item');
      const confirmed = await showConfirm(
        `Mark "${name}" ×${qty} as returned (condition: ${condition})?\n\n` +
        `A refund of about ${gbpText(itemBtn.dataset.amount)} will be sent to the customer automatically in 24 hours. You can stop it until then.\n\n` +
        `Only continue if the item has PHYSICALLY ARRIVED BACK with you.`
      );
      if (!confirmed) return;
    }
    if (type === 'Return Approved') {
      const confirmed = await showConfirm(`Approve this return (×${qty})?\n\nThe customer will be told to send the item back. They are refunded once you mark it returned.`);
      if (!confirmed) return;
    }
    if (type === 'Return Rejected') {
      const confirmed = await showConfirm(itemBtn.dataset.rejectReason
        ? `Reject this return because the serial number doesn't match?\n\nThe customer will be told: "${itemBtn.dataset.rejectReason}" and will not be refunded.`
        : 'Reject this return request?\n\nThe customer will be told the return was refused and will not be refunded.');
      if (!confirmed) return;
    }

    itemBtn.disabled = true;
    itemBtn.textContent = 'Updating...';

    try {
      await updateItemStatus(oid, itemId, type, qty, condition, itemBtn.dataset.rejectReason);
      location.reload();
    } catch (err) {
      showToast(err.message || 'Action failed', 'error');
      itemBtn.disabled = false;
      itemBtn.textContent = getVendorLabel(type);
    }
    return;
  }

  // Stop a scheduled item refund (reason required)
  const stopItemRefundBtn = e.target.closest('.btn-stop-item-refund');
  if (stopItemRefundBtn) {
    const isCancel = stopItemRefundBtn.dataset.kind === 'cancel';
    const reason = await showPrompt(
      'Stop this scheduled refund?\n\n' +
      (isCancel
        ? 'The cancellation is undone: the item goes back to your active orders and you must still send it.'
        : 'The customer will NOT be refunded. Sell4Life can see this and may follow up with you.') +
      '\n\nReason (required):',
      'Why are you stopping it?'
    );
    if (reason === null) return;
    if (!String(reason).trim()) { await showAlert('A reason is required — nothing was changed.'); return; }
    stopItemRefundBtn.disabled = true;
    try {
      const res = await authFetch(`${API_BASE}/vendor/orders/${stopItemRefundBtn.dataset.orderId}/items/${stopItemRefundBtn.dataset.itemId}/scheduled-refund/stop`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reason: String(reason).trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { await showAlert(data.error || 'Could not stop the refund'); stopItemRefundBtn.disabled = false; return; }
      location.reload();
    } catch (err) {
      await showAlert('Something went wrong');
      stopItemRefundBtn.disabled = false;
    }
    return;
  }

  // Stop a whole-order refund schedule (single-seller orders only; reason required)
  const stopOrderRefundBtn = e.target.closest('.btn-stop-order-refund');
  if (stopOrderRefundBtn) {
    const reason = await showPrompt('Stop the scheduled refund for this whole order?\n\nThe order is reactivated and you must still send the items. The customer will NOT be refunded.\n\nReason (required):', 'Why are you stopping it?');
    if (reason === null) return;
    if (!String(reason).trim()) { await showAlert('A reason is required — nothing was changed.'); return; }
    stopOrderRefundBtn.disabled = true;
    try {
      const res = await authFetch(`${API_BASE}/vendor/orders/${stopOrderRefundBtn.dataset.orderId}/cancel-refund`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reason: String(reason).trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { await showAlert(data.error || 'Could not stop the refund'); stopOrderRefundBtn.disabled = false; return; }
      location.reload();
    } catch (err) {
      await showAlert('Something went wrong');
      stopOrderRefundBtn.disabled = false;
    }
    return;
  }

  // Retry a failed refund
  const retryRefundBtn = e.target.closest('.btn-retry-refund');
  if (retryRefundBtn) {
    const oid    = retryRefundBtn.dataset.orderId;
    const itemId = retryRefundBtn.dataset.itemId;
    if (!(await showConfirm('Retry this refund now?\n\nThe customer will be sent the refund again. Only continue if you are sure the earlier attempt did not go through.'))) return;
    retryRefundBtn.disabled = true;
    retryRefundBtn.textContent = 'Retrying...';
    try {
      const res = await authFetch(`${API_BASE}/vendor/orders/${oid}/items/${itemId}/retry-refund`, { method: 'PATCH' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Retry failed');
      showToast('Refund retried successfully');
      location.reload();
    } catch (err) {
      showToast(err.message || 'Retry failed', 'error');
      retryRefundBtn.disabled = false;
      retryRefundBtn.textContent = '↻ Retry Refund';
    }
    return;
  }

  // Goodwill refund — show/hide form
  const showGoodwillBtn = e.target.closest('.btn-show-goodwill-form');
  if (showGoodwillBtn) {
    const form = document.getElementById(`goodwill-form-${showGoodwillBtn.dataset.itemId}`);
    if (form) form.style.display = 'block';
    return;
  }
  const cancelGoodwillFormBtn = e.target.closest('.btn-cancel-goodwill-form');
  if (cancelGoodwillFormBtn) {
    const form = document.getElementById(`goodwill-form-${cancelGoodwillFormBtn.dataset.itemId}`);
    if (form) form.style.display = 'none';
    return;
  }

  // Goodwill refund — submit
  const submitGoodwillBtn = e.target.closest('.btn-submit-goodwill');
  if (submitGoodwillBtn) {
    const itemId = submitGoodwillBtn.dataset.itemId;
    const oid    = submitGoodwillBtn.dataset.orderId;
    const max    = Number(submitGoodwillBtn.dataset.max || 0);
    const form   = document.getElementById(`goodwill-form-${itemId}`);
    const amount = Number(form?.querySelector('.goodwill-amount-inp')?.value);
    const reason = form?.querySelector('.goodwill-reason-inp')?.value.trim();

    if (!Number.isFinite(amount) || amount <= 0 || amount > max + 0.001) {
      showToast(`Enter an amount between £0.01 and £${max.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, 'error');
      return;
    }
    if (!reason) {
      showToast('Please explain the reason for this goodwill refund', 'error');
      return;
    }

    const confirmed = await showConfirm(`Schedule a ${gbpText(amount)} goodwill refund? No item return is required. It will execute in 24 hours unless you cancel it before then.`);
    if (!confirmed) return;

    submitGoodwillBtn.disabled = true;
    submitGoodwillBtn.textContent = 'Scheduling...';

    try {
      const res = await authFetch(`${API_BASE}/vendor/orders/${oid}/items/${itemId}/goodwill-refund`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ amount, reason }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to schedule goodwill refund');
      location.reload();
    } catch (err) {
      showToast(err.message || 'Failed to schedule goodwill refund', 'error');
      submitGoodwillBtn.disabled = false;
      submitGoodwillBtn.textContent = 'Schedule Refund';
    }
    return;
  }

  // Goodwill refund — cancel a scheduled one
  const cancelGoodwillBtn = e.target.closest('.btn-cancel-goodwill');
  if (cancelGoodwillBtn) {
    const itemId = cancelGoodwillBtn.dataset.itemId;
    const oid    = cancelGoodwillBtn.dataset.orderId;

    const confirmed = await showConfirm('Cancel this scheduled goodwill refund?');
    if (!confirmed) return;

    cancelGoodwillBtn.disabled = true;
    cancelGoodwillBtn.textContent = 'Cancelling...';

    try {
      const res = await authFetch(`${API_BASE}/vendor/orders/${oid}/items/${itemId}/goodwill-refund/cancel`, {
        method: 'PATCH',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to cancel');
      location.reload();
    } catch (err) {
      showToast(err.message || 'Failed to cancel', 'error');
      cancelGoodwillBtn.disabled = false;
      cancelGoodwillBtn.textContent = 'Cancel';
    }
    return;
  }

  // Order-level action buttons
  const orderBtn = e.target.closest('.vendor-order-btn');
  if (orderBtn) {
    const type = orderBtn.dataset.type;
    const oid  = orderBtn.dataset.orderId;

    if (type === 'Cancelled') {
      const confirmed = await showConfirm('Cancel this whole order?\n\nAll your unshipped items in it will be cancelled. The customer is refunded automatically in 24 hours — you can stop it until then.');
      if (!confirmed) return;
    }

    orderBtn.disabled = true;
    orderBtn.textContent = 'Updating...';

    try {
      await updateOrderStatus(oid, type);
      location.reload();
    } catch (err) {
      showToast(err.message || 'Action failed', 'error');
      orderBtn.disabled = false;
      orderBtn.textContent = getVendorLabel(type);
    }
  }
});

/* ======================================================
   INIT
====================================================== */
loadOrder();

/* ======================================================
   WRONG ITEM RECEIVED — check the serial of what arrived, report if wrong
====================================================== */
document.addEventListener('input', (e) => {
  if (!e.target.classList || !e.target.classList.contains('wi-input')) return;
  wiCompare(e.target.closest('.wi-box'));
});
document.addEventListener('click', async (e) => {
  const photoBtn = e.target.closest('.wi-photo');
  if (photoBtn) {
    const win = window.open('', '_blank');
    try {
      const res = await authFetch(`${API_BASE}/vendor/orders/${photoBtn.dataset.orderId}/items/${photoBtn.dataset.itemId}/serial/photo/${photoBtn.dataset.photoId}`);
      if (!res.ok) throw new Error();
      const url = URL.createObjectURL(await res.blob());
      if (win) win.location.href = url; else window.location.href = url;
    } catch { win?.close(); alert('Could not open the photo.'); }
    return;
  }
  const box = e.target.closest('.wi-box[data-item-id]');
  if (!box) return;
  const form = box.querySelector('.wi-form');
  if (e.target.closest('.wi-scan')) { box.querySelector('.wi-file')?.click(); return; }
  if (e.target.closest('.wi-report-open')) { form.hidden = false; form.querySelector('.wi-note').focus(); return; }
  if (e.target.closest('.wi-cancel')) { form.hidden = true; return; }
  const submit = e.target.closest('.wi-submit');
  if (!submit) return;
  const note = form.querySelector('.wi-note').value.trim();
  const msg = (t, k) => { const el = form.querySelector('.wi-msg'); el.textContent = t || ''; el.className = 'sn-msg wi-msg' + (k ? ' sn-' + k : ''); };
  if (note.length < 5) { msg('Please describe what arrived.', 'err'); form.querySelector('.wi-note').focus(); return; }
  const ok = await showConfirm('Report that the wrong item came back?\n\nThe buyer\'s refund will be held and Sell4Life will review it. The buyer will be told.');
  if (!ok) return;
  submit.disabled = true;
  msg('Sending…');
  try {
    const body = { note, receivedSerial: box.querySelector('.wi-input')?.value.trim() || '' };
    if (box.dataset.photoId) body.photoId = box.dataset.photoId;
    const res = await authFetch(`${API_BASE}/vendor/orders/${box.dataset.orderId}/items/${box.dataset.itemId}/wrong-item`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Could not send the report');
    loadOrder();
  } catch (err) {
    msg(err.message, 'err');
    submit.disabled = false;
  }
});
document.addEventListener('change', async (e) => {
  if (!e.target.classList || !e.target.classList.contains('wi-file')) return;
  const box = e.target.closest('.wi-box');
  const file = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!box || !file) return;
  const out = box.querySelector('.wi-result');
  const scanBtn = box.querySelector('.wi-scan');
  scanBtn.disabled = true;
  out.className = 'wi-result'; out.textContent = 'Reading the label…';
  try {
    const { image, barcode } = await window.s4lSerialPhoto(file);
    const res = await authFetch(`${API_BASE}/vendor/orders/${box.dataset.orderId}/items/${box.dataset.itemId}/serial/photo`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ image, read: !barcode }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Could not upload the photo');
    box.dataset.photoId = data.photoId;
    const found = barcode || (data.read && data.read.serial) || '';
    if (found) { box.querySelector('.wi-input').value = found; wiCompare(box); }
    else { out.className = 'wi-result'; out.textContent = "Couldn't read a serial from the photo. Type it in. The photo is kept."; box.querySelector('.wi-input').focus(); }
  } catch (err) {
    out.className = 'wi-result wi-bad'; out.textContent = err.message || 'Could not read the photo';
  } finally { scanBtn.disabled = false; }
});
