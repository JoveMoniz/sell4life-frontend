// =====================================================
// SELL4LIFE – VENDOR DASHBOARD (CLEAN + ACTION ENABLED)
// =====================================================

console.log('vendor dashboard loaded');

/* ======================================================
   AUTH FETCH — cookie + Authorization header (fallback)
====================================================== */
function authFetch(url, opts = {}) {
  const token = localStorage.getItem('s4l_token');
  const headers = { ...(opts.headers || {}) };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  return fetch(url, { ...opts, credentials: 'include', headers });
}

/* ======================================================
   DISPLAY STATUSP
====================================================== */
function getDisplayStatus(order) {
  const payment = (order.paymentStatus || '').toLowerCase();
  const badge = window.s4lStatusBadge ? window.s4lStatusBadge(order.status) : order.status;

  if (payment === 'refunded') {
    return `${badge} ${window.s4lRefundBadge ? window.s4lRefundBadge('processed') : '• Refunded'}`;
  }

  if (payment === 'refund_scheduled') {
    return `${badge} ${window.s4lRefundBadge ? window.s4lRefundBadge('scheduled') : '• Refund Scheduled'}`;
  }

  return badge;
}

/* ======================================================
   LOAD DASHBOARD STATS
====================================================== */
let currentPeriod = 'all';

async function loadVendorDashboard(period = currentPeriod) {
  try {
    const url = period && period !== 'all'
      ? `${API_BASE}/vendor/dashboard?period=${period}`
      : `${API_BASE}/vendor/dashboard`;

    const res = await authFetch(url);

    if (!res.ok) throw new Error('Dashboard API error');

    const data = await res.json();

    document.getElementById('stat-products').textContent = data.products || 0;
    document.getElementById('stat-orders').textContent = data.totalOrders || 0;
    document.getElementById('stat-revenue').textContent =
      fmtVendorMoney(data.grossRevenue || 0, data.displayCurrency);
    document.getElementById('stat-loss').textContent =
      fmtVendorMoney(data.revenueLoss || 0, data.displayCurrency);
    document.getElementById('stat-net').textContent = fmtVendorMoney(data.netRevenue || 0, data.displayCurrency);
    document.getElementById('stat-active').textContent = data.activeOrders || 0;
    document.getElementById('stat-completed').textContent = data.completedOrders || 0;
    document.getElementById('stat-refunded').textContent = data.refundedItems || 0;

    _obProductCount = data.products || 0;
    maybeRenderOnboardingBanner();
  } catch (err) {
    console.error('Vendor dashboard load error:', err);
  }
}

document.addEventListener('click', (e) => {
  const btn = e.target.closest('.period-btn');
  if (!btn) return;

  document.querySelectorAll('.period-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');

  currentPeriod = btn.dataset.period;
  loadVendorDashboard(currentPeriod);
});

