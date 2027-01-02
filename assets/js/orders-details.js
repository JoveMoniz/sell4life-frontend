// =====================================================
// Order Details — per-item return support
// =====================================================

console.log('orders-details.js running');

const API = window.API_BASE;

// Set once per page load (right after the order loads, before any price
// renders) from order.displayCurrency* — for a converted order this is the
// REAL charged currency (see backend/backend/utils/chargeCurrency.js), not
// just a display estimate. Defaults to GBP/1 so nothing breaks before the
// order has loaded or for a pre-existing GBP order.
let orderCurrencySymbol = '£';
let orderCurrencyRate = 1;

function fmtOrder(gbpAmount) {
  return `${orderCurrencySymbol}${(Number(gbpAmount) * orderCurrencyRate).toFixed(2)}`;
}

/* ======================================================
   AUTH FETCH
====================================================== */
function authFetch(url, opts = {}) {
  const token = localStorage.getItem('s4l_token');
  const headers = { ...(opts.headers || {}) };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  return fetch(url, { ...opts, credentials: 'include', headers });
}

/* ======================================================
   BADGE HELPERS
====================================================== */
// Badge rendering itself lives in the shared order-status.js
// (window.s4lReturnBadge/s4lRefundBadge) so buyer/vendor/admin all show
// the exact same colors for the same status.
function returnBadge(status) {
  return window.s4lReturnBadge ? window.s4lReturnBadge(status) : '';
}

function refundBadge(status) {
  return window.s4lRefundBadge ? window.s4lRefundBadge(status) : '';
}

function canRequestReturn(item) {
  return (
    item.status === 'Delivered' &&
    !['requested', 'approved', 'partially_returned', 'returned'].includes(item.returnStatus)
  );
}

