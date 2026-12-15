// ======================================================
// VENDOR STORE SETTINGS
// ======================================================

const API = window.API_BASE;

/* ======================================================
   TAX REGIME LABELS
   Only GB and PT are supported vendor countries today (see
   stripeConnectCountries.js) — PT is EU/DAC7, so a simple GB/EU split
   covers both. Revisit this if a non-EU country is ever added.
====================================================== */
let _vendorCountry = 'GB';

function taxRegionFor(country) {
  return country === 'GB' ? 'GB' : 'EU';
}

// The TIN goes by a different local name in each country — shown instead
// of the generic term when we have it. Add an entry here as each new EU
// country is opened up for vendors (falls back to "TIN" otherwise).
const TIN_LOCAL_NAME = {
  PT: 'NIF – Número de Contribuinte',
};

const TAX_LABELS = {
  GB: {
    sectionTitle: 'Tax Information (HMRC)',
    intro: 'Please provide your details for HMRC digital platform reporting. All information is encrypted and stored securely.',
    thresholdText: '30 transactions or £1,700',
    thresholdNote: 'HMRC reporting threshold',
    idOptions: [
      { value: 'ni', label: 'National Insurance Number (NI)' },
      { value: 'utr', label: 'Unique Taxpayer Reference (UTR)' },
      { value: 'other', label: 'Other' },
    ],
    idLabelMap: { ni: 'National Insurance Number', utr: 'UTR Number', other: 'Other Tax ID' },
    showVatField: false,
  },
  EU: {
    sectionTitle: 'Tax Information (EU Digital Platform Reporting)',
    intro: 'Please provide your details for EU digital platform reporting under DAC7. All information is encrypted and stored securely.',
    thresholdText: '30 transactions or €2,000',
    thresholdNote: 'DAC7 reporting threshold',
    idOptions: [
      { value: 'tin', label: 'Tax Identification Number (TIN)' },
      { value: 'other', label: 'Other' },
    ],
    idLabelMap: { tin: 'Tax ID (TIN)', other: 'Other Tax ID' },
    showVatField: true,
  },
};

function authFetch(url, opts = {}) {
  const token = localStorage.getItem('s4l_token');
  const headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  return fetch(url, { ...opts, credentials: 'include', headers });
}

/* ======================================================
   LOAD CURRENT SETTINGS
====================================================== */
async function loadSettings() {
  const wrap = document.getElementById('settings-form-wrap');

  try {
    const res = await authFetch(`${API}/vendor/me`);
    if (res.status === 401) {
      localStorage.setItem('postLoginRedirect', window.location.pathname + window.location.search);
      window.location.href = '/account/signin.html';
      return;
    }
    const data = await res.json();
    const v = data.vendor;
    if (!v) { window.location.href = '/account/vendor/create.html'; return; }

    renderForm(v);
  } catch (err) {
    console.error('Settings load error:', err);
    if (wrap) wrap.innerHTML = '<p style="color:#b91c1c">Failed to load settings.</p>';
  }
}

