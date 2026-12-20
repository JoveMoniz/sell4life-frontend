// ======================================================
// SELL4LIFE GLOBAL CONFIG
// Shared configuration for frontend scripts
// ======================================================

(function () {
  // --------------------------------------------------
  // Detect environment
  // --------------------------------------------------

  const isLocal = location.hostname === 'localhost' || location.hostname === '127.0.0.1';

  // --------------------------------------------------
  // API base URL
  // --------------------------------------------------

  window.API_BASE = isLocal
    ? 'http://localhost:5000/api'
    : 'https://sell4life-backend.onrender.com/api';

  // --------------------------------------------------
  // STAGING WARNING BANNER — this file is the staging-only copy of
  // config-global.js (production keeps its own separate copy, see
  // [[project_staging_setup]]), so this never reaches the real site.
  // Reminds anyone on staging.sell4life.com that it's a test/practice
  // environment, not for real buying or selling, with a link back to
  // the real site. Inserted first so it sits above every page's own
  // header/sidebar regardless of page type (public, admin, or vendor).
  // --------------------------------------------------
  const banner = document.createElement('div');
  banner.id = 's4l-staging-banner';
  banner.style.cssText =
    'background:#b91c1c;color:#fff;font-size:13px;font-weight:600;' +
    'text-align:center;padding:8px 14px;line-height:1.4;position:relative;z-index:99999;';
  banner.innerHTML =
    'TEST / PRACTICE SITE — nothing bought or sold here is real.' +
    ' <a href="https://sell4life.com" style="color:#fff;text-decoration:underline;font-weight:700;margin-left:6px;">Go to the real Sell4Life.com &rarr;</a>';
  if (document.body) {
    document.body.insertBefore(banner, document.body.firstChild);
  } else {
    document.addEventListener('DOMContentLoaded', () => {
      document.body.insertBefore(banner, document.body.firstChild);
    });
  }

  // --------------------------------------------------
  // Stripe publishable key
  // --------------------------------------------------

  window.STRIPE_PUBLISHABLE_KEY =
    'pk_test_51T5d67A1Mw7MF8uC9jIxvbO2ryqXdag6Og5z6r8sAUPGsEMYM5Tn9ymJOpTBaGYvndAApYvVEig5KQjNJf2KXW2k00ZLHNXPaM';

  // --------------------------------------------------
  // Business details + social links — single source of truth so the
  // footer and the Contact page render the same values instead of being
  // hand-kept in sync in two separate HTML files. Empty string means
  // "not supplied yet" — layout.js's renderBusinessInfo() skips any field
  // left empty rather than rendering a blank line.
  // --------------------------------------------------
  window.BUSINESS_INFO = {
    name: 'Sell4Life',
    email: 'support@sell4life.com',
    address: '',
    companyNumber: '',
    vat: '',
    icoRegistration: 'ZC318523',
  };

  window.SOCIAL_LINKS = {
    facebook: 'https://www.facebook.com/Sell4LifeUK',
    instagram: 'https://www.instagram.com/sell4lifemarketplace/',
    tiktok: 'https://www.tiktok.com/@sell4lifemarketplace',
    // The founder's personal profile, not a separate Sell4Life Company
    // Page — that's what actually exists right now. Swap this for a real
    // company page URL later if one gets created.
    linkedin: 'https://www.linkedin.com/in/jovelino-moniz-89bb1695/',
  };

  // --------------------------------------------------
  // HTML-escaping helper — defined here (not a separately loaded file)
  // so it's guaranteed available, with no load-order risk, to every
  // other script on every page before interpolating vendor/buyer-typed
  // text (product names, messages, reviews, addresses, etc.) into
  // innerHTML. config-global.js is always the first, blocking script tag
  // on every page.
  // --------------------------------------------------
  window.escHtml = function (str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  };

  // --------------------------------------------------
  // Single source of truth for a product's link — was previously
  // duplicated (inconsistently) in product-card.js and home.js, and
  // several other pages skipped the slug entirely and linked by raw id
  // even when a slug existed. /product/<slug> is a clean path (an
  // .htaccess rewrite serves product.html for it, URL bar unchanged) —
  // falls back to the old ?id= query-string form only when a product
  // genuinely has no slug yet.
  // --------------------------------------------------
  window.s4lProductUrl = function (p) {
    const slug = p && p.slug;
    const id = p && (p._id || p.id);
    return slug ? `/product/${encodeURIComponent(slug)}` : `/product/product.html?id=${id}`;
  };

  // --------------------------------------------------
  // Inject layout.js with cache-busting on every load
  // (CSS is NOT re-versioned here — doing so after the
  //  page renders causes a flash of unstyled content)
  // --------------------------------------------------
  const _v = Date.now();

  const isAdminPage = location.pathname.includes('/account/admin/');
  const isVendorPage = location.pathname.includes('/account/vendor/');
  if (!isAdminPage && !isVendorPage) {
    // Hide body until layout.js injects the header — prevents unstyled flash
    document.body.classList.add('s4l-loading');

    const _layout = document.createElement('script');
    _layout.src = '/assets/js/layout.js?v=' + _v;
    _layout.defer = true;
    document.head.appendChild(_layout);
  }

  // --------------------------------------------------
  // Styled confirm()/alert() replacement — every vendor and admin page,
  // one injection point instead of editing each page's own markup/scripts.
  // --------------------------------------------------
  if (isAdminPage || isVendorPage) {
    const _dialogCss = document.createElement('link');
    _dialogCss.rel = 'stylesheet';
    _dialogCss.href = '/assets/css/s4l-dialog.css?v=' + _v;
    document.head.appendChild(_dialogCss);

    const _dialogJs = document.createElement('script');
    _dialogJs.src = '/assets/js/s4l-dialog.js?v=' + _v;
    _dialogJs.defer = true;
    document.head.appendChild(_dialogJs);
  }

  // --------------------------------------------------
  // Sitewide safety net: a focused <select> makes some browsers'
  // Ctrl/Cmd+A fall back to selecting the ENTIRE page's visible text
  // (not just the dropdown), which looks "stuck" until a refresh.
  // Blur any <select> right after it's used, and as a backstop, blur
  // it if Ctrl/Cmd+A is pressed while it's still focused.
  // --------------------------------------------------
  document.addEventListener('change', (e) => {
    if (e.target instanceof HTMLSelectElement) e.target.blur();
  }, true);

  document.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'a') return;
    if (document.activeElement instanceof HTMLSelectElement) {
      // Cancel the native default here — just blurring isn't enough, since
      // the browser's default "select all" action still runs after this
      // handler returns and ends up selecting the whole page's text anyway.
      e.preventDefault();
      document.activeElement.blur();
    }
  }, true);
})();

