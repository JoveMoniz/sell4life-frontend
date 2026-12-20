// Email change links: #confirm=TOKEN (sent to the new address)
// and #undo=TOKEN ("This wasn't me", sent to the old address).
(function () {
  const API = window.API_BASE;
  const msg = document.getElementById('msg');
  const card = document.getElementById('ceCard');
  const title = document.getElementById('ce-title');
  const hash = new URLSearchParams(location.hash.slice(1));
  const confirmTok = hash.get('confirm');
  const undoTok = hash.get('undo');
  // Keep the token out of history / screenshots once read.
  try { history.replaceState(null, '', location.pathname); } catch (_) {}
  // A second email link opened in this same tab only changes the #part: start again.
  window.addEventListener('hashchange', () => location.reload());

  const link = (href, text) => {
    const p = document.createElement('p');
    p.style.cssText = 'text-align:center;margin-top:14px';
    const a = document.createElement('a');
    a.href = href; a.textContent = text;
    a.style.cssText = 'color:#9ee7e0;font-weight:600';
    p.appendChild(a);
    return p;
  };
  const fail = (text) => { msg.className = 'error'; msg.textContent = text; card.appendChild(link('/account/signin.html', 'Go to sign in →')); };

  async function post(p, token) {
    const r = await fetch(API + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }) });
    let d = {};
    try { d = await r.json(); } catch (_) {}
    return [r.ok, d];
  }

  if (confirmTok) {
    title.textContent = 'Confirm new email';
    msg.textContent = 'Confirming your new email…';
    post('/account/confirm-email', confirmTok).then(([ok, d]) => {
      if (!ok) return fail(d.error || 'This link has expired or was already used.');
      try {
        const cached = JSON.parse(localStorage.getItem('s4l_user') || 'null');
        if (cached) { cached.email = d.email; cached.emailVerified = true; localStorage.setItem('s4l_user', JSON.stringify(cached)); }
      } catch (_) {}
      msg.className = 'success';
      msg.textContent = 'Done. Your Sell4Life email is now ' + d.email + '. Use it next time you sign in.';
      card.appendChild(link(localStorage.getItem('s4l_token') ? '/account/settings.html' : '/account/signin.html',
        localStorage.getItem('s4l_token') ? 'Back to Account Settings →' : 'Sign in →'));
    }).catch(() => fail('Could not connect. Please try again.'));
  } else if (undoTok) {
    title.textContent = 'Secure your account';
    msg.textContent = 'Securing your account…';
    post('/account/undo-email-change', undoTok).then(([ok, d]) => {
      if (!ok) return fail(d.error || 'This link has expired or was already used.');
      // Every device was signed out, this one included.
      ['s4l_token', 's4l_user', 's4l_isVendor', 's4l_vendorId', 's4l_vendorType', 's4l_vendorStatus'].forEach((k) => localStorage.removeItem(k));
      msg.className = 'success';
      msg.textContent = 'Your account email is ' + d.email + ' and every device has been signed out. Now choose a new password so nobody else can get in.';
      card.appendChild(link(d.resetUrl || '/account/forgot-password.html', 'Choose a new password →'));
    }).catch(() => fail('Could not connect. Please try again.'));
  } else {
    fail('This link is not complete. Open it straight from the email.');
  }
})();
