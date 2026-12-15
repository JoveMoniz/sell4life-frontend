(async function () {
  const API = window.API_BASE;
  const tok = localStorage.getItem('s4l_token');

  const mailtoLink = document.getElementById('support-mailto');
  const form = document.getElementById('supportForm');
  const msgEl = document.getElementById('support-msg');
  const submitBtn = document.getElementById('support-submit-btn');

  // Pre-fill the mailto subject with the real store name/username so support
  // can identify the seller even if they email directly instead of using the
  // form below — same vendor/me call the sidebar already makes.
  try {
    const res = await fetch(`${API}/vendor/me`, { headers: { Authorization: `Bearer ${tok}` } });
    if (res.ok) {
      const { vendor } = await res.json();
      if (vendor && mailtoLink) {
        const subject = `Vendor support: ${vendor.storeName || 'My store'} (@${vendor.storeSlug || ''})`;
        mailtoLink.href = `mailto:vendors@sell4life.com?subject=${encodeURIComponent(subject)}`;
      }
    }
  } catch { /* mailto link still works with its plain default href */ }

  function setMsg(text, type) {
    if (!msgEl) return;
    msgEl.textContent = text;
    msgEl.className = `settings-msg ${type}`;
  }

  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const subject = document.getElementById('support-subject').value.trim();
    const orderNumber = document.getElementById('support-order').value.trim();
    const message = document.getElementById('support-message').value.trim();

    if (!subject || !message) {
      setMsg('Please fill in a subject and message.', 'error');
      return;
    }

    submitBtn.disabled = true;
    setMsg('', '');

    try {
      const res = await fetch(`${API}/vendor/support`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` },
        body: JSON.stringify({ subject, orderNumber, message }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMsg(data.error || 'Could not send your message.', 'error');
      } else {
        setMsg('Message sent — we’ll reply as soon as we can.', 'success');
        form.reset();
      }
    } catch {
      setMsg('Network error. Please try again.', 'error');
    } finally {
      submitBtn.disabled = false;
    }
  });
})();
