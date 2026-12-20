// ======================================================
// SELL4LIFE ADMIN GUARD — v20261220a
// Hides page until /auth/me confirms admin role,
// then shows it — or redirects to admin sign-in.
// Also: knows the admin's trust level (window.S4L_ADMIN), hides
// [data-min-level] elements above it, and explains when the server
// refuses something for being above that level (code ADMIN_LEVEL).
// ======================================================

const S4L_LEVELS = ['support', 'operations', 'finance', 'full'];

/* When the server refuses a request for being above this admin's level:
   an action (POST/PATCH/…) gets a dialog saying why; a page load (GET)
   gets one quiet banner at the top instead of a pile of dialogs. */
(() => {
  const origFetch = window.fetch.bind(window);
  let bannerShown = false;
  window.fetch = async (input, init) => {
    const res = await origFetch(input, init);
    if (res.status === 403) {
      res.clone().json().then((data) => {
        if (data?.code !== 'ADMIN_LEVEL') return;
        const method = String(init?.method || (input && input.method) || 'GET').toUpperCase();
        if (method !== 'GET') {
          (window.showAlert || window.alert)(data.error);
        } else if (!bannerShown) {
          bannerShown = true;
          const show = () => {
            const b = document.createElement('div');
            b.className = 's4l-level-banner';
            b.style.cssText = 'background:#fef3c7;color:#92400e;border:1px solid #fde68a;padding:8px 14px;margin:8px 16px;border-radius:8px;font-size:13px';
            b.textContent = 'Part of this page is hidden: ' + data.error;
            document.body.insertBefore(b, document.body.firstChild);
          };
          if (document.body) show(); else document.addEventListener('DOMContentLoaded', show);
        }
      }).catch(() => {});
    }
    return res;
  };
})();

(() => {
  document.documentElement.style.visibility = 'hidden';

  const token = localStorage.getItem('s4l_token');
  const headers = {};
  if (token) headers['Authorization'] = `Bearer ${token}`;

  fetch(`${window.API_BASE}/auth/me`, { credentials: 'include', headers })
    .then((res) => {
      if (!res.ok) throw new Error();
      return res.json();
    })
    .then((data) => {
      if (data.user?.role !== 'admin') throw new Error();
      const level = data.user.adminLevel || 'full';
      window.S4L_ADMIN = { level, isOwner: !!data.user.isOwner, name: data.user.name || data.user.username || '', email: data.user.email || '' };
      document.documentElement.dataset.adminLevel = level;
      const applyLevel = () => {
        const rank = S4L_LEVELS.indexOf(level);
        document.querySelectorAll('[data-min-level]').forEach((el) => {
          if (S4L_LEVELS.indexOf(el.dataset.minLevel) > rank) el.style.display = 'none';
        });
      };
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', applyLevel);
      else applyLevel();
      document.dispatchEvent(new CustomEvent('s4l-admin-ready', { detail: window.S4L_ADMIN }));
      document.documentElement.style.visibility = '';
    })
    .catch(() => {
      localStorage.setItem('postLoginRedirect', window.location.pathname + window.location.search);
      window.location.replace('/account/admin/signin.html');
    });
})();

/* ── Styled dialogs ── */
(function () {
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
