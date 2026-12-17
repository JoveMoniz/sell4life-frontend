(function () {
  const API  = window.API_BASE;
  const root = document.getElementById('am-root');
  const tok  = localStorage.getItem('s4l_token');

  const params        = new URLSearchParams(window.location.search);
  let   activeConvoId = params.get('id') || null;
  let   currentQ       = '';

  function fmt(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    return d.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  }

  function initial(name) { return (name || '?').charAt(0).toUpperCase(); }

  async function authFetch(path, opts = {}) {
    return fetch(`${API}${path}`, {
      ...opts,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}`, ...(opts.headers || {}) },
    });
  }

  function renderList(convos) {
    if (!convos.length) return '<p class="msg-empty">No conversations found.</p>';
    return `<ul class="msg-list">${convos.map(c => {
      return `<li class="msg-list-row" data-id="${c._id}">
        <div class="msg-list-item${c._id === activeConvoId ? ' active' : ''}" data-id="${c._id}">
          <div class="msg-list-avatar">${initial(c.buyerName)}</div>
          <div class="msg-list-body">
            <div class="msg-list-product">${escHtml(c.productName || 'Product')}</div>
            <div class="msg-list-meta">${escHtml(c.buyerName || 'Buyer')} &harr; ${escHtml(c.vendorName || 'Seller')} · ${fmt(c.lastMessageAt)}</div>
          </div>
          <div class="msg-list-chevron">&#9662;</div>
        </div>
        <div class="msg-thread-slot" id="aslot-${c._id}"></div>
      </li>`;
    }).join('')}</ul>`;
  }

  const OFFER_STATUS_LABEL = {
    pending: 'Pending', accepted: 'Accepted', rejected: 'Rejected',
    countered: 'Countered', expired: 'Expired', completed: 'Purchased',
  };

  function renderOfferCard(m, mine) {
    const label = OFFER_STATUS_LABEL[m.offerStatus] || m.offerStatus;
    return `<div class="msg-offer-card ${mine ? 'mine' : 'theirs'}">
      <div class="msg-offer-amount">£${Number(m.offerAmount || 0).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
      <div class="msg-offer-status status-${m.offerStatus}">${label}</div>
      <div class="msg-bubble-time">${fmt(m.createdAt)}</div>
    </div>`;
  }

  function renderThread(convo) {
    const bubbles = convo.messages.map(m => {
      if (m.type === 'system' || m.senderRole === 'system') {
        return `<div class="msg-bubble-wrap system">
        <div class="msg-bubble">${escHtml(m.body)}</div>
        <div class="msg-bubble-time">Sell4Life · ${fmt(m.createdAt)}</div>
      </div>`;
      }
      const fromVendor = m.senderRole === 'vendor';
      const who = fromVendor ? escHtml(convo.vendorName || 'Seller') : escHtml(convo.buyerName || 'Buyer');
      if (m.type === 'offer') {
        return `<div class="msg-bubble-wrap ${fromVendor ? 'theirs' : 'mine'}">${renderOfferCard(m, !fromVendor)}</div>`;
      }
      return `<div class="msg-bubble-wrap ${fromVendor ? 'theirs' : 'mine'}">
        <div class="msg-bubble">${escHtml(m.body)}</div>
        <div class="msg-bubble-time">${who} · ${fmt(m.createdAt)}</div>
      </div>`;
    }).join('');

    return `<div class="msg-thread">
      <div class="msg-thread-header">
        <div>
          <div class="msg-thread-title">${escHtml(convo.productName || 'Product')}</div>
          <div class="msg-thread-subtitle">Buyer: ${escHtml(convo.buyerName || 'Buyer')} &nbsp;·&nbsp; Seller: ${escHtml(convo.vendorName || 'Seller')}
            ${convo.productSlug ? `&nbsp;·&nbsp;<a href="/product/${encodeURIComponent(convo.productSlug)}" style="color:#0b6b6a;font-size:12px">View product →</a>` : ''}
          </div>
        </div>
        <button class="msg-thread-back" id="am-back-${convo._id}">Close <svg class="s4l-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-4px;flex-shrink:0;"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
      </div>
      <div class="msg-bubbles" id="am-bubbles-${convo._id}">${bubbles}</div>
    </div>`;
  }

  function collapseSlot(slot) {
    if (!slot) return;
    slot.classList.remove('open');
    setTimeout(() => { if (!slot.classList.contains('open')) slot.innerHTML = ''; }, 460);
  }

  function closeSlot(convoId) {
    collapseSlot(document.getElementById(`aslot-${convoId}`));
    root.querySelectorAll('.msg-list-item').forEach(li => li.classList.remove('active'));
    if (activeConvoId === convoId) {
      activeConvoId = null;
      history.replaceState(null, '', window.location.pathname);
    }
  }

  async function openSlot(convoId) {
    root.querySelectorAll('.msg-thread-slot').forEach(s => { if (s.id !== `aslot-${convoId}`) collapseSlot(s); });

    const res = await authFetch(`/messages/admin/${convoId}`);
    if (!res.ok) return;
    const { conversation } = await res.json();

    activeConvoId = convoId;
    history.replaceState(null, '', `?id=${convoId}`);

    const slot = document.getElementById(`aslot-${convoId}`);
    if (slot) { slot.innerHTML = renderThread(conversation); slot.classList.add('open'); }

    root.querySelectorAll('.msg-list-item').forEach(li => li.classList.toggle('active', li.dataset.id === convoId));

    document.getElementById(`am-back-${convoId}`)?.addEventListener('click', () => closeSlot(convoId));

    const bubbles = document.getElementById(`am-bubbles-${convoId}`);
    if (bubbles) bubbles.scrollTop = bubbles.scrollHeight;

    slot?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  async function render() {
    root.innerHTML = '<p class="msg-empty">Loading…</p>';

    const res = await authFetch(`/messages/admin/all${currentQ ? `?q=${encodeURIComponent(currentQ)}` : ''}`);
    if (res.status === 401 || res.status === 403) {
      localStorage.setItem('postLoginRedirect', window.location.pathname + window.location.search);
      window.location.href = '/account/admin/signin.html';
      return;
    }
    if (!res.ok) { root.innerHTML = '<p class="msg-error">Could not load messages.</p>'; return; }
    const { conversations } = await res.json();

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

  const searchInput = document.getElementById('am-search');
  let searchTimer = null;
  searchInput?.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      currentQ = searchInput.value.trim();
      render();
    }, 300);
  });

  render();
})();
