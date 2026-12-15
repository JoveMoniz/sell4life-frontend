// ======================================================
// SELL4LIFE — STYLED CONFIRM/ALERT DIALOG
// Drop-in replacement for the native browser confirm()/alert(), styled to
// match the site instead of showing a plain "sell4life.com says" box.
// Builds its own modal DOM lazily on first use — no markup needed on the
// page itself, works on any vendor/admin page this script is loaded on.
// ======================================================
if (window.__s4lDialogLoaded) { /* already loaded */ }
else {
window.__s4lDialogLoaded = true;
(function () {

  let modal = null;

  function ensureModal() {
    if (modal) return;
    modal = document.createElement('div');
    modal.className = 's4l-modal-overlay';
    modal.innerHTML = `
      <div class="s4l-modal-box">
        <div class="s4l-modal-icon"></div>
        <p class="s4l-modal-message"></p>
        <div class="s4l-modal-actions">
          <button type="button" class="s4l-modal-cancel">Cancel</button>
          <button type="button" class="s4l-modal-ok">Continue</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
  }

  const ICONS = {
    // Amber triangle — confirm() default, matches the site's existing
    // low-stock/warning colour language.
    warning: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
    // Teal info circle — alert() default, a plain notice rather than a warning.
    info: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><line x1="12" y1="16" x2="12" y2="11"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>',
  };

  function open(message, { okLabel, cancelLabel, icon, showCancel }) {
    ensureModal();
    modal.querySelector('.s4l-modal-message').textContent = message || '';
    modal.querySelector('.s4l-modal-icon').innerHTML = ICONS[icon] || ICONS.warning;
    modal.querySelector('.s4l-modal-icon').className = `s4l-modal-icon s4l-modal-icon-${icon || 'warning'}`;

    const okBtn = modal.querySelector('.s4l-modal-ok');
    const cancelBtn = modal.querySelector('.s4l-modal-cancel');
    okBtn.textContent = okLabel || 'Continue';
    cancelBtn.style.display = showCancel ? '' : 'none';
    cancelBtn.textContent = cancelLabel || 'Cancel';

    modal.classList.add('open');

    return new Promise((resolve) => {
      function cleanup(result) {
        modal.classList.remove('open');
        okBtn.removeEventListener('click', onOk);
        cancelBtn.removeEventListener('click', onCancel);
        modal.removeEventListener('click', onBackdrop);
        document.removeEventListener('keydown', onKey);
        resolve(result);
      }
      function onOk()        { cleanup(true); }
      function onCancel()    { cleanup(false); }
      function onBackdrop(e) { if (e.target === modal) cleanup(!showCancel); }
      function onKey(e)      { if (e.key === 'Escape') cleanup(false); }

      okBtn.addEventListener('click', onOk);
      cancelBtn.addEventListener('click', onCancel);
      modal.addEventListener('click', onBackdrop);
      document.addEventListener('keydown', onKey);
    });
  }

  // Same true/false contract as window.confirm() — resolves true on
  // Continue, false on Cancel/backdrop/Escape.
  window.s4lConfirm = function (message, opts = {}) {
    return open(message, { okLabel: opts.okLabel, cancelLabel: opts.cancelLabel, icon: opts.icon || 'warning', showCancel: true });
  };

  // Same single-button contract as window.alert() — resolves once
  // dismissed, nothing to check (there's only one way to close it).
  window.s4lAlert = function (message, opts = {}) {
    return open(message, { okLabel: opts.okLabel || 'OK', icon: opts.icon || 'info', showCancel: false });
  };

  // ── Prompt (text input) ──────────────────────────────
  let promptModal = null;

  function ensurePromptModal() {
    if (promptModal) return;
    promptModal = document.createElement('div');
    promptModal.className = 's4l-modal-overlay';
    promptModal.innerHTML = `
      <div class="s4l-modal-box">
        <p class="s4l-modal-message"></p>
        <input type="text" class="s4l-modal-input" />
        <div class="s4l-modal-actions">
          <button type="button" class="s4l-modal-cancel">Cancel</button>
          <button type="button" class="s4l-modal-ok">OK</button>
        </div>
      </div>
    `;
    document.body.appendChild(promptModal);
  }

  // Same string-or-null contract as window.prompt() — resolves the typed
  // value on OK (even if empty), null on Cancel/backdrop/Escape.
  window.s4lPrompt = function (message, defaultValue = '', opts = {}) {
    ensurePromptModal();
    const input = promptModal.querySelector('.s4l-modal-input');
    promptModal.querySelector('.s4l-modal-message').textContent = message || '';
    input.value = defaultValue || '';
    input.placeholder = opts.placeholder || '';

    const okBtn = promptModal.querySelector('.s4l-modal-ok');
    const cancelBtn = promptModal.querySelector('.s4l-modal-cancel');
    okBtn.textContent = opts.okLabel || 'OK';
    cancelBtn.textContent = opts.cancelLabel || 'Cancel';

    promptModal.classList.add('open');
    input.focus();
    input.select();

    return new Promise((resolve) => {
      function cleanup(result) {
        promptModal.classList.remove('open');
        okBtn.removeEventListener('click', onOk);
        cancelBtn.removeEventListener('click', onCancel);
        promptModal.removeEventListener('click', onBackdrop);
        input.removeEventListener('keydown', onInputKey);
        resolve(result);
      }
      function onOk()        { cleanup(input.value); }
      function onCancel()    { cleanup(null); }
      function onBackdrop(e) { if (e.target === promptModal) cleanup(null); }
      function onInputKey(e) {
        if (e.key === 'Enter') cleanup(input.value);
        if (e.key === 'Escape') cleanup(null);
      }

      okBtn.addEventListener('click', onOk);
      cancelBtn.addEventListener('click', onCancel);
      promptModal.addEventListener('click', onBackdrop);
      input.addEventListener('keydown', onInputKey);
    });
  };

})();
}