// After the seller approves a return: "I've posted it" (tracking optional).
function returnPostedHTML(item) {
  const ri = item.returnIssue || {};
  if (ri.status === 'open') {
    return `<div class="rp-box rp-hold">
      <div class="rp-title">⏸ Refund on hold</div>
      <div class="rp-sub">The seller says the item they received back isn't the one they sent. Sell4Life is reviewing this and may contact you. If you think it's a mistake, reply to the seller in Messages.</div>
    </div>`;
  }
  if (ri.status === 'upheld') {
    return `<div class="rp-box rp-hold">
      <div class="rp-title">Return refused after review</div>
      <div class="rp-sub">Sell4Life reviewed it: the item returned didn't match the one the seller sent. If you disagree, contact Sell4Life support.</div>
    </div>`;
  }
  const waiting = Number(item.returnApprovedQuantity || 0) - Number(item.returnQuantity || 0);
  if (!['approved', 'partially_returned'].includes(item.returnStatus) || waiting <= 0) return '';
  const rs = item.returnShipment || {};
  const posted = !!rs.postedAt;
  const when = posted ? new Date(rs.postedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  const form = `
    <div class="rp-form" hidden>
      <input type="text" class="rp-track" maxlength="60" placeholder="Tracking number (recommended)" value="${escHtml(rs.trackingNumber || '')}" autocomplete="off">
      <input type="text" class="rp-carrier" maxlength="40" placeholder="Carrier, e.g. Royal Mail" value="${escHtml(rs.carrier || '')}">
      <div class="rp-btns">
        <button type="button" class="rp-save">${posted ? 'Save' : 'Tell the seller'}</button>
        <button type="button" class="rp-cancel">Cancel</button>
      </div>
    </div>`;
  if (posted) {
    return `<div class="rp-box rp-done" data-item-id="${item._id}">
      <div>✓ You posted it on <strong>${when}</strong>${rs.trackingNumber
        ? ` · Tracking <strong>${escHtml(rs.trackingNumber)}</strong>${rs.carrier ? ` via ${escHtml(rs.carrier)}` : ''}`
        : ' · no tracking number'} <button type="button" class="rp-link rp-open">Edit</button></div>
      <div class="rp-sub">The seller has been told. You'll be refunded once they receive it.</div>
      ${form}
    </div>`;
  }
  return `<div class="rp-box" data-item-id="${item._id}">
    <div class="rp-title">Return approved: please post it back to the seller.</div>
    <div class="rp-sub">When it's in the post, let the seller know here. A tracking number is optional but recommended: it's your proof of posting if the parcel gets lost.</div>
    <button type="button" class="rp-btn rp-open">📦 I've posted it</button>
    ${form}
  </div>`;
}

function canReview(item) {
  return item.status === 'Delivered' && !!item.productId;
}

function canRequestCancel(item) {
  return ['Pending', 'Processing'].includes(item.status);
}

// Only the buyer who actually has the item in hand genuinely knows it
// arrived — the vendor's own "Mark Delivered" click is just their belief,
// and CJ's courier tracking sync can lag real-world delivery by days.
function canConfirmReceipt(item) {
  return item.status === 'Shipped';
}

function formatHistoryStatus(status) {
  const check = window.s4lIcon ? window.s4lIcon('check') : '';
  const close = window.s4lIcon ? window.s4lIcon('close') : '';
  const money = window.s4lIcon ? window.s4lIcon('money') : '';
  const map = {
    'Cancel Requested': 'Cancel requested',
    'Return Requested': 'Return requested',
    'Return Approved':  `Return approved ${check}`,
    'Return Rejected':  `Return rejected ${close}`,
    Returned:           'Item returned',
    Cancelled:          'Order cancelled',
    Refunded:           `Refund issued ${money}`,
  };
  return map[status] || status;
}

/* ======================================================
   BUILD ITEM HTML
====================================================== */
function buildItemHTML(item) {
  const qty   = Number(item.quantity ?? 1);
  const price = Number(item.price ?? 0);
  const line  = qty * price;
  const img   = typeof item.image === 'string'
    ? item.image
    : '/assets/images/products/sell4life-placeholder.png';

  const returnedQty  = Number(item.returnQuantity || 0);
  const refundedQty  = Number(item.refundedQuantity || 0);
  const requestedQty = Number(item.returnRequestedQuantity || 0);

  const badges = [
    returnBadge(item.returnStatus),
    refundBadge(item.refundStatus),
  ].filter(Boolean).join(' ');

  const quantityDetail = [
    requestedQty  > 0 ? `${requestedQty} requested`  : '',
    returnedQty   > 0 ? `${returnedQty} returned`    : '',
    refundedQty   > 0 ? `${refundedQty} refunded`    : '',
  ].filter(Boolean).join(' · ');

  const contactSellerBtn = item.productId ? `
    <button class="btn-contact-seller" data-product-id="${item.productId}"
      data-product-name="${escHtml(item.name || 'this product')}">
      <svg class="s4l-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-4px;flex-shrink:0;"><path d="M4 5h16v11H8l-4 4V5z"/></svg> Contact Seller
    </button>` : '';

  const cancelBtn = canRequestCancel(item) ? `
    <button class="btn-cancel-item" data-item-id="${item._id}"
      style="font-size:0.8rem;padding:4px 10px;cursor:pointer;background:#fee2e2;border:1px solid #fca5a5;border-radius:4px;color:#b91c1c">
      Cancel this item
    </button>` : '';

  const confirmReceiptBtn = canConfirmReceipt(item) ? `
    <button class="btn-confirm-receipt" data-item-id="${item._id}"
      style="font-size:0.8rem;padding:4px 10px;cursor:pointer;background:#f0fdf4;border:1px solid #86efac;border-radius:4px;color:#166534">
      I've received this item
    </button>` : '';

  const returnForm = canRequestReturn(item) ? `
    <button class="btn-show-return-form" data-item-id="${item._id}"
      style="font-size:0.8rem;padding:4px 10px;cursor:pointer">
      Return this item
    </button>
    <div class="item-return-form" id="return-form-${item._id}" style="display:none;margin-top:10px;padding:10px;border:1px solid #e5e7eb;border-radius:6px">
      <label style="display:block;margin-bottom:6px;font-size:0.85rem">
        Quantity to return:
        <select class="return-qty-sel" style="margin-left:6px">
          ${Array.from({ length: qty }, (_, i) => `<option value="${i + 1}">${i + 1}</option>`).join('')}
        </select>
      </label>
      <label style="display:block;margin-bottom:8px;font-size:0.85rem">
        Why are you returning this?
        <select class="return-category-sel" style="display:block;width:100%;margin-top:4px;padding:6px;border:1px solid #d1d5db;border-radius:4px;box-sizing:border-box">
          <option value="">Select a reason…</option>
          <option value="change_of_mind">I changed my mind</option>
          <option value="faulty_damaged_wrong_misdescribed">Item is faulty, damaged, wrong, or not as described</option>
        </select>
      </label>
      ${item.serialRequired ? `
      <div class="rs-box" style="margin-bottom:10px;font-size:0.85rem">
        <label for="rs-input-${item._id}" style="display:block">Serial number of the item you're returning <span style="color:#b91c1c">*</span></label>
        <div class="sn-form">
          <input type="text" id="rs-input-${item._id}" class="sn-input rs-input" maxlength="64" placeholder="e.g. IMEI or S/N" autocomplete="off" spellcheck="false">
          <button type="button" class="sn-btn rs-scan">📷 Scan label</button>
          <input type="file" class="rs-file" accept="image/*" capture="environment" hidden>
        </div>
        <div class="sn-note">You'll find it on the label, on the box, or in the device's settings (About). It's checked against the item the seller sent you.</div>
        <div class="sn-msg rs-msg" aria-live="polite"></div>
        <div class="rs-check" aria-live="polite"></div>
      </div>` : ''}
      <label style="display:block;margin-bottom:8px;font-size:0.85rem">
        Additional details (optional):
        <input class="return-reason-inp" type="text" placeholder="e.g. wrong size"
          style="display:block;width:100%;margin-top:4px;padding:6px;border:1px solid #d1d5db;border-radius:4px;box-sizing:border-box" />
      </label>
      <div style="display:flex;gap:8px">
        <button class="btn-submit-return" data-item-id="${item._id}"
          style="padding:6px 14px;background:#111;color:#fff;border:none;border-radius:4px;cursor:pointer;font-size:0.85rem">
          Submit Request
        </button>
        <button class="btn-cancel-return-form" data-item-id="${item._id}"
          style="padding:6px 14px;background:#f3f4f6;border:1px solid #d1d5db;border-radius:4px;cursor:pointer;font-size:0.85rem">
          Cancel
        </button>
      </div>
    </div>
  ` : '';

  const reviewBtn = canReview(item) ? `
    <button class="btn-show-review-form" data-item-id="${item._id}" data-product-id="${item.productId}"
      style="font-size:0.8rem;padding:4px 10px;cursor:pointer">
      <svg class="s4l-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-4px;flex-shrink:0;"><path d="M12 4l2.5 5.5L20 10l-4.2 4 1 5.8L12 17l-4.8 2.8 1-5.8L4 10l5.5-.5L12 4z"/></svg> Review this item
    </button>
    <div class="item-review-form" id="review-form-${item._id}" style="display:none;margin-top:10px"></div>` : '';

  const hasAnyAction = !!(item.productId || canRequestCancel(item) || canRequestReturn(item) || canConfirmReceipt(item));
  const itemActions = hasAnyAction ? `
    <div class="order-actions-wrapper" style="margin-top:14px">
      <button class="order-actions-toggle" data-item-id="${item._id}" style="font-size:0.8rem;padding:4px 12px">Actions <span class="oat-caret">▾</span></button>
      <div class="order-actions-menu" id="item-actions-menu-${item._id}">
        ${contactSellerBtn}
        ${confirmReceiptBtn}
        ${reviewBtn}
        ${cancelBtn}
        ${returnForm}
      </div>
    </div>` : '';

  return `
    <div class="order-item" data-item-id="${item._id}">
      <img class="order-thumb"
        src="${img}"
        alt="${escHtml(item.name || 'Product')}"
        onerror="this.src='/assets/images/products/sell4life-placeholder.png'">

      <div class="order-info" style="flex:1">
        <div class="order-name">${escHtml(item.name || 'Unnamed product')}</div>
        ${window.s4lVariantLabel && window.s4lVariantLabel(item.attributes)
          ? `<div style="font-size:0.8rem;color:#0b6b6a;font-weight:600;margin-top:2px">${window.s4lVariantLabel(item.attributes)}</div>`
          : ''}
        <div class="order-qty">${qty} × ${fmtOrder(price)}</div>
        ${badges ? `<div style="margin-top:10px;display:flex;flex-wrap:wrap;gap:4px">${badges}</div>` : ''}
        ${quantityDetail ? `<div style="font-size:0.75rem;color:#6b7280;margin-top:6px">${quantityDetail}</div>` : ''}
        ${item.trackingNumber
          ? `<div style="font-size:0.8rem;color:#374151;margin-top:10px">
               Tracking: <strong>${escHtml(item.trackingNumber)}</strong>${item.carrier ? ` via ${escHtml(item.carrier)}` : ''}
             </div>`
          : ''}
        ${item.returnSerial && item.returnSerial.number
          ? `<div style="font-size:0.75rem;color:#6b7280;margin-top:6px">Serial number you gave for the return: <strong>${escHtml(item.returnSerial.number)}</strong></div>`
          : ''}
        ${returnPostedHTML(item)}
        ${itemActions}
      </div>

      <div class="order-line-price">${fmtOrder(line)}</div>
    </div>
  `;
}

/* ======================================================
   BUILD VENDOR SHIPMENT GROUP (buyer view)
====================================================== */
function buildVendorGroup(vo, groupItems) {
  const tracking = vo.trackingNumber
    ? `<span style="font-size:0.8rem;color:#374151;margin-left:auto">
         Tracking: <strong>${escHtml(vo.trackingNumber)}</strong>${vo.carrier ? ` via ${escHtml(vo.carrier)}` : ''}
       </span>`
    : '';

  return `
    <div style="border:1px solid #e5e7eb;border-radius:8px;margin-bottom:16px">
      <div style="background:#f9fafb;padding:10px 14px;display:flex;align-items:center;gap:10px;flex-wrap:wrap;border-bottom:1px solid #e5e7eb;border-radius:8px 8px 0 0">
        <strong style="font-size:0.88rem">${escHtml(vo.vendorStoreName || 'Seller')}</strong>
        ${window.s4lStatusBadge ? window.s4lStatusBadge(vo.status) : (vo.status || '')}
        ${tracking}
      </div>
      <div style="padding:0 4px">
        ${groupItems.map(buildItemHTML).join('')}
      </div>
    </div>`;
}

/* ======================================================
   LOAD ORDER
====================================================== */
async function loadOrderDetails() {
  const params    = new URLSearchParams(window.location.search);
  const orderId   = params.get('id');
  const container = document.getElementById('order-details');
  const loading   = document.getElementById('order-loading');

  if (!container || !loading) return;

  if (!orderId) {
    loading.textContent = 'Invalid order.';
    return;
  }

  const token = localStorage.getItem('s4l_token');
  if (!token) {
    localStorage.setItem('postLoginRedirect', window.location.pathname + window.location.search);
    window.location.href = '/account/signin.html';
    return;
  }

  try {
    const res = await authFetch(`${API}/orders/${orderId}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    const order = await res.json();
    loading.style.display = 'none';

    orderCurrencySymbol = order.displayCurrencySymbol || '£';
    orderCurrencyRate = Number(order.displayCurrencyRate) || 1;

    const id        = order.id || order._id;
    const displayId = order.shortId || `S4L-${id.slice(0, 10).toUpperCase()}`;
    const items     = Array.isArray(order.items) ? order.items : [];

    const paymentStatus = order.paymentStatus || 'pending';
    const paymentLabel  =
      paymentStatus === 'paid'                ? 'Paid' :
      paymentStatus === 'refund_scheduled'    ? 'Refund Scheduled' :
      paymentStatus === 'refunded'            ? 'Refunded' :
      paymentStatus === 'partially_refunded'  ? 'Partially Refunded' :
      paymentStatus === 'failed'              ? 'Failed' : 'Unpaid';

    container.innerHTML = `
      <h2 class="order-id">${displayId}</h2>

      <p>Fulfillment: <strong class="order-status">${window.s4lStatusBadge ? window.s4lStatusBadge(order.status) : (order.status || '—')}</strong></p>

      <p>Payment:
        <strong class="payment-status ${paymentStatus}">${paymentLabel}</strong>
      </p>

      <p>Date: ${order.createdAt ? new Date(order.createdAt).toLocaleString() : '—'}</p>

      <div class="order-history">
        <button type="button" class="order-history-toggle">Order activity <span class="oh-caret">▾</span></button>
        <div class="order-history-list"><div class="s4l-soft-inner"><ul class="order-history-items">
          ${Array.isArray(order.statusHistory)
            ? order.statusHistory.slice()
                .sort((a, b) => {
                  const diff = new Date(b.date) - new Date(a.date);
                  if (diff !== 0) return diff;
                  // Same timestamp: cancel before refund (logical order)
                  const rank = { Cancelled: 0, Refunded: 1, Refund: 2 };
                  const ra = Object.keys(rank).find(k => String(a.status).includes(k));
                  const rb = Object.keys(rank).find(k => String(b.status).includes(k));
                  return (rank[ra] ?? 99) - (rank[rb] ?? 99);
                })
                .map(h => `
                <li>
                  <span class="history-label">${formatHistoryStatus(h.status)}</span>
                  <span class="history-date">${new Date(h.date).toLocaleString()}</span>
                </li>`).join('')
            : ''}
        </ul></div></div>
      </div>

      <div class="order-items">
        ${(() => {
          const vendorOrders = Array.isArray(order.vendorOrders) ? order.vendorOrders : [];
          if (vendorOrders.length > 1) {
            return vendorOrders.map(vo => {
              const voItems = items.filter(i => String(i.vendorId) === String(vo.vendorId));
              return buildVendorGroup(vo, voItems);
            }).join('');
          }
          return items.length ? items.map(buildItemHTML).join('') : '<p>No items found.</p>';
        })()}
      </div>

      <div class="order-total"><h3>${fmtOrder(order.total ?? 0)}</h3></div>
    `;

    setupButtons(order, id);
  } catch (err) {
    console.error('ORDER DETAILS ERROR:', err);
    loading.textContent = 'Failed to load order.';
  }
}

/* ======================================================
   ORDER-LEVEL BUTTONS
====================================================== */
function setupButtons(order, id) {
  // Order-level cancel removed — per-item Cancel buttons shown on each item card instead
}

/* ======================================================
   CONTACT SELLER MODAL (per item — reuses ask-modal styles)
====================================================== */
let _contactModalReady = false;
let _contactProductId  = null;

function ensureContactModal() {
  if (_contactModalReady) return;
  _contactModalReady = true;

  const backdrop = document.createElement('div');
  backdrop.className = 'ask-modal-backdrop';
  backdrop.id = 'ask-modal-backdrop';
  backdrop.innerHTML = `
    <div class="ask-modal">
      <h3>Message seller about</h3>
      <p id="ask-modal-product-name"></p>
      <textarea id="ask-modal-body" placeholder="Type your question…"></textarea>
      <div class="ask-modal-msg" id="ask-modal-msg"></div>
      <div class="ask-modal-actions">
        <button class="ask-modal-cancel" id="ask-modal-cancel">Cancel</button>
        <button class="ask-modal-submit" id="ask-modal-submit">Send</button>
      </div>
    </div>`;
  document.body.appendChild(backdrop);

  const askBody   = document.getElementById('ask-modal-body');
  const askMsg    = document.getElementById('ask-modal-msg');
  const askCancel = document.getElementById('ask-modal-cancel');
  const askSubmit = document.getElementById('ask-modal-submit');

  const close = () => {
    backdrop.classList.remove('open');
    if (askMsg) { askMsg.textContent = ''; askMsg.className = 'ask-modal-msg'; }
    if (askBody) askBody.value = '';
    _contactProductId = null;
  };

  askCancel?.addEventListener('click', close);
  backdrop.addEventListener('click', (e) => { if (e.target === backdrop) close(); });

  askSubmit?.addEventListener('click', async () => {
    const text = askBody?.value.trim();
    if (!text) { if (askMsg) { askMsg.textContent = 'Please write a message.'; askMsg.className = 'ask-modal-msg err'; } return; }
    if (!_contactProductId) return;
    askSubmit.disabled = true;
    if (askMsg) { askMsg.textContent = ''; askMsg.className = 'ask-modal-msg'; }
    try {
      const res = await authFetch(`${API}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productId: _contactProductId, body: text }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to send.');
      if (askMsg) { askMsg.textContent = 'Message sent!'; askMsg.className = 'ask-modal-msg ok'; }
      setTimeout(close, 1200);
    } catch (err) {
      if (askMsg) { askMsg.textContent = err.message; askMsg.className = 'ask-modal-msg err'; }
    } finally {
      askSubmit.disabled = false;
    }
  });
}

