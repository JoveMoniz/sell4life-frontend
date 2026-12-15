// =====================================================
// SELL4LIFE – CUSTOMER ORDERS LIST (CLEAN)
// =====================================================

console.log('orders.js running');

const API = window.API_BASE;

async function initOrders() {
  // Capture the previous "seen" cutoff BEFORE overwriting it, so this visit
  // can still show which orders changed since last time — otherwise opening
  // this page directly (e.g. a bookmark) silently clears the homepage/avatar
  // notification dot without the buyer ever finding out what it was for.
  const prevSeenRaw = localStorage.getItem('s4l_orders_seen');
  const prevSeen = prevSeenRaw ? Number(prevSeenRaw) : null;
  const token = localStorage.getItem('s4l_token');

  const loading = document.getElementById('orders-loading');
  const list = document.getElementById('orders-list');

  if (!loading || !list) return;

  if (!token) {
    loading.textContent = 'Please sign in.';
    return;
  }

  try {
    const res = await fetch(`${API}/orders`, {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    if (res.status === 401) {
      localStorage.removeItem('s4l_token');
      localStorage.setItem('postLoginRedirect', window.location.pathname + window.location.search);
      window.location.href = '/account/signin.html';
      return;
    }

    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    const data = await res.json();

    loading.style.display = 'none';

    if (!data.orders || data.orders.length === 0) {
      list.innerHTML = '<p>You don’t have any orders yet.</p>';
      return;
    }

    list.innerHTML = data.orders.map((o) => renderOrderCard(o, prevSeen)).join('');

    // Mark seen only after rendering, so the "Updated" pill above reflects
    // what changed since the PREVIOUS visit, not this one.
    localStorage.setItem('s4l_orders_seen', Date.now());
  } catch (err) {
    console.error('ORDERS LOAD ERROR:', err);
    loading.textContent = 'Failed to load orders.';
  }
}

// =====================================================
// RENDER ORDER CARD
// =====================================================

// Each order card uses its OWN order's displayCurrency* — unlike the
// single-order details page, this list can show orders placed in
// different currencies side by side (e.g. a GBP order and a converted US
// order for the same buyer), so this can't be a single shared variable.
function fmtOrderTotal(o) {
  const symbol = o.displayCurrencySymbol || '£';
  const rate = Number(o.displayCurrencyRate) || 1;
  return `${symbol}${(Number(o.total) * rate).toFixed(2)}`;
}

function renderOrderCard(o, prevSeen) {
  const date = o.createdAt ? new Date(o.createdAt).toLocaleString() : '—';

  const displayId = o.shortId || `S4L-${o.id.slice(0, 10).toUpperCase()}`;

  const itemCount = o.items?.length || 0;

  const { paymentLabel, paymentClass } = getPaymentStatus(o);

  const payNowButton =
    o.paymentStatus === 'pending'
      ? `<button class="pay-now-btn" data-id="${o.id}">Pay Now</button>`
      : '';

  // Only show "Updated" for a genuine return visit (prevSeen set) where this
  // order actually changed since then — not on a buyer's very first visit,
  // and not for an order that's merely new (createdAt also passes updatedAt
  // on an untouched order, so this would otherwise tag every fresh order too).
  const updatedAtMs = o.updatedAt ? new Date(o.updatedAt).getTime() : 0;
  const createdAtMs = o.createdAt ? new Date(o.createdAt).getTime() : 0;
  const isUpdated = prevSeen != null && updatedAtMs > prevSeen && updatedAtMs > createdAtMs;
  const updatedPill = isUpdated
    ? `<span style="display:inline-block;margin-left:8px;padding:2px 8px;font-size:11px;font-weight:700;border-radius:10px;background:#f28c28;color:#fff;vertical-align:middle">Updated</span>`
    : '';

  return `
  <div class="order-card">

    <a href="./orders-details.html?id=${o.id}" class="order-card-link">

      <div class="order-header">
        <span class="order-id">${displayId}${updatedPill}</span>
        <span class="order-total">${fmtOrderTotal(o)}</span>
      </div>

      <div class="order-meta">
       <div>
  ${itemCount} item${itemCount === 1 ? '' : 's'}
  • Fulfillment: ${window.s4lStatusBadge ? window.s4lStatusBadge(o.status) : o.status}
  • Payment:
  <span class="payment-status ${paymentClass}">
    ${paymentLabel}
  </span>
</div>

        <div class="order-date">${date}</div>
      </div>

    </a>

    ${payNowButton}

  </div>
`;
}

// =====================================================
// PAYMENT STATUS HELPER
// =====================================================

function getPaymentStatus(order) {
  const status = typeof order === 'string' ? order : (order.paymentStatus || 'pending');
  const items  = typeof order === 'object' ? (order.items || []) : [];

  // Item-level refund statuses override the order-level payment status
  const allRefunded = items.length > 0 && items.every((i) => i.refundStatus === 'processed');
  if (allRefunded) return { paymentLabel: 'Refunded', paymentClass: 'refunded' };

  const anyRefunded = items.some((i) => ['processed', 'partially_refunded'].includes(i.refundStatus));
  if (anyRefunded) return { paymentLabel: 'Partially Refunded', paymentClass: 'partially_refunded' };

  switch (status) {
    case 'paid':
      return { paymentLabel: 'Paid', paymentClass: 'paid' };

    case 'refund_scheduled':
      return { paymentLabel: 'Refund Scheduled', paymentClass: 'refund' };

    case 'refunded':
      return { paymentLabel: 'Refunded', paymentClass: 'refunded' };

    case 'partially_refunded':
      return { paymentLabel: 'Partially Refunded', paymentClass: 'partially_refunded' };

    case 'failed':
      return { paymentLabel: 'Failed', paymentClass: 'failed' };

    case 'pending':
    default: {
      // If any item progressed past Pending the order was paid — stale DB status
      const FULFILLED = new Set([
        'Processing', 'Shipped', 'Delivered',
        'Cancel Requested', 'Cancelled', 'Returned',
      ]);
      if (items.some((i) => FULFILLED.has(i.status))) {
        return { paymentLabel: 'Paid', paymentClass: 'paid' };
      }
      return { paymentLabel: 'Unpaid', paymentClass: 'pending' };
    }
  }
}

// =====================================================
// RETRY PAYMENT BUTTON
// =====================================================

document.addEventListener('click', (e) => {
  if (!e.target.classList.contains('pay-now-btn')) return;

  e.preventDefault();

  const orderId = e.target.dataset.id;

  window.location.href = `/cart/checkout.html?order=${orderId}`;
});

// =====================================================
// START
// =====================================================

initOrders();
