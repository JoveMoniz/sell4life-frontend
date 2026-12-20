// =====================================================
// BASIC PAGE CHECK
// =====================================================

// Safety: remove loading state after 3 seconds if stuck
setTimeout(() => {
  if (document.body.classList.contains('s4l-loading')) {
    document.body.classList.remove('s4l-loading');
    document.getElementById('s4l-fouc')?.remove();
  }
}, 3000);

const path = location.pathname.toLowerCase();

const noLayoutPages = [
  '/cart.html',
  '/checkout.html',
  '/thankyou/thankyou.html',
  '/account/orders.html',
  '/account/orders-details.html',
  '/account/signin.html',
  '/account/register.html',
  '/account/forgot-password.html',
  '/account/reset-password.html',
  '/account/verify-email.html',
  '/account/staff-invite.html',
  '/account/confirm-email.html',
];

const shouldInjectLayout = !noLayoutPages.some((route) => path.includes(route));

function drawLogoUnderline(svgId, txtId, yLine, sw) {
  document.fonts.ready.then(() => {
    const svg = document.getElementById(svgId);
    const txt = document.getElementById(txtId);
    if (!svg || !txt) return;
    const w = txt.getBBox().width;
    svg.setAttribute('width', (w + 4) + 'px');
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.setAttribute('x1', '0');  line.setAttribute('y1', yLine);
    line.setAttribute('x2', w);   line.setAttribute('y2', yLine);
    line.setAttribute('stroke', '#f18c28');
    line.setAttribute('stroke-width', sw);
    line.setAttribute('stroke-linecap', 'square');
    svg.appendChild(line);
  });
}

// =====================================================
// GLOBAL FUNCTIONS
// =====================================================

// Delegates to the dynamically-created showConfirm dialog below (defined in
// this same file) instead of a static #confirmModal that used to sit in the
// page's initial HTML — that markup ("Are you sure? / Delete / Cancel") was
// always present in the DOM (just CSS-hidden), so crawlers rendering the
// page picked it up as real footer-adjacent content. showConfirm only
// creates its DOM nodes at the moment it's actually called, so there's
// nothing for a crawler to see until a user triggers it.
window.confirmAction = function (message) {
  return window.showConfirm(message);
};

/* ── Styled dialogs ── */
(function () {
  const css = `
.s4l-dialog-overlay{position:fixed;inset:0;background:rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center;z-index:9999;animation:s4l-fadein .15s ease}
@keyframes s4l-fadein{from{opacity:0}to{opacity:1}}
.s4l-dialog{background:#fff;border-radius:12px;padding:24px 28px;max-width:420px;width:calc(100% - 32px);box-shadow:0 8px 32px rgba(0,0,0,.15)}
.s4l-dialog-msg{font-size:.9rem;color:#111827;margin:0 0 20px;line-height:1.5;white-space:pre-wrap}
.s4l-dialog-input{width:100%;padding:8px 10px;border:1px solid #d1d5db;border-radius:6px;font-size:.875rem;margin-bottom:16px;box-sizing:border-box;font-family:inherit;color:#374151}
.s4l-dialog-actions{display:flex;gap:8px;justify-content:flex-end}
.s4l-dialog-primary{padding:7px 18px;background:#111827;color:#fff;border:none;border-radius:6px;font-size:.85rem;font-weight:600;cursor:pointer}
.s4l-dialog-secondary{padding:7px 18px;background:#fff;color:#6b7280;border:1px solid #d1d5db;border-radius:6px;font-size:.85rem;cursor:pointer}`;
  const s = document.createElement('style'); s.textContent = css; document.head.appendChild(s);
  function _dlg(html, setup) {
    return new Promise(resolve => {
      const ov = document.createElement('div');
      ov.className = 's4l-dialog-overlay';
      ov.innerHTML = `<div class="s4l-dialog">${html}</div>`;
      document.body.appendChild(ov);
      ov.addEventListener('click', e => { if (e.target === ov) { ov.remove(); resolve(null); } });
      setup(ov, resolve);
    });
  }
  window.showAlert = msg => _dlg(
    `<p class="s4l-dialog-msg">${msg}</p><div class="s4l-dialog-actions"><button class="s4l-dialog-primary">OK</button></div>`,
    (el, res) => el.querySelector('.s4l-dialog-primary').onclick = () => { el.remove(); res(); }
  );
  window.showConfirm = msg => _dlg(
    `<p class="s4l-dialog-msg">${msg}</p><div class="s4l-dialog-actions"><button class="s4l-dialog-secondary s4l-no">Cancel</button><button class="s4l-dialog-primary s4l-yes">Confirm</button></div>`,
    (el, res) => {
      el.querySelector('.s4l-yes').onclick = () => { el.remove(); res(true); };
      el.querySelector('.s4l-no').onclick  = () => { el.remove(); res(false); };
    }
  );
  window.showPrompt = (msg, placeholder = '') => _dlg(
    `<p class="s4l-dialog-msg">${msg}</p><input class="s4l-dialog-input" type="text" placeholder="${placeholder}"/><div class="s4l-dialog-actions"><button class="s4l-dialog-secondary s4l-no">Cancel</button><button class="s4l-dialog-primary s4l-yes">OK</button></div>`,
    (el, res) => {
      const inp = el.querySelector('input');
      inp.focus();
      el.querySelector('.s4l-yes').onclick = () => { el.remove(); res(inp.value); };
      el.querySelector('.s4l-no').onclick  = () => { el.remove(); res(null); };
      inp.onkeydown = e => { if (e.key === 'Enter') { el.remove(); res(inp.value); } if (e.key === 'Escape') { el.remove(); res(null); } };
    }
  );
})();

window.showToast = function (message, type = 'success') {
  const toast = document.getElementById('toast');
  if (!toast) return;

  toast.textContent = message;
  toast.className = 'toast show';

  if (type === 'error') {
    toast.classList.add('error');
  }

  setTimeout(() => {
    toast.classList.remove('show');
  }, 3000);
};

// =====================================================
// LOGOUT
// =====================================================

function logout() {
  localStorage.removeItem('s4l_token');
  localStorage.removeItem('s4l_user');
  localStorage.removeItem('s4l_isVendor');
  localStorage.removeItem('s4l_vendorId');
  localStorage.removeItem('s4l_vendorType');
  localStorage.removeItem('s4l_vendorStatus');

  window.showToast('You have been logged out');

  setTimeout(() => {
    window.location.href = '/';
  }, 1500);
}