function openContactModal(productId, productName) {
  ensureContactModal();
  _contactProductId = productId;
  const nameEl = document.getElementById('ask-modal-product-name');
  if (nameEl) nameEl.textContent = productName;
  document.getElementById('ask-modal-backdrop')?.classList.add('open');
  document.getElementById('ask-modal-body')?.focus();
}

/* ======================================================
   PER-ITEM RETURN HANDLERS (delegated — added once)
====================================================== */
let _returnHandlerReady = false;

function ensureReturnHandler() {
  if (_returnHandlerReady) return;
  _returnHandlerReady = true;

  document.addEventListener('click', async (e) => {
    // Contact seller about this item
    const contactBtn = e.target.closest('.btn-contact-seller');
    if (contactBtn) {
      contactBtn.closest('.order-actions-menu')?.classList.remove('open');
      if (!localStorage.getItem('s4l_token')) {
        localStorage.setItem('postLoginRedirect', window.location.pathname + window.location.search);
        window.location.href = '/account/signin.html';
        return;
      }
      openContactModal(contactBtn.dataset.productId, contactBtn.dataset.productName);
      return;
    }

    // Cancel item
    const cancelItemBtn = e.target.closest('.btn-cancel-item');
    if (cancelItemBtn) {
      if (!await showConfirm('Request cancellation for this item?')) return;
      const itemId  = cancelItemBtn.dataset.itemId;
      const orderId = new URLSearchParams(window.location.search).get('id');
      cancelItemBtn.disabled = true;
      cancelItemBtn.textContent = 'Requesting…';
      try {
        const res = await authFetch(`${API}/orders/${orderId}/items/${itemId}/cancel-request`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
        });
        const data = await res.json();
        if (!res.ok) { await showAlert(data.error || 'Cancel request failed'); return; }
        location.reload();
      } catch (err) {
        await showAlert('Something went wrong. Please try again.');
      } finally {
        cancelItemBtn.disabled = false;
        cancelItemBtn.textContent = 'Cancel this item';
      }
      return;
    }

    // Confirm receipt
    const confirmReceiptBtn = e.target.closest('.btn-confirm-receipt');
    if (confirmReceiptBtn) {
      if (!await showConfirm('Confirm you have received this item? This lets you request a return if needed.')) return;
      const itemId  = confirmReceiptBtn.dataset.itemId;
      const orderId = new URLSearchParams(window.location.search).get('id');
      confirmReceiptBtn.disabled = true;
      confirmReceiptBtn.textContent = 'Confirming…';
      try {
        const res = await authFetch(`${API}/orders/${orderId}/items/${itemId}/confirm-received`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
        });
        const data = await res.json();
        if (!res.ok) { await showAlert(data.error || 'Could not confirm receipt'); return; }
        location.reload();
      } catch (err) {
        await showAlert('Something went wrong. Please try again.');
      } finally {
        confirmReceiptBtn.disabled = false;
        confirmReceiptBtn.textContent = "I've received this item";
      }
      return;
    }

    // Toggle form
    const showBtn = e.target.closest('.btn-show-return-form');
    if (showBtn) {
      const itemId = showBtn.dataset.itemId;
      const form   = document.getElementById(`return-form-${itemId}`);
      if (form) form.style.display = form.style.display === 'none' ? 'block' : 'none';
      return;
    }

    // Toggle inline "write a review" form — reuses reviews.js's own
    // buildForm() so the write/submit logic lives in exactly one place.
    const showReviewBtn = e.target.closest('.btn-show-review-form');
    if (showReviewBtn) {
      const itemId    = showReviewBtn.dataset.itemId;
      const productId = showReviewBtn.dataset.productId;
      const container = document.getElementById(`review-form-${itemId}`);
      if (!container) return;

      if (container.childElementCount) {
        container.style.display = container.style.display === 'none' ? 'block' : 'none';
        return;
      }
      if (typeof window.buildReviewForm !== 'function') return;

      const formEl = window.buildReviewForm(productId, () => {
        container.style.display = 'none';
        container.innerHTML = '';
        showReviewBtn.innerHTML = '<svg class="s4l-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-4px;flex-shrink:0;"><path d="M12 4l2.5 5.5L20 10l-4.2 4 1 5.8L12 17l-4.8 2.8 1-5.8L4 10l5.5-.5L12 4z"/></svg> Review this item';
      });
      container.appendChild(formEl);
      container.style.display = 'block';
      return;
    }

    // Cancel form
    const cancelBtn = e.target.closest('.btn-cancel-return-form');
    if (cancelBtn) {
      const form = document.getElementById(`return-form-${cancelBtn.dataset.itemId}`);
      if (form) form.style.display = 'none';
      return;
    }

    // Scan the serial label for a return
    const rsScan = e.target.closest('.rs-scan');
    if (rsScan) {
      rsScan.closest('.rs-box')?.querySelector('.rs-file')?.click();
      return;
    }

    // Submit return request
    const submitBtn = e.target.closest('.btn-submit-return');
    if (!submitBtn) return;

    const itemId   = submitBtn.dataset.itemId;
    const form     = document.getElementById(`return-form-${itemId}`);
    const qty      = Number(form.querySelector('.return-qty-sel').value);
    const reasonCategory = form.querySelector('.return-category-sel').value;
    const reason   = form.querySelector('.return-reason-inp').value.trim();
    const params   = new URLSearchParams(window.location.search);
    const orderId  = params.get('id');

    if (!reasonCategory) {
      await showAlert('Please select a reason for the return.');
      return;
    }

    const payload = { quantity: qty, reason, reasonCategory };
    const rsBox = form.querySelector('.rs-box');
    if (rsBox) {
      const rsInput = rsBox.querySelector('.rs-input');
      const serialNumber = rsInput.value.trim();
      if (serialNumber.length < 3) {
        await showAlert('Please enter the serial number of the item you’re returning. You’ll find it on the label, the box, or in the device’s settings (About).');
        rsInput.focus();
        return;
      }
      payload.serialNumber = serialNumber;
      if (rsBox.dataset.photoId) payload.serialPhotoId = rsBox.dataset.photoId;
      payload.serialSource = rsBox.dataset.scanValue && rsBox.dataset.scanValue === serialNumber ? rsBox.dataset.scanSource : 'typed';
    }

    submitBtn.disabled   = true;
    submitBtn.textContent = 'Submitting…';

    try {
      const send = (body) => authFetch(`${API}/orders/${orderId}/items/${itemId}/return-request`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify(body),
      });
      let res  = await send(payload);
      let data = await res.json();
      // Serial doesn't match the one the seller sent: warn, let them fix a
      // typo, or send it anyway (the seller checks the item when it arrives).
      if (res.status === 409 && data.code === 'SERIAL_MISMATCH') {
        const sendAnyway = await showConfirm(
          'This serial number doesn’t match the item the seller sent.\n\n' +
          'Please check it against the label on the item: a typo is easy to make.\n\n' +
          'If you’re sure it’s right, you can still send the request. The seller will be told it doesn’t match and will check the item when it arrives.\n\n' +
          'Send the request anyway?'
        );
        if (!sendAnyway) { form.querySelector('.rs-input')?.focus(); return; }
        res  = await send({ ...payload, confirmSerialMismatch: true });
        data = await res.json();
      }
      if (!res.ok) { await showAlert(data.error || 'Return request failed'); return; }
      location.reload();
    } catch (err) {
      console.error(err);
      await showAlert('Something went wrong. Please try again.');
    } finally {
      submitBtn.disabled   = false;
      submitBtn.textContent = 'Submit Request';
    }
  });
}