/* ======================================================
   RENDER FORM
====================================================== */
function renderForm(v) {
  const wrap = document.getElementById('settings-form-wrap');
  if (!wrap) return;

  _vendorCountry = v.country || 'GB';
  const taxLabels = TAX_LABELS[taxRegionFor(_vendorCountry)];

  wrap.innerHTML = `
    <!-- Store Identity -->
    <div class="settings-section">
      <div class="settings-section-title">Store Identity</div>

      <div class="settings-field">
        <label class="settings-label" for="set-name">Store Name</label>
        <input class="settings-input" id="set-name" type="text" value="${esc(v.storeName)}" maxlength="80" />
      </div>

      <div class="settings-field">
        <label class="settings-label" for="set-slug">Store URL</label>
        <div class="settings-slug-wrap">
          <span class="settings-slug-prefix">sell4life.com/store/</span>
          <input class="settings-input" id="set-slug" type="text" value="${esc(v.storeSlug)}" maxlength="60"
            pattern="[-a-z0-9]+" placeholder="your-store" />
        </div>
        <div class="settings-hint">Lowercase letters, numbers and hyphens only. Changing this will break existing links to your store.</div>
      </div>

      <div class="settings-field">
        <label class="settings-label" for="set-desc">Store Description</label>
        <textarea class="settings-textarea" id="set-desc" maxlength="500" placeholder="Tell buyers about your store…">${esc(v.storeDescription || '')}</textarea>
        <div class="settings-hint">Up to 500 characters. Shown on your public store page.</div>
      </div>

      <div class="settings-field">
        <label class="settings-label">Account Tier</label>
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
          <span style="font-size:13px;color:#374151">Current tier: <strong style="text-transform:capitalize">${esc(v.type || 'casual')}</strong></span>
        </div>
        ${v.type !== 'enterprise'
          ? '<div class="settings-hint" style="margin-top:6px">Want to sell as a different tier? <a href="/account/vendor/create.html">Create a new seller account</a> — tiers can\'t be changed on an existing one.</div>'
          : ''}
      </div>
    </div>

    <!-- Branding -->
    <div class="settings-section">
      <div class="settings-section-title">Branding</div>

      <div class="settings-field">
        <label class="settings-label" for="set-logo">Logo URL</label>
        <input class="settings-input" id="set-logo" type="url" value="${esc(v.storeLogo || '')}"
          placeholder="https://…" />
        <img class="settings-image-preview" id="logo-preview" src="${esc(v.storeLogo || '')}" alt="Logo preview" />
        <div class="settings-hint">Direct image URL (JPG, PNG, WebP). Shown as your store avatar.</div>
      </div>

      <div class="settings-field">
        <label class="settings-label" for="set-banner">Banner URL</label>
        <input class="settings-input" id="set-banner" type="url" value="${esc(v.storeBanner || '')}"
          placeholder="https://…" />
        <img class="settings-image-preview" id="banner-preview" src="${esc(v.storeBanner || '')}" alt="Banner preview" />
        <div class="settings-hint">Wide image shown at the top of your store page. Recommended 1200×300px.</div>
      </div>
    </div>

    <!-- Returns -->
    <div class="settings-section">
      <div class="settings-section-title">Returns</div>

      <div class="settings-field">
        <label class="settings-label" style="display:flex;align-items:center;gap:8px;cursor:pointer">
          <input type="checkbox" id="set-free-returns" ${v.freeReturns ? 'checked' : ''} style="width:16px;height:16px;cursor:pointer" />
          Offer free returns to your customers
        </label>
        <div class="settings-hint">If off, buyers may be asked to pay return postage for change-of-mind returns (faulty/incorrect items are always covered). Shown on your product pages and at checkout.</div>
      </div>
    </div>

    <!-- Tax Information (HMRC for GB, DAC7 for EU) -->
    <div id="hmrc-tax-section" style="display:none">
      <div class="settings-section">
        <div class="settings-section-title">${taxLabels.sectionTitle}</div>
        <div id="hmrc-tax-body" style="color:#6b7280;font-size:13px">Loading…</div>
      </div>
    </div>

    <!-- Payouts (Stripe Connect) -->
    <div class="settings-section" id="payout-stripe-section">
      <div class="settings-section-title">Payouts &mdash; Bank Account</div>
      <div id="payout-stripe-body" style="color:#9ca3af;font-size:13px">Loading…</div>
    </div>

    <!-- Connect Supplier (irrelevant to casual sellers, who list their own items rather than sourcing from a supplier catalog) -->
    ${v.type !== 'casual' ? `
    <div class="settings-section" id="supplier-connect-section">
      <div class="settings-section-title">Connect Supplier</div>
      <div id="supplier-section-body" style="color:#9ca3af;font-size:13px">Loading…</div>
    </div>` : ''}

    <!-- Save Store Settings -->
    <div class="settings-save-bar">
      <button class="settings-save-btn" id="settings-save">Save Changes</button>
      <span class="settings-msg" id="settings-msg"></span>
    </div>

    <!-- Enterprise API Key (Enterprise tier only) -->
    ${v.type === 'enterprise' ? `
    <div class="settings-section" id="api-key-section" style="margin-top:8px">
      <div class="settings-section-title">API Access</div>
      <div class="settings-field">
        <label class="settings-label">Your API Key</label>
        <div style="display:flex;gap:8px;align-items:center">
          <input class="settings-input" id="api-key-display" type="text" value="${esc(v.apiKey || '')}" readonly
            placeholder="Click Generate to create your key"
            style="font-family:monospace;font-size:13px;background:#f8fafc;color:#374151" />
          ${v.apiKey
            ? `<button type="button" id="copy-api-key" style="padding:8px 14px;background:#0b6b6a;color:#fff;border:none;border-radius:6px;cursor:pointer;font-size:13px;white-space:nowrap;flex-shrink:0">Copy</button>`
            : `<button type="button" id="generate-api-key" style="padding:8px 14px;background:#0b6b6a;color:#fff;border:none;border-radius:6px;cursor:pointer;font-size:13px;white-space:nowrap;flex-shrink:0">Generate</button>`
          }
        </div>
        <div class="settings-hint">Send this key in the <code>X-API-Key</code> header to authenticate API requests. Keep it secret — treat it like a password.</div>
      </div>
    </div>` : ''}

    <!-- Account Details -->
    <div class="settings-section" style="margin-top:8px">
      <div class="settings-section-title">Account Details</div>

      <div class="settings-field">
        <label class="settings-label" for="vs-name">Full Name</label>
        <input class="settings-input" id="vs-name" type="text" autocomplete="name" />
      </div>
      <div class="settings-save-bar" style="margin-bottom:18px">
        <button class="settings-save-btn" id="vs-save-name">Save Name</button>
        <span class="settings-msg" id="vs-msg-name"></span>
      </div>

      <div class="settings-field">
        <label class="settings-label" for="vs-email">New Email</label>
        <input class="settings-input" id="vs-email" type="email" autocomplete="email" />
      </div>
      <div class="settings-field">
        <label class="settings-label" for="vs-email-pass">Confirm Password</label>
        <input class="settings-input" id="vs-email-pass" type="password" autocomplete="current-password" placeholder="Enter your password to confirm" />
      </div>
      <div class="settings-save-bar" style="margin-bottom:18px">
        <button class="settings-save-btn" id="vs-save-email">Update Email</button>
        <span class="settings-msg" id="vs-msg-email"></span>
      </div>

      <div class="settings-field">
        <label class="settings-label" for="vs-cur-pass">Current Password</label>
        <input class="settings-input" id="vs-cur-pass" type="password" autocomplete="current-password" />
      </div>
      <div class="settings-field">
        <label class="settings-label" for="vs-new-pass">New Password</label>
        <input class="settings-input" id="vs-new-pass" type="password" autocomplete="new-password" />
      </div>
      <div class="settings-save-bar">
        <button class="settings-save-btn" id="vs-save-pass">Update Password</button>
        <span class="settings-msg" id="vs-msg-pass"></span>
      </div>
    </div>
  `;

  // Show image previews if URLs are set
  showPreview('set-logo', 'logo-preview');
  showPreview('set-banner', 'banner-preview');

  // Live preview on input
  document.getElementById('set-logo').addEventListener('input', () => showPreview('set-logo', 'logo-preview'));
  document.getElementById('set-banner').addEventListener('input', () => showPreview('set-banner', 'banner-preview'));

  // Slug: auto-clean on input
  const slugInput = document.getElementById('set-slug');
  slugInput.addEventListener('input', () => {
    const pos = slugInput.selectionStart;
    const cleaned = slugInput.value.toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-');
    if (cleaned !== slugInput.value) {
      slugInput.value = cleaned;
      try { slugInput.setSelectionRange(pos, pos); } catch (_) {}
    }
  });

  // Save store settings
  document.getElementById('settings-save').addEventListener('click', () => saveSettings(v._id));

  // Copy API key
  const copyBtn = document.getElementById('copy-api-key');
  if (copyBtn) {
    copyBtn.addEventListener('click', () => {
      const val = document.getElementById('api-key-display')?.value;
      if (!val) return;
      navigator.clipboard.writeText(val).then(() => {
        copyBtn.textContent = 'Copied!';
        setTimeout(() => { copyBtn.textContent = 'Copy'; }, 2000);
      });
    });
  }

  // Generate API key (for enterprise vendors who don't have one yet)
  const genBtn = document.getElementById('generate-api-key');
  if (genBtn) {
    genBtn.addEventListener('click', async () => {
      genBtn.disabled = true;
      genBtn.textContent = 'Generating…';
      try {
        const res = await authFetch(`${API}/vendor/api-key/generate`, { method: 'POST' });
        const data = await res.json();
        if (!res.ok) { showToast(data.error || 'Failed to generate key', 'error'); return; }
        const display = document.getElementById('api-key-display');
        if (display) display.value = data.apiKey;
        genBtn.textContent = 'Copy';
        genBtn.id = 'copy-api-key';
        genBtn.addEventListener('click', () => {
          navigator.clipboard.writeText(data.apiKey).then(() => {
            genBtn.textContent = 'Copied!';
            setTimeout(() => { genBtn.textContent = 'Copy'; }, 2000);
          });
        });
      } catch {
        showToast('Server error — please try again.', 'error');
      } finally {
        genBtn.disabled = false;
      }
    });
  }

  // Account section
  attachAccountHandlers();
  loadAccountProfile();

  // Load HMRC tax section asynchronously (fetches status from API)
  loadTaxInfoSection();

  // Load supplier connection section (not applicable to casual sellers)
  if (v.type !== 'casual') loadSupplierSection();

  // Load payout (Stripe Connect) section
  loadPayoutStripeSection();

  // Sections above are injected asynchronously, so the browser's own
  // hash-jump on initial page load happens before the target element
  // exists — scroll to it manually now that the form is in the DOM.
  if (window.location.hash) {
    const target = document.querySelector(window.location.hash);
    if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

/* ======================================================
   SAVE
====================================================== */
async function saveSettings() {
  const btn = document.getElementById('settings-save');
  const msg = document.getElementById('settings-msg');

  const body = {
    storeName:        document.getElementById('set-name')?.value?.trim(),
    storeSlug:        document.getElementById('set-slug')?.value?.trim(),
    storeDescription: document.getElementById('set-desc')?.value?.trim(),
    storeLogo:        document.getElementById('set-logo')?.value?.trim(),
    storeBanner:      document.getElementById('set-banner')?.value?.trim(),
    freeReturns:      !!document.getElementById('set-free-returns')?.checked,
  };

  if (!body.storeName) {
    showMsg('Store name cannot be empty.', 'error'); return;
  }
  if (!body.storeSlug) {
    showMsg('Store URL cannot be empty.', 'error'); return;
  }

  btn.disabled = true;
  btn.textContent = 'Saving…';
  clearMsg();

  try {
    const res = await authFetch(`${API}/vendor/settings`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
    const data = await res.json();

    if (!res.ok) {
      showMsg(data.error || 'Save failed.', 'error');
    } else {
      showMsg('Changes saved.', 'success');
      // Update sidebar store name if layout.js exposes it
      const nameEl = document.getElementById('sidebar-store-name');
      const slugEl = document.getElementById('sidebar-store-slug');
      if (nameEl) nameEl.textContent = data.vendor.storeName;
      if (slugEl) slugEl.textContent = '@' + data.vendor.storeSlug;
    }
  } catch (err) {
    showMsg('Network error.', 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Save Changes';
  }
}

/* ======================================================
   HELPERS
====================================================== */
function showPreview(inputId, previewId) {
  const url  = document.getElementById(inputId)?.value?.trim();
  const img  = document.getElementById(previewId);
  if (!img) return;
  if (url) {
    img.src = url;
    img.style.display = 'block';
    img.onerror = () => { img.style.display = 'none'; };
  } else {
    img.style.display = 'none';
  }
}

function showMsg(text, type) {
  const el = document.getElementById('settings-msg');
  if (!el) return;
  el.textContent = text;
  el.className = `settings-msg ${type}`;
}

function clearMsg() {
  const el = document.getElementById('settings-msg');
  if (el) { el.textContent = ''; el.className = 'settings-msg'; }
}

function esc(str) {
  return String(str || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/* ======================================================
   ACCOUNT DETAILS (name / email / password)
====================================================== */
async function loadAccountProfile() {
  try {
    const res = await authFetch(`${API}/account/me`);
    if (!res.ok) return;
    const data = await res.json();
    const nameEl = document.getElementById('vs-name');
    const emailEl = document.getElementById('vs-email');
    if (nameEl && data.name) nameEl.value = data.name;
    if (emailEl && data.email) emailEl.placeholder = data.email;
  } catch (_) {}
}

function setAcctMsg(id, text, type) {
  const el = document.getElementById(id);
  if (!el) return;
  el.textContent = text;
  el.className = `settings-msg ${type}`;
}

function attachAccountHandlers() {
  document.getElementById('vs-save-name').addEventListener('click', async () => {
    const btn = document.getElementById('vs-save-name');
    const name = document.getElementById('vs-name')?.value.trim();
    if (!name) { setAcctMsg('vs-msg-name', 'Name cannot be empty.', 'error'); return; }
    btn.disabled = true;
    setAcctMsg('vs-msg-name', '', '');
    try {
      const res = await authFetch(`${API}/account/me`, { method: 'PATCH', body: JSON.stringify({ name }) });
      const data = await res.json();
      setAcctMsg('vs-msg-name', res.ok ? 'Name updated.' : (data.error || 'Save failed.'), res.ok ? 'success' : 'error');
    } catch (_) { setAcctMsg('vs-msg-name', 'Network error.', 'error'); }
    finally { btn.disabled = false; }
  });

  document.getElementById('vs-save-email').addEventListener('click', async () => {
    const btn = document.getElementById('vs-save-email');
    const email = document.getElementById('vs-email')?.value.trim();
    const currentPassword = document.getElementById('vs-email-pass')?.value;
    if (!email) { setAcctMsg('vs-msg-email', 'Enter new email.', 'error'); return; }
    if (!currentPassword) { setAcctMsg('vs-msg-email', 'Current password required.', 'error'); return; }
    btn.disabled = true;
    setAcctMsg('vs-msg-email', '', '');
    try {
      const res = await authFetch(`${API}/account/me`, { method: 'PATCH', body: JSON.stringify({ email, currentPassword }) });
      const data = await res.json();
      setAcctMsg('vs-msg-email', res.ok ? 'Email updated.' : (data.error || 'Update failed.'), res.ok ? 'success' : 'error');
      if (res.ok) { document.getElementById('vs-email').value = ''; document.getElementById('vs-email-pass').value = ''; }
    } catch (_) { setAcctMsg('vs-msg-email', 'Network error.', 'error'); }
    finally { btn.disabled = false; }
  });

  document.getElementById('vs-save-pass').addEventListener('click', async () => {
    const btn = document.getElementById('vs-save-pass');
    const currentPassword = document.getElementById('vs-cur-pass')?.value;
    const newPassword = document.getElementById('vs-new-pass')?.value;
    if (!currentPassword) { setAcctMsg('vs-msg-pass', 'Enter current password.', 'error'); return; }
    if (!newPassword || newPassword.length < 8) { setAcctMsg('vs-msg-pass', 'New password: min 8 characters.', 'error'); return; }
    btn.disabled = true;
    setAcctMsg('vs-msg-pass', '', '');
    try {
      const res = await authFetch(`${API}/account/me`, { method: 'PATCH', body: JSON.stringify({ currentPassword, newPassword }) });
      const data = await res.json();
      setAcctMsg('vs-msg-pass', res.ok ? 'Password updated.' : (data.error || 'Update failed.'), res.ok ? 'success' : 'error');
      if (res.ok) { document.getElementById('vs-cur-pass').value = ''; document.getElementById('vs-new-pass').value = ''; }
    } catch (_) { setAcctMsg('vs-msg-pass', 'Network error.', 'error'); }
    finally { btn.disabled = false; }
  });
}

/* ======================================================
   TAX INFORMATION (HMRC)
====================================================== */
async function loadTaxInfoSection() {
  const section = document.getElementById('hmrc-tax-section');
  const body    = document.getElementById('hmrc-tax-body');
  if (!section || !body) return;

  section.style.display = '';

  try {
    const res = await authFetch(`${API}/vendor/tax-info`);
    if (!res.ok) { body.textContent = 'Could not load tax information.'; return; }
    const d = await res.json();
    const status = d.reportingStatus || 'none';
    const region = taxRegionFor(d.country || _vendorCountry);
    const taxLabels = TAX_LABELS[region];

    let statusBanner = '';
    if (status === 'required') {
      statusBanner = `<div style="background:#fef2f2;border-left:4px solid #ef4444;border-radius:5px;padding:10px 14px;margin-bottom:12px;font-size:13px;color:#991b1b">
        <strong>Action required</strong> — your store has crossed the ${taxLabels.thresholdNote}. You must submit your tax details below.
      </div>`;
    } else if (status === 'approaching') {
      statusBanner = `<div style="background:#fffbeb;border-left:4px solid #f59e0b;border-radius:5px;padding:10px 14px;margin-bottom:12px;font-size:13px;color:#92400e">
        <strong>Approaching threshold</strong> — please submit your tax details soon to avoid delays.
      </div>`;
    } else {
      statusBanner = `<div style="font-size:13px;color:#6b7280;margin-bottom:12px">
        You can provide your tax information in advance. If your store later approaches the ${taxLabels.thresholdNote}, this will save time.
      </div>`;
    }
    if (region === 'EU') {
      statusBanner += `<div style="font-size:12px;color:#9ca3af;margin-bottom:12px">
        Note: exact EU reporting thresholds and requirements are still being confirmed — this form collects the information in advance either way.
      </div>`;
    }

    const transactionCount = d.hmrcReporting?.transactionCount || 0;
    const grossTotal = Number(d.hmrcReporting?.grossPayoutTotal || 0).toFixed(2);
    const year = d.hmrcReporting?.year || new Date().getFullYear();

    const progressInfo = status !== 'none'
      ? `<div style="background:#f9fafb;border:1px solid #e5e7eb;border-radius:6px;padding:10px 14px;margin-bottom:12px;font-size:12px;color:#374151">
          ${year} progress: <strong>${transactionCount}</strong> transactions · <strong>£${grossTotal}</strong> gross payout
          <span style="color:#9ca3af">(thresholds: ${taxLabels.thresholdText})</span>
         </div>`
      : '';

    if (d.taxInfoCompleted && d.taxInfo) {
      const confirmedDate = d.taxInfo.confirmedAt
        ? new Date(d.taxInfo.confirmedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
        : 'unknown date';
      const localTinName = TIN_LOCAL_NAME[d.country || _vendorCountry];
      const taxIdTypeLabel = (region === 'EU' && d.taxInfo.taxIdType === 'tin' && localTinName)
        ? `${localTinName} (TIN)`
        : (taxLabels.idLabelMap[d.taxInfo.taxIdType] || d.taxInfo.taxIdType || '—');
      const vatLine = d.taxInfo.maskedVatId
        ? `<div style="font-size:12px;color:#374151;margin-top:2px">VAT Number: ${esc(d.taxInfo.maskedVatId)}</div>`
        : '';

      body.innerHTML = `
        ${statusBanner}${progressInfo}
        <div style="background:#f0fdf4;border:1px solid #86efac;border-radius:6px;padding:12px 16px;margin-bottom:14px">
          <div style="font-weight:700;color:#166534;margin-bottom:4px">Tax details submitted</div>
          <div style="font-size:12px;color:#374151">Submitted on ${confirmedDate}</div>
          <div style="font-size:12px;color:#374151;margin-top:4px">${taxIdTypeLabel}: ${esc(d.taxInfo.maskedTaxId || '—')}</div>
          ${vatLine}
        </div>
        <button type="button" id="hmrc-resubmit-btn" style="font-size:12px;padding:4px 12px;background:#f9fafb;border:1px solid #d1d5db;border-radius:5px;cursor:pointer;color:#374151">Update tax details</button>
        <div id="hmrc-form-wrap" style="display:none;margin-top:14px"></div>`;

      document.getElementById('hmrc-resubmit-btn').addEventListener('click', () => {
        document.getElementById('hmrc-form-wrap').style.display = '';
        document.getElementById('hmrc-resubmit-btn').style.display = 'none';
        renderTaxForm('hmrc-form-wrap');
      });
    } else {
      body.innerHTML = `${statusBanner}${progressInfo}<div id="hmrc-form-wrap"></div>`;
      renderTaxForm('hmrc-form-wrap');
    }
  } catch (err) {
    console.error('Tax info section error:', err);
    body.textContent = 'Could not load tax information.';
  }
}

function renderTaxForm(containerId) {
  const wrap = document.getElementById(containerId);
  if (!wrap) return;

  const region = taxRegionFor(_vendorCountry);
  const taxLabels = TAX_LABELS[region];
  const countryName = (Array.isArray(window.S4L_COUNTRIES)
    ? window.S4L_COUNTRIES.find((c) => c.code === _vendorCountry)?.name
    : null) || (_vendorCountry === 'GB' ? 'United Kingdom' : _vendorCountry);

  const localTinName = TIN_LOCAL_NAME[_vendorCountry];
  const idOptions = (region === 'EU' && localTinName)
    ? taxLabels.idOptions.map((o) => o.value === 'tin' ? { ...o, label: `${localTinName} (TIN)` } : o)
    : taxLabels.idOptions;

  const vatField = taxLabels.showVatField ? `
    <div class="settings-field">
      <label class="settings-label" for="hmrc-vat-id">VAT Number <span style="color:#9ca3af;font-size:11px">(if registered)</span></label>
      <input class="settings-input" id="hmrc-vat-id" type="text" placeholder="e.g. PT123456789" maxlength="40" />
    </div>` : '';

  wrap.innerHTML = `
    <div style="font-size:13px;color:#374151;margin-bottom:14px">
      ${taxLabels.intro}
    </div>
    <div class="settings-field">
      <label class="settings-label" for="hmrc-legal-name">Legal Full Name <span style="color:#b91c1c">*</span></label>
      <input class="settings-input" id="hmrc-legal-name" type="text" placeholder="As shown on your tax documents" maxlength="200" />
    </div>
    <div class="settings-field">
      <label class="settings-label" for="hmrc-dob">Date of Birth <span style="color:#9ca3af;font-size:11px">(optional)</span></label>
      <input class="settings-input" id="hmrc-dob" type="date" />
    </div>
    <div class="settings-field">
      <label class="settings-label" for="hmrc-addr1">Address Line 1 <span style="color:#b91c1c">*</span></label>
      <input class="settings-input" id="hmrc-addr1" type="text" placeholder="Street address" maxlength="200" />
    </div>
    <div class="settings-field">
      <label class="settings-label" for="hmrc-addr2">Address Line 2</label>
      <input class="settings-input" id="hmrc-addr2" type="text" placeholder="Apt, suite, etc." maxlength="200" />
    </div>
    <div class="settings-field">
      <label class="settings-label" for="hmrc-city">City <span style="color:#b91c1c">*</span></label>
      <input class="settings-input" id="hmrc-city" type="text" maxlength="100" />
    </div>
    <div class="settings-field">
      <label class="settings-label" for="hmrc-postcode">Postcode <span style="color:#b91c1c">*</span></label>
      <input class="settings-input" id="hmrc-postcode" type="text" maxlength="20" style="max-width:160px" />
    </div>
    <div class="settings-field">
      <label class="settings-label" for="hmrc-country">Country <span style="color:#b91c1c">*</span></label>
      <input class="settings-input" id="hmrc-country" type="text" value="${esc(countryName)}" maxlength="100" readonly style="background:#f9fafb;color:#6b7280" />
      <div class="settings-hint">Matches the business country set for your store — update that in Payouts above if it's wrong.</div>
    </div>
    <div class="settings-field">
      <label class="settings-label" for="hmrc-id-type">Tax ID Type <span style="color:#b91c1c">*</span></label>
      <select class="settings-input" id="hmrc-id-type" style="max-width:280px">
        <option value="">— Select —</option>
        ${idOptions.map((o) => `<option value="${o.value}">${o.label}</option>`).join('')}
      </select>
    </div>
    <div class="settings-field">
      <label class="settings-label" for="hmrc-id-value">Tax ID Value <span style="color:#b91c1c">*</span></label>
      <input class="settings-input" id="hmrc-id-value" type="text" placeholder="e.g. AB 12 34 56 C or 1234567890" maxlength="40" />
      <div class="settings-hint">This will be encrypted and never shared publicly.</div>
    </div>
    ${vatField}
    <div class="settings-save-bar" style="margin-top:0">
      <button class="settings-save-btn" id="hmrc-submit-btn">Submit Tax Information</button>
      <span class="settings-msg" id="hmrc-msg"></span>
    </div>`;

  document.getElementById('hmrc-submit-btn').addEventListener('click', submitTaxInfo);
}

async function submitTaxInfo() {
  const btn = document.getElementById('hmrc-submit-btn');
  const msg = document.getElementById('hmrc-msg');

  const body = {
    legalName:    document.getElementById('hmrc-legal-name')?.value?.trim(),
    dateOfBirth:  document.getElementById('hmrc-dob')?.value?.trim() || '',
    addrLine1:    document.getElementById('hmrc-addr1')?.value?.trim(),
    addrLine2:    document.getElementById('hmrc-addr2')?.value?.trim() || '',
    addrCity:     document.getElementById('hmrc-city')?.value?.trim(),
    addrPostcode: document.getElementById('hmrc-postcode')?.value?.trim(),
    addrCountry:  document.getElementById('hmrc-country')?.value?.trim(),
    taxIdType:    document.getElementById('hmrc-id-type')?.value?.trim(),
    taxIdValue:   document.getElementById('hmrc-id-value')?.value?.trim(),
    vatId:        document.getElementById('hmrc-vat-id')?.value?.trim() || '',
  };

  const missingLabels = [];
  if (!body.legalName)    missingLabels.push('Legal Name');
  if (!body.addrLine1)    missingLabels.push('Address Line 1');
  if (!body.addrCity)     missingLabels.push('City');
  if (!body.addrPostcode) missingLabels.push('Postcode');
  if (!body.addrCountry)  missingLabels.push('Country');
  if (!body.taxIdType)    missingLabels.push('Tax ID Type');
  if (!body.taxIdValue)   missingLabels.push('Tax ID Value');

  if (missingLabels.length) {
    if (msg) { msg.textContent = `Please fill in: ${missingLabels.join(', ')}`; msg.className = 'settings-msg error'; }
    return;
  }

  btn.disabled = true;
  btn.textContent = 'Submitting…';
  if (msg) { msg.textContent = ''; msg.className = 'settings-msg'; }

  try {
    const res = await authFetch(`${API}/vendor/tax-info`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok) {
      if (msg) { msg.textContent = data.error || 'Submission failed.'; msg.className = 'settings-msg error'; }
    } else {
      if (msg) { msg.textContent = 'Tax information saved.'; msg.className = 'settings-msg success'; }
      // Reload the section to show submitted state
      const section = document.getElementById('hmrc-tax-section');
      const taxBody = document.getElementById('hmrc-tax-body');
      if (taxBody) taxBody.innerHTML = '<span style="color:#6b7280">Loading…</span>';
      setTimeout(() => loadTaxInfoSection(), 600);
    }
  } catch (_) {
    if (msg) { msg.textContent = 'Network error.'; msg.className = 'settings-msg error'; }
  } finally {
    btn.disabled = false;
    btn.textContent = 'Submit Tax Information';
  }
}

/* ======================================================
   PAYOUTS (STRIPE CONNECT)
====================================================== */

async function loadPayoutStripeSection() {
  const body = document.getElementById('payout-stripe-body');
  if (!body) return;

  const params = new URLSearchParams(window.location.search);
  const returning = params.get('stripe');

  try {
    const res = await authFetch(`${API}/vendor/stripe/status`);
    if (!res.ok) { body.textContent = 'Could not load payout status.'; return; }
    const status = await res.json();
    renderPayoutStripeCard(status);

    if (returning) {
      history.replaceState(null, '', window.location.pathname);
      if (returning === 'return' && status.payoutEnabled) {
        window.showToast?.('Bank account connected — payouts are now enabled.');
      } else if (returning === 'return') {
        window.showToast?.('Almost there — a few more details are needed to enable payouts.', 'error');
      }
    }
  } catch (_) {
    body.textContent = 'Could not load payout status.';
  }
}

// Codes from /vendor/stripe-connect-countries, resolved to display names
// via window.S4L_COUNTRIES (already loaded for the checkout country picker).
let _connectCountries = null;
async function getConnectCountries() {
  if (_connectCountries) return _connectCountries;
  try {
    const res = await authFetch(`${API}/vendor/stripe-connect-countries`);
    const data = await res.json();
    const codes = Array.isArray(data.countries) ? data.countries : ['GB'];
    const all = Array.isArray(window.S4L_COUNTRIES) ? window.S4L_COUNTRIES : [];
    _connectCountries = codes.map((code) => {
      const match = all.find((c) => c.code === code);
      return { code, name: match ? match.name : code };
    });
  } catch {
    _connectCountries = [{ code: 'GB', name: 'United Kingdom' }];
  }
  return _connectCountries;
}

function renderPayoutStripeCard(status) {
  const body = document.getElementById('payout-stripe-body');
  if (!body) return;

  // A vendor must have their business country set — and it must be one we
  // actually support payouts for — before Stripe can create their account.
  // Already-connected vendors skip this: the country is locked in on their
  // existing Stripe account regardless of what's stored on our side (older
  // accounts predate this field entirely).
  if (!status.connected && !status.country) {
    getConnectCountries().then((countries) => {
      body.innerHTML = `
        <p style="font-size:13px;color:#6b7280;margin:0 0 12px">
          Tell us which country your business is based in, so we can set up your payout account correctly.
        </p>
        <div class="settings-field" style="margin-bottom:12px">
          <label class="settings-label" for="connect-country">Business country</label>
          <select class="settings-input" id="connect-country">
            <option value="">Select a country…</option>
            ${countries.map((c) => `<option value="${c.code}">${esc(c.name)}</option>`).join('')}
          </select>
          <div class="settings-hint">We don't yet support every country for payouts — if yours isn't listed, contact us.</div>
        </div>
        <button type="button" class="settings-save-btn" id="btn-save-connect-country" style="font-size:13px;padding:7px 18px">Save country</button>
        <span class="settings-msg" id="payout-stripe-msg"></span>`;

      document.getElementById('btn-save-connect-country')?.addEventListener('click', saveConnectCountry);
    });
    return;
  }

  if (!status.connected) {
    const countryLine = `<div style="font-size:12px;color:#9ca3af;margin-bottom:10px">Business country: <strong>${esc(status.country)}</strong></div>`;
    body.innerHTML = `
      ${countryLine}
      <p style="font-size:13px;color:#6b7280;margin:0 0 14px">
        Connect a bank account with Stripe so approved payouts are paid out to you automatically — no need to send us your bank details.
      </p>
      <button type="button" class="settings-save-btn" id="btn-stripe-connect" style="font-size:13px;padding:7px 18px">Connect bank account with Stripe</button>
      <span class="settings-msg" id="payout-stripe-msg"></span>`;
  } else if (!status.payoutEnabled) {
    body.innerHTML = `
      <div style="background:#fffbeb;border-left:4px solid #f59e0b;border-radius:5px;padding:10px 14px;margin-bottom:12px;font-size:13px;color:#92400e">
        <strong>Setup incomplete</strong> — finish onboarding with Stripe to start receiving automatic payouts.
      </div>
      <button type="button" class="settings-save-btn" id="btn-stripe-connect" style="font-size:13px;padding:7px 18px">Continue setup</button>
      <span class="settings-msg" id="payout-stripe-msg"></span>`;
  } else {
    body.innerHTML = `
      <div style="background:#f0fdf4;border:1px solid #86efac;border-radius:6px;padding:12px 16px;margin-bottom:12px">
        <div style="font-weight:700;color:#166534">Bank account connected <svg class="s4l-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-4px;flex-shrink:0;"><path d="M5 13l4 4L19 7"/></svg></div>
        <div style="font-size:12px;color:#374151;margin-top:2px">Approved payouts are sent straight to your bank via Stripe.</div>
      </div>
      <button type="button" id="btn-stripe-connect" style="font-size:12px;padding:4px 12px;background:#f9fafb;border:1px solid #d1d5db;border-radius:5px;cursor:pointer;color:#374151">Update bank details</button>
      <span class="settings-msg" id="payout-stripe-msg"></span>`;
  }

  document.getElementById('btn-stripe-connect')?.addEventListener('click', startStripeConnect);
}

async function saveConnectCountry() {
  const sel = document.getElementById('connect-country');
  const btn = document.getElementById('btn-save-connect-country');
  const msg = document.getElementById('payout-stripe-msg');
  const code = sel?.value || '';

  if (!code) {
    if (msg) { msg.textContent = 'Please select a country.'; msg.className = 'settings-msg error'; }
    return;
  }

  if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }
  if (msg) { msg.textContent = ''; msg.className = 'settings-msg'; }

  try {
    const res = await authFetch(`${API}/vendor/settings`, {
      method: 'PATCH',
      body: JSON.stringify({ country: code }),
    });
    const data = await res.json();
    if (!res.ok) {
      if (msg) { msg.textContent = data.error || 'Could not save country.'; msg.className = 'settings-msg error'; }
      if (btn) { btn.disabled = false; btn.textContent = 'Save country'; }
      return;
    }
    loadPayoutStripeSection();
  } catch {
    if (msg) { msg.textContent = 'Network error.'; msg.className = 'settings-msg error'; }
    if (btn) { btn.disabled = false; btn.textContent = 'Save country'; }
  }
}

async function startStripeConnect() {
  const btn = document.getElementById('btn-stripe-connect');
  const msg = document.getElementById('payout-stripe-msg');
  if (btn) { btn.disabled = true; btn.textContent = 'Redirecting…'; }
  if (msg) { msg.textContent = ''; msg.className = 'settings-msg'; }

  try {
    const res = await authFetch(`${API}/vendor/stripe/connect`, {
      method: 'POST',
      body: JSON.stringify({ origin: window.location.origin }),
    });
    const data = await res.json();
    if (!res.ok || !data.url) {
      if (msg) { msg.textContent = data.error || 'Could not start Stripe setup.'; msg.className = 'settings-msg error'; }
      if (btn) { btn.disabled = false; btn.textContent = 'Connect bank account with Stripe'; }
      return;
    }
    window.location.href = data.url;
  } catch (_) {
    if (msg) { msg.textContent = 'Network error.'; msg.className = 'settings-msg error'; }
    if (btn) { btn.disabled = false; }
  }
}

/* ======================================================
   CONNECT SUPPLIER
====================================================== */

async function loadSupplierSection() {
  const body = document.getElementById('supplier-section-body');
  if (!body) return;
  try {
    const res = await authFetch(`${API}/vendor/supplier/providers`);
    if (!res.ok) { body.textContent = 'Could not load supplier connections.'; return; }
    const { providers } = await res.json();
    if (!providers || providers.length === 0) {
      body.textContent = 'No supplier integrations available yet.';
      return;
    }
    body.innerHTML = `
      <p style="font-size:13px;color:#6b7280;margin:0 0 14px">
        Connect your supplier account to automatically fetch real shipping costs when importing products via the CSV Converter.
      </p>
      ${providers.map(p => renderProviderCard(p)).join('')}`;
    providers.forEach(p => attachProviderHandlers(p.providerName));
  } catch (_) {
    if (body) body.textContent = 'Could not load supplier connections.';
  }
}

// Stores credentialSchema per providerName so handlers can access it
const _providerSchemas = {};

function renderProviderCard(p) {
  const connected = p.configured;
  const schema    = p.credentialSchema;
  if (schema) _providerSchemas[p.providerName] = schema;

  const fieldsHtml = schema
    ? schema.map(f => `
        <div style="margin-bottom:8px">
          <label style="font-size:12px;color:#374151;display:block;margin-bottom:3px">${esc(f.label)}</label>
          <input class="settings-input" id="supplier-field-${esc(p.providerName)}-${esc(f.key)}"
            type="${esc(f.type || 'text')}" placeholder="${esc(f.placeholder || '')}" autocomplete="off" />
        </div>`).join('')
    : `<input class="settings-input" id="supplier-token-${esc(p.providerName)}" type="password"
        placeholder="Paste your API token here" style="margin-bottom:6px" autocomplete="off" />`;

  return `
    <div id="supplier-card-${esc(p.providerName)}" style="border:1px solid #e5e7eb;border-radius:8px;padding:14px 16px;margin-bottom:10px">
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px">
        <strong style="font-size:14px;color:#111827">${esc(p.displayName)}</strong>
        <span id="supplier-status-${esc(p.providerName)}"
          style="font-size:12px;font-weight:600;color:${connected ? '#15803d' : '#9ca3af'}">
          ${connected ? 'Connected' : 'Not connected'}
        </span>
      </div>
      <div id="supplier-token-wrap-${esc(p.providerName)}" ${connected ? 'style="display:none"' : ''}>
        ${fieldsHtml}
        <div class="settings-hint">Your credentials are encrypted before storage and never exposed in any response.</div>
        <div style="margin-top:10px;display:flex;align-items:center;gap:10px">
          <button class="settings-save-btn" id="supplier-save-${esc(p.providerName)}" style="font-size:13px;padding:7px 18px">Connect</button>
          <span class="settings-msg" id="supplier-msg-${esc(p.providerName)}"></span>
        </div>
      </div>
      <div id="supplier-connected-wrap-${esc(p.providerName)}" ${!connected ? 'style="display:none"' : ''}>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
          <button type="button" id="supplier-change-${esc(p.providerName)}"
            style="font-size:12px;padding:4px 12px;background:#f9fafb;border:1px solid #d1d5db;border-radius:5px;cursor:pointer;color:#374151">
            Change credentials
          </button>
          <button type="button" id="supplier-disconnect-${esc(p.providerName)}"
            style="font-size:12px;padding:4px 12px;background:#fef2f2;border:1px solid #fca5a5;border-radius:5px;cursor:pointer;color:#b91c1c">
            Disconnect
          </button>
          <span class="settings-msg" id="supplier-msg-${esc(p.providerName)}"></span>
        </div>
      </div>
    </div>`;
}

function setSupplierMsg(providerName, text, type) {
  const el = document.getElementById(`supplier-msg-${providerName}`);
  if (!el) return;
  el.textContent = text;
  el.className   = `settings-msg ${type}`;
}

function attachProviderHandlers(providerName) {
  const saveBtn = document.getElementById(`supplier-save-${providerName}`);
  if (saveBtn) {
    saveBtn.addEventListener('click', async () => {
      const schema = _providerSchemas[providerName];
      let body;

      if (schema) {
        // Collect values from each schema field
        const credentials = {};
        for (const f of schema) {
          const val = document.getElementById(`supplier-field-${providerName}-${f.key}`)?.value?.trim();
          if (!val) { setSupplierMsg(providerName, `Please enter your ${f.label}.`, 'error'); return; }
          credentials[f.key] = val;
        }
        body = { providerName, credentials };
      } else {
        const token = document.getElementById(`supplier-token-${providerName}`)?.value?.trim();
        if (!token) { setSupplierMsg(providerName, 'Please enter an API token.', 'error'); return; }
        body = { providerName, token };
      }

      saveBtn.disabled    = true;
      saveBtn.textContent = 'Connecting…';
      setSupplierMsg(providerName, '', '');
      try {
        const res = await authFetch(`${API}/vendor/supplier/credentials`, {
          method: 'POST',
          body:   JSON.stringify(body),
        });
        const data = await res.json();
        if (!res.ok) {
          setSupplierMsg(providerName, data.error || 'Failed to save credentials.', 'error');
        } else {
          // Clear inputs
          if (schema) {
            schema.forEach(f => {
              const inp = document.getElementById(`supplier-field-${providerName}-${f.key}`);
              if (inp) inp.value = '';
            });
          } else {
            const inp = document.getElementById(`supplier-token-${providerName}`);
            if (inp) inp.value = '';
          }
          const statusEl = document.getElementById(`supplier-status-${providerName}`);
          if (statusEl) { statusEl.textContent = 'Connected'; statusEl.style.color = '#15803d'; }
          document.getElementById(`supplier-token-wrap-${providerName}`)?.setAttribute('style', 'display:none');
          document.getElementById(`supplier-connected-wrap-${providerName}`)?.removeAttribute('style');
          attachChangeDisconnectHandlers(providerName);
        }
      } catch (_) {
        setSupplierMsg(providerName, 'Network error.', 'error');
      } finally {
        saveBtn.disabled    = false;
        saveBtn.textContent = 'Connect';
      }
    });
  }
  attachChangeDisconnectHandlers(providerName);
}

function attachChangeDisconnectHandlers(providerName) {
  const changeBtn = document.getElementById(`supplier-change-${providerName}`);
  if (changeBtn && !changeBtn.__bound) {
    changeBtn.__bound = true;
    changeBtn.addEventListener('click', () => {
      document.getElementById(`supplier-token-wrap-${providerName}`)?.removeAttribute('style');
      document.getElementById(`supplier-connected-wrap-${providerName}`)?.setAttribute('style', 'display:none');
      const schema = _providerSchemas[providerName];
      if (schema) {
        schema.forEach((f, i) => {
          const inp = document.getElementById(`supplier-field-${providerName}-${f.key}`);
          if (inp) { inp.value = ''; if (i === 0) inp.focus(); }
        });
      } else {
        const inp = document.getElementById(`supplier-token-${providerName}`);
        if (inp) { inp.value = ''; inp.focus(); }
      }
    });
  }

  const disconnectBtn = document.getElementById(`supplier-disconnect-${providerName}`);
  if (disconnectBtn && !disconnectBtn.__bound) {
    disconnectBtn.__bound = true;
    disconnectBtn.addEventListener('click', async () => {
      if (!(await window.s4lConfirm(`Disconnect ${providerName}? Automatic shipping lookup will stop until you reconnect.`))) return;
      disconnectBtn.disabled = true;
      try {
        const res = await authFetch(`${API}/vendor/supplier/credentials/${encodeURIComponent(providerName)}`, { method: 'DELETE' });
        if (!res.ok) {
          const d = await res.json().catch(() => ({}));
          setSupplierMsg(providerName, d.error || 'Failed to disconnect.', 'error');
          disconnectBtn.disabled = false;
          return;
        }
        const statusEl = document.getElementById(`supplier-status-${providerName}`);
        if (statusEl) { statusEl.textContent = 'Not connected'; statusEl.setAttribute('style', 'font-size:12px;font-weight:600;color:#9ca3af'); }
        document.getElementById(`supplier-connected-wrap-${providerName}`)?.setAttribute('style', 'display:none');
        document.getElementById(`supplier-token-wrap-${providerName}`)?.removeAttribute('style');
        document.getElementById(`supplier-token-${providerName}`)?.focus();
      } catch (_) {
        setSupplierMsg(providerName, 'Network error.', 'error');
        disconnectBtn.disabled = false;
      }
    });
  }
}

/* ======================================================
   INIT
====================================================== */
loadSettings();