// =====================================================
// LOAD HEADER + FOOTER
// =====================================================

const isVendorPage = path.includes('/account/vendor/');

// Renders window.BUSINESS_INFO / window.SOCIAL_LINKS (set in config-global.js)
// into whatever mount points are passed in — skips any field left as an
// empty string entirely (no blank line, no empty link) rather than just
// hiding it with CSS. Exposed on window so the Contact page (which has its
// own business-details block, not produced by the footer-injection path
// below) can call it too, instead of hardcoding the same values a second
// time and risking the two drifting apart.
// Real brand glyphs in each platform's actual brand color, not the site's
// generic single-stroke icon set (icons.js's s4lIcon) — those are
// deliberately plain, single-color line-icons for UI chrome, but a social
// badge needs to actually look like the real platform logo (including its
// color) to be recognizable at a glance. Instagram's is its real brand
// gradient; TikTok's is the standard black treatment used on a light badge.
const SOCIAL_ICONS = {
  Facebook: '<svg viewBox="0 0 24 24" width="18" height="18" fill="#1877F2"><path d="M22 12a10 10 0 10-11.56 9.88v-6.99H7.9V12h2.54V9.8c0-2.5 1.49-3.89 3.77-3.89 1.1 0 2.24.2 2.24.2v2.46h-1.26c-1.24 0-1.63.77-1.63 1.56V12h2.78l-.44 2.89h-2.34v6.99A10 10 0 0022 12z"/></svg>',
  Instagram: '<svg viewBox="0 0 24 24" width="18" height="18"><defs><linearGradient id="s4lIgGrad" x1="0%" y1="100%" x2="100%" y2="0%"><stop offset="0%" stop-color="#FFDD55"/><stop offset="40%" stop-color="#E4405F"/><stop offset="100%" stop-color="#833AB4"/></linearGradient></defs><rect x="2.5" y="2.5" width="19" height="19" rx="5" fill="none" stroke="url(#s4lIgGrad)" stroke-width="1.8"/><circle cx="12" cy="12" r="4.3" fill="none" stroke="url(#s4lIgGrad)" stroke-width="1.8"/><circle cx="17.3" cy="6.7" r="1.1" fill="#E4405F"/></svg>',
  TikTok: '<svg viewBox="0 0 24 24" width="18" height="18" fill="#000"><path d="M16.6 5.82a4.28 4.28 0 01-1.06-2.82h-3.09v12.4a2.59 2.59 0 01-2.59 2.5 2.6 2.6 0 01-2.6-2.6c0-1.72 1.66-3.02 3.37-2.48V9.66c-3.45-.46-6.47 2.22-6.47 5.64 0 3.33 2.76 5.7 5.69 5.7 3.14 0 5.69-2.55 5.69-5.7V9.01a7.35 7.35 0 004.3 1.38V7.3s-1.88.09-3.24-1.48z"/></svg>',
  LinkedIn: '<svg viewBox="0 0 24 24" width="18" height="18" fill="#0A66C2"><path d="M19 3a2 2 0 012 2v14a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h14zM8.34 18.34V9.75H5.67v8.59h2.67zM7 8.63a1.56 1.56 0 100-3.12 1.56 1.56 0 000 3.12zm11.34 9.71v-4.66c0-2.5-1.33-3.66-3.1-3.66a2.68 2.68 0 00-2.43 1.34h-.04V9.75H10.1c.04.75 0 8.59 0 8.59h2.67v-4.8c0-.26.02-.51.1-.7.21-.51.69-1.05 1.5-1.05 1.06 0 1.48.8 1.48 1.98v4.57h2.68z"/></svg>',
};

function renderBusinessInfo(infoEl, socialEl) {
  const info = window.BUSINESS_INFO || {};
  const social = window.SOCIAL_LINKS || {};
  const esc = window.escHtml || ((s) => s);

  if (infoEl) {
    const lines = [];
    if (info.name) lines.push(esc(info.name));
    if (info.address) lines.push(esc(info.address));
    if (info.companyNumber) lines.push(`Company No. ${esc(info.companyNumber)}`);
    if (info.vat) lines.push(`VAT No. ${esc(info.vat)}`);
    if (info.icoRegistration) lines.push(`ICO Reg. <a href="https://ico.org.uk/ESDWebPages/Entry/${esc(info.icoRegistration)}" target="_blank" rel="noopener noreferrer">${esc(info.icoRegistration)}</a>`);
    if (info.email) lines.push(`<a href="mailto:${esc(info.email)}">${esc(info.email)}</a>`);
    infoEl.innerHTML = lines.join('<br />');
  }

  if (socialEl) {
    const entries = [
      ['Facebook', social.facebook],
      ['Instagram', social.instagram],
      ['TikTok', social.tiktok],
      ['LinkedIn', social.linkedin],
    ].filter(([, url]) => !!url);
    socialEl.innerHTML = entries
      .map(([label, url]) =>
        `<a href="${esc(url)}" aria-label="${esc(label)}" target="_blank" rel="noopener noreferrer">${SOCIAL_ICONS[label]}</a>`)
      .join('');
  }
}
window.s4lRenderBusinessInfo = renderBusinessInfo;

async function loadLayout() {
  if (!shouldInjectLayout) return;

  // Vendor panel pages use a sidebar instead of the global site header/footer
  if (!isVendorPage) {
    try {
      if (!document.querySelector('.s4l-header-desktop')) {
        const res = await fetch('/includes/header.html', { cache: 'no-store' });
        const html = await res.text();
        document.body.insertAdjacentHTML('afterbegin', html);
        drawLogoUnderline('s4l-logo-desktop', 's4l-logo-txt-d', 25, '2.2');
      }

      // ⚠️ delay to ensure DOM ready
      setTimeout(() => {
        document.dispatchEvent(new Event('headerLoaded'));
      }, 0);
    } catch (err) {
      console.warn('Header skipped', err);
    }

    try {
      if (!document.querySelector('.s4l-footer')) {
        const res = await fetch('/includes/footer.html', { cache: 'no-store' });
        const html = await res.text();
        document.body.insertAdjacentHTML('beforeend', html);
        drawLogoUnderline('s4l-logo-footer', 's4l-logo-txt-f', 28, '1.5');
        renderBusinessInfo(
          document.getElementById('footer-business-info'),
          document.getElementById('footer-social-links')
        );
      }
    } catch (err) {
      console.warn('Footer skipped', err);
    }
  }

  await loadVendorSidebar();

  // Reveal page now that header/sidebar are in the DOM
  document.getElementById('s4l-fouc')?.remove();
  document.body.classList.remove('s4l-loading');

  document.dispatchEvent(new Event('layoutReady'));
}

