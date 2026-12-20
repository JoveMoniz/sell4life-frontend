// ======================================================
// BUYER ACCOUNT SETTINGS
// ======================================================

const API = window.API_BASE;

function authFetch(url, opts = {}) {
  const token = localStorage.getItem('s4l_token');
  const headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  return fetch(url, { ...opts, headers });
}

function setMsg(id, text, type) {
  const el = document.getElementById(id);
  if (!el) return;
  el.textContent = text;
  el.className = `acct-msg ${type}`;
}

function clearMsg(id) {
  const el = document.getElementById(id);
  if (el) {
    el.textContent = '';
    el.className = 'acct-msg';
  }
}

async function loadProfile() {
  try {
    const res = await authFetch(`${API}/account/me`);
    if (!res.ok) return;
    const data = await res.json();
    const nameEl = document.getElementById('acct-name');
    const currentEmailEl = document.getElementById('acct-current-email');
    // Fall back to the saved shipping address's name when the account
    // itself has none — most guest-checkout accounts have a real name
    // sitting there already from an order, they just never typed one here.
    if (nameEl && (data.name || data.defaultShippingAddress?.name)) {
      nameEl.value = data.name || data.defaultShippingAddress.name;
    }
    if (currentEmailEl && data.email) currentEmailEl.value = data.email;
    renderPending(data.pendingEmail);
  } catch (_) {}
}

// The password boxes stay read-only until tapped, so the browser can't
// silently fill in a saved password for whoever is holding the device.
document.querySelectorAll('input[data-nofill]').forEach((el) => {
  const unlock = () => el.removeAttribute('readonly');
  el.addEventListener('focus', unlock);
  el.addEventListener('pointerdown', unlock);
});

function renderPending(p) {
  const box = document.getElementById('acct-pending');
  if (!box) return;
  if (!p || !p.email) { box.hidden = true; box.textContent = ''; return; }
  box.hidden = false;
  box.textContent = '';
  const txt = document.createElement('span');
  txt.textContent = `Waiting for ${p.email} to confirm. Click the link we sent there to finish. Until then your email doesn't change. `;
  const cancel = document.createElement('button');
  cancel.type = 'button';
  cancel.textContent = 'Cancel this change';
  cancel.addEventListener('click', async () => {
    cancel.disabled = true;
    try {
      const r = await authFetch(`${API}/account/me/pending-email`, { method: 'DELETE' });
      if (r.ok) { renderPending(null); setMsg('msg-email', 'Email change cancelled.', 'success'); }
      else cancel.disabled = false;
    } catch (_) { cancel.disabled = false; }
  });
  box.append(txt, cancel);
}

// Save name
document.getElementById('save-name').addEventListener('click', async () => {
  const btn = document.getElementById('save-name');
  const name = document.getElementById('acct-name').value.trim();
  if (!name) {
    setMsg('msg-name', 'Name cannot be empty.', 'error');
    return;
  }

  btn.disabled = true;
  clearMsg('msg-name');

  try {
    const res = await authFetch(`${API}/account/me`, {
      method: 'PATCH',
      body: JSON.stringify({ name }),
    });
    const data = await res.json();
    if (!res.ok) {
      setMsg('msg-name', data.error || 'Save failed.', 'error');
    } else {
      setMsg('msg-name', 'Name updated.', 'success');
      // The header avatar/display-name reads a cached snapshot from login,
      // not a live fetch — without this, a saved name change never shows
      // up anywhere else on the site until the next full sign-in.
      try {
        const cached = JSON.parse(localStorage.getItem('s4l_user') || '{}');
        cached.name = name;
        localStorage.setItem('s4l_user', JSON.stringify(cached));
        document.dispatchEvent(new Event('userUpdated'));
      } catch (_) {}
    }
  } catch (_) {
    setMsg('msg-name', 'Network error.', 'error');
  } finally {
    btn.disabled = false;
  }
});

// Update email
document.getElementById('save-email').addEventListener('click', async () => {
  const btn = document.getElementById('save-email');
  const email = document.getElementById('acct-email').value.trim();
  const currentPassword = document.getElementById('acct-email-pass').value;
  if (!email) {
    setMsg('msg-email', 'Enter new email.', 'error');
    return;
  }
  if (!currentPassword) {
    setMsg('msg-email', 'Current password required.', 'error');
    return;
  }

  btn.disabled = true;
  clearMsg('msg-email');

  try {
    const res = await authFetch(`${API}/account/me`, {
      method: 'PATCH',
      body: JSON.stringify({ email, currentPassword }),
    });
    const data = await res.json();
    if (!res.ok) {
      setMsg('msg-email', data.error || 'Update failed.', 'error');
    } else {
      setMsg('msg-email', `Check ${email} and click the link to finish.`, 'success');
      renderPending(data.pendingEmail || { email });
      document.getElementById('acct-email').value = '';
      document.getElementById('acct-email-pass').value = '';
    }
  } catch (_) {
    setMsg('msg-email', 'Network error.', 'error');
  } finally {
    btn.disabled = false;
  }
});

// Update password
document.getElementById('save-password').addEventListener('click', async () => {
  const btn = document.getElementById('save-password');
  const currentPassword = document.getElementById('acct-cur-pass').value;
  const newPassword = document.getElementById('acct-new-pass').value;
  if (!currentPassword) {
    setMsg('msg-password', 'Enter current password.', 'error');
    return;
  }
  if (!newPassword) {
    setMsg('msg-password', 'Enter new password.', 'error');
    return;
  }
  if (newPassword.length < 8) {
    setMsg('msg-password', 'Min 8 characters.', 'error');
    return;
  }

  btn.disabled = true;
  clearMsg('msg-password');

  try {
    const res = await authFetch(`${API}/account/me`, {
      method: 'PATCH',
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    const data = await res.json();
    if (!res.ok) {
      setMsg('msg-password', data.error || 'Update failed.', 'error');
    } else {
      // This device gets a fresh sign-in; every other device is signed out.
      if (data.token) localStorage.setItem('s4l_token', data.token);
      setMsg('msg-password', 'Password updated. Other devices have been signed out.', 'success');
      document.getElementById('acct-cur-pass').value = '';
      document.getElementById('acct-new-pass').value = '';
    }
  } catch (_) {
    setMsg('msg-password', 'Network error.', 'error');
  } finally {
    btn.disabled = false;
  }
});

loadProfile();
