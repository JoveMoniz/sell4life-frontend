// ======================================================
// ADMIN TEAM PAGE — add people at a trust level, change or remove them,
// and see recent admin activity. The server enforces every rule; this
// page only offers the choices the signed-in admin is allowed to make.
// ======================================================

const API = window.API_BASE;
const esc = window.escHtml || ((s) => String(s ?? ''));

function authFetch(url, opts = {}) {
  const token = localStorage.getItem('s4l_token');
  const headers = { ...(opts.headers || {}) };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  return fetch(url, { ...opts, credentials: 'include', headers });
}

const LABELS = { support: 'Support', operations: 'Operations', finance: 'Finance', full: 'Full admin' };
const LEVELS = ['support', 'operations', 'finance', 'full'];
let me = { id: null, level: null, isOwner: false };

const fmtDate = (d) => d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
const fmtWhen = (d) => d ? new Date(d).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';
const fmtDob = (d) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d || ''); return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }) : d; };
const pill = (lvl) => `<span class="tm-pill ${esc(lvl)}">${esc(LABELS[lvl] || lvl)}</span>`;

/* Levels this admin may give: Full admins can give Support/Operations/
   Finance; only the owner can give Full admin. */
const grantable = () => LEVELS.filter((l) => l !== 'full' || me.isOwner);

async function jsonOrError(res) {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || data.message || 'Something went wrong');
  return data;
}