// =====================================================
// GLOBAL CLICK CONTROL (ACCOUNT + SEARCH)
// =====================================================

document.addEventListener('click', (e) => {
  const clickedInsideAccount = e.target.closest('.account-menu');

  if (!clickedInsideAccount) {
    document.querySelectorAll('.account-dropdown').forEach((menu) => {
      menu.classList.remove('open');
    });
  }

  const searchBox = document.querySelector('.search-autocomplete');
  const clickedInsideSearch = e.target.closest('.header-search, .mobile-search');

  if (searchBox && !clickedInsideSearch) {
    searchBox.classList.remove('show');
  }

  // Close mobile nav drawer on outside click
  const navDrawer = document.getElementById('mobile-nav-drawer');
  const hamburger = document.getElementById('mobile-hamburger');
  if (navDrawer && hamburger && navDrawer.classList.contains('open')) {
    if (!e.target.closest('.mobile-search-row, .mobile-nav-drawer')) {
      navDrawer.classList.remove('open');
      hamburger.classList.remove('open');
      hamburger.setAttribute('aria-expanded', 'false');
    }
  }
});

// Close any open account dropdown (header or sticky bar) as soon as the page scrolls
document.addEventListener('scroll', () => {
  document.querySelectorAll('.account-dropdown.open').forEach((menu) => {
    menu.classList.remove('open');
  });
}, { passive: true, capture: true });

// =====================================================
// VENDOR SIDEBAR
// =====================================================

async function loadVendorSidebar() {
  const container = document.getElementById('vendor-sidebar');
  if (!container) return;

  // Auth guard — redirect to sign-in if not logged in or not a vendor
  const token = localStorage.getItem('s4l_token');
  const isVendor = localStorage.getItem('s4l_isVendor') === 'true';
  if (!token || !isVendor) {
    localStorage.setItem('postLoginRedirect', window.location.pathname + window.location.search);
    window.location.replace('/account/signin.html');
    return;
  }

  // Inject mobile bar immediately (before async fetch) so it appears instantly
  injectMobileBar();

  // Vendor pages don't load footer.html so #toast would be missing — the
  // confirm dialog itself (window.confirmAction → showConfirm) no longer
  // needs any static markup, it creates its own DOM on demand.
  if (!document.getElementById('toast')) {
    document.body.insertAdjacentHTML('beforeend', '<div id="toast" class="toast"></div>');
  }

  // URL is the most reliable signal — casual pages always have '-casual' in the path
  const isCasualPage = window.location.pathname.includes('-casual');
  const pageTier = isCasualPage ? 'casual' : document.body.dataset.vendorTier;
  let vendorData = null;
  let sidebarFile;

  if (pageTier === 'casual') {
    sidebarFile = '/account/vendor/vendor-sidebar-casual.html';
  } else {
    // Fetch from API for shared pages (orders, products, payouts, settings…)
    try {
      const vRes = await fetch(`${window.API_BASE}/vendor/me`, {
        headers: { Authorization: `Bearer ${token}` },
        credentials: 'include',
      });
      if (vRes.ok) {
        const vJson = await vRes.json();
        vendorData = vJson.vendor || null;
        if (vendorData?.type) localStorage.setItem('s4l_vendorType', vendorData.type);
      }
    } catch {}

    const vendorType = vendorData?.type || localStorage.getItem('s4l_vendorType') || 'casual';
    const sidebarMap = {
      casual:       '/account/vendor/vendor-sidebar-casual.html',
      refurbished:  '/account/vendor/vendor-sidebar-refurbished.html',
      professional: '/account/vendor/vendor-sidebar.html',
      enterprise:   '/account/vendor/vendor-sidebar.html',
    };
    sidebarFile = sidebarMap[vendorType] || '/account/vendor/vendor-sidebar.html';
  }

  try {
    const res = await fetch(sidebarFile, {
      cache: 'no-store',
    });

    const html = await res.text();
    container.innerHTML = html;

    // Mark active nav link
    const path = window.location.pathname;
    container.querySelectorAll('.vendor-nav a').forEach((a) => {
      if (a.getAttribute('href') === path) a.classList.add('active');
    });

    // Populate vendor identity — pass pre-fetched data to avoid second API call
    populateVendorIdentity(container, vendorData);

    // Orders badge
    loadOrderBadge(container);

    // Messages badge
    loadMessageBadge(container);

    // Wire logout link
    const logoutLink = container.querySelector('.vendor-logout');
    if (logoutLink) {
      logoutLink.addEventListener('click', (e) => {
        e.preventDefault();
        logout();
      });
    }
  } catch (err) {
    console.warn('Sidebar skipped', err);
  }

  // Ensure loading state is cleared even if sidebar fails
  document.getElementById('s4l-fouc')?.remove();
  document.body.classList.remove('s4l-loading');
}

async function loadOrderBadge(container) {
  try {
    const token = localStorage.getItem('s4l_token');
    const res = await fetch(`${window.API_BASE}/vendor/orders/pending-count`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      credentials: 'include',
    });
    if (!res.ok) return;
    const { count } = await res.json();
    if (!count) return;

    const ordersLink = container.querySelector('a[href="/account/vendor/orders.html"]');
    if (!ordersLink) return;

    const badge = document.createElement('span');
    badge.className = 'vendor-order-badge';
    badge.textContent = count > 99 ? '99+' : count;
    ordersLink.appendChild(badge);

    // Mobile nav badge
    const mobileNav = document.getElementById('vendor-mobile-nav');
    if (mobileNav) {
      const mobileLink = mobileNav.querySelector('a[href="/account/vendor/orders.html"]');
      if (mobileLink) {
        const mobileBadge = document.createElement('span');
        mobileBadge.className = 'vendor-order-badge';
        mobileBadge.textContent = badge.textContent;
        mobileLink.appendChild(mobileBadge);
      }
    }
  } catch {
    // badge is non-critical
  }
}

