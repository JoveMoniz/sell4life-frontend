(async function () {
  const API  = window.API_BASE;
  const root = document.getElementById('vendor-msg-root');
  const tok  = localStorage.getItem('s4l_token');

  const params        = new URLSearchParams(window.location.search);
  let   activeConvoId = params.get('id') || null;
  const convoCache    = {};

  // US vendor sees/types dollar offer amounts, same as everywhere else on
  // their own pages — converted to/from the GBP value actually stored.
  let displayCurrency = null;
  try {
    const meRes = await fetch(`${API}/vendor/me`, { headers: { Authorization: `Bearer ${tok}` } });
    if (meRes.ok) displayCurrency = (await meRes.json()).displayCurrency || null;
  } catch { /* falls back to GBP */ }

  function fmt(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    return d.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  }

  function initial(name) { return (name || '?').charAt(0).toUpperCase(); }

  async function apiFetch(path, opts = {}) {
    const res = await fetch(`${API}${path}`, {
      ...opts,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}`, ...(opts.headers || {}) },
    });
    return res;
  }

  // ── Render conversation list (each row owns a collapsible thread slot) ──
  function renderList(convos) {
    if (!convos.length) return '<p class="msg-empty">No messages from buyers yet.</p>';
    return `<ul class="msg-list">${convos.map(c => {
      const unread = (c.unreadVendor || 0) > 0;
      return `<li class="msg-list-row" data-id="${c._id}">
        <div class="msg-list-item${unread ? ' unread' : ''}${c._id === activeConvoId ? ' active' : ''}" data-id="${c._id}">
          <div class="msg-list-avatar">${initial(c.buyerName)}</div>
          <div class="msg-list-body">
            <div class="msg-list-product">${escHtml(c.productName || 'Product')}</div>
            <div class="msg-list-meta">${escHtml(c.buyerName || 'Buyer')} · ${fmt(c.lastMessageAt)}</div>
          </div>
          ${unread ? '<div class="msg-unread-dot"></div>' : ''}
          <div class="msg-list-chevron">&#9662;</div>
        </div>
        <div class="msg-thread-slot" id="vslot-${c._id}"></div>
      </li>`;
    }).join('')}</ul>`;
  }

  // ── Offer card (vendor view: my role is always 'vendor') ─────
  const OFFER_STATUS_LABEL = {
    pending: 'Pending', accepted: 'Accepted <svg class="s4l-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-4px;flex-shrink:0;"><path d="M5 13l4 4L19 7"/></svg>', rejected: 'Rejected',
    countered: 'Countered', expired: 'Expired', completed: 'Purchased <svg class="s4l-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-4px;flex-shrink:0;"><path d="M5 13l4 4L19 7"/></svg>',
  };

  function renderOfferCard(m, mine) {
    const label = OFFER_STATUS_LABEL[m.offerStatus] || m.offerStatus;
    let actions = '';
    if (m.offerStatus === 'pending' && m.senderRole === 'buyer') {
      // Buyer sent this (initial ask or a counter) — vendor may respond
      actions = `
        <div class="msg-offer-actions" data-msg-id="${m._id}">
          <button type="button" class="msg-offer-btn accept" data-action="accept">Accept</button>
          <button type="button" class="msg-offer-btn reject" data-action="reject">Reject</button>
          <button type="button" class="msg-offer-btn counter" data-action="counter-open">Counter</button>
        </div>
        <div class="msg-offer-counter-row" id="counter-row-${m._id}" style="display:none">
          <input type="number" class="msg-offer-counter-input" id="counter-input-${m._id}" min="0.01" step="0.01" placeholder="Your counter (${displayCurrency ? displayCurrency.symbol : '£'})" />
          <button type="button" class="msg-offer-btn counter" data-action="counter-send">Send</button>
        </div>`;
    }
    return `<div class="msg-offer-card ${mine ? 'mine' : 'theirs'}" data-offer-msg-id="${m._id}">
      <div class="msg-offer-amount">${fmtVendorMoney(m.offerAmount, displayCurrency)}</div>
      <div class="msg-offer-status status-${m.offerStatus}">${label}</div>
      ${actions}
      <div class="msg-bubble-time">${fmt(m.createdAt)}</div>
    </div>`;
  }

  // ── Render thread ───────────────────────────────────────────
  function renderThread(convo) {
    const bubbles = convo.messages.map(m => {
      if (m.type === 'system' || m.senderRole === 'system') {
        return `<div class="msg-bubble-wrap system">
        <div class="msg-bubble">${escHtml(m.body)}</div>
        <div class="msg-bubble-time">Sell4Life · ${fmt(m.createdAt)}</div>
      </div>`;
      }
      const mine = m.senderRole === 'vendor';
      if (m.type === 'offer') {
        return `<div class="msg-bubble-wrap ${mine ? 'mine' : 'theirs'}">${renderOfferCard(m, mine)}</div>`;
      }
      return `<div class="msg-bubble-wrap ${mine ? 'mine' : 'theirs'}">
        <div class="msg-bubble">${escHtml(m.body)}</div>
        <div class="msg-bubble-time">${m.senderRole === 'buyer' ? escHtml(convo.buyerName || 'Buyer') : 'You'} · ${fmt(m.createdAt)}</div>
      </div>`;
    }).join('');

    return `<div class="msg-thread">
      <div class="msg-thread-header">
        <div>
          <div class="msg-thread-title">${escHtml(convo.productName || 'Product')}</div>
          <div class="msg-thread-subtitle">From: ${escHtml(convo.buyerName || 'Buyer')} &nbsp;·&nbsp;
            ${convo.productSlug ? `<a href="/product/${encodeURIComponent(convo.productSlug)}" style="color:#0b6b6a;font-size:12px">View product →</a>` : ''}
          </div>
        </div>
        <button class="msg-thread-back" id="vmsg-back-${convo._id}">Close <svg class="s4l-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-4px;flex-shrink:0;"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
      </div>
      <div class="msg-bubbles" id="vmsg-bubbles-${convo._id}">${bubbles}</div>
      <form class="msg-reply-form" id="vmsg-reply-form-${convo._id}">
        <textarea class="msg-reply-input" id="vmsg-reply-input-${convo._id}" placeholder="Reply to buyer…" maxlength="2000" rows="1"></textarea>
        <button type="submit" class="msg-reply-send">Send</button>
      </form>
    </div>`;
  }

  function scrollBubbles(convoId) {
    const el = document.getElementById(`vmsg-bubbles-${convoId}`);
    if (el) el.scrollTop = el.scrollHeight;
  }

  // Content stays put while the row collapses shut, so the thread visibly
  // slides/clips away over the transition instead of vanishing instantly
  // and leaving an empty box to shrink on its own.
  function collapseSlot(slot) {
    if (!slot) return;
    slot.classList.remove('open');
    setTimeout(() => { if (!slot.classList.contains('open')) slot.innerHTML = ''; }, 460);
  }

  function closeSlot(convoId) {
    collapseSlot(document.getElementById(`vslot-${convoId}`));
    root.querySelectorAll('.msg-list-item').forEach(li => li.classList.remove('active'));
    if (activeConvoId === convoId) {
      activeConvoId = null;
      history.replaceState(null, '', window.location.pathname);
    }
  }

  async function openSlot(convoId) {
    // Collapse any other open thread first
    root.querySelectorAll('.msg-thread-slot').forEach(s => { if (s.id !== `vslot-${convoId}`) collapseSlot(s); });

    const res = await apiFetch(`/messages/${convoId}`);
    if (!res.ok) return;
    const { conversation } = await res.json();
    convoCache[convoId] = conversation;
    apiFetch(`/messages/${convoId}/read`, { method: 'PATCH' }).catch(() => {});

    activeConvoId = convoId;
    history.replaceState(null, '', `?id=${convoId}`);

    const slot = document.getElementById(`vslot-${convoId}`);
    if (slot) { slot.innerHTML = renderThread(conversation); slot.classList.add('open'); }

    root.querySelectorAll('.msg-list-item').forEach(li => li.classList.toggle('active', li.dataset.id === convoId));

    wireThread(conversation);
    scrollBubbles(convoId);

    slot?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  async function reloadThread(convoId) {
    const res = await apiFetch(`/messages/${convoId}`);
    if (!res.ok) return;
    const { conversation } = await res.json();
    convoCache[convoId] = conversation;
    const slot = document.getElementById(`vslot-${convoId}`);
    if (slot) slot.innerHTML = renderThread(conversation);
    wireThread(conversation);
    scrollBubbles(convoId);
  }

  // ── Main render ─────────────────────────────────────────────
  async function render() {
    root.innerHTML = '<p class="msg-empty">Loading…</p>';

    const listRes = await apiFetch('/messages?view=vendor');
    if (!listRes.ok) { root.innerHTML = '<p class="msg-error">Could not load messages.</p>'; return; }
    const { conversations } = await listRes.json();

    root.innerHTML = `<div class="msg-page" style="padding:0">${renderList(conversations)}</div>`;

    root.querySelectorAll('.msg-list-item').forEach(el => {
      el.addEventListener('click', () => {
        const id = el.dataset.id;
        if (activeConvoId === id) closeSlot(id);
        else openSlot(id);
      });
    });

    if (activeConvoId && conversations.some(c => c._id === activeConvoId)) {
      openSlot(activeConvoId);
    }
  }

  function wireThread(convo) {
    document.getElementById(`vmsg-back-${convo._id}`)?.addEventListener('click', () => closeSlot(convo._id));

    const bubblesEl = document.getElementById(`vmsg-bubbles-${convo._id}`);
    bubblesEl?.addEventListener('click', async (e) => {
      const btn = e.target.closest('.msg-offer-btn');
      if (!btn) return;
      const action = btn.dataset.action;
      const card = btn.closest('.msg-offer-card');
      const msgId = card?.dataset.offerMsgId;

      if (action === 'counter-open') {
        const row = document.getElementById(`counter-row-${msgId}`);
        if (row) row.style.display = row.style.display === 'none' ? 'flex' : 'none';
        return;
      }

      let payload = { action };
      if (action === 'counter-send') {
        const input = document.getElementById(`counter-input-${msgId}`);
        const typedAmount = Number(input?.value);
        if (!Number.isFinite(typedAmount) || typedAmount <= 0) { window.showToast?.('Enter a valid counter amount', 'error'); return; }
        // Vendor typed this in their own currency — convert to GBP before
        // sending, since every offer amount is stored in GBP platform-wide.
        const amount = vendorAmountToGbp(typedAmount, displayCurrency);
        payload = { action: 'counter', amount };
      }

      window.setButtonLoading?.(btn, true);
      try {
        const res = await apiFetch(`/messages/${convo._id}/offer/${msgId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to respond to offer.');
        reloadThread(convo._id);
      } catch (err) {
        window.showToast?.(err.message, 'error');
        window.setButtonLoading?.(btn, false);
      }
    });

    const form  = document.getElementById(`vmsg-reply-form-${convo._id}`);
    const input = document.getElementById(`vmsg-reply-input-${convo._id}`);
    if (!form || !input) return;

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text) return;
      const btn = form.querySelector('button[type="submit"]');
      window.setButtonLoading?.(btn, true);
      try {
        const res = await apiFetch(`/messages/${convo._id}/reply`, {
          method: 'POST',
          body: JSON.stringify({ body: text }),
        });
        if (!res.ok) throw new Error();
        const { conversation: updated } = await res.json();
        input.value = '';
        const bubbles = document.getElementById(`vmsg-bubbles-${convo._id}`);
        if (bubbles) {
          const last = updated.messages[updated.messages.length - 1];
          const div = document.createElement('div');
          div.className = 'msg-bubble-wrap mine';
          div.innerHTML = `<div class="msg-bubble">${last.body.replace(/</g, '&lt;')}</div><div class="msg-bubble-time">You · ${fmt(last.createdAt)}</div>`;
          bubbles.appendChild(div);
          scrollBubbles(convo._id);
        }
      } catch { /* ignore */ } finally {
        window.setButtonLoading?.(btn, false);
        input.focus();
      }
    });
  }

  render();
})();