/* ======================================================
   MEMBERS
====================================================== */
async function loadMembers() {
  const tbody = document.getElementById('tm-members');
  try {
    const data = await jsonOrError(await authFetch(`${API}/admin/team`));
    me = data.me || me;
    fillInviteLevels();
    renderMembers(data.members || []);
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="5" class="tm-muted">${esc(err.message)}</td></tr>`;
  }
}

function renderMembers(members) {
  const tbody = document.getElementById('tm-members');
  document.getElementById('tm-count').textContent = `(${members.length})`;
  // Staff can't be sellers. Accounts that are both (from before the rule)
  // are flagged so the owner can decide: remove from team or close the store.
  const conflicts = members.filter((m) => m.store);
  const possible = members.filter((m) => !m.store && (m.matches || []).some((x) => !x.reviewed));
  const missing = members.filter((m) => !m.profile?.complete);
  const banner = document.getElementById('tm-conflicts');
  if (banner) {
    const lines = [];
    if (conflicts.length) lines.push(`${conflicts.length === 1 ? '1 team member also owns' : `${conflicts.length} team members also own`} a seller store. Staff can't be sellers: remove them from the team, or close the store on the Vendors page.`);
    if (possible.length) lines.push(`${possible.length === 1 ? '1 team member looks like' : `${possible.length} team members look like`} the owner of a seller store under another account. Check below.`);
    if (missing.length) lines.push(`${missing.length === 1 ? '1 team member has' : `${missing.length} team members have`} no staff details yet, so they can't be checked against sellers. Use "Details" to add them.`);
    banner.hidden = !lines.length;
    banner.innerHTML = lines.map((l) => `<div>${esc(l)}</div>`).join('');
  }
  tbody.innerHTML = members.map((m) => {
    const who = `<strong>${esc(m.name || m.username || m.email)}</strong>${m.isOwner ? '<span class="tm-pill owner">Owner</span>' : ''}<br><small>${esc(m.email)}</small>` +
      (m.profile?.complete
        ? `<span class="tm-profile">${esc(m.profile.legalName)}${m.profile.dateOfBirth ? ' · born ' + esc(fmtDob(m.profile.dateOfBirth)) : ''}${m.profile.phone ? ' · ' + esc(m.profile.phone) : ''}</span>`
        : '<span class="tm-missing">Staff details missing</span>') +
      (m.matches || []).filter((x) => !x.reviewed).map((x) => `<div class="tm-warn">⚠ Possibly also sells as <a href="/account/admin/vendors.html?q=${encodeURIComponent(x.storeName)}"><strong>${esc(x.storeName || 'unnamed')}</strong></a> (${esc(x.status || 'unknown')}) under another account${x.accountEmail ? ` (${esc(x.accountEmail)})` : ''}: ${esc(x.reasons.join(' and '))}. Check with them; staff can't sell.` +
        (me.isOwner ? ` <button type="button" class="tm-btn tm-review-btn" data-act="review" data-id="${esc(m.id)}" data-store="${esc(x.storeId)}" data-storename="${esc(x.storeName)}" data-name="${esc(m.email)}">Reviewed, OK</button>` : '') + '</div>').join('') +
      (m.matches || []).filter((x) => x.reviewed).map((x) => `<div class="tm-reviewed">✓ Reviewed${x.reviewed.by ? ` by ${esc(x.reviewed.by)}` : ''} on ${esc(fmtDate(x.reviewed.at))}: also sells as <a href="/account/admin/vendors.html?q=${encodeURIComponent(x.storeName)}">${esc(x.storeName || 'unnamed')}</a>${x.accountEmail ? ` (${esc(x.accountEmail)})` : ''}: ${esc(x.reasons.join(' and '))}.` +
        (me.isOwner ? ` <button type="button" class="tm-link-btn" data-act="unreview" data-id="${esc(m.id)}" data-store="${esc(x.storeId)}" data-storename="${esc(x.storeName)}" data-name="${esc(m.email)}">Undo</button>` : '') + '</div>').join('') +
      (m.store ? `<div class="tm-conflict">⚠ Also owns seller store <a href="/account/admin/vendors.html?q=${encodeURIComponent(m.store.name)}"><strong>${esc(m.store.name || 'unnamed')}</strong></a> (${esc(m.store.status || 'unknown')}). Staff can't be sellers: remove from the team or close the store.</div>` : '');
    const level = pill(m.level) + (m.levelSaved ? '' : (m.isOwner ? '' : '<br><small>made before levels existed</small>'));
    const added = m.addedAt ? `${fmtDate(m.addedAt)}${m.addedBy?.email ? `<br><small>by ${esc(m.addedBy.email)}</small>` : ''}` : '<span class="tm-muted">—</span>';
    const last = m.lastActionAt ? fmtWhen(m.lastActionAt) : '<span class="tm-muted">—</span>';

    const self = String(m.id) === String(me.id);
    const canDetails = self || (!m.isOwner && (m.level !== 'full' || me.isOwner));
    const detailsBtn = canDetails
      ? ` <button type="button" class="tm-btn" data-act="details" data-id="${esc(m.id)}" data-name="${esc(m.email)}" data-legal="${esc(m.profile?.legalName || '')}" data-phone="${esc(m.profile?.phone || '')}" data-hasdob="${m.profile?.complete ? '1' : ''}" data-dob="${esc(m.profile?.dateOfBirth || '')}">${m.profile?.complete ? 'Details' : 'Add details'}</button>`
      : '';
    let change;
    if (m.isOwner) change = `<div class="tm-actions"><span class="tm-muted">The owner can't be changed</span>${self ? detailsBtn : ''}<span class="tm-msg" data-msg="${esc(m.id)}"></span></div>`;
    else if (self) change = `<div class="tm-actions"><span class="tm-muted">That's you</span>${detailsBtn}<span class="tm-msg" data-msg="${esc(m.id)}"></span></div>`;
    else if (m.level === 'full' && !me.isOwner) change = '<span class="tm-muted">Only the owner can change a Full admin</span>';
    else {
      const opts = grantable().map((l) => `<option value="${l}" ${l === m.level ? 'selected' : ''}>${LABELS[l]}</option>`).join('');
      change = `<div class="tm-actions">
        <select class="tm-input tm-level-select" data-id="${esc(m.id)}">${opts}</select>
        <button type="button" class="tm-btn" data-act="level" data-id="${esc(m.id)}" data-name="${esc(m.email)}">Save</button>
        <button type="button" class="tm-btn danger" data-act="remove" data-id="${esc(m.id)}" data-name="${esc(m.email)}">Remove</button>${detailsBtn}
        <span class="tm-msg" data-msg="${esc(m.id)}"></span>
      </div>`;
    }
    return `<tr><td>${who}</td><td>${level}</td><td>${added}</td><td>${last}</td><td>${change}</td></tr>`;
  }).join('') || '<tr><td colspan="5" class="tm-muted">No team members</td></tr>';
}