async function loadMessageBadge(container) {
  try {
    const token = localStorage.getItem('s4l_token');
    if (!token) return;
    const res = await fetch(`${window.API_BASE}/messages/unread-count?view=vendor`, {
      headers: { Authorization: `Bearer ${token}` },
      credentials: 'include',
    });
    if (!res.ok) return;
    const { unread } = await res.json();
    if (!unread) return;

    const badge = container.querySelector('#sidebar-msg-badge');
    if (badge) {
      badge.textContent = unread > 99 ? '99+' : unread;
      badge.className = 'sidebar-msg-badge';
    }
  } catch {
    // badge is non-critical
  }
}

function injectMobileBar() {
  if (document.querySelector('.vendor-mobile-bar')) return;

  // Top bar: avatar + store name (menu trigger is a separate floating
  // button, not inside this bar — see vendor-mobile-fab below)
  const bar = document.createElement('div');
  bar.className = 'vendor-mobile-bar';
  bar.innerHTML = `
    <div class="vendor-bar-identity">
      <div class="vendor-bar-avatar" id="mobile-bar-avatar"></div>
      <span class="vendor-bar-store" id="mobile-store-name"></span>
    </div>
  `;
  document.body.prepend(bar);

  // Floating menu button, fixed at a middle-left, one-handed-reachable
  // position — the old top-left hamburger required a thumb stretch or a
  // second hand on a tall phone screen.
  const fab = document.createElement('button');
  fab.type = 'button';
  fab.className = 'vendor-mobile-fab';
  fab.setAttribute('aria-label', 'Open menu');
  fab.innerHTML = '&#9776;';
  document.body.appendChild(fab);

  // Dropdown nav — tier-aware
  const currentPath = window.location.pathname;
  const _mTier = window.location.pathname.includes('-casual')
    ? 'casual'
    : (document.body.dataset.vendorTier || localStorage.getItem('s4l_vendorType') || 'casual');
  const _casual = _mTier === 'casual';

  const _refurbished = _mTier === 'refurbished';

  const mobileNavMap = {
    casual: [
      { href: '/',                                       label: `${window.s4lIcon ? window.s4lIcon('home') : ''} Back to Site`, cls: 'vendor-nav-home' },
      { href: '/account/vendor/dashboard-casual.html',   label: 'Dashboard' },
      { href: '/account/vendor/performance.html',        label: 'Performance' },
      { href: '/account/vendor/products.html',           label: 'My Listings' },
      { href: '/account/vendor/add-product-casual.html', label: 'Add Product' },
      { href: '/account/vendor/orders.html',             label: 'Orders' },
      { href: '/account/vendor/payouts.html',            label: 'Payouts' },
      { href: '/account/vendor/messages.html',           label: 'Messages', badge: 'mob-msg-badge' },
      { href: '/account/vendor/support.html',            label: 'Contact Support' },
      { href: '/account/vendor/settings.html',           label: 'Store Settings' },
      { href: '/account/signin.html',                    label: 'Logout', cls: 'vendor-logout' },
    ],
    refurbished: [
      { href: '/',                                       label: `${window.s4lIcon ? window.s4lIcon('home') : ''} Back to Site`, cls: 'vendor-nav-home' },
      { href: '/account/vendor/dashboard.html',          label: 'Dashboard' },
      { href: '/account/vendor/performance.html',        label: 'Performance' },
      { href: '/account/vendor/products.html',           label: 'Products' },
      { href: '/account/vendor/add-product.html',        label: 'Add Product' },
      { href: '/account/vendor/orders.html',             label: 'Orders' },
      { href: '/account/vendor/transactions.html',       label: 'Transactions' },
      { href: '/account/vendor/payouts.html',            label: 'Payouts' },
      { href: '/account/vendor/messages.html',           label: 'Messages', badge: 'mob-msg-badge' },
      { href: '/account/vendor/support.html',            label: 'Contact Support' },
      { href: '/account/vendor/settings.html',           label: 'Store Settings' },
      { href: '/account/vendor/screen-recorder.html',    label: `${window.s4lIcon ? window.s4lIcon('video') : ''} Screen Recorder` },
      { href: '/account/signin.html',                    label: 'Logout', cls: 'vendor-logout' },
    ],
    professional: [
      { href: '/',                                       label: `${window.s4lIcon ? window.s4lIcon('home') : ''} Back to Site`, cls: 'vendor-nav-home' },
      { href: '/account/vendor/dashboard.html',          label: 'Dashboard' },
      { href: '/account/vendor/performance.html',        label: 'Performance' },
      { href: '/account/vendor/products.html',           label: 'Products' },
      { href: '/account/vendor/add-product.html',        label: 'Add Product' },
      { href: '/account/vendor/orders.html',             label: 'Orders' },
      { href: '/account/vendor/transactions.html',       label: 'Transactions' },
      { href: '/account/vendor/payouts.html',            label: 'Payouts' },
      { href: '/account/vendor/messages.html',           label: 'Messages', badge: 'mob-msg-badge' },
      { href: '/account/vendor/support.html',            label: 'Contact Support' },
      { href: '/account/vendor/settings.html',           label: 'Store Settings' },
      { href: '/account/vendor/tools.html',              label: 'Tools' },
      { href: '/account/vendor/screen-recorder.html',    label: `${window.s4lIcon ? window.s4lIcon('video') : ''} Screen Recorder` },
      { href: '/account/signin.html',                    label: 'Logout', cls: 'vendor-logout' },
    ],
  };
  mobileNavMap.enterprise = mobileNavMap.professional;

  const links = mobileNavMap[_mTier] || mobileNavMap.professional;

  const nav = document.createElement('div');
  nav.className = 'vendor-mobile-nav';
  nav.id = 'vendor-mobile-nav';
  nav.innerHTML = links
    .map((l) => {
      const classes = [l.cls, l.href === currentPath ? 'active' : ''].filter(Boolean);
      const cls = classes.length ? ` class="${classes.join(' ')}"` : '';
      const badge = l.badge ? ` <span id="${l.badge}" class="sidebar-msg-badge" style="display:none"></span>` : '';
      return `<a href="${l.href}"${cls}>${l.label}${badge}</a>`;
    })
    .join('');
  bar.after(nav);

  // Populate mobile message badge
  (async function () {
    const tok = localStorage.getItem('s4l_token');
    if (!tok) return;
    try {
      const r = await fetch((window.API_BASE || '') + '/messages/unread-count?view=vendor', {
        headers: { Authorization: 'Bearer ' + tok },
      });
      if (!r.ok) return;
      const { unread } = await r.json();
      const b = nav.querySelector('#mob-msg-badge');
      if (b && unread > 0) {
        b.textContent = unread > 99 ? '99+' : unread;
        b.style.display = 'inline-block';
      }
    } catch {}
  })();

  // Wire mobile logout
  const mobileLogout = nav.querySelector('.vendor-logout');
  if (mobileLogout) {
    mobileLogout.addEventListener('click', (e) => {
      e.preventDefault();
      logout();
    });
  }

  // Toggle dropdown on the floating menu button
  fab.addEventListener('click', (e) => {
    e.stopPropagation();
    nav.classList.toggle('open');
  });

  // Close on outside tap
  document.addEventListener('click', (e) => {
    if (!bar.contains(e.target) && !fab.contains(e.target)) nav.classList.remove('open');
  });
}

