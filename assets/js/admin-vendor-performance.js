// ======================================================
// ADMIN VENDOR PERFORMANCE — drill-down chart for one vendor, reached
// from the Vendors panel's "View Performance" link (?id=<vendorId>).
// Same data shape as the vendor-facing assets/js/vendor-performance.js;
// this file duplicates the presentation layer (SVG chart drawing) on
// purpose — it's the backend's computeVendorOrderMetrics/bucketKeyFor
// that must never drift, not how a line gets drawn on screen.
// ======================================================

const API = window.API_BASE;
const escHtml = window.escHtml || ((s) => s);
let vendorId = null;
let currentPeriod = 'month';

function authFetch(url, opts = {}) {
  const token = localStorage.getItem('s4l_token');
  const headers = { ...(opts.headers || {}) };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  return fetch(url, { ...opts, credentials: 'include', headers });
}

function fmtMoney(n) {
  return '£' + Number(n || 0).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// Picks a "nice" gridline step (1/2/5 x a power of 10) so a chart's y-axis
// reads £5,000 / £10,000 instead of arbitrary fractions of the real max.
function niceStep(maxVal, targetSteps = 4) {
  if (maxVal <= 0) return 1;
  const rawStep = maxVal / targetSteps;
  const mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const norm = rawStep / mag;
  const niceNorm = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10;
  return niceNorm * mag;
}

/* ======================================================
   DATE LABELS — bucket is 'YYYY-MM' (month) or 'YYYY-MM-DD' (day).
   Parsed as plain integers (not via `new Date(string)`) so a UTC/local
   timezone shift can never push the displayed day off by one.
====================================================== */
const AVP_MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

function avpBucketLabel(bucket) {
  if (bucket.length === 7) {
    const [y, m] = bucket.split('-').map(Number);
    return `${AVP_MONTHS[m - 1]} ${y}`;
  }
  const [y, m, d] = bucket.split('-').map(Number);
  return `${d} ${AVP_MONTHS[m - 1]}`;
}

function avpBucketLabelFull(bucket) {
  if (bucket.length === 7) return avpBucketLabel(bucket);
  const [y, m, d] = bucket.split('-').map(Number);
  return `${d} ${AVP_MONTHS[m - 1]} ${y}`;
}

/* ======================================================
   BAR CHART (single metric, SVG) — date axis + hover/tap tooltip
====================================================== */
function renderBarChart(svgId, rows, key, color, formatValue, opts = {}) {
  const svg = document.getElementById(svgId);
  const wrap = svg?.closest('.avp-chart-wrap');
  if (!svg || !wrap) return;

  svg.innerHTML = '';
  wrap.querySelectorAll('.avp-tooltip').forEach((t) => t.remove());

  const hasData = rows.some((r) => r[key] > 0);
  if (!rows.length || !hasData) {
    svg.innerHTML = `<text x="500" y="100" text-anchor="middle" fill="#9ca3af" font-size="13">No orders in this period</text>`;
    return;
  }

  const W = 1000, H = 200, padL = 56, padR = 12, padT = 12, padB = 28;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const n = rows.length;

  const rawMax = Math.max(1, ...rows.map((r) => r[key]));
  // "Nice" mode: pick a round step (£5,000 / £10,000 etc.) then grow the axis
  // to the nearest whole multiple of it, instead of forcing exactly 4
  // gridlines at arbitrary fractions of the real max. For integer counts
  // (orders), the step is also floored to a whole number — a sub-1 step
  // would round two different gridlines to the same displayed integer.
  const rawStep = opts.niceY ? niceStep(rawMax, 4) : rawMax / 4;
  const step = opts.niceY && opts.integer ? Math.max(1, Math.round(rawStep)) : rawStep;
  const gridLines = opts.niceY ? Math.max(1, Math.ceil(rawMax / step)) : 4;
  const maxVal = opts.niceY ? step * gridLines : rawMax;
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
    label.textContent = formatValue(maxVal - step * i);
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
    label.textContent = avpBucketLabel(r.bucket);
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
  tooltip.className = 'avp-tooltip';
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
    tooltip.innerHTML = `<div style="opacity:.7">${escHtml(avpBucketLabelFull(r.bucket))}</div><div><strong>${formatValue(r[key])}</strong></div>`;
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

function renderTopProducts(rows) {
  const el = document.getElementById('avp-top-products');
  if (!el) return;
  if (!rows.length) {
    el.innerHTML = `<tr><td colspan="3" class="avp-empty">No sales for this period</td></tr>`;
    return;
  }
  el.innerHTML = rows.map((r) => `
    <tr>
      <td>${escHtml(r.name)}</td>
      <td class="avp-num">${r.unitsSold.toLocaleString()}</td>
      <td class="avp-num">${fmtMoney(r.revenue)}</td>
    </tr>`).join('');
}

function renderCards(totals) {
  const el = document.getElementById('avp-cards');
  if (!el) return;
  el.innerHTML = `
    <div class="avp-card"><div class="avp-card-label">Orders</div><div class="avp-card-value">${totals.orders}</div></div>
    <div class="avp-card"><div class="avp-card-label">Units Sold</div><div class="avp-card-value">${totals.unitsSold}</div></div>
    <div class="avp-card"><div class="avp-card-label">Gross Revenue</div><div class="avp-card-value">${fmtMoney(totals.grossRevenue)}</div></div>
    <div class="avp-card"><div class="avp-card-label">Net Revenue</div><div class="avp-card-value">${fmtMoney(totals.netRevenue)}</div><div class="avp-card-sub">Gross revenue minus refunded and cancelled amounts.</div></div>
    <div class="avp-card"><div class="avp-card-label">Platform Commission</div><div class="avp-card-value">${fmtMoney(totals.commission)}</div>${totals.commissionTruncated ? '<div class="avp-card-sub" style="color:#b45309">Commission may be incomplete (500 order limit)</div>' : ''}</div>
    <div class="avp-card"><div class="avp-card-label">Vendor Earnings</div><div class="avp-card-value">${fmtMoney(totals.vendorEarnings)}</div><div class="avp-card-sub">Net revenue minus platform commission.${totals.commissionTruncated ? ' May be overstated — commission is incomplete.' : ''}</div></div>
  `;
}

function renderInfoBar(vendor) {
  const bar = document.getElementById('avp-info-bar');
  if (!bar || !vendor) return;
  bar.innerHTML = `
    <strong>${escHtml(vendor.storeName || '—')}</strong>
    ${vendor.storeSlug ? `<span style="color:#9ca3af;font-size:11px">@${escHtml(vendor.storeSlug)}</span>` : ''}
  `;
  bar.style.display = 'flex';

  const titleEl = document.getElementById('page-title');
  if (titleEl && vendor.storeName) titleEl.textContent = `${vendor.storeName} – Performance`;
}

/* ======================================================
   LOAD
====================================================== */
async function loadPerformance(period) {
  try {
    const qs = period && period !== 'all' ? `?period=${period}` : '';
    const [tsRes, tpRes, txRes] = await Promise.all([
      authFetch(`${API}/admin/vendors/${vendorId}/performance/timeseries${qs}`),
      authFetch(`${API}/admin/vendors/${vendorId}/performance/top-products${qs}`),
      authFetch(`${API}/admin/vendors/${vendorId}/transactions${qs}`),
    ]);

    if (tsRes.status === 401 || tsRes.status === 403) {
      localStorage.setItem('postLoginRedirect', window.location.pathname + window.location.search);
      window.location.href = '/account/admin/signin.html';
      return;
    }

    const ts = tsRes.ok ? await tsRes.json() : { rows: [] };
    const tp = tpRes.ok ? await tpRes.json() : { rows: [] };
    // Same commission figure the Vendor Ledger page shows — reused here
    // as-is, not recomputed, so these new tiles can never disagree with payouts.
    const tx = txRes.ok ? await txRes.json() : { summary: { totalCommission: 0 } };

    renderInfoBar(ts.vendor);

    const rows = ts.rows || [];
    const totals = rows.reduce((acc, r) => ({
      orders: acc.orders + r.orders,
      unitsSold: acc.unitsSold + r.unitsSold,
      grossRevenue: acc.grossRevenue + r.grossRevenue,
      netRevenue: acc.netRevenue + r.netRevenue,
    }), { orders: 0, unitsSold: 0, grossRevenue: 0, netRevenue: 0 });
    totals.commission = Number(tx.summary?.totalCommission || 0);
    totals.vendorEarnings = Number((totals.netRevenue - totals.commission).toFixed(2));
    totals.commissionTruncated = !!tx.truncated;

    renderCards(totals);
    renderBarChart('avp-orders-svg', rows, 'orders', '#2a78d6', (v) => Math.round(v).toLocaleString(), { niceY: true, integer: true });
    renderBarChart('avp-revenue-svg', rows, 'grossRevenue', '#008300', fmtMoney, { niceY: true });
    renderTopProducts(tp.rows || []);
  } catch (err) {
    console.error('Admin vendor performance load error:', err);
  }
}

document.addEventListener('click', (e) => {
  const btn = e.target.closest('.avp-filter-btn');
  if (!btn) return;

  document.querySelectorAll('.avp-filter-btn').forEach((b) => b.classList.remove('active'));
  btn.classList.add('active');

  currentPeriod = btn.dataset.period;
  loadPerformance(currentPeriod);
});

(function init() {
  const params = new URLSearchParams(window.location.search);
  vendorId = params.get('id');
  if (!vendorId) {
    document.getElementById('avp-cards').innerHTML = '<div class="avp-empty">No vendor ID in URL.</div>';
    return;
  }
  loadPerformance(currentPeriod);
})();