/* ======================================================
   LIVE UPDATE (status only — no full rebuild)
====================================================== */
async function refreshOrderStatus() {
  const params    = new URLSearchParams(window.location.search);
  const orderId   = params.get('id');
  if (!orderId) return;

  try {
    const res = await authFetch(`${API}/orders/${orderId}`);
    if (!res.ok) return;
    const order = await res.json();

    const statusEl  = document.querySelector('.order-status');
    const paymentEl = document.querySelector('.payment-status');

    if (statusEl) statusEl.innerHTML = window.s4lStatusBadge ? window.s4lStatusBadge(order.status) : order.status;

    if (paymentEl) {
      const payment = (order.paymentStatus || '').toLowerCase();
      const label   =
        payment === 'paid'                ? 'Paid' :
        payment === 'refund_scheduled'    ? 'Refund Scheduled' :
        payment === 'refunded'            ? 'Refunded' :
        payment === 'partially_refunded'  ? 'Partially Refunded' :
        payment === 'failed'              ? 'Failed' : 'Unpaid';
      paymentEl.textContent = label;
      paymentEl.className   = `payment-status ${payment}`;
    }
  } catch (err) {
    console.error('Live update failed:', err);
  }
}

/* ======================================================
   ACTION DROPDOWN (one per item)
====================================================== */
document.addEventListener('click', (e) => {
  const toggle = e.target.closest('.order-actions-toggle');
  if (toggle) {
    const menu = toggle.parentElement.querySelector('.order-actions-menu');
    // Close any other open menus first
    document.querySelectorAll('.order-actions-menu.open').forEach(m => { if (m !== menu) m.classList.remove('open'); });
    menu?.classList.toggle('open');
    return;
  }
  if (!e.target.closest('.order-actions-wrapper')) {
    document.querySelectorAll('.order-actions-menu.open').forEach(m => m.classList.remove('open'));
  }

  // Order activity history — hover already peeks it (CSS); a click pins
  // it open so it stays visible without holding the mouse there.
  const historyToggle = e.target.closest('.order-history-toggle');
  if (historyToggle) {
    historyToggle.classList.toggle('open');
    historyToggle.nextElementSibling?.classList.toggle('open');
  }
});