async function populateVendorIdentity(container, prefetchedVendor = null) {
  try {
    // User info comes from localStorage (set at login, always available)
    let displayName = '';
    try {
      const userRaw = localStorage.getItem('s4l_user');
      if (userRaw) {
        const u = JSON.parse(userRaw);
        displayName = u.name || u.username || u.email || '';
      }
    } catch {}

    // Use pre-fetched vendor data if available, otherwise fetch
    let vendor = prefetchedVendor;
    if (!vendor) {
      const token = localStorage.getItem('s4l_token');
      const vendorRes = await fetch(`${window.API_BASE}/vendor/me`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        credentials: 'include',
      });
      if (!vendorRes.ok) return;
      const json = await vendorRes.json();
      vendor = json.vendor;
    }

    if (!vendor) return;

    const storeEl = container.querySelector('#sidebar-store-name');
    const slugEl = container.querySelector('#sidebar-store-slug');
    const userEl = container.querySelector('#sidebar-user-name');
    const avatarEl = container.querySelector('#sidebar-avatar');

    if (storeEl && vendor.storeName) storeEl.textContent = vendor.storeName;
    if (slugEl && vendor.storeSlug) slugEl.textContent = `@${vendor.storeSlug}`;
    if (userEl && displayName) userEl.textContent = displayName;

    // Avatar: first letter of store name
    if (avatarEl && vendor.storeName) {
      avatarEl.textContent = vendor.storeName.charAt(0).toUpperCase();
    }

    // Update mobile top bar identity
    const mobileStoreEl = document.getElementById('mobile-store-name');
    if (mobileStoreEl && vendor.storeName) mobileStoreEl.textContent = vendor.storeName;
    const mobileAvatarEl = document.getElementById('mobile-bar-avatar');
    if (mobileAvatarEl && vendor.storeName)
      mobileAvatarEl.textContent = vendor.storeName.charAt(0).toUpperCase();

    // Cache tier and dispatch event so sidebar + pages can react
    if (vendor.type) {
      localStorage.setItem('s4l_vendorType', vendor.type);
      document.dispatchEvent(new CustomEvent('vendorLoaded', { detail: { type: vendor.type, vendor } }));

      const tierBadge = container.querySelector('#sidebar-tier-badge');
      if (tierBadge) {
        const TIER_LABELS = { casual: 'Casual', refurbished: 'Refurbished', professional: 'Professional', enterprise: 'Enterprise' };
        tierBadge.textContent = TIER_LABELS[vendor.type] || 'Casual';
        tierBadge.dataset.tier = vendor.type;
      }
    }
  } catch (err) {
    console.warn('Vendor identity skipped', err);
  }
}


// =====================================================
// BUYER NOTIFICATION BADGE
// =====================================================

let _buyerBadgeDone = false;

// A plain dot, not a number — small badges reading "44" etc. were
// unreadable at this size, and the count already lives on the specific
// dropdown links (.dd-order-badge / .dd-msg-badge). This just says
// "something's new". Exposed on window since the sticky bar's account
// button (a separate element, loaded on its own async timeline) needs
// to apply the same dot once it exists, whichever order the two load in.
window.__s4lHasNotif = false;
function applyNotifDot() {
  if (!window.__s4lHasNotif) return;
  document.querySelectorAll('#accountBtnDesktop, .s4l-account-btn').forEach((btn) => {
    if (!btn.querySelector('.buyer-notif-badge')) {
      const b = document.createElement('span');
      b.className = 'buyer-notif-badge';
      btn.appendChild(b);
    }
  });
}
window.applyNotifDot = applyNotifDot;

async function applyBuyerBadge() {
  if (_buyerBadgeDone) return;
  _buyerBadgeDone = true;

  const token = localStorage.getItem('s4l_token');
  if (!token) return;

  let since = localStorage.getItem('s4l_orders_seen');
  if (!since) {
    localStorage.setItem('s4l_orders_seen', Date.now());
    since = null;
  }

  try {
    const [orderRes, msgRes] = await Promise.allSettled([
      since
        ? fetch(`${window.API_BASE}/account/unseen-orders?since=${since}`, { headers: { Authorization: `Bearer ${token}` } })
        : Promise.resolve(null),
      fetch(`${window.API_BASE}/messages/unread-count?view=buyer`, { headers: { Authorization: `Bearer ${token}` } }),
    ]);

    const orderCount = (orderRes.status === 'fulfilled' && orderRes.value?.ok)
      ? ((await orderRes.value.json()).count || 0) : 0;
    const msgCount = (msgRes.status === 'fulfilled' && msgRes.value?.ok)
      ? ((await msgRes.value.json()).unread || 0) : 0;

    // Populate message/order badges inside their own dropdown links —
    // the avatar badge below is just the combined total; each link gets
    // its own specific count so you know what's new without opening it.
    if (msgCount > 0) {
      const label = msgCount > 99 ? '99+' : String(msgCount);
      document.querySelectorAll('.dd-msg-badge').forEach(b => {
        b.textContent = label;
        b.style.display = 'inline-block';
      });
    }
    if (orderCount > 0) {
      const label = orderCount > 99 ? '99+' : String(orderCount);
      document.querySelectorAll('.dd-order-badge').forEach(b => {
        b.textContent = label;
        b.style.display = 'inline-block';
      });
    }

    window.__s4lHasNotif = (orderCount + msgCount) > 0;
    applyNotifDot();
  } catch {
    /* non-critical */
  }
}

