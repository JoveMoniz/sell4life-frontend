// ======================================================
// STAFF INVITATION PAGE
// The link is /account/staff-invite.html#token=…  The token stays in the
// URL fragment (browsers never send it to any server) and is posted to
// the API in the request body. It is removed from the address bar once
// read, so it isn't left in history or shared by copy-paste.
// ======================================================

(function () {
  const API = window.API_BASE;
  const intro = document.getElementById('intro');
  const form = document.getElementById('inviteForm');
  const msg = document.getElementById('msg');
  const btn = document.getElementById('submitBtn');

  const token = new URLSearchParams((location.hash || '').replace(/^#/, '')).get('token') || '';
  if (token) history.replaceState(null, '', location.pathname);

  const say = (text, kind) => { msg.textContent = text; msg.className = kind === 'ok' ? 'success' : (kind || ''); };
  const post = async (path, body) => {
    const res = await fetch(`${API}/staff-invite/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, data };
  };

  let invitedEmail = '';

  (async () => {
    if (!token) {
      intro.textContent = 'This invitation link is incomplete. Open the link from your email again, or ask for a new invitation.';
      return;
    }
    try {
      const { ok, data } = await post('lookup', { token });
      if (!ok) { intro.textContent = data.error || 'This invitation link is not valid.'; return; }
      invitedEmail = data.email;
      intro.innerHTML = '';
      const by = data.invitedBy ? `${data.invitedBy} has invited you` : 'You have been invited';
      intro.append(`${by} to join the Sell4Life admin team with `);
      const badge = document.createElement('span');
      badge.className = 'si-badge';
      badge.textContent = data.levelLabel;
      intro.append(badge, ' access. Set up your staff account below.');
      document.getElementById('inviteEmail').textContent = data.email;
      document.getElementById('dateOfBirth').max = new Date().toISOString().slice(0, 10);
      form.hidden = false;
      document.getElementById('name').focus();
    } catch {
      intro.textContent = 'Could not check the invitation. Please try again in a moment.';
    }
  })();

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    say('');
    const v = (id) => document.getElementById(id).value.trim();
    const password = document.getElementById('password').value;
    const body = {
      token,
      name: v('name'),
      password,
      legalName: v('legalName'),
      dateOfBirth: v('dateOfBirth'),
      phone: v('phone'),
    };
    if (!body.name) return say('Enter your display name.', 'error');
    if (password.length < 10) return say('Choose a password of at least 10 characters.', 'error');
    if (password !== document.getElementById('confirmPassword').value) return say('The passwords don\'t match.', 'error');
    if (!body.legalName || body.legalName.split(/\s+/).length < 2) return say('Enter your full legal name (first and last name).', 'error');
    if (!body.dateOfBirth) return say('Enter your date of birth.', 'error');
    if (!body.phone) return say('Enter your phone number.', 'error');
    if (!document.getElementById('agree').checked) return say('Please tick the box to confirm you understand staff can\'t sell.', 'error');

    btn.disabled = true;
    btn.textContent = 'Creating your account…';
    try {
      const { ok, data } = await post('accept', body);
      if (!ok) {
        say(data.error || 'Something went wrong. Please try again.', 'error');
        btn.disabled = false;
        btn.textContent = 'Create my staff account';
        return;
      }
      form.hidden = true;
      intro.textContent = 'Your staff account is ready. Sign in to open the admin area.';
      say('Taking you to sign in…', 'ok');
      localStorage.setItem('postLoginRedirect', '/account/admin/index.html');
      setTimeout(() => {
        location.href = `/account/signin.html?email=${encodeURIComponent(data.email || invitedEmail)}`;
      }, 1500);
    } catch {
      say('Network error. Please try again.', 'error');
      btn.disabled = false;
      btn.textContent = 'Create my staff account';
    }
  });
})();
