document.addEventListener('DOMContentLoaded', () => {
  const form = document.getElementById('contactForm');
  const successBlock = document.getElementById('contactFormSuccess');
  if (!form) return;

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const submitBtn = form.querySelector('.sp-submit');
    submitBtn.disabled = true;
    submitBtn.textContent = 'Sending…';

    const payload = {
      name: document.getElementById('contact-name').value,
      email: document.getElementById('contact-email').value,
      message: document.getElementById('contact-message').value,
    };

    try {
      const res = await fetch(`${window.API_BASE}/contact`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        window.showToast?.(data.error || 'Something went wrong — please try again.', 'error');
        submitBtn.disabled = false;
        submitBtn.textContent = 'Send Message';
        return;
      }

      form.style.display = 'none';
      if (successBlock) successBlock.style.display = 'block';
    } catch {
      window.showToast?.('Network error — please try again.', 'error');
      submitBtn.disabled = false;
      submitBtn.textContent = 'Send Message';
    }
  });
});
