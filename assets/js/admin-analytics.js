// ======================================================
// ADMIN TRAFFIC & ANALYTICS
// ======================================================

const API = window.API_BASE;
let currentPeriod = 'week';
let realtimeTimer = null;

// Palette — validated categorical set (dataviz skill), fixed role→color
// mapping so identity never shifts with rank.
const COLORS = {
  visits: '#2a78d6',
  pageViews: '#1baf7a',
  direct: '#2a78d6',
  search: '#eb6834',
  social: '#1baf7a',
  referral: '#eda100',
  email: '#e87ba4',
  paid: '#008300',
};
const SOURCE_LABELS = {
  direct: 'Direct', search: 'Search', social: 'Social', referral: 'Referral', email: 'Email', paid: 'Paid',
};

function authFetch(url, opts = {}) {
  const token = localStorage.getItem('s4l_token');
  const headers = { ...(opts.headers || {}) };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  return fetch(url, { ...opts, credentials: 'include', headers });
}

async function apiGet(path, period, extraParams) {
  const params = new URLSearchParams(extraParams || {});
  if (period && period !== 'all') params.set('period', period);
  const qs = params.toString() ? `?${params.toString()}` : '';
  const res = await authFetch(`${API}/admin/analytics${path}${qs}`);
  if (res.status === 401 || res.status === 403) {
    localStorage.setItem('postLoginRedirect', window.location.pathname + window.location.search);
    window.location.href = '/account/admin/signin.html';
    throw new Error('unauthorized');
  }
  if (!res.ok) throw new Error(`Failed to load ${path}`);
  return res.json();
}

// Country codes (GB, RU…) → "United Kingdom (GB)", using the browser's own
// list of names. Unknown or empty codes are shown as they are.
let _countryNames = null;
try { _countryNames = new Intl.DisplayNames(['en-GB'], { type: 'region' }); } catch { /* old browser: codes only */ }
function countryLabel(code) {
  const c = String(code || '').trim();
  if (!c) return '';
  if (!/^[A-Za-z]{2}$/.test(c) || !_countryNames) return c;
  let name = '';
  try { name = _countryNames.of(c.toUpperCase()); } catch { /* not a country code */ }
  return name && name.toUpperCase() !== c.toUpperCase() ? `${name} (${c.toUpperCase()})` : c;
}

function esc(str) {
  const d = document.createElement('div');
  d.textContent = str == null ? '' : String(str);
  return d.innerHTML;
}