// =====================================================
// VENDOR "DASHBOARD" NAV DOT
// Runs on every page (unlike vendor-button.js, which only loads on the
// homepage / sell page for the hero CTA) — the header's Sell→Dashboard
// link appears everywhere, so its notification dot needs to too.
// =====================================================

let _vendorNavDotDone = false;

async function applyVendorNavDot() {
  if (_vendorNavDotDone) return;
  _vendorNavDotDone = true;

  const token = localStorage.getItem('s4l_token');
  const isVendor = localStorage.getItem('s4l_isVendor') === 'true';
  if (!token || !isVendor) return;

  try {
    const [or, mr] = await Promise.allSettled([
      fetch(`${window.API_BASE}/vendor/orders/pending-count`, { headers: { Authorization: `Bearer ${token}` } }),
      fetch(`${window.API_BASE}/messages/unread-count?view=vendor`, { headers: { Authorization: `Bearer ${token}` } }),
    ]);
    const orderCount   = (or.status === 'fulfilled' && or.value.ok) ? (await or.value.json()).count  || 0 : 0;
    const messageCount = (mr.status === 'fulfilled' && mr.value.ok) ? (await mr.value.json()).unread || 0 : 0;

    if (orderCount + messageCount > 0) {
      document.querySelectorAll('#nav-sell-desktop, #nav-sell-mobile').forEach((el) => {
        if (!el.querySelector('.nav-dashboard-dot')) {
          const dot = document.createElement('span');
          dot.className = 'nav-dashboard-dot';
          el.appendChild(dot);
        }
      });
    }
  } catch {
    /* non-critical */
  }
}

// =====================================================
// HEADER INTERACTIONS
// =====================================================

// Re-reads localStorage's cached user and repaints the header avatar —
// called on initial header load, and again on a live 'userUpdated' event
// (e.g. Account Settings saving a new name) so the avatar reflects the
// change immediately instead of only after a full page reload.
function updateAccountAvatar() {
  const userRaw = localStorage.getItem('s4l_user');
  if (!userRaw) return;

  try {
    const user = JSON.parse(userRaw);
    const displayName = user.name ? user.name.split(' ')[0] : user.username;
    const initial = (displayName || '?').charAt(0).toUpperCase();

    const desktopBtn = document.getElementById('accountBtnDesktop');
    const mobileBtn = document.getElementById('accountBtnMobile');

    [desktopBtn, mobileBtn].forEach((btn) => {
      if (!btn) return;
      btn.classList.add('account-avatar-btn', 'logged-in');
      btn.setAttribute('title', displayName);
      btn.setAttribute('aria-label', `Account: ${displayName}`);
      btn.textContent = initial;
    });
  } catch {}
}

document.addEventListener('userUpdated', updateAccountAvatar);

document.addEventListener('headerLoaded', () => {
  updateAccountAvatar();

  // Logged-in vendors get a "Dashboard" link straight to their store instead of the generic "Sell" pitch
  if (localStorage.getItem('s4l_token') && localStorage.getItem('s4l_isVendor') === 'true') {
    const vendorType = localStorage.getItem('s4l_vendorType') || 'casual';
    const dashboardHref = vendorType === 'casual'
      ? '/account/vendor/dashboard-casual.html'
      : '/account/vendor/dashboard.html';
    document.querySelectorAll('#nav-sell-desktop, #nav-sell-mobile').forEach((el) => {
      el.href = dashboardHref;
      el.textContent = 'Dashboard';
    });
  }

  function setupAccount(btnId, menuId) {
    const btn = document.getElementById(btnId);
    const menu = document.getElementById(menuId); // THIS is the dropdown

    if (!btn || !menu) return;

    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();

      const isOpen = menu.classList.contains('open');

      // close ALL dropdowns
      document.querySelectorAll('.account-dropdown').forEach((m) => {
        m.classList.remove('open');
      });

      // open current if it was closed
      if (!isOpen) {
        menu.classList.add('open');
      }
    });

    const token = localStorage.getItem('s4l_token');

    const login = menu.querySelector('.dd-login');
    const register = menu.querySelector('.dd-register');
    const orders = menu.querySelector('.dd-orders');
    const messages = menu.querySelector('.dd-messages');
    const settings = menu.querySelector('.dd-settings');
    const vendorLink = menu.querySelector('.dd-vendor');
    const logoutBtn = menu.querySelector('.dd-logout');

    if (token) {
      login && (login.style.display = 'none');
      register && (register.style.display = 'none');
      orders && (orders.style.display = 'block');
      messages && (messages.style.display = 'block');
      settings && (settings.style.display = 'block');
      logoutBtn && (logoutBtn.style.display = 'block');
      logoutBtn && logoutBtn.addEventListener('click', logout);
      vendorLink && (vendorLink.style.display = 'none');
    } else {
      orders && (orders.style.display = 'none');
      messages && (messages.style.display = 'none');
      settings && (settings.style.display = 'none');
      vendorLink && (vendorLink.style.display = 'none');
      logoutBtn && (logoutBtn.style.display = 'none');
      login && (login.style.display = 'block');
      register && (register.style.display = 'block');
    }
  }

  setupAccount('accountBtnDesktop', 'accountDropdownDesktop');
  setupAccount('accountBtnMobile', 'accountDropdownMobile');

  // Mobile hamburger nav drawer
  const hamburger = document.getElementById('mobile-hamburger');
  const navDrawer = document.getElementById('mobile-nav-drawer');
  if (hamburger && navDrawer) {
    hamburger.addEventListener('click', (e) => {
      e.stopPropagation();
      const isOpen = navDrawer.classList.contains('open');
      navDrawer.classList.toggle('open');
      hamburger.classList.toggle('open');
      hamburger.setAttribute('aria-expanded', String(!isOpen));
    });

    navDrawer.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', () => {
        navDrawer.classList.remove('open');
        hamburger.classList.remove('open');
        hamburger.setAttribute('aria-expanded', 'false');
      });
    });
  }

  applyBuyerBadge();
  applyVendorNavDot();
  initEmailVerificationBanner();
});