/* ======================================================
   LOAD RECENT ORDERS
====================================================== */
async function loadRecentOrders() {
  const container = document.getElementById('recent-orders');

  if (!container) return;

  try {
    const vendorRes = await authFetch(`${API_BASE}/vendor/me`);

    if (!vendorRes.ok) {
      container.innerHTML = '<p>Vendor not found</p>';
      return;
    }

    const vendorData = await vendorRes.json();
    const vendor = vendorData.vendor;

    if (!vendor) {
      container.innerHTML = '<p>Create your store first</p>';
      return;
    }

    if (vendor.status === 'pending') {
      container.innerHTML = '<p>Your store is under review</p>';
      return;
    }

    if (vendor.status === 'suspended') {
      container.innerHTML = '<p>Your store is suspended</p>';
      return;
    }

    const vendorId = vendorData.vendor?._id;

    if (!vendorId) {
      container.innerHTML = '<p>Vendor not initialized</p>';
      return;
    }

    const res = await authFetch(`${API_BASE}/vendor/orders`);

    if (!res.ok) {
      container.innerHTML = '<p>Failed to load orders</p>';
      return;
    }

    const data = await res.json();
    const orders = data.orders || [];
    const dc = data.displayCurrency;

    if (!orders.length) {
      container.innerHTML = '<p>No orders yet</p>';
      return;
    }

    const latest = orders.slice(0, 5);

    container.innerHTML = latest
      .map((o) => {
        const id = o._id || o.id;
        const displayId = o.shortId || `S4L-${id.slice(0, 10).toUpperCase()}`;

        const vendorTotal = (o.items || [])
          .filter((item) => String(item.vendorId) === String(vendorId))
          .reduce((sum, item) => sum + Number(item.price) * Number(item.quantity), 0);

        const vendorOrder = (o.vendorOrders || []).find(
          (vo) => String(vo.vendorId) === String(vendorId)
        );

        const vendorStatus = o.status || vendorOrder?.status || 'Unknown';
        const vendorRefundScheduledAt =
          vendorOrder?.refundScheduledAt || o.refundScheduledAt || null;

        const hasPendingActions = (o.allowedActions || []).some(
          a => ['Processing', 'Shipped', 'Delivered', 'Vendor Cancel',
                'Return Approved', 'Return Rejected', 'Returned', 'Cancel Approved'].includes(a.type)
        );

        return `
<div class="order-row">
  <a class="order-id" href="/account/vendor/order-details.html?id=${id}">${displayId}</a>
  <span class="order-status">
    ${getDisplayStatus({ ...o, status: vendorStatus, refundScheduledAt: vendorRefundScheduledAt })}
    ${
      o.paymentStatus === 'refund_scheduled' && vendorRefundScheduledAt
        ? `<span class="refund-badge" data-time="${vendorRefundScheduledAt}"><span class="refund-timer"></span></span>`
        : ''
    }
    ${(() => {
      // Item-level scheduled refunds (cancel / return / goodwill / Sell4Life) — 24h, stoppable.
      const next = (o.items || []).filter(i => String(i.vendorId) === String(vendorId)
          && i.refundStatus === 'scheduled' && i.refundScheduledAt && (i.returnRefundScheduled || i.goodwillRefund))
        .sort((a, b) => new Date(a.refundScheduledAt) - new Date(b.refundScheduledAt))[0];
      return next
        ? `<span class="refund-badge" data-time="${next.refundScheduledAt}" style="color:#92400e;font-size:0.78rem"> Refund<span class="refund-timer"></span></span>`
        : '';
    })()}
  </span>
  <a class="btn-view-order${hasPendingActions ? ' btn-view-order--action' : ''}" href="/account/vendor/order-details.html?id=${id}">
    ${hasPendingActions ? 'Action needed →' : 'View →'}
  </a>
  <span class="order-price">${fmtVendorMoney(vendorTotal, dc)}</span>
</div>`;
      })
      .join('');

    initRefundTimers();
  } catch (err) {
    console.error('Recent orders load error:', err);
    container.innerHTML = '<p>Could not load orders</p>';
  }
}

/* ======================================================
   UPDATE STATUS
====================================================== */
async function updateStatus(orderId, itemId, status) {
  let url = '';
  let body = {};

  if (status === 'Return Approved') {
    url = `${API_BASE}/vendor/orders/${orderId}/items/${itemId}/approve-return`;
    body = { quantity: 1 };
  } else if (status === 'Return Rejected') {
    url = `${API_BASE}/vendor/orders/${orderId}/items/${itemId}/reject-return`;
    body = { reason: 'Rejected by vendor' };
  } else if (status === 'Returned') {
    url = `${API_BASE}/vendor/orders/${orderId}/items/${itemId}/mark-returned`;
    body = { quantity: 1, condition: 'used' };
  } else {
    url = `${API_BASE}/vendor/orders/${orderId}/status`;
    body = { status };
  }

  const res = await authFetch(url, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const data = await res.json();
    throw new Error(data.error || 'Update failed');
  }
}

/* ======================================================
   ACTION HANDLER
====================================================== */
document.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-id]');
  if (!btn) return;

  const id = btn.dataset.id;
  const itemId = btn.dataset.item;
  const label = btn.dataset.label;

  if (!id || !label) return;

  try {
    btn.disabled = true;
    btn.textContent = 'Updating...';

    await updateStatus(id, itemId, label);

    setTimeout(() => {
      loadRecentOrders();
    }, 400);
  } catch (err) {
    showToast(err.message, 'error');
    btn.disabled = false;
    btn.textContent = label;
  }
});

/* ======================================================
   REFUND TIMER
====================================================== */
function initRefundTimers() {
  const elements = document.querySelectorAll('.refund-badge');
  if (!elements.length) return;

  function updateTimers() {
    const now = Date.now();

    elements.forEach((el) => {
      const target = new Date(el.dataset.time).getTime();
      const timerEl = el.querySelector('.refund-timer');

      if (!timerEl) return;

      const diff = target - now;

      if (diff <= 0) {
        timerEl.textContent = ' • refunding...';
        return;
      }

      const h = Math.floor(diff / (1000 * 60 * 60));
      const m = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
      const s = Math.floor((diff % (1000 * 60)) / 1000);

      timerEl.textContent = ` • ${h}h ${m}m ${s}s`;
    });
  }

  updateTimers();
  setInterval(updateTimers, 1000);
}

