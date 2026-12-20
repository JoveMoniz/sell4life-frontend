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
  const banner = document.getElementById('tm-conflicts');
  if (banner) {
    banner.hidden = !conflicts.length;
    banner.textContent = conflicts.length
      ? `${conflicts.length === 1 ? '1 team member also owns' : `${conflicts.length} team members also own`} a seller store. Staff can't be sellers: remove them from the team, or close the store on the Vendors page.`
      : '';
  }
  tbody.innerHTML = members.map((m) => {
    const who = `<strong>${esc(m.name || m.username || m.email)}</strong>${m.isOwner ? '<span class="tm-pill owner">Owner</span>' : ''}<br><small>${esc(m.email)}</small>` +
      (m.store ? `<div class="tm-conflict">⚠ Also owns seller store <a href="/account/admin/vendors.html?q=${encodeURIComponent(m.store.name)}"><strong>${esc(m.store.name || 'unnamed')}</strong></a> (${esc(m.store.status || 'unknown')}). Staff can't be sellers: remove from the team or close the store.</div>` : '');
    const level = pill(m.level) + (m.levelSaved ? '' : (m.isOwner ? '' : '<br><small>made before levels existed</small>'));
    const added = m.addedAt ? `${fmtDate(m.addedAt)}${m.addedBy?.email ? `<br><small>by ${esc(m.addedBy.email)}</small>` : ''}` : '<span class="tm-muted">—</span>';
    const last = m.lastActionAt ? fmtWhen(m.lastActionAt) : '<span class="tm-muted">—</span>';

    let change;
    if (m.isOwner) change = '<span class="tm-muted">The owner can\'t be changed</span>';
    else if (String(m.id) === String(me.id)) change = '<span class="tm-muted">That\'s you</span>';
    else if (m.level === 'full' && !me.isOwner) change = '<span class="tm-muted">Only the owner can change a Full admin</span>';
    else {
      const opts = grantable().map((l) => `<option value="${l}" ${l === m.level ? 'selected' : ''}>${LABELS[l]}</option>`).join('');
      change = `<div class="tm-actions">
        <select class="tm-input tm-level-select" data-id="${esc(m.id)}">${opts}</select>
        <button type="button" class="tm-btn" data-act="level" data-id="${esc(m.id)}" data-name="${esc(m.email)}">Save</button>
        <button type="button" class="tm-btn danger" data-act="remove" data-id="${esc(m.id)}" data-name="${esc(m.email)}">Remove</button>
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
searchInput.addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(runSearch, 300); });

async function runSearch() {
  const out = document.getElementById('tm-results');
  const q = searchInput.value.trim();
  if (q.length < 2) { out.innerHTML = ''; return; }
  const seq = ++searchSeq;
  try {
    const data = await jsonOrError(await authFetch(`${API}/admin/team/search?q=${encodeURIComponent(q)}`));
    if (seq !== searchSeq) return;
    const users = data.users || [];
    if (!users.length) { out.innerHTML = '<p class="tm-muted">No users found</p>'; return; }
    const opts = grantable().map((l) => `<option value="${l}">${LABELS[l]}</option>`).join('');
    out.innerHTML = users.map((u) => `<div class="tm-result">
      <div class="who"><strong>${esc(u.name || u.username || u.email)}</strong><br><small>${esc(u.email)}${u.username ? ' · @' + esc(u.username) : ''}</small></div>
      ${u.canAdd
        ? `<select class="tm-input tm-add-level" data-id="${esc(u.id)}">${opts}</select>
           <button type="button" class="tm-btn primary" data-add="${esc(u.id)}" data-name="${esc(u.email)}">Add to team</button>
           <span class="tm-msg" data-addmsg="${esc(u.id)}"></span>`
        : `<span class="tm-why">${esc(u.reason)}</span>`}
    </div>`).join('');
  } catch (err) {
    out.innerHTML = `<p class="tm-muted">${esc(err.message)}</p>`;
  }
}

document.getElementById('tm-results').addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-add]');
  if (!btn) return;
  const id = btn.dataset.add;
  const level = document.querySelector(`.tm-add-level[data-id="${CSS.escape(id)}"]`)?.value;
  const msg = document.querySelector(`[data-addmsg="${CSS.escape(id)}"]`);
  if (!await window.showConfirm(`Add ${esc(btn.dataset.name)} to the team as <strong>${esc(LABELS[level])}</strong>? They get admin access the next time they load an admin page.`)) return;
  btn.disabled = true;
  try {
    await jsonOrError(await authFetch(`${API}/admin/team`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ userId: id, level }),
    }));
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
   INIT
====================================================== */
loadMembers();
loadActivity();