// =====================================================
// SCRIPT LOADER
// =====================================================

(async function loadScripts() {
  // Wait for full DOM parse before checking window.__pageScripts.
  // Dynamic scripts are async (not deferred) so this guard is required.
  await new Promise((resolve) => {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', resolve, { once: true });
    } else {
      resolve();
    }
  });

  let version;

  try {
    const res = await fetch(`${window.API_BASE}/version`);
    const data = await res.json();
    version = data.version;
  } catch {
    version = 'dev';
  }

  function loadScript(path) {
    const clean = path.split('?')[0];
    const s = document.createElement('script');
    s.src = `${clean}?v=${version}&t=${Date.now()}`;
    s.defer = true;
    // Dynamically-inserted scripts ignore defer-based ordering by default
    // (they execute as soon as each finishes downloading, in any order).
    // async=false forces them to run in insertion order instead — required
    // since shipping-label.js/product-card.js must run before the page
    // script that calls window.s4lShippingText/s4lProductCardHTML.
    s.async = false;
    document.body.appendChild(s);
  }

  if (!window.__coreLoaded) {
    window.__coreLoaded = true;
    const _p = location.pathname;
    const _isBackoffice = _p.includes('/account/admin/') || _p.includes('/account/vendor/');
    // Reuses the SAME no-header page list as shouldInjectLayout above,
    // instead of maintaining a second, separately-drifting list — this used
    // to be its own hardcoded list that was missing forgot-password.html,
    // reset-password.html and verify-email.html, so the sticky bar's
    // account dropdown (Sign in/My Orders/My Messages/Account
    // Settings/Logout) rendered raw and unstyled on those pages, which only
    // load auth.css, not the site's main CSS.
    const _noStickyBar = !shouldInjectLayout;
    // Buyer-facing scripts and cookie banner — skip on admin and vendor pages
    if (!_isBackoffice) {
      initCookieBanner();
      loadScript('/assets/js/quick-add.js');
      loadScript('/assets/js/cart.js');
      loadScript('/assets/js/search.js');
      // Sticky bar (shopping nav) doesn't belong on order-confirmation/order-status pages
      if (!_noStickyBar) loadScript('/assets/js/sticky-bar.js');
    }
  }

  // Loaded unconditionally (buyer + admin/vendor) and before any page
  // script, since those wire up window.setButtonLoading/guardedClick at
  // setup time and expect it to already exist.
  loadScript('/assets/js/button-loading.js');

  if (window.__pageScripts && Array.isArray(window.__pageScripts)) {
    window.__pageScripts.forEach(loadScript);
  }
})();

// =====================================================
// EMAIL VERIFICATION BANNER
// =====================================================

function initEmailVerificationBanner() {
  const token = localStorage.getItem('s4l_token');
  if (!token) return;

  let user = null;
  try { user = JSON.parse(localStorage.getItem('s4l_user') || 'null'); } catch {}
  if (!user) return;
  if (user.emailVerified !== false) return;
  if (sessionStorage.getItem('s4l_verify_dismissed') === '1') return;

  const style = document.createElement('style');
  style.textContent = `
    .s4l-verify-bar {
      background: #fef3cd;
      border-bottom: 1px solid #f0c040;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 12px;
      padding: 9px 16px;
      font-family: inherit;
      font-size: 13px;
      color: #5a4000;
      flex-wrap: wrap;
      text-align: center;
    }
    .s4l-verify-send {
      background: #f28c28 !important;
      color: #fff !important;
      border: none !important;
      border-radius: 5px !important;
      padding: 5px 14px !important;
      font-size: 12px !important;
      font-weight: 600 !important;
      cursor: pointer !important;
      width: auto !important;
      margin: 0 !important;
      white-space: nowrap !important;
    }
    .s4l-verify-dismiss {
      background: none !important;
      border: none !important;
      color: #5a4000 !important;
      cursor: pointer !important;
      font-size: 16px !important;
      line-height: 1 !important;
      padding: 0 4px !important;
      width: auto !important;
      margin: 0 !important;
      opacity: 0.6;
    }
    .s4l-verify-dismiss:hover { opacity: 1; }
  `;
  document.head.appendChild(style);

  const bar = document.createElement('div');
  bar.className = 's4l-verify-bar';
  bar.innerHTML = `
    <span>Please verify your email address to keep your account secure.</span>
    <button class="s4l-verify-send" id="verifyResendBtn">Send verification email</button>
    <button class="s4l-verify-dismiss" id="verifyDismissBtn" title="Dismiss">×</button>`;
  document.body.insertBefore(bar, document.body.firstChild);

  // The saved copy of the user only learns about verification when the link
  // is opened in this same browser. Ask the server, and hide the banner if
  // the account was verified elsewhere (another device, an email app, etc).
  fetch(`${window.API_BASE}/auth/me`, { headers: { Authorization: `Bearer ${token}` } })
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => {
      if (!d || !d.user || d.user.emailVerified !== true) return;
      try {
        const cached = JSON.parse(localStorage.getItem('s4l_user') || 'null');
        if (cached) {
          cached.emailVerified = true;
          localStorage.setItem('s4l_user', JSON.stringify(cached));
        }
      } catch {}
      bar.remove();
    })
    .catch(() => {});

  document.getElementById('verifyDismissBtn').addEventListener('click', () => {
    sessionStorage.setItem('s4l_verify_dismissed', '1');
    bar.remove();
  });

  const resendBtn = document.getElementById('verifyResendBtn');
  resendBtn.addEventListener('click', async () => {
    resendBtn.disabled = true;
    resendBtn.textContent = 'Sending…';
    try {
      const r = await fetch(`${window.API_BASE}/auth/resend-verification`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const d = await r.json();
      if (d.ok && d.msg === 'already_verified') {
        // The account was verified server-side (e.g. an email security
        // scanner auto-visited the link) but our cached user object never
        // learned about it — patch it so the banner doesn't reappear.
        try {
          const cached = JSON.parse(localStorage.getItem('s4l_user') || 'null');
          if (cached) {
            cached.emailVerified = true;
            localStorage.setItem('s4l_user', JSON.stringify(cached));
          }
        } catch {}
        bar.remove();
      } else if (d.ok) {
        resendBtn.textContent = 'Email sent!';
        resendBtn.style.setProperty('background', '#1a7f37', 'important');
        setTimeout(() => bar.remove(), 3000);
      } else {
        resendBtn.disabled = false;
        resendBtn.textContent = 'Try again';
      }
    } catch {
      resendBtn.disabled = false;
      resendBtn.textContent = 'Try again';
    }
  });
}