/* ======================================================
   INIT
====================================================== */
ensureReturnHandler();
loadOrderDetails();

startLiveUpdates(() => {
  refreshOrderStatus();
});

/* ======================================================
   RETURN SERIAL INSTANT CHECK — after a scan, and when the buyer stops
   typing. Only says match / no match (the seller's number stays private).
====================================================== */
async function rsCheck(box) {
  const out = box.querySelector('.rs-check');
  const input = box.querySelector('.rs-input');
  const number = input.value.trim();
  const seq = String(Date.now());
  box.dataset.checkSeq = seq;
  if (number.length < 3) { out.innerHTML = ''; out.className = 'rs-check'; return; }
  const itemId  = box.closest('.item-return-form')?.id.replace('return-form-', '');
  const orderId = new URLSearchParams(window.location.search).get('id');
  try {
    const res = await authFetch(`${API}/orders/${orderId}/items/${itemId}/serial/check`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ serialNumber: number }),
    });
    const data = await res.json().catch(() => ({}));
    if (box.dataset.checkSeq !== seq) return;          // a newer check is running
    if (data.match === true) {
      out.className = 'rs-check rs-check-ok';
      out.textContent = '✓ This matches the item the seller sent.';
    } else if (data.match === false) {
      out.className = 'rs-check rs-check-bad';
      out.textContent = '⚠ This doesn’t match the item the seller sent. Please check the label on the item: a typo is easy to make. You can still send the request, but the seller will be told it doesn’t match.';
    } else {
      out.className = 'rs-check'; out.textContent = '';
    }
  } catch { /* the check on submit still applies */ }
}
let rsTypingTimer;
document.addEventListener('input', (e) => {
  if (!e.target.classList || !e.target.classList.contains('rs-input')) return;
  const box = e.target.closest('.rs-box');
  delete box.dataset.checkSeq;
  const out = box.querySelector('.rs-check'); out.textContent = ''; out.className = 'rs-check';
  clearTimeout(rsTypingTimer);
  rsTypingTimer = setTimeout(() => rsCheck(box), 700);
});