document.getElementById('tm-members').addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-act]');
  if (!btn) return;
  const id = btn.dataset.id;
  const name = btn.dataset.name;
  const msg = document.querySelector(`[data-msg="${CSS.escape(id)}"]`);
  try {
    if (btn.dataset.act === 'review' || btn.dataset.act === 'unreview') {
      const store = btn.dataset.store;
      const review = btn.dataset.act === 'review';
      const q = review
        ? `Mark this as reviewed? You've checked that <strong>${esc(name)}</strong> selling as <strong>${esc(btn.dataset.storename)}</strong> is OK. The warning goes away and this is recorded in the activity log. If the match changes, it shows again.`
        : `Show the warning for <strong>${esc(btn.dataset.storename)}</strong> again?`;
      if (!await window.showConfirm(q)) return;
      btn.disabled = true;
      await jsonOrError(await authFetch(review
        ? `${API}/admin/team/${encodeURIComponent(id)}/match-reviews`
        : `${API}/admin/team/${encodeURIComponent(id)}/match-reviews/${encodeURIComponent(store)}`, review
        ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ storeId: store }) }
        : { method: 'DELETE' }));
      await Promise.all([loadMembers(), loadActivity()]);
      return;
    }
    if (btn.dataset.act === 'details') {
      const details = await askDetails({
        title: `Staff details: ${name}`,
        legalName: btn.dataset.legal, phone: btn.dataset.phone, hasDob: btn.dataset.hasdob === '1', dateOfBirth: btn.dataset.dob || '',
        submit: (d) => authFetch(`${API}/admin/team/${encodeURIComponent(id)}/profile`, {
          method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d),
        }),
      });
      if (!details) return;
      await Promise.all([loadMembers(), loadActivity()]);
      return;
    }
    if (btn.dataset.act === 'level') {
      const level = document.querySelector(`.tm-level-select[data-id="${CSS.escape(id)}"]`)?.value;
      if (!await window.showConfirm(`Change ${esc(name)} to <strong>${esc(LABELS[level])}</strong>?`)) return;
      btn.disabled = true;
      await jsonOrError(await authFetch(`${API}/admin/team/${encodeURIComponent(id)}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ level }),
      }));
    } else {
      if (!await window.showConfirm(`Remove ${esc(name)} from the team? They lose admin access straight away and become a normal user.`)) return;
      btn.disabled = true;
      await jsonOrError(await authFetch(`${API}/admin/team/${encodeURIComponent(id)}`, { method: 'DELETE' }));
    }
    await Promise.all([loadMembers(), loadActivity()]);
    runSearch();
  } catch (err) {
    if (msg) { msg.textContent = err.message; msg.style.color = '#b91c1c'; }
    btn.disabled = false;
  }
});

/* ======================================================
   SEARCH + ADD
====================================================== */
let searchTimer = null;
let searchSeq = 0;
const searchInput = document.getElementById('tm-search');
const EMAIL_RX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
searchInput.addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(runSearch, 300); document.getElementById('tm-inv-msg').textContent = ''; });

async function runSearch() {
  const out = document.getElementById('tm-results');
  const q = searchInput.value.trim();
  if (q.length < 2) { out.innerHTML = ''; return; }
  const seq = ++searchSeq;
  try {
    const data = await jsonOrError(await authFetch(`${API}/admin/team/search?q=${encodeURIComponent(q)}`));
    if (seq !== searchSeq) return;
    const users = data.users || [];
    const isEmail = EMAIL_RX.test(q);
    const exact = users.some((u) => (u.email || '').toLowerCase() === q.toLowerCase());
    // A full email with no account yet: offer an invitation.
    const inviteRow = isEmail && !exact
      ? `<div class="tm-result tm-invite-row">
          <div class="who"><strong>${esc(q)}</strong><br><small>No Sell4Life account with this email yet</small></div>
          <button type="button" class="tm-btn primary" data-invite="${esc(q)}">Send invitation</button>
        </div>`
      : '';
    const rows = users.map((u) => `<div class="tm-result">
      <div class="who"><strong>${esc(u.name || u.username || u.email)}</strong><br><small>${esc(u.email)}${u.username ? ' · @' + esc(u.username) : ''}</small></div>
      ${u.canAdd
        ? `<button type="button" class="tm-btn primary" data-add="${esc(u.id)}" data-name="${esc(u.email)}">Add to team</button>
           <span class="tm-msg" data-addmsg="${esc(u.id)}"></span>`
        : u.reasonCode === 'UNVERIFIED'
          ? `<span class="tm-unverified">⚠ Email not verified. They must click the link in the verification email before they can be added.</span>
             <button type="button" class="tm-btn" data-verify="${esc(u.id)}" data-name="${esc(u.email)}">Send verification email</button>
             <span class="tm-msg" data-addmsg="${esc(u.id)}"></span>`
          : `<span class="tm-why">Can't add: ${esc(u.reason)}</span>`}
    </div>`).join('');
    out.innerHTML = inviteRow + rows || (isEmail ? '' : '<p class="tm-muted">No accounts found. To invite someone new, type their full email address.</p>');
  } catch (err) {
    out.innerHTML = `<p class="tm-muted">${esc(err.message)}</p>`;
  }
}

document.getElementById('tm-results').addEventListener('click', async (e) => {
  const inv = e.target.closest('[data-invite]');
  if (inv) { sendInvitation(inv.dataset.invite, inv); return; }
  const ver = e.target.closest('[data-verify]');
  if (ver) {
    const vmsg = document.querySelector(`[data-addmsg="${CSS.escape(ver.dataset.verify)}"]`);
    if (!await window.showConfirm(`Send the verification email to <strong>${esc(ver.dataset.name)}</strong>? When they click the link, search again and they can be added.`)) return;
    ver.disabled = true;
    try {
      const data = await jsonOrError(await authFetch(`${API}/admin/team/search/${encodeURIComponent(ver.dataset.verify)}/send-verification`, { method: 'POST' }));
      if (data.alreadyVerified) { runSearch(); return; }
      vmsg.textContent = data.emailSent ? 'Sent. Ask them to check their inbox (and spam).' : 'Could not send the email. Try again later.';
      vmsg.style.color = data.emailSent ? '#166534' : '#b91c1c';
      loadActivity();
    } catch (err) {
      vmsg.textContent = err.message; vmsg.style.color = '#b91c1c';
      ver.disabled = false;
    }
    return;
  }
  const btn = e.target.closest('[data-add]');
  if (!btn) return;
  const id = btn.dataset.add;
  const level = document.getElementById('tm-inv-level').value;
  const msg = document.querySelector(`[data-addmsg="${CSS.escape(id)}"]`);
  if (!await window.showConfirm(`Add ${esc(btn.dataset.name)} to the team as <strong>${esc(LABELS[level])}</strong>? They get admin access the next time they load an admin page.`)) return;
  btn.disabled = true;
  try {
    const post = (d, confirmMatch) => authFetch(`${API}/admin/team`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: id, level, ...d, ...(confirmMatch && { confirmMatch: true }) }),
    });
    const added = await askDetails({
      title: `Add ${btn.dataset.name}`,
      submit: async (d, state) => {
        const res = await post(d, state.confirmed);
        if (res.status !== 409) return res;
        const body = await res.clone().json().catch(() => ({}));
        if (body.code !== 'IDENTITY_MATCH') return res;
        state.confirmed = true;
        return { needsConfirm: true, message: body.error, confirmLabel: 'Add anyway' };
      },
    });
    if (!added) { btn.disabled = false; return; }
    await Promise.all([loadMembers(), loadActivity()]);
    runSearch();
  } catch (err) {
    if (msg) { msg.textContent = err.message; msg.style.color = '#b91c1c'; }
    btn.disabled = false;
  }
});

/* ======================================================
   ACTIVITY LOG — readable labels for common actions
====================================================== */
const ID = '([^/]+)';
const ACTIONS = [
  [new RegExp(`^/admin/orders/${ID}/items/${ID}/refund$`), 'Refund on an order item', 1],
  [new RegExp(`^/admin/orders/${ID}/items/${ID}/goodwill-refund$`), 'Goodwill refund', 1],
  [new RegExp(`^/admin/orders/${ID}/items/${ID}/goodwill-refund/cancel$`), 'Stopped a goodwill refund', 1],
  [new RegExp(`^/admin/orders/${ID}/items/${ID}/return-refund/cancel$`), 'Stopped a scheduled refund', 1],
  [new RegExp(`^/admin/orders/${ID}/cancel-refund$`), 'Stopped an order refund', 1],
  [new RegExp(`^/admin/orders/${ID}/items/${ID}/cancel$`), 'Cancelled an item', 1],
  [new RegExp(`^/admin/orders/${ID}/items/${ID}/approve-return$`), 'Approved a return', 1],
  [new RegExp(`^/admin/orders/${ID}/items/${ID}/reject-return$`), 'Rejected a return', 1],
  [new RegExp(`^/admin/orders/${ID}/items/${ID}/mark-returned$`), 'Marked an item returned', 1],
  [new RegExp(`^/admin/orders/${ID}/status$`), 'Changed an order status', 1],
  [new RegExp(`^/admin/orders/${ID}/(resend-[a-z-]+)$`), 'Resent an order email', 1],
  [new RegExp(`^/admin/vendors/${ID}/suspend$`), 'Suspended a seller'],
  [new RegExp(`^/admin/vendors/${ID}/reactivate$`), 'Reactivated a seller'],
  [new RegExp(`^/admin/vendors/${ID}/approve$`), 'Approved a seller'],
  [new RegExp(`^/admin/vendors/${ID}/reject$`), 'Rejected a seller'],
  [new RegExp(`^/admin/vendors/${ID}/refurbished-badge$`), 'Changed a Verified badge'],
  [/^\/admin\/vendors\/payouts\/manual$/, 'Created a payout request'],
  [/^\/admin\/vendors\/payouts\/run-worker$/, 'Ran the payout worker'],
  [new RegExp(`^/admin/vendors/payouts/${ID}$`), 'Updated a payout'],
  [new RegExp(`^/admin/users/${ID}/ban$`), 'Banned a user'],
  [new RegExp(`^/admin/users/${ID}/unban$`), 'Unbanned a user'],
  [/^\/admin\/team$/, 'Added someone to the team'],
  [new RegExp(`^/admin/team/${ID}$`), 'Changed a team member\'s level'],
  [/^\/admin\/config\/fees$/, 'Changed fees'],
  [new RegExp(`^/products/${ID}/suspend$`), 'Suspended a listing'],
  [new RegExp(`^/products/${ID}/reinstate$`), 'Reinstated a listing'],
];

const FIELD_LABELS = { reason: 'reason', amount: 'amount', quantity: 'qty', qty: 'qty', status: 'status', refundType: 'type', type: 'type', note: 'note', reference: 'ref', level: 'level' };

function fieldsText(entry) {
  const f = entry.fields || {};
  const bits = [];
  for (const [k, v] of Object.entries(f)) {
    if (k === 'level' && entry.detail) continue; // already in the sentence
    if (k === 'refurbishedBadge') { bits.push(v ? 'badge on' : 'badge off'); continue; }
    if (k === 'amount' && typeof v === 'number') { bits.push(`amount £${v.toFixed(2)}`); continue; }
    bits.push(`${FIELD_LABELS[k] || k}: ${k === 'level' ? (LABELS[v] || v) : v}`);
  }
  return bits.map(esc).join(' · ');
}

function describe(entry) {
  let label = null;
  let orderId = null;
  for (const [re, l, orderGroup] of ACTIONS) {
    const m = entry.path.match(re);
    if (!m) continue;
    label = l;
    if (orderGroup) orderId = m[orderGroup];
    if (entry.method === 'DELETE' && /^\/admin\/team\//.test(entry.path)) label = 'Removed someone from the team';
    break;
  }
  // The route's own sentence is the most exact; otherwise label + what it acted on.
  let main = entry.detail ? `<strong>${esc(entry.detail)}</strong>`
    : label ? `<strong>${esc(label)}</strong>`
    : `<code>${esc(entry.method)} ${esc(entry.path)}</code>`;
  const parts = [main];
  if (entry.target && !entry.detail) {
    parts.push(orderId
      ? `<a href="/account/admin/order-details.html?id=${encodeURIComponent(orderId)}" target="_blank">${esc(entry.target)}</a>`
      : esc(entry.target));
  } else if (orderId) {
    parts.push(`<a href="/account/admin/order-details.html?id=${encodeURIComponent(orderId)}" target="_blank">order</a>`);
  }
  const ft = fieldsText(entry);
  if (ft) parts.push(`<span class="tm-muted">${ft}</span>`);
  return parts.join(' · ');
}

async function loadActivity() {
  const tbody = document.getElementById('tm-activity');
  try {
    const data = await jsonOrError(await authFetch(`${API}/admin/team/activity?limit=100`));
    const rows = data.entries || [];
    tbody.innerHTML = rows.map((a) => `<tr>
      <td>${fmtWhen(a.createdAt)}</td>
      <td>${esc(a.email || '—')}</td>
      <td>${a.level ? pill(a.level) : ''}</td>
      <td>${describe(a)}</td>
    </tr>`).join('') || '<tr><td colspan="4" class="tm-muted">No admin changes recorded yet</td></tr>';
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="4" class="tm-muted">${esc(err.message)}</td></tr>`;
  }
}

/* ======================================================
   STAFF DETAILS DIALOG
   askDetails({ title, legalName, phone, submit(details) → Response })
   resolves to the saved details, or null if cancelled.
====================================================== */
function askDetails({ title, legalName = '', phone = '', hasDob = false, dateOfBirth = '', submit }) {
  const dlg = document.getElementById('tm-details-dlg');
  const form = document.getElementById('tm-details-form');
  const err = document.getElementById('tm-d-err');
  const save = document.getElementById('tm-d-save');
  const f = { name: document.getElementById('tm-d-name'), dob: document.getElementById('tm-d-dob'), phone: document.getElementById('tm-d-phone') };
  document.getElementById('tm-details-title').textContent = title;
  f.name.value = legalName; f.dob.value = dateOfBirth; f.phone.value = phone; err.textContent = '';
  f.dob.max = new Date().toISOString().slice(0, 10);
  const dobHint = document.getElementById('tm-d-dob-hint');
  if (dobHint) dobHint.textContent = dateOfBirth ? 'Only you (the owner) can see dates of birth.' : hasDob ? 'On file (hidden for privacy). Leave empty to keep it, or enter a new date to change it.' : '';
  save.disabled = false;
  save.textContent = 'Save';
  const state = { confirmed: false };
  // Changing a field after a warning needs a fresh check.
  Object.values(f).forEach((el) => { el.oninput = () => { if (state.confirmed) { state.confirmed = false; save.textContent = 'Save'; err.textContent = ''; } }; });
  return new Promise((resolve) => {
    const done = (v) => { form.onsubmit = null; document.getElementById('tm-d-cancel').onclick = null; dlg.onclose = null; if (dlg.open) dlg.close(); resolve(v); };
    document.getElementById('tm-d-cancel').onclick = () => done(null);
    dlg.onclose = () => done(null);
    form.onsubmit = async (e) => {
      e.preventDefault();
      const d = { legalName: f.name.value.trim(), dateOfBirth: f.dob.value, phone: f.phone.value.trim() };
      if (!d.legalName || (!d.dateOfBirth && !hasDob) || !d.phone) { err.textContent = hasDob ? 'Fill in the legal name and phone.' : 'Fill in all three fields.'; return; }
      save.disabled = true; err.textContent = '';
      try {
        const res = await submit(d, state);
        if (res && res.needsConfirm) { err.textContent = res.message; save.textContent = res.confirmLabel || 'Save anyway'; save.disabled = false; return; }
        await jsonOrError(res);
        done(d);
      } catch (ex) {
        err.textContent = ex.message;
        save.disabled = false;
      }
    };
    dlg.showModal();
    f.name.focus();
  });
}

/* ======================================================
   INVITATIONS
====================================================== */
function fillInviteLevels() {
  const sel = document.getElementById('tm-inv-level');
  if (!sel) return;
  const cur = sel.value || 'support';
  sel.innerHTML = grantable().map((l) => `<option value="${l}" ${l === cur ? 'selected' : ''}>${LABELS[l]}</option>`).join('');
}

async function loadInvites() {
  const wrap = document.getElementById('tm-invites');
  const body = document.getElementById('tm-invites-body');
  try {
    const data = await jsonOrError(await authFetch(`${API}/admin/team/invites`));
    const list = data.invites || [];
    wrap.hidden = !list.length;
    body.innerHTML = list.map((i) => {
      const mayManage = i.level !== 'full' || me.isOwner;
      const link = i.expired
        ? '<span style="color:#b91c1c;font-weight:600">Expired</span>'
        : `Waiting · expires ${fmtWhen(i.expiresAt)}`;
      return `<tr>
        <td><strong>${esc(i.email)}</strong><br><small>sent ${fmtWhen(i.lastSentAt)}${i.sentCount > 1 ? ` (${i.sentCount} times)` : ''}</small></td>
        <td>${pill(i.level)}</td>
        <td><small>${esc(i.invitedBy || '—')}</small></td>
        <td><small>${link}</small></td>
        <td>${mayManage ? `<div class="tm-actions">
          <button type="button" class="tm-btn" data-inv="resend" data-id="${esc(i.id)}" data-email="${esc(i.email)}">Resend</button>
          <button type="button" class="tm-btn danger" data-inv="cancel" data-id="${esc(i.id)}" data-email="${esc(i.email)}">Cancel</button>
          <span class="tm-msg" data-invmsg="${esc(i.id)}"></span></div>` : '<span class="tm-muted">Only the owner</span>'}</td>
      </tr>`;
    }).join('');
  } catch (err) {
    wrap.hidden = false;
    body.innerHTML = `<tr><td colspan="5" class="tm-muted">${esc(err.message)}</td></tr>`;
  }
}

async function sendInvitation(email, btn) {
  const msg = document.getElementById('tm-inv-msg');
  const level = document.getElementById('tm-inv-level').value;
  msg.textContent = ''; msg.style.color = '';
  if (!EMAIL_RX.test(email)) { msg.textContent = 'Enter a valid email address'; msg.style.color = '#b91c1c'; return; }
  if (!await window.showConfirm(`Invite <strong>${esc(email)}</strong> to the team as <strong>${esc(LABELS[level])}</strong>? They'll get an email with a link that works once and expires in 48 hours.`)) return;
  btn.disabled = true;
  try {
    const data = await jsonOrError(await authFetch(`${API}/admin/team/invites`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, level }),
    }));
    searchInput.value = '';
    document.getElementById('tm-results').innerHTML = '';
    msg.textContent = data.emailSent ? `Invitation sent to ${email} as ${LABELS[level]}.` : 'Invitation created, but the email could not be sent. Try Resend below.';
    msg.style.color = data.emailSent ? '#166534' : '#b45309';
    await Promise.all([loadInvites(), loadActivity()]);
  } catch (err) {
    msg.textContent = err.message; msg.style.color = '#b91c1c';
  } finally {
    btn.disabled = false;
  }
}

document.getElementById('tm-invites-body').addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-inv]');
  if (!btn) return;
  const { id, email } = btn.dataset;
  const msg = document.querySelector(`[data-invmsg="${CSS.escape(id)}"]`);
  const resend = btn.dataset.inv === 'resend';
  const q = resend
    ? `Send a new invitation link to <strong>${esc(email)}</strong>? The old link stops working and the new one expires in 48 hours.`
    : `Cancel the invitation to <strong>${esc(email)}</strong>? The link stops working straight away.`;
  if (!await window.showConfirm(q)) return;
  btn.disabled = true;
  try {
    const data = await jsonOrError(await authFetch(`${API}/admin/team/invites/${encodeURIComponent(id)}${resend ? '/resend' : ''}`, { method: resend ? 'POST' : 'DELETE' }));
    if (resend && data.emailSent === false) window.showAlert('The new link was created, but the email could not be sent.');
    await Promise.all([loadInvites(), loadActivity()]);
  } catch (err) {
    if (msg) { msg.textContent = err.message; msg.style.color = '#b91c1c'; }
    btn.disabled = false;
  }
});

/* ======================================================
   INIT
====================================================== */
loadMembers();
loadActivity();
loadInvites();
