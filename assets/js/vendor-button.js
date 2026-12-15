// =====================================================
// VENDOR BUTTON (FINAL MERGED VERSION)
// =====================================================

// =====================================================
// GLOBAL CLICK HANDLER (AUTH + ROLE + INTENT)
// =====================================================
document.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-vendor-start]');
  if (!btn) return;

  e.preventDefault();

  const token = localStorage.getItem('s4l_token');
  const isVendor = btn.dataset.isVendor === 'true';
  const vendorStatus = btn.dataset.vendorStatus;

  // 🔴 NOT LOGGED IN → SELL LANDING PAGE, unless we're already somewhere under
  // the pitch funnel (/sell/, /sell/features/, etc. — any such page's own CTA
  // must move forward, not bounce back to /sell/) or on the homepage (the
  // hero CTA is already a direct "start selling" intent, so it skips the
  // pitch page). From there, go to Sign In rather than straight to Create
  // Account — plenty of visitors already have a buyer account. Sign In
  // already links to "Create one" for anyone who doesn't, and setting
  // s4l_intent='sell' preserves the intent across the sign-in step:
  // user-signin.js reads it and sends an existing vendor to their dashboard
  // or a new one straight to /account/vendor/create.html.
  if (!token) {
    const onSellPage = /^\/sell\//.test(window.location.pathname) || /^\/sell(\/index\.html)?$/.test(window.location.pathname);
    const onHomePage = /^\/(index\.html)?$/.test(window.location.pathname);
    if (onSellPage || onHomePage) {
      localStorage.setItem('s4l_intent', 'sell');
      window.location.href = '/account/signin.html';
    } else {
      window.location.href = '/sell/';
    }
    return;
  }

  // 🟡 LOGGED IN BUT NOT VENDOR → CREATE STORE
  if (!isVendor) {
    window.location.href = '/account/vendor/create.html';
    return;
  }

  // 🔴 NOT APPROVED → BLOCK
  if (vendorStatus === 'pending') {
    showAlert('Your store is under review');
    return;
  }

  if (vendorStatus === 'suspended') {
    showAlert('Your store is suspended');
    return;
  }

  // 🟢 VENDOR → DASHBOARD
  window.location.href = '/account/vendor/dashboard.html';
});

// -----------------------------------------------------
// INIT FUNCTION (safe + accurate)
// -----------------------------------------------------
async function initVendorButtons() {
  const buttons = document.querySelectorAll('[data-vendor-start]');
  if (!buttons.length) return;

  const token = localStorage.getItem('s4l_token');
  const cached = localStorage.getItem('s4l_isVendor');

  // ---------------------------
  // 1. NO TOKEN → FORCE RESET
  // ---------------------------
  if (!token) {
    localStorage.removeItem('s4l_isVendor');

    buttons.forEach((btn) => {
      btn.textContent = 'Start Selling →';
      btn.dataset.isVendor = 'false';
    });

    return;
  }

  // ---------------------------
  // 2. FAST CACHE (instant UI)
  // ---------------------------
  const cachedStatus = localStorage.getItem('s4l_vendorStatus');

  if (cached === 'true' && cachedStatus) {
    buttons.forEach((btn) => {
      btn.dataset.isVendor = 'true';
      btn.dataset.vendorStatus = cachedStatus;

      if (cachedStatus === 'approved') {
        btn.textContent = 'Go to Dashboard →';
      } else if (cachedStatus === 'pending') {
        btn.textContent = 'Store Under Review';
      } else if (cachedStatus === 'suspended') {
        btn.textContent = 'Store Suspended';
      }
    });
  } else {
    buttons.forEach((btn) => {
      btn.textContent = 'Start Selling →';
      btn.dataset.isVendor = 'false';
    });
  }

  // ---------------------------
  // 3. VERIFY WITH BACKEND
  // ---------------------------
  try {
    const res = await fetch(`${API_BASE}/vendor/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });

    const data = await res.json();

    if (data.isVendor && data.vendor) {
      const status = data.vendor.status;
      const vid    = data.vendor._id || data.vendor.id || '';

      localStorage.setItem('s4l_isVendor', 'true');
      localStorage.setItem('s4l_vendorStatus', status);
      if (vid) {
        localStorage.setItem('s4l_vendorId', String(vid));
        window.s4l_markOwnListings?.();   // grey out own listings already on page
      }

      buttons.forEach((btn) => {
        btn.dataset.isVendor = 'true';
        btn.dataset.vendorStatus = status;

        if (status === 'approved') {
          btn.textContent = 'Go to Dashboard →';
        } else if (status === 'pending') {
          btn.textContent = 'Store Under Review';
        } else if (status === 'suspended') {
          btn.textContent = 'Store Suspended';
        }
      });

      if (status === 'approved') {
        try {
          const [cr, mr] = await Promise.allSettled([
            fetch(`${API_BASE}/vendor/orders/pending-count`, { headers: { Authorization: `Bearer ${token}` } }),
            fetch(`${API_BASE}/messages/unread-count?view=vendor`, { headers: { Authorization: `Bearer ${token}` } }),
          ]);
          const orderCount   = (cr.status === 'fulfilled' && cr.value.ok) ? (await cr.value.json()).count   || 0 : 0;
          const messageCount = (mr.status === 'fulfilled' && mr.value.ok) ? (await mr.value.json()).unread  || 0 : 0;
          const total = orderCount + messageCount;
          buttons.forEach((btn) => {
            btn.querySelectorAll('.vendor-btn-badge').forEach(b => b.remove());
            if (total > 0) {
              const badge = document.createElement('span');
              badge.className = 'vendor-btn-badge';
              badge.textContent = total > 99 ? '99+' : total;
              btn.appendChild(badge);
            }
          });
          // Header "Dashboard" nav dot is handled site-wide by layout.js
          // (applyVendorNavDot) — this file only loads on the homepage and
          // /sell/, but the header appears on every page.
        } catch { /* non-critical */ }
      }
    } else {
      localStorage.setItem('s4l_isVendor', 'false');

      buttons.forEach((btn) => {
        btn.textContent = 'Start Selling →';
        btn.dataset.isVendor = 'false';
      });
    }
  } catch (err) {
    console.warn('Vendor check failed');
  }
}

// -----------------------------------------------------
// RUN INIT (reliable triggers)
// -----------------------------------------------------
initVendorButtons();

document.addEventListener('layoutReady', initVendorButtons);

window.addEventListener('pageshow', initVendorButtons);