/* ======================================================
   RETURN SERIAL SCAN — photo of the serial label on the item being
   returned: read on the phone (barcode) or by the server; the buyer checks
   the number before sending. The photo is kept as evidence for the seller.
====================================================== */
document.addEventListener('change', async (e) => {
  if (!e.target.classList || !e.target.classList.contains('rs-file')) return;
  const box  = e.target.closest('.rs-box');
  const file = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!box || !file) return;
  const form    = box.closest('.item-return-form');
  const itemId  = form?.id.replace('return-form-', '');
  const orderId = new URLSearchParams(window.location.search).get('id');
  const input   = box.querySelector('.rs-input');
  const scanBtn = box.querySelector('.rs-scan');
  const msg     = (text, kind) => { const el = box.querySelector('.rs-msg'); el.textContent = text || ''; el.className = 'sn-msg rs-msg' + (kind ? ' sn-' + kind : ''); };
  if (typeof window.s4lSerialPhoto !== 'function') { msg('Scanning isn’t available right now. Please type the number.', 'warn'); return; }
  scanBtn.disabled = true;
  msg('Reading the label…');
  try {
    const { image, barcode } = await window.s4lSerialPhoto(file);
    const res = await authFetch(`${API}/orders/${orderId}/items/${itemId}/serial/photo`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image, read: !barcode }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Could not upload the photo');
    box.dataset.photoId = data.photoId;
    const found = barcode || (data.read && data.read.serial) || '';
    if (found) {
      input.value = found;
      box.dataset.scanValue = found;
      box.dataset.scanSource = barcode ? 'barcode' : 'photo';
      msg('Check it matches the label on the item.', 'ok');
      rsCheck(box);
    } else {
      delete box.dataset.scanValue;
      msg('Couldn’t read a serial from the photo. Please type it in.', 'warn');
      input.focus();
    }
  } catch (err) {
    msg(err.message || 'Could not read the photo', 'err');
  } finally {
    scanBtn.disabled = false;
  }
});