// =====================================================
// COOKIE CONSENT BANNER
// =====================================================

function initCookieBanner() {
  if (localStorage.getItem('s4l_cookies') === 'accepted') return;
  // No cookie consent prompt needed on internal vendor/admin pages
  const _cp = location.pathname;
  if (_cp.includes('/account/vendor/') || _cp.includes('/account/admin/')) return;

  const style = document.createElement('style');
  style.id = 's4l-cookie-styles';
  style.textContent = `
    .s4l-cookie-banner {
      position: fixed;
      bottom: 0; left: 0; right: 0;
      z-index: 9999;
      background: #1f2430;
      border-top: 1px solid rgba(255,255,255,0.08);
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 10px;
      padding: 12px 20px;
      box-shadow: 0 -2px 12px rgba(0,0,0,0.06);
      transform: translateY(100%);
      transition: transform 0.35s ease;
    }
    .s4l-cookie-banner.s4l-cookie-visible {
      transform: translateY(0);
    }
    .s4l-cookie-text {
      margin: 0;
      font-size: 13px;
      flex: 1;
      min-width: 180px;
      line-height: 1.4;
      color: #fff;
      font-family: inherit;
    }
    .s4l-cookie-actions {
      display: flex;
      align-items: center;
      gap: 12px;
      flex-shrink: 0;
    }
    .s4l-cookie-btn {
      background: #f28c28 !important;
      color: #fff !important;
      border: none !important;
      border-radius: 6px !important;
      padding: 7px 18px !important;
      font-size: 13px !important;
      font-weight: 600 !important;
      cursor: pointer !important;
      white-space: nowrap !important;
      width: auto !important;
      margin: 0 !important;
      line-height: 1.4 !important;
      display: inline-block !important;
    }
    .s4l-cookie-link {
      color: rgba(255,255,255,0.8) !important;
      font-size: 12px;
      text-decoration: underline;
      white-space: nowrap;
    }
    @media (max-width: 600px) {
      .s4l-cookie-banner {
        padding: 8px 14px;
        gap: 8px;
      }
      .s4l-cookie-text {
        font-size: 11px;
        min-width: 0;
        line-height: 1.3;
      }
      .s4l-cookie-btn {
        padding: 6px 14px !important;
        font-size: 12px !important;
      }
      .s4l-cookie-link {
        font-size: 11px;
      }
    }
  `;
  document.head.appendChild(style);

  const banner = document.createElement('div');
  banner.className = 's4l-cookie-banner';
  // Keeps this boilerplate text out of Google's search snippet selection —
  // harmless either way since every page now also has a real description.
  banner.setAttribute('data-nosnippet', '');
  banner.innerHTML = `
    <p class="s4l-cookie-text">We use cookies to keep you signed in and process payments securely. No advertising or tracking.</p>
    <div class="s4l-cookie-actions">
      <button id="cookieAccept" class="s4l-cookie-btn">Accept</button>
      <a href="/privacy/" class="s4l-cookie-link">Privacy Policy</a>
    </div>`;
  document.body.appendChild(banner);

  // The banner is fixed to the viewport bottom, and the footer's social
  // icons are the very last thing on the page — with nothing reserving
  // space for the banner, it sat directly on top of them and swallowed
  // every tap (the other footer links, being higher up, were unaffected).
  // Push the page content up by the banner's real height instead.
  function reserveSpaceForBanner() {
    document.body.style.paddingBottom = banner.offsetHeight + 'px';
  }
  window.addEventListener('resize', () => {
    if (banner.classList.contains('s4l-cookie-visible')) reserveSpaceForBanner();
  });

  requestAnimationFrame(() => requestAnimationFrame(() => {
    banner.classList.add('s4l-cookie-visible');
    reserveSpaceForBanner();
  }));

  document.getElementById('cookieAccept').addEventListener('click', () => {
    localStorage.setItem('s4l_cookies', 'accepted');
    banner.classList.remove('s4l-cookie-visible');
    document.body.style.paddingBottom = '';
    setTimeout(() => banner.remove(), 400);
  });
}

// =====================================================
// START
// =====================================================

loadLayout().catch(() => {
  document.getElementById('s4l-fouc')?.remove();
  document.body.classList.remove('s4l-loading');
});

// Safety: if layout not needed (noLayout pages), still reveal body
if (!shouldInjectLayout) {
  document.getElementById('s4l-fouc')?.remove();
  document.body.classList.remove('s4l-loading');
}

// Hard timeout: never leave the body hidden more than 2 seconds (more aggressive for logged-in users)
setTimeout(() => {
  if (document.body.classList.contains('s4l-loading')) {
    console.warn('Page still loading after 2s, forcing reveal...');
    document.getElementById('s4l-fouc')?.remove();
    document.body.classList.remove('s4l-loading');
    document.body.style.visibility = 'visible';
    document.body.style.overflow = 'auto';
    document.documentElement.style.visibility = 'visible';
  }
}, 2000);

// =====================================================
// GLOBAL CART CLEANUP (POST PAYMENT)
// =====================================================

async function autoCleanupAfterPayment() {
  const paymentIntentId = localStorage.getItem('last_payment_intent');
  const done = localStorage.getItem('checkout_completed');

  if (!paymentIntentId || done === 'true') return;

  const token = localStorage.getItem('s4l_token');
  if (!token) return;

  try {
    const res = await fetch(`${window.API_BASE}/orders/by-payment/${paymentIntentId}`, {
      headers: { Authorization: `Bearer ${token}` },
    });

    if (!res.ok) return;

    const order = await res.json();

    if (order && order.paymentStatus === 'paid') {
      console.log('🧹 Global cleanup triggered');

      localStorage.removeItem('cart');
      localStorage.setItem('checkout_completed', 'true');

      document.dispatchEvent(new Event('cartUpdated'));
    }
  } catch (err) {
    console.warn('Cleanup check failed');
  }
}

// Run AFTER layout is ready
autoCleanupAfterPayment();