function fmtDuration(sec) {
  sec = Number(sec) || 0;
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}m ${s}s`;
}

/* ======================================================
   SUMMARY CARDS
====================================================== */
function renderCards(s) {
  const el = document.getElementById('an-cards');
  if (!el) return;
  el.innerHTML = `
    <div class="an-card">
      <div class="an-card-label">Total Visits</div>
      <div class="an-card-value">${s.totalVisits.toLocaleString()}</div>
    </div>
    <div class="an-card">
      <div class="an-card-label">Unique Visitors</div>
      <div class="an-card-value">${s.uniqueVisitors.toLocaleString()}</div>
    </div>
    <div class="an-card">
      <div class="an-card-label">Page Views</div>
      <div class="an-card-value">${s.pageViews.toLocaleString()}</div>
    </div>
    <div class="an-card">
      <div class="an-card-label">Avg. Session Duration</div>
      <div class="an-card-value">${fmtDuration(s.avgSessionDurationSec)}</div>
    </div>
    <div class="an-card">
      <div class="an-card-label">Bounce Rate</div>
      <div class="an-card-value">${s.bounceRate}%</div>
    </div>
    <div class="an-card">
      <div class="an-card-label">New Visitors</div>
      <div class="an-card-value">${s.newVisitorPct}%</div>
      <div class="an-card-sub">${(100 - s.newVisitorPct).toFixed(1)}% returning</div>
    </div>
    <div class="an-card">
      <div class="an-card-label">Orders</div>
      <div class="an-card-value">${(s.orders || 0).toLocaleString()}</div>
    </div>
    <div class="an-card">
      <div class="an-card-label">Revenue</div>
      <div class="an-card-value">£${(s.revenue || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
    </div>
    <div class="an-card">
      <div class="an-card-label">Conversion Rate</div>
      <div class="an-card-value">${s.conversionRate || 0}%</div>
      <div class="an-card-sub">visits → orders</div>
    </div>
  `;
}

/* ======================================================
   TIME-SERIES BAR CHARTS (visits, page views — separate charts, SVG)
   Same bar-chart pattern as the vendor/admin Performance charts
   (assets/js/admin-vendor-performance.js) — kept as its own copy since
   it's presentation only; the backend bucketing those charts and this
   page's /timeseries endpoint both rely on IS the shared, single source
   of truth (see utils/vendorOrderMetrics.js granularityForPeriod/walkBuckets).
====================================================== */

// Picks a "nice" gridline step (1/2/5 x a power of 10), same algorithm as
// the Performance charts, so round axis numbers are consistent sitewide.
function anNiceStep(maxVal, targetSteps = 4) {
  if (maxVal <= 0) return 1;
  const rawStep = maxVal / targetSteps;
  const mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const norm = rawStep / mag;
  const niceNorm = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10;
  return niceNorm * mag;
}

/* ======================================================
   DATE LABELS — bucket is 'YYYY-MM' (month), 'YYYY-MM-DD' (day), or
   'YYYY-MM-DDTHH:00' (hour). Parsed as plain integers (never
   `new Date(string)`) so a UTC/local timezone shift can't shift the
   displayed day/hour off by one.
====================================================== */
const AN_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const AN_WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function anParseBucket(bucket) {
  if (bucket.length === 7) {
    const [y, m] = bucket.split('-').map(Number);
    return { y, m, d: null, h: null };
  }
  if (bucket.length === 10) {
    const [y, m, d] = bucket.split('-').map(Number);
    return { y, m, d, h: null };
  }
  const [datePart, timePart] = bucket.split('T');
  const [y, m, d] = datePart.split('-').map(Number);
  return { y, m, d, h: Number(timePart.slice(0, 2)) };
}

function anHourLabel(h) {
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}${h < 12 ? 'am' : 'pm'}`;
}

function anWeekday(y, m, d) {
  return AN_WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

function anBucketLabel(bucket) {
  const { y, m, d, h } = anParseBucket(bucket);
  if (h != null) return anHourLabel(h);
  if (d == null) return `${AN_MONTHS[m - 1]} ${y}`;
  return `${anWeekday(y, m, d)} ${d} ${AN_MONTHS[m - 1]}`;
}

function anBucketLabelFull(bucket) {
  const { y, m, d, h } = anParseBucket(bucket);
  if (h != null) return `${anWeekday(y, m, d)} ${d} ${AN_MONTHS[m - 1]}, ${anHourLabel(h)}`;
  if (d == null) return `${AN_MONTHS[m - 1]} ${y}`;
  return `${anWeekday(y, m, d)} ${d} ${AN_MONTHS[m - 1]} ${y}`;
}

function renderAnBarChart(svgId, rows, key, color, seriesLabel) {
  const svg = document.getElementById(svgId);
  const wrap = svg?.closest('.an-chart-wrap');
  if (!svg || !wrap) return;

  svg.innerHTML = '';
  wrap.querySelectorAll('.an-tooltip').forEach((t) => t.remove());

  const hasData = rows.some((r) => r[key] > 0);
  if (!rows.length || !hasData) {
    svg.innerHTML = `<text x="500" y="100" text-anchor="middle" fill="#9ca3af" font-size="13">No data in this period</text>`;
    return;
  }

  const W = 1000, H = 200, padL = 48, padR = 12, padT = 12, padB = 28;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const n = rows.length;

  const rawMax = Math.max(1, ...rows.map((r) => r[key]));
  // Integer-count data (visits, page views) — round steps, but never a
  // sub-1 step, which would round two different gridlines to the same
  // displayed integer.
  const rawStep = anNiceStep(rawMax, 4);
  const step = Math.max(1, Math.round(rawStep));
  const gridLines = Math.max(1, Math.ceil(rawMax / step));
  const maxVal = step * gridLines;
  const slot = plotW / n;
  const barW = Math.max(1, slot * 0.6);
  const xLeft = (i) => padL + i * slot + (slot - barW) / 2;
  const xCenter = (i) => padL + i * slot + slot / 2;
  const yOf = (v) => padT + plotH - (v / maxVal) * plotH;
  const hOf = (v) => (v / maxVal) * plotH;

  const ns = 'http://www.w3.org/2000/svg';
  const g = document.createElementNS(ns, 'g');

  for (let i = 0; i <= gridLines; i++) {
    const y = padT + (plotH / gridLines) * i;
    const line = document.createElementNS(ns, 'line');
    line.setAttribute('x1', padL); line.setAttribute('x2', W - padR);
    line.setAttribute('y1', y); line.setAttribute('y2', y);
    line.setAttribute('stroke', '#e1e0d9'); line.setAttribute('stroke-width', '1');
    g.appendChild(line);

    const label = document.createElementNS(ns, 'text');
    label.setAttribute('x', padL - 8); label.setAttribute('y', y + 4);
    label.setAttribute('text-anchor', 'end'); label.setAttribute('font-size', '10');
    label.setAttribute('fill', '#898781');
    label.textContent = Math.round(maxVal - step * i).toLocaleString();
    g.appendChild(label);
  }

  // Evenly spaced label indices across [0, n-1] so labels never bunch up
  // near the end regardless of how n divides by the target label count.
  const maxLabels = Math.min(8, n);
  const shownIdx = new Set();
  if (maxLabels <= 1) {
    shownIdx.add(0);
  } else {
    for (let k = 0; k < maxLabels; k++) {
      shownIdx.add(Math.round((k * (n - 1)) / (maxLabels - 1)));
    }
  }
  rows.forEach((r, i) => {
    if (!shownIdx.has(i)) return;
    const label = document.createElementNS(ns, 'text');
    label.setAttribute('x', xCenter(i)); label.setAttribute('y', H - 8);
    label.setAttribute('text-anchor', 'middle'); label.setAttribute('font-size', '10');
    label.setAttribute('fill', '#898781');
    label.textContent = anBucketLabel(r.bucket);
    g.appendChild(label);
  });

  const rects = rows.map((r, i) => {
    const v = r[key];
    const rect = document.createElementNS(ns, 'rect');
    rect.setAttribute('x', xLeft(i));
    rect.setAttribute('y', yOf(v));
    rect.setAttribute('width', barW);
    rect.setAttribute('height', Math.max(0, hOf(v)));
    rect.setAttribute('rx', 2);
    rect.setAttribute('fill', color);
    g.appendChild(rect);
    return rect;
  });

  svg.appendChild(g);

  const tooltip = document.createElement('div');
  tooltip.className = 'an-tooltip';
  wrap.style.position = 'relative';
  wrap.appendChild(tooltip);

  const hitLayer = document.createElementNS(ns, 'rect');
  hitLayer.setAttribute('x', padL); hitLayer.setAttribute('y', padT);
  hitLayer.setAttribute('width', plotW); hitLayer.setAttribute('height', plotH);
  hitLayer.setAttribute('fill', 'transparent');
  svg.appendChild(hitLayer);

  let lastIdx = -1;
  function showAt(clientX) {
    const rect = svg.getBoundingClientRect();
    const relX = ((clientX - rect.left) / rect.width) * W;
    let idx = Math.floor((relX - padL) / slot);
    idx = Math.max(0, Math.min(n - 1, idx));
    if (idx !== lastIdx) {
      if (rects[lastIdx]) rects[lastIdx].setAttribute('opacity', '1');
      rects[idx].setAttribute('opacity', '0.75');
      lastIdx = idx;
    }
    const r = rows[idx];

    tooltip.style.display = 'block';
    tooltip.innerHTML = `<div style="opacity:.7">${esc(anBucketLabelFull(r.bucket))}</div><div><strong>${r[key].toLocaleString()}</strong> ${esc(seriesLabel)}</div>`;
    const px = (xCenter(idx) / W) * rect.width;
    tooltip.style.left = `${Math.min(rect.width - 140, Math.max(0, px - 60))}px`;
    tooltip.style.top = '4px';
  }

  hitLayer.addEventListener('pointermove', (e) => showAt(e.clientX));
  hitLayer.addEventListener('pointerdown', (e) => showAt(e.clientX));
  hitLayer.addEventListener('pointerleave', () => {
    if (rects[lastIdx]) rects[lastIdx].setAttribute('opacity', '1');
    lastIdx = -1;
    tooltip.style.display = 'none';
  });
}

function renderTimeseries(rows) {
  renderAnBarChart('an-visits-svg', rows, 'visits', COLORS.visits, 'visits');
  renderAnBarChart('an-pageviews-svg', rows, 'pageViews', COLORS.pageViews, 'page views');
}

/* ======================================================
   TOP PAGES
====================================================== */
function renderTopPages(rows) {
  const el = document.getElementById('an-top-pages');
  if (!el) return;
  if (!rows.length) { el.innerHTML = `<tr><td colspan="3" class="an-empty">No page views yet</td></tr>`; return; }
  el.innerHTML = rows.map((r) => `
    <tr>
      <td>${esc(r.path) || '<em>(unknown)</em>'}</td>
      <td class="an-num">${r.views.toLocaleString()}</td>
      <td class="an-num">${r.avgTimeOnPageSec != null ? fmtDuration(r.avgTimeOnPageSec) : '—'}</td>
    </tr>`).join('');
}

/* ======================================================
   TOP PRODUCTS — most-viewed, from product_view events
====================================================== */
function renderTopProducts(rows) {
  const el = document.getElementById('an-top-products');
  if (!el) return;
  if (!rows.length) { el.innerHTML = `<tr><td colspan="3" class="an-empty">No product views yet</td></tr>`; return; }
  el.innerHTML = rows.map((r) => `
    <tr>
      <td>${esc(r.name)}</td>
      <td class="an-num">${r.price != null ? `£${r.price.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '—'}</td>
      <td class="an-num">${r.views.toLocaleString()}</td>
    </tr>`).join('');
}

/* ======================================================
   TOP SEARCHES
====================================================== */
function renderSearches(rows) {
  const el = document.getElementById('an-searches');
  if (!el) return;
  if (!rows.length) { el.innerHTML = `<tr><td colspan="2" class="an-empty">No searches yet</td></tr>`; return; }
  el.innerHTML = rows.map((r) => `<tr><td>${esc(r.query)}</td><td class="an-num">${r.count.toLocaleString()}</td></tr>`).join('');
}

/* ======================================================
   TRAFFIC SOURCES — horizontal bar chart + tables
====================================================== */
function renderSources(data) {
  const svg = document.getElementById('an-sources-svg');
  const legendEl = document.getElementById('an-sources-legend');
  const referrersEl = document.getElementById('an-referrers');
  const campaignsEl = document.getElementById('an-campaigns');

  const breakdown = data.breakdown || [];
  const total = breakdown.reduce((s, r) => s + r.visits, 0);

  if (svg) {
    svg.innerHTML = '';
    if (!total) {
      svg.setAttribute('viewBox', '0 0 1000 70');
      svg.setAttribute('height', 70);
      svg.innerHTML = `<text x="500" y="38" text-anchor="middle" fill="#9ca3af" font-size="13">No data for this period</text>`;
    } else {
      const ns = 'http://www.w3.org/2000/svg';
      const W = 1000, rowH = 26, gap = 8;
      breakdown.forEach((r, i) => {
        const y = i * (rowH + gap) + 4;
        const barMaxW = 780;
        const w = Math.max(3, (r.visits / total) * barMaxW);

        const label = document.createElementNS(ns, 'text');
        label.setAttribute('x', 0); label.setAttribute('y', y + rowH / 2 + 4);
        label.setAttribute('font-size', '12'); label.setAttribute('fill', '#0b0b0b');
        label.textContent = SOURCE_LABELS[r.source] || r.source;
        svg.appendChild(label);

        const track = document.createElementNS(ns, 'rect');
        track.setAttribute('x', 130); track.setAttribute('y', y);
        track.setAttribute('width', barMaxW); track.setAttribute('height', rowH);
        track.setAttribute('rx', 4); track.setAttribute('fill', '#f3f4f6');
        svg.appendChild(track);

        const bar = document.createElementNS(ns, 'rect');
        bar.setAttribute('x', 130); bar.setAttribute('y', y);
        bar.setAttribute('width', w); bar.setAttribute('height', rowH);
        bar.setAttribute('rx', 4); bar.setAttribute('fill', COLORS[r.source] || '#898781');
        svg.appendChild(bar);

        const valueLabel = document.createElementNS(ns, 'text');
        valueLabel.setAttribute('x', 130 + barMaxW + 10); valueLabel.setAttribute('y', y + rowH / 2 + 4);
        valueLabel.setAttribute('font-size', '12'); valueLabel.setAttribute('fill', '#52514e');
        valueLabel.textContent = `${r.visits.toLocaleString()} (${Math.round((r.visits / total) * 100)}%)`;
        svg.appendChild(valueLabel);
      });
      const totalH = breakdown.length * (rowH + gap) + 10;
      svg.setAttribute('viewBox', `0 0 1000 ${totalH}`);
      svg.setAttribute('height', totalH);
    }
  }

  if (legendEl) {
    legendEl.innerHTML = breakdown.map((r) => `
      <span class="an-legend-item">
        <span class="an-legend-swatch" style="background:${COLORS[r.source] || '#898781'}"></span>
        ${esc(SOURCE_LABELS[r.source] || r.source)}
      </span>`).join('');
  }

  if (referrersEl) {
    const refs = data.topReferrers || [];
    referrersEl.innerHTML = refs.length
      ? refs.map((r) => `<tr><td>${esc(r.domain)}</td><td class="an-num">${r.visits.toLocaleString()}</td></tr>`).join('')
      : `<tr><td colspan="2" class="an-empty">No referrer traffic yet</td></tr>`;
  }

  if (campaignsEl) {
    const camps = data.topCampaigns || [];
    campaignsEl.innerHTML = camps.length
      ? camps.map((r) => `
          <tr>
            <td>${esc(r.utmCampaign)}</td>
            <td>${esc(r.utmSource)} / ${esc(r.utmMedium)}</td>
            <td class="an-num">${r.visits.toLocaleString()}</td>
          </tr>`).join('')
      : `<tr><td colspan="3" class="an-empty">No campaign traffic yet</td></tr>`;
  }
}

/* ======================================================
   DEVICES / BROWSERS
====================================================== */
function renderBarTable(elId, rows, keyName) {
  const el = document.getElementById(elId);
  if (!el) return;
  if (!rows.length) { el.innerHTML = `<tr><td colspan="2" class="an-empty">No data yet</td></tr>`; return; }
  const max = Math.max(...rows.map((r) => r.count));
  el.innerHTML = rows.map((r) => `
    <tr>
      <td>
        <div class="an-bar-cell">
          <span>${esc(r[keyName]) || '—'}</span>
        </div>
      </td>
      <td class="an-num">
        <div class="an-bar-cell">
          <div class="an-bar-track"><div class="an-bar-fill" style="width:${Math.round((r.count / max) * 100)}%"></div></div>
          <span>${r.count.toLocaleString()}</span>
        </div>
      </td>
    </tr>`).join('');
}

/* ======================================================
   COUNTRIES
====================================================== */
function renderCountries(rows) {
  const el = document.getElementById('an-countries');
  if (!el) return;
  if (!rows.length) { el.innerHTML = `<tr><td colspan="2" class="an-empty">No country data yet — GeoIP database not loaded, or no visits</td></tr>`; return; }
  el.innerHTML = rows.map((r) => `<tr><td>${esc(countryLabel(r.country))}</td><td class="an-num">${r.visits.toLocaleString()}</td></tr>`).join('');
}

/* ======================================================
   TOP CITIES — directional, not precise (see backend route comment)
====================================================== */
function renderCities(rows) {
  const el = document.getElementById('an-cities');
  if (!el) return;
  if (!rows.length) { el.innerHTML = `<tr><td colspan="4" class="an-empty">No city data yet</td></tr>`; return; }
  el.innerHTML = rows.map((r) => `
    <tr>
      <td>${esc(r.city)}</td>
      <td>${esc(r.region) || '—'}</td>
      <td>${esc(countryLabel(r.country))}</td>
      <td class="an-num">${r.visits.toLocaleString()}</td>
    </tr>`).join('');
}

/* ======================================================
   REGISTRATIONS — new accounts + new vendor stores, attributed to
   traffic source/campaign (see backend route comment for why totals
   and by-source breakdowns can legitimately not add up: pre-tracking
   accounts count toward the total but aren't in the breakdown).
====================================================== */
function renderRegSourceTable(elId, rows) {
  const el = document.getElementById(elId);
  if (!el) return;
  if (!rows.length) { el.innerHTML = `<tr><td colspan="2" class="an-empty">No attributed registrations yet</td></tr>`; return; }
  el.innerHTML = rows.map((r) => `<tr><td>${esc(SOURCE_LABELS[r.source] || r.source)}</td><td class="an-num">${r.count.toLocaleString()}</td></tr>`).join('');
}

function renderRegCampaignsTable(elId, rows) {
  const el = document.getElementById(elId);
  if (!el) return;
  if (!rows.length) { el.innerHTML = `<tr><td colspan="3" class="an-empty">No campaign registrations yet</td></tr>`; return; }
  el.innerHTML = rows.map((r) => `
    <tr>
      <td>${esc(r.utmCampaign)}</td>
      <td>${esc(r.utmSource)} / ${esc(r.utmMedium)}</td>
      <td class="an-num">${r.count.toLocaleString()}</td>
    </tr>`).join('');
}

function renderRegistrations(data) {
  const buyers = data.buyers || { total: 0, bySource: [], topCampaigns: [] };
  const vendors = data.vendors || { total: 0, bySource: [], topCampaigns: [] };

  const accTotalEl = document.getElementById('an-reg-accounts-total');
  if (accTotalEl) accTotalEl.textContent = `— ${buyers.total.toLocaleString()} total`;
  const vendTotalEl = document.getElementById('an-reg-vendors-total');
  if (vendTotalEl) vendTotalEl.textContent = `— ${vendors.total.toLocaleString()} total`;

  renderRegSourceTable('an-reg-accounts-source', buyers.bySource);
  renderRegCampaignsTable('an-reg-accounts-campaigns', buyers.topCampaigns);
  renderRegSourceTable('an-reg-vendors-source', vendors.bySource);
  renderRegCampaignsTable('an-reg-vendors-campaigns', vendors.topCampaigns);
}

/* ======================================================
   CONVERSION FUNNEL
====================================================== */
// Funnel row → the matching "Reached:" choice in Recent Sessions.
const FUNNEL_TO_STAGE = { visitors: 'pageview', productViews: 'product_view', addToCart: 'add_to_cart', checkoutStart: 'checkout_start', purchases: 'purchase' };
function openFunnelStage(row) {
  const sel = document.getElementById('an-sessions-stage');
  if (!sel || !row?.dataset.stage) return;
  sel.value = row.dataset.stage;
  currentSessionsStage = row.dataset.stage;
  loadSessions(currentPeriod);
  document.getElementById('an-sessions-title')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
document.addEventListener('click', (e) => {
  const row = e.target.closest('.an-funnel-stage[data-stage]');
  if (row) openFunnelStage(row);
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  const row = e.target.closest?.('.an-funnel-stage[data-stage]');
  if (row) { e.preventDefault(); openFunnelStage(row); }
});

function renderFunnel(data) {
  const el = document.getElementById('an-funnel');
  if (!el) return;
  const stages = data.stages || [];
  if (!stages.length || !stages[0].count) {
    el.innerHTML = `<div class="an-empty">No visits in this period</div>`;
    return;
  }
  const max = stages[0].count;
  el.innerHTML = stages.map((s) => `
    <div class="an-funnel-stage" role="button" tabindex="0" data-stage="${FUNNEL_TO_STAGE[s.key] || 'pageview'}" title="Show these visits in Recent Sessions below">
      <div class="an-funnel-label">${esc(s.label)}</div>
      <div class="an-funnel-track">
        <div class="an-funnel-fill" style="width:${max ? Math.round((s.count / max) * 100) : 0}%"></div>
      </div>
      <div class="an-funnel-value">${s.count.toLocaleString()}</div>
      <div class="an-funnel-dropoff">${s.dropOffPct != null ? `-${s.dropOffPct}%` : ''}</div>
    </div>`).join('');
}

/* ======================================================
   SESSION DRILL-DOWN — recent sessions matching the selected minimum
   funnel stage, each expandable to its full event trail. Lets a specific
   drop-off (e.g. "who abandoned checkout") be diagnosed directly instead
   of guessed at from the separate aggregate tables above.
====================================================== */
const STAGE_LABELS = {
  pageview: 'Page View', product_view: 'Product View', add_to_cart: 'Add to Cart', checkout_start: 'Checkout Started', purchase: 'Purchase',
};
let currentSessionsStage = 'add_to_cart';
let sessionRows = [];

function furthestStage(events) {
  const order = ['pageview', 'product_view', 'add_to_cart', 'checkout_start'];
  let best = -1;
  events.forEach((e) => { const i = order.indexOf(e.type); if (i > best) best = i; });
  return best >= 0 ? order[best] : null;
}

// Account pages that require a real login — anyone can request the static
// HTML shell for these (only the API calls behind them are actually
// protected), so a signed-out visitor hitting one just gets redirected to
// sign-in client-side. That still logs as a normal page view, which reads
// to an admin like "this visitor has a vendor/admin account" unless it's
// labelled — it isn't one, they just requested the URL.
const PUBLIC_ACCOUNT_PAGES = new Set([
  '/account/signin.html', '/account/register.html', '/account/forgot-password.html',
  '/account/reset-password.html', '/account/verify-email.html', '/account/staff-invite.html',
  '/account/confirm-email.html',
]);
function isGatedAccountPath(path) {
  return !!path && path.startsWith('/account/') && !PUBLIC_ACCOUNT_PAGES.has(path);
}
const GATED_NOTE = ' <span style="color:#b45309;font-weight:600">(not signed in — redirected to sign-in)</span>';

function eventDetailLine(e, loggedIn) {
  const t = new Date(e.timestamp);
  const time = t.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  let extra = '';
  if (e.type === 'checkout_start' && e.metadata) {
    extra = ` — ${e.metadata.itemCount ?? '?'} item(s), £${Number(e.metadata.subtotal || 0).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  } else if ((e.type === 'product_view' || e.type === 'add_to_cart') && e.metadata?.name) {
    extra = ` — ${esc(e.metadata.name)}${e.metadata.price != null ? ` (£${Number(e.metadata.price).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })})` : ''}`;
  } else if (e.type === 'search' && e.metadata?.query) {
    extra = ` — "${esc(e.metadata.query)}"`;
  }
  const gatedNote = (!loggedIn && isGatedAccountPath(e.path)) ? GATED_NOTE : '';
  return `<div style="padding:3px 0;font-size:12px"><span style="opacity:.6">${time}</span> · <strong>${esc(STAGE_LABELS[e.type] || e.type)}</strong> · ${esc(e.path) || '—'}${extra}${gatedNote}</div>`;
}

function renderSessions(rows) {
  sessionRows = rows;
  const el = document.getElementById('an-sessions');
  if (!el) return;
  if (!rows.length) {
    el.innerHTML = `<tr><td colspan="7" class="an-empty">No sessions reached this stage in this period</td></tr>`;
    return;
  }
  el.innerHTML = rows.map((s, i) => {
    const stage = furthestStage(s.events);
    const started = new Date(s.startedAt).toLocaleString(undefined, {
      month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
    });
    return `
      <tr>
        <td>${started}</td>
        <td>${esc(countryLabel(s.country)) || '—'}</td>
        <td>${esc(s.device)}${s.browser ? ` / ${esc(s.browser)}` : ''}</td>
        <td>${esc(s.entryPage) || '—'}${(!s.loggedIn && isGatedAccountPath(s.entryPage)) ? GATED_NOTE : ''}</td>
        <td>${esc(STAGE_LABELS[stage] || '—')}</td>
        <td>${s.purchasedNearby ? '<svg class="s4l-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-4px;flex-shrink:0;"><path d="M5 13l4 4L19 7"/></svg> Yes' : (s.loggedIn ? 'No' : 'Not signed in')}</td>
        <td><button type="button" class="an-session-toggle" data-i="${i}" style="padding:3px 10px;font-size:11px;border:1px solid #d1d5db;border-radius:5px;background:#fff;cursor:pointer">Details</button></td>
      </tr>
      <tr class="an-session-detail" data-i="${i}">
        <td colspan="7">
          <div class="an-detail-wrap"><div class="an-detail-inner"><div class="an-detail-pad">
          ${s.events.length ? s.events.map((e) => eventDetailLine(e, s.loggedIn)).join('') : '<span class="an-empty">No events recorded</span>'}
          </div></div></div>
        </td>
      </tr>`;
  }).join('');
}

document.addEventListener('click', (e) => {
  const btn = e.target.closest('.an-session-toggle');
  if (!btn) return;
  const detail = document.querySelector(`.an-session-detail[data-i="${btn.dataset.i}"]`);
  if (!detail) return;
  // Soft open/close (CSS eases the row's height), same feel as the
  // admin Orders/Users/Vendors rows. Only one open at a time: opening
  // a session softly closes whichever one was open.
  const open = !detail.classList.contains('open');
  if (open) {
    document.querySelectorAll('.an-session-detail.open').forEach((d) => {
      setSessionOpen(d, document.querySelector(`.an-session-toggle[data-i="${d.dataset.i}"]`), false);
    });
  }
  setSessionOpen(detail, btn, open);
});

function setSessionOpen(detail, btn, open) {
  detail.classList.toggle('open', open);
  if (!btn) return;
  btn.textContent = open ? 'Close' : 'Details';
  // "Close" stands out from "Details": solid teal
  btn.style.background = open ? '#0b6b6a' : '#fff';
  btn.style.color = open ? '#fff' : '';
  btn.style.borderColor = open ? '#0b6b6a' : '#d1d5db';
  btn.closest('tr')?.classList.toggle('an-session-open', open);
}

// Click anywhere on a session row = press its Details/Close button.
document.addEventListener('click', (e) => {
  if (e.target.closest('a, button, input, select, textarea, label')) return;
  const row = e.target.closest('tr');
  const btn = row?.querySelector(':scope > td > .an-session-toggle');
  if (!btn) return;
  const sel = window.getSelection && window.getSelection();
  if (sel && String(sel).trim() && row.contains(sel.anchorNode)) return;
  btn.click();
});

async function loadSessions(period) {
  try {
    renderSessions(await apiGet('/sessions', period, { minStage: currentSessionsStage }));
  } catch (err) {
    console.error('Analytics load error (sessions):', err);
  }
}

document.getElementById('an-sessions-stage')?.addEventListener('change', (e) => {
  currentSessionsStage = e.target.value;
  loadSessions(currentPeriod);
});

/* ======================================================
   REALTIME
====================================================== */
const REALTIME_POLL_MS = 10000;
// No activity for this long (but still inside the server's 3-min active
// window) = probably reading or just left — shown faded, not removed.
const LIVE_IDLE_SEC = 75;

function livePageLabel(path, title) {
  const t = String(title || '')
    .replace(/\s*[|–—-]\s*Sell4Life\s*$/i, '')
    .trim();
  if (!path || path === '/' || path === '/index.html' || /^Sell4Life\s*\|/i.test(title || '')) return 'Home';
  if (t && !/^Sell4Life$/i.test(t)) return t;
  return path;
}

function liveStepLabel(e) {
  if (e.type === 'product_view' && e.metadata?.name) return e.metadata.name;
  if (e.type === 'add_to_cart') return `Added to cart${e.metadata?.name ? `: ${e.metadata.name}` : ''}`;
  if (e.type === 'checkout_start') return 'Started checkout';
  if (e.type === 'purchase') return 'Purchased';
  if (e.type === 'search') return `Searched${e.metadata?.query ? `: "${e.metadata.query}"` : ''}`;
  if (e.type === 'signup') return 'Signed up';
  return livePageLabel(e.path, e.title);
}

function liveAgo(ts) {
  const sec = Math.max(0, Math.round((Date.now() - new Date(ts).getTime()) / 1000));
  if (sec < 10) return 'just now';
  if (sec < 60) return `${sec}s ago`;
  return `${Math.floor(sec / 60)}m ${sec % 60}s ago`;
}

function liveCurrentLabel(v) {
  // Product titles are set by JS after the pageview fires, so the
  // product_view event's name is the reliable label for a product page.
  const trail = v.trail || [];
  for (let i = trail.length - 1; i >= 0; i--) {
    const e = trail[i];
    if (e.path !== v.currentPath) break;
    if (e.type === 'product_view' && e.metadata?.name) return e.metadata.name;
  }
  return livePageLabel(v.currentPath, v.currentTitle);
}

// Who the visitor is, as far as we know right now:
// - signed in: their name/email ("Guest checkout" if the account was
//   auto-created by guest checkout and never claimed)
// - not signed in but placed/started an order this visit: the email they
//   checked out with (guest checkout with an email that belongs to an
//   existing account doesn't log them in)
// - signed in earlier this visit, signed out since: noted, shown as Guest
function renderLiveWho(v) {
  const fmtMoney = (n) => `£${Number(n || 0).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const orderLine = v.order
    ? `<div class="an-live-sub">${v.order.status === 'paid'
      ? `<span class="an-live-tag acct" style="margin-left:0">Ordered</span> ${fmtMoney(v.order.total)}`
      : `<span class="an-live-tag new" style="margin-left:0">At payment</span> ${fmtMoney(v.order.total)}`}</div>`
    : '';

  if (v.staff) {
    const s = v.staff;
    const tag = s.kind === 'owner' ? '<span class="an-live-tag owner">Owner</span>'
      : s.kind === 'admin' ? '<span class="an-live-tag staff">Admin</span>'
        : s.kind === 'vendor' ? '<span class="an-live-tag staff">Vendor</span>'
          : '<span class="an-live-tag staff">Staff</span>';
    const label = s.kind === 'vendor' && s.storeName ? s.storeName : (s.name || s.email || 'Staff');
    const loggedOut = !v.user ? '<div class="an-live-sub">Staff device · signed out</div>' : '';
    return `<div class="an-live-who">${esc(label)}${tag}</div>`
      + (s.email && s.email !== label ? `<div class="an-live-sub">${esc(s.email)}</div>` : '')
      + loggedOut;
  }

  if (v.user) {
    const tag = v.user.guestAccount
      ? '<span class="an-live-tag new">Guest checkout</span>'
      : '<span class="an-live-tag acct">Account</span>';
    const label = v.user.guestAccount ? 'Guest' : (v.user.name || v.user.email);
    return `<div class="an-live-who">${esc(label)}${tag}</div>`
      + (v.user.email && v.user.email !== label ? `<div class="an-live-sub">${esc(v.user.email)}</div>` : '')
      + orderLine;
  }

  let html = `<div class="an-live-who">Guest<span class="an-live-tag ${v.isNewVisitor ? 'new' : 'ret'}">${v.isNewVisitor ? 'New' : 'Returning'}</span></div>`;
  if (v.order?.email) html += `<div class="an-live-sub">Checkout email: ${esc(v.order.email)}</div>`;
  else if (v.signedOutFrom) html += `<div class="an-live-sub">Signed out — was ${esc(v.signedOutFrom.email || v.signedOutFrom.name)}</div>`;
  return html + orderLine;
}

// Every step of the visit. Long journeys collapse to the start + the
// latest steps, with a toggle to see the whole path; which rows are
// expanded survives the 10s refresh.
const LIVE_JOURNEY_HEAD = 2;
const LIVE_JOURNEY_TAIL = 8;
const liveExpanded = new Set();

function renderLiveJourney(v) {
  const raw = v.trail || [];
  // A product page logs a generic pageview immediately followed by a
  // named product_view for the same path — show that as one step.
  const merged = raw.filter((e, i, arr) =>
    !(e.type === 'pageview' && arr[i + 1]?.type === 'product_view' && arr[i + 1].path === e.path));

  // Same page several times in a row (reloads, back/forward) → one step ×N.
  const steps = [];
  merged.forEach((e) => {
    const label = liveStepLabel(e);
    const prev = steps[steps.length - 1];
    if (prev && prev.label === label && prev.e.type === e.type) { prev.count++; prev.e = e; return; }
    steps.push({ e, label, count: 1 });
  });
  if (!steps.length) return '<span class="an-empty">—</span>';

  const stepHtml = (s, isCurrent) => {
    const cls = s.e.type === 'purchase' ? 'buy'
      : (s.e.type === 'add_to_cart' || s.e.type === 'checkout_start') ? 'shop' : '';
    const time = new Date(s.e.timestamp).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const tip = esc(`${time} · ${s.e.path}`).replace(/"/g, '&quot;');
    return `<span class="an-live-step ${cls}${isCurrent ? ' current' : ''}" title="${tip}">${esc(s.label)}${s.count > 1 ? ` ×${s.count}` : ''}</span>`;
  };
  const arrow = '<span class="an-live-arrow">→</span>';
  const last = steps.length - 1;
  const sid = esc(v.sessionId).replace(/"/g, '&quot;');

  const collapsible = steps.length > LIVE_JOURNEY_HEAD + LIVE_JOURNEY_TAIL + 1;
  const expanded = liveExpanded.has(v.sessionId);
  let body;
  if (!collapsible || expanded) {
    body = steps.map((s, i) => stepHtml(s, i === last)).join(arrow);
    if (collapsible) body += ` <button type="button" class="an-live-more" data-sid="${sid}">Show less</button>`;
  } else {
    const hiddenCount = steps.length - LIVE_JOURNEY_HEAD - LIVE_JOURNEY_TAIL;
    body = steps.slice(0, LIVE_JOURNEY_HEAD).map((s) => stepHtml(s, false)).join(arrow)
      + arrow + `<button type="button" class="an-live-more" data-sid="${sid}">+${hiddenCount} more</button>` + arrow
      + steps.slice(-LIVE_JOURNEY_TAIL).map((s, i, a) => stepHtml(s, i === a.length - 1)).join(arrow);
  }
  return `<div class="an-live-trail">${body}</div><div class="an-live-sub">${steps.length} step${steps.length === 1 ? '' : 's'} this visit</div>`;
}

document.addEventListener('click', (e) => {
  const btn = e.target.closest('.an-live-more');
  if (!btn) return;
  const sid = btn.dataset.sid;
  if (liveExpanded.has(sid)) liveExpanded.delete(sid); else liveExpanded.add(sid);
  if (lastLiveData) renderLiveVisitors(lastLiveData);
});

let lastLiveData = null;

function liveRowHtml(v, opts = {}) {
  const idle = (Date.now() - new Date(v.lastSeenAt).getTime()) / 1000 > LIVE_IDLE_SEC;
  const who = opts.who || renderLiveWho(v);

  const nowLabel = liveCurrentLabel(v);
  const gated = (!v.user && isGatedAccountPath(v.currentPath)) ? GATED_NOTE : '';
  const now = `<div class="an-live-now">${esc(nowLabel)}</div>${nowLabel !== v.currentPath ? `<div class="an-live-sub">${esc(v.currentPath)}</div>` : ''}${gated}`;

  const journey = renderLiveJourney(v);

  const source = `${esc(SOURCE_LABELS[v.trafficSource] || v.trafficSource || '—')}${
    v.utmCampaign ? `<div class="an-live-sub">${esc(v.utmCampaign)}${v.utmSource ? ` (${esc(v.utmSource)})` : ''}</div>`
      : v.referrerDomain ? `<div class="an-live-sub">${esc(v.referrerDomain)}</div>` : ''}`;

  const place = [v.city, countryLabel(v.country)].filter(Boolean).join(', ');
  const device = opts.device || `${esc(v.device || '—')}${v.browser || v.os ? `<div class="an-live-sub">${esc([v.browser, v.os].filter(Boolean).join(' · '))}</div>` : ''}`;

  return `
    <tr class="${idle ? 'an-live-idle' : ''}${v.staff ? ' an-live-staff-row' : ''}${opts.rowClass ? ` ${opts.rowClass}` : ''}">
      <td>${who}</td>
      <td>${now}</td>
      <td>${journey}</td>
      <td>${source}</td>
      <td>${esc(place) || '—'}</td>
      <td>${device}</td>
      <td class="an-num">${fmtDuration(v.durationSec)}<div class="an-live-sub">${v.pageViewCount || 0} page${v.pageViewCount === 1 ? '' : 's'}</div></td>
      <td class="an-num">${liveAgo(v.lastSeenAt)}</td>
    </tr>`;
}

// Staff are grouped by person (one row per staff account, showing their
// most recently active device), since we always know who they are.
// "N devices" expands to one row per device. Customers stay one row per
// visit — the same person on two devices can't be reliably matched.
const liveStaffExpanded = new Set();

function staffGroupKey(v) {
  return v.staff.id || v.staff.email || v.staff.name || v.sessionId;
}

function deviceLabel(v) {
  return [v.device, v.browser].filter(Boolean).join(' · ') || 'device';
}

function renderStaffGroup(group) {
  const [latest] = group; // visitors arrive newest-activity first
  if (group.length === 1) return liveRowHtml(latest);
  const key = staffGroupKey(latest);
  const open = liveStaffExpanded.has(key);
  const keyAttr = esc(key).replace(/"/g, '&quot;');
  const toggle = `<button type="button" class="an-live-more an-live-devices" data-staff="${keyAttr}">${group.length} devices ${open ? '▴' : '▾'}</button>`;
  const who = renderLiveWho(latest) + `<div style="margin-top:4px">${toggle}</div>`;
  const devices = `<div>${esc(deviceLabel(latest))}</div><div class="an-live-sub">most recent of ${group.length}</div>`;
  let html = liveRowHtml(latest, { who, device: devices });
  if (open) {
    html += group.map((v) => liveRowHtml(v, {
      who: `<div class="an-live-sub" style="margin:0">↳ ${esc(deviceLabel(v))}</div>`,
      rowClass: 'an-live-device-row',
    })).join('');
  }
  return html;
}

document.addEventListener('click', (e) => {
  const btn = e.target.closest('.an-live-devices');
  if (!btn) return;
  const key = btn.dataset.staff;
  if (liveStaffExpanded.has(key)) liveStaffExpanded.delete(key); else liveStaffExpanded.add(key);
  if (lastLiveData) renderLiveVisitors(lastLiveData);
});

function renderLiveVisitors(data) {
  lastLiveData = data;
  const countEl = document.getElementById('an-realtime-count');
  if (countEl) countEl.textContent = `${data.activeVisitors} active visitor${data.activeVisitors === 1 ? '' : 's'} right now`;
  const staffEl = document.getElementById('an-live-staff-count');
  if (staffEl) {
    const people = data.activeStaffPeople ?? data.activeStaff;
    staffEl.textContent = data.activeStaff
      ? `(${people} ${people === 1 ? 'person' : 'people'}${data.activeStaff !== people ? `, ${data.activeStaff} devices` : ''} online)`
      : '';
  }
  const updEl = document.getElementById('an-live-updated');
  if (updEl) updEl.textContent = `Updated ${new Date().toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`;

  const el = document.getElementById('an-live-visitors');
  if (!el) return;
  const rows = data.visitors || [];
  if (!rows.length) {
    el.innerHTML = '<tr><td colspan="8" class="an-empty">Nobody on the site right now</td></tr>';
    return;
  }

  // Keep the newest-activity-first order; each staff person appears once,
  // at the position of their most recently active device.
  const groups = new Map();
  rows.forEach((v) => {
    if (!v.staff) return;
    const k = staffGroupKey(v);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(v);
  });
  const done = new Set();
  el.innerHTML = rows.map((v) => {
    if (!v.staff) return liveRowHtml(v);
    const k = staffGroupKey(v);
    if (done.has(k)) return '';
    done.add(k);
    return renderStaffGroup(groups.get(k));
  }).join('');
}

// "Show staff" — remembered on this browser.
const LIVE_STAFF_PREF_KEY = 's4l_liveShowStaff';
let liveShowStaff = false;
try { liveShowStaff = localStorage.getItem(LIVE_STAFF_PREF_KEY) === '1'; } catch { /* ignore */ }
const liveStaffBox = document.getElementById('an-live-show-staff');
if (liveStaffBox) {
  liveStaffBox.checked = liveShowStaff;
  liveStaffBox.addEventListener('change', () => {
    liveShowStaff = liveStaffBox.checked;
    try { localStorage.setItem(LIVE_STAFF_PREF_KEY, liveShowStaff ? '1' : '0'); } catch { /* ignore */ }
    loadRealtime();
  });
}

// "This device" switch. client-info.js marks a browser as a staff device
// once an admin signs in on it (s4l_staffDevice), so everything done here
// — even signed out — stays out of customer analytics. 'off' lets the
// admin deliberately test as a customer when signed out.
const STAFF_DEVICE_KEY = 's4l_staffDevice';
function renderDeviceSwitch() {
  const status = document.getElementById('an-live-device-status');
  const btn = document.getElementById('an-live-device-toggle');
  if (!status || !btn) return;
  let off = false;
  try { off = localStorage.getItem(STAFF_DEVICE_KEY) === 'off'; } catch { /* ignore */ }
  status.textContent = off
    ? 'This device: counted as a customer when you are signed out'
    : 'This device: never counted as a customer (staff device)';
  btn.textContent = off ? "Don't track this device" : 'Track as a customer when signed out';
}
document.getElementById('an-live-device-toggle')?.addEventListener('click', () => {
  try {
    const off = localStorage.getItem(STAFF_DEVICE_KEY) === 'off';
    if (off) {
      // Re-mark with the signed-in admin's id.
      const u = JSON.parse(localStorage.getItem('s4l_user') || 'null');
      if (u?.id) localStorage.setItem(STAFF_DEVICE_KEY, JSON.stringify({ userId: u.id }));
      else localStorage.removeItem(STAFF_DEVICE_KEY);
    } else {
      localStorage.setItem(STAFF_DEVICE_KEY, 'off');
    }
  } catch { /* ignore */ }
  renderDeviceSwitch();
});
renderDeviceSwitch();

async function loadRealtime() {
  try {
    renderLiveVisitors(await apiGet('/realtime', null, liveShowStaff ? { includeStaff: '1' } : {}));
  } catch { /* non-fatal, next poll retries */ }
}

// Only poll while the admin is actually looking at the page; refresh
// immediately on coming back so the list isn't stale.
function startRealtimePolling() {
  if (realtimeTimer) return;
  loadRealtime();
  realtimeTimer = setInterval(loadRealtime, REALTIME_POLL_MS);
}
function stopRealtimePolling() {
  clearInterval(realtimeTimer);
  realtimeTimer = null;
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') startRealtimePolling();
  else stopRealtimePolling();
});

/* ======================================================
   LOAD ALL
====================================================== */
async function loadAll(period) {
  // Each section fetches and renders independently — one endpoint failing
  // (network blip, rate limit, whatever) shouldn't blank out every other
  // section that succeeded.
  const sections = [
    { name: 'summary', run: async () => renderCards(await apiGet('/summary', period)) },
    { name: 'timeseries', run: async () => renderTimeseries(await apiGet('/timeseries', period)) },
    { name: 'top-pages', run: async () => renderTopPages(await apiGet('/top-pages', period)) },
    { name: 'top-products', run: async () => renderTopProducts(await apiGet('/top-products', period)) },
    { name: 'searches', run: async () => renderSearches(await apiGet('/searches', period)) },
    { name: 'sources', run: async () => renderSources(await apiGet('/sources', period)) },
    {
      name: 'devices',
      run: async () => {
        const devices = await apiGet('/devices', period);
        renderBarTable('an-devices', devices.devices || [], 'device');
        renderBarTable('an-browsers', devices.browsers || [], 'browser');
        renderBarTable('an-os', devices.os || [], 'os');
      },
    },
    { name: 'countries', run: async () => renderCountries(await apiGet('/countries', period)) },
    { name: 'cities', run: async () => renderCities(await apiGet('/top-cities', period)) },
    { name: 'registrations', run: async () => renderRegistrations(await apiGet('/registrations', period)) },
    { name: 'funnel', run: async () => renderFunnel(await apiGet('/funnel', period)) },
    { name: 'sessions', run: async () => loadSessions(period) },
  ];

  const results = await Promise.allSettled(sections.map((s) => s.run()));
  results.forEach((r, i) => {
    if (r.status === 'rejected') console.error(`Analytics load error (${sections[i].name}):`, r.reason);
  });
}

/* ======================================================
   PERIOD FILTER
====================================================== */
document.addEventListener('click', (e) => {
  const btn = e.target.closest('.an-period-btn');
  if (!btn) return;
  document.querySelectorAll('.an-period-btn').forEach((b) => b.classList.remove('active'));
  btn.classList.add('active');
  currentPeriod = btn.dataset.period;
  loadAll(currentPeriod);
});

/* ======================================================
   MANUAL ROLLUP TRIGGER — runs the same job the nightly worker runs,
   for verifying it works without waiting for the scheduled tick.
====================================================== */
document.addEventListener('click', async (e) => {
  const btn = e.target.closest('#an-run-rollup');
  if (!btn) return;
  btn.disabled = true;
  btn.textContent = 'Running…';
  try {
    const res = await authFetch(`${API}/admin/analytics/run-rollup`, { method: 'POST' });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Rollup failed');
    await window.s4lAlert(`Rolled up ${data.rolledUp} day(s). Pruned raw data for ${data.prunedDays} day(s) (${data.prunedSessions} sessions, ${data.prunedEvents} events).`);
  } catch (err) {
    await window.s4lAlert(err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Run Rollup Now';
  }
});

/* ======================================================
   ONE-OFF TEST DATA CLEANUP (temporary — remove button + this
   handler once run)
====================================================== */
document.addEventListener('click', async (e) => {
  const btn = e.target.closest('#an-cleanup-test-data');
  if (!btn) return;
  if (!(await window.s4lConfirm('Delete known test data (test-page, cors-test, inline-static-test, and their sessions)?'))) return;
  btn.disabled = true;
  btn.textContent = 'Cleaning…';
  try {
    const res = await authFetch(`${API}/admin/analytics/test-data`, { method: 'DELETE' });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Cleanup failed');
    await window.s4lAlert(`Deleted ${data.eventsDeleted} events and ${data.sessionsDeleted} sessions.`);
    loadAll(currentPeriod);
  } catch (err) {
    await window.s4lAlert(err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Clean Test Data';
  }
});

/* ======================================================
   INIT
====================================================== */
loadAll(currentPeriod);
startRealtimePolling();