// ======================================================
// LOGIN SESSION EXPIRY — log out completely, once, cleanly
// A login lasts a fixed time (the token's own expiry). When it runs out,
// or the server rejects it, every trace of the login is removed (local
// copy + the server's HttpOnly cookie) and, on a signed-in-only page, the
// visitor is sent to sign in ONCE. Before this, an expired login stayed
// half-alive in localStorage: the sign-in page saw it and bounced back to
// the dashboard, the dashboard got 401 and bounced back — an endless
// flicker — and pages that read a 401 as "no vendor account" sent sellers
// to Create Your Store.
// ======================================================
(function () {
  try {
    const AUTH_KEYS = ['s4l_token', 's4l_user', 's4l_isVendor', 's4l_vendorId', 's4l_vendorType', 's4l_vendorStatus'];
    // Pages anyone may open while signed out — never redirect away from these.
    const PUBLIC_ACCOUNT_PAGES = [
      '/account/signin.html', '/account/register.html', '/account/forgot-password.html',
      '/account/reset-password.html', '/account/verify-email.html', '/account/admin/signin.html',
      '/account/staff-invite.html', '/account/confirm-email.html',
    ];
    // Wrong-password answers from these are not "your login expired".
    const CREDENTIAL_ENDPOINTS = ['/auth/login', '/auth/register', '/auth/logout'];

    const path = location.pathname;
    const isProtectedPage = path.startsWith('/account/') && !PUBLIC_ACCOUNT_PAGES.includes(path);

    function tokenExpiry(token) {
      try {
        const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
        const payload = JSON.parse(atob(part));
        return payload.exp ? payload.exp * 1000 : null;
      } catch { return null; }
    }

    let expiring = false;
    window.s4lEndSession = function () {
      if (expiring) return;
      expiring = true;
      AUTH_KEYS.forEach((k) => { try { localStorage.removeItem(k); } catch { /* ignore */ } });
      // The server also keeps the login in an HttpOnly cookie that only it
      // can delete — without this the old login could keep working.
      try {
        realFetch(`${window.API_BASE}/auth/logout`, { method: 'POST', credentials: 'include', keepalive: true }).catch(() => {});
      } catch { /* ignore */ }
      if (isProtectedPage) {
        try {
          localStorage.setItem('postLoginRedirect', path + location.search);
          sessionStorage.setItem('s4l_session_expired', '1');
        } catch { /* ignore */ }
        location.replace(path.startsWith('/account/admin/') ? '/account/admin/signin.html' : '/account/signin.html');
      }
    };

    const realFetch = window.fetch.bind(window);

    // 1) Already expired when the page loads → log out before any page
    //    script can act on the dead login.
    const token = localStorage.getItem('s4l_token');
    const exp = token ? tokenExpiry(token) : null;
    if (token && exp && Date.now() >= exp) {
      window.s4lEndSession();
    } else if (exp) {
      // 2) Expires while the page is open → log out at that moment.
      const ms = exp - Date.now();
      if (ms < 2147483647) setTimeout(() => window.s4lEndSession(), ms + 1000);
    }

    // 3) The server rejects the login (expired, revoked, user deleted).
    window.fetch = function (input, init) {
      const url = typeof input === 'string' ? input : (input && input.url) || '';
      return realFetch(input, init).then((res) => {
        try {
          const api = window.API_BASE || '';
          const isApi = api && url.startsWith(api);
          const isCredentialCall = CREDENTIAL_ENDPOINTS.some((p) => url.startsWith(api + p));
          if (res.status === 401 && isApi && !isCredentialCall && localStorage.getItem('s4l_token')) {
            window.s4lEndSession();
            // On a signed-in-only page we're already navigating to sign in —
            // hold the response back so page code can't misread the 401
            // (e.g. as "no vendor account" → Create Your Store).
            if (isProtectedPage) return new Promise(() => {});
          }
        } catch { /* never break a request */ }
        return res;
      });
    };

    // Tell the visitor why they're on the sign-in page.
    if (PUBLIC_ACCOUNT_PAGES.includes(path)) {
      let expired = false;
      try { expired = sessionStorage.getItem('s4l_session_expired') === '1'; sessionStorage.removeItem('s4l_session_expired'); } catch { /* ignore */ }
      if (expired) {
        document.addEventListener('DOMContentLoaded', () => {
          const form = document.querySelector('form');
          if (!form) return;
          const note = document.createElement('div');
          note.textContent = 'Your session expired — please sign in again.';
          note.style.cssText = 'background:#fff7ed;color:#9a3412;border:1px solid #fed7aa;border-radius:8px;padding:10px 12px;margin:0 0 14px;font-size:14px;';
          form.parentNode.insertBefore(note, form);
        });
      }
    }
  } catch { /* must never break the page */ }
})();