/* ======================================================
   HMRC BANNER
====================================================== */
function renderHmrcBanner(vendor) {
  const el = document.getElementById('hmrc-banner');
  if (!el) return;

  const status = vendor?.reportingStatus || 'none';
  if (status === 'none' || vendor?.taxInfoCompletedAt) { el.innerHTML = ''; return; }

  const DISMISS_KEY = 'hmrc_approaching_' + new Date().getFullYear();

  if (status === 'approaching') {
    if (sessionStorage.getItem(DISMISS_KEY)) { el.innerHTML = ''; return; }
    el.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;background:#fffbeb;border-left:4px solid #f59e0b;border-radius:6px;padding:12px 16px;margin-bottom:18px;font-size:13px;color:#92400e">
        <span><strong>Approaching HMRC threshold</strong> — your store is nearing the reporting limit. Please provide your tax details before it's required. <a href="/account/vendor/settings.html#tax-info" style="color:#b45309;font-weight:600;text-decoration:underline">Complete now</a></span>
        <button type="button" onclick="sessionStorage.setItem('${DISMISS_KEY}','1');this.closest('#hmrc-banner').innerHTML=''" style="background:none;border:none;cursor:pointer;font-size:18px;color:#92400e;padding:0 4px;line-height:1;flex-shrink:0" aria-label="Dismiss">×</button>
      </div>`;
  } else if (status === 'required') {
    el.innerHTML = `
      <div style="background:#fef2f2;border-left:4px solid #ef4444;border-radius:6px;padding:12px 16px;margin-bottom:18px;font-size:13px;color:#991b1b">
        <strong>Action required</strong> — your store has reached the HMRC digital platform reporting threshold. You must submit your tax information. <a href="/account/vendor/settings.html#tax-info" style="color:#7f1d1d;font-weight:600;text-decoration:underline">Submit now</a>
      </div>`;
  }
}

document.addEventListener('vendorLoaded', function(e) {
  renderHmrcBanner(e.detail?.vendor);
});

/* ======================================================
   ONBOARDING CHECKLIST
   A vendor can currently add products and appear "live" without ever
   connecting Stripe, with nothing on the dashboard telling them payouts
   are blocked until they do. Reuses /vendor/stripe/status (same source
   the Settings page's payout card reads) rather than re-deriving
   connection state independently.
====================================================== */
let _obProductCount = null;
let _obStripeStatus = null;

async function loadStripeStatusForOnboarding() {
  try {
    const res = await authFetch(`${API_BASE}/vendor/stripe/status`);
    _obStripeStatus = res.ok ? await res.json() : { connected: false, payoutEnabled: false };
  } catch (_) {
    _obStripeStatus = { connected: false, payoutEnabled: false };
  }
  maybeRenderOnboardingBanner();
}

function maybeRenderOnboardingBanner() {
  if (_obProductCount === null || _obStripeStatus === null) return;
  renderOnboardingBanner();
}

function renderOnboardingBanner() {
  const el = document.getElementById('onboarding-banner');
  if (!el) return;

  const needsProduct = _obProductCount === 0;
  const needsStripe = !_obStripeStatus.payoutEnabled;

  if (!needsProduct && !needsStripe) { el.innerHTML = ''; return; }

  const item = (done, href, label) => `
    <a href="${href}" style="display:flex;align-items:center;gap:8px;text-decoration:none;color:${done ? '#166534' : '#374151'};${done ? '' : 'font-weight:600'}">
      <span style="flex-shrink:0">${done
        ? (window.s4lIcon ? window.s4lIcon('check') : '✓')
        : '<svg class="s4l-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/></svg>'
      }</span>
      <span style="${done ? 'text-decoration:line-through;color:#9ca3af' : 'text-decoration:underline'}">${label}</span>
    </a>`;

  el.innerHTML = `
    <div style="background:#f0f8f8;border-left:4px solid #0b6b6a;border-radius:6px;padding:14px 16px;margin-bottom:18px">
      <div style="font-size:13px;font-weight:700;color:#0b6b6a;margin-bottom:10px">Finish setting up your store</div>
      <div style="display:flex;flex-direction:column;gap:8px;font-size:13px">
        ${item(!needsProduct, '/account/vendor/add-product.html', 'Add your first product')}
        ${item(!needsStripe, '/account/vendor/settings.html#payout-stripe-section', 'Connect a bank account with Stripe so you can be paid')}
      </div>
    </div>`;
}

/* ======================================================
   INIT
====================================================== */
loadVendorDashboard();
loadRecentOrders();
loadStripeStatusForOnboarding();

startLiveUpdates(() => {
  loadVendorDashboard(currentPeriod);
  loadRecentOrders();
});