/* ======================================================
   RETURN POSTED — "I've posted it" form
====================================================== */
document.addEventListener('click', async (e) => {
  const box = e.target.closest('.rp-box');
  if (!box) return;
  const form = box.querySelector('.rp-form');
  if (e.target.closest('.rp-open')) {
    form.hidden = false;
    e.target.closest('.rp-open').hidden = true;
    form.querySelector('.rp-track').focus();
    return;
  }
  if (e.target.closest('.rp-cancel')) {
    form.hidden = true;
    const open = box.querySelector('.rp-open'); if (open) open.hidden = false;
    return;
  }
  const save = e.target.closest('.rp-save');
  if (!save) return;
  const trackingNumber = form.querySelector('.rp-track').value.trim();
  const carrier = form.querySelector('.rp-carrier').value.trim();
  if (!trackingNumber) {
    const go = await showConfirm('Send without a tracking number?\n\nWithout one you have no proof of posting if the parcel gets lost. You can add it later with Edit.');
    if (!go) { form.querySelector('.rp-track').focus(); return; }
  }
  const orderId = new URLSearchParams(window.location.search).get('id');
  save.disabled = true;
  const label = save.textContent;
  save.textContent = 'Saving…';
  try {
    const res = await authFetch(`${API}/orders/${orderId}/items/${box.dataset.itemId}/return-posted`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trackingNumber, carrier }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { await showAlert(data.error || 'Could not save. Please try again.'); return; }
    location.reload();
  } catch {
    await showAlert('Something went wrong. Please try again.');
  } finally {
    save.disabled = false;
    save.textContent = label;
  }
});
