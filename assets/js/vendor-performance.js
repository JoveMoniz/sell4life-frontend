// =====================================================
// SELL4LIFE — VENDOR PERFORMANCE (orders/revenue over time + top products)
// Chart rendering mirrors admin-analytics.js's hand-rolled SVG approach
// (no chart library anywhere in this project) — same colors as the rest
// of the site's charts: orders = blue, revenue = green.
// =====================================================

const VPERF_COLORS = { orders: '#2a78d6', revenue: '#008300' };

function vperfAuthFetch(url) {
  const token = localStorage.getItem('s4l_token');
  const headers = {};
  if (token) headers['Authorization'] = `Bearer ${token}`;
  return fetch(url, { credentials: 'include', headers });
}

function vperfEsc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

let vperfDisplayCurrency = null;
let vperfCurrentPeriod = 'month';

function vperfMoney(gbpAmount) {
  return window.fmtVendorMoney ? window.fmtVendorMoney(gbpAmount, vperfDisplayCurrency) : `£${Number(gbpAmount || 0).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

// Picks a "nice" gridline step (1/2/5 x a power of 10) so a chart's y-axis
// reads round numbers (0, 5, 10, 15, 20 / £5,000, £10,000...) instead of
// arbitrary fractions of the real max.
function vperfNiceStep(maxVal, targetSteps = 4) {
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
const VPERF_MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

function vperfBucketLabel(bucket) {
  if (bucket.length === 7) {
    const [y, m] = bucket.split('-').map(Number);
    return `${VPERF_MONTHS[m - 1]} ${y}`;
  }
  const [y, m, d] = bucket.split('-').map(Number);
  return `${d} ${VPERF_MONTHS[m - 1]}`;
}

function vperfBucketLabelFull(bucket) {
  if (bucket.length === 7) return vperfBucketLabel(bucket);
  const [y, m, d] = bucket.split('-').map(Number);
  return `${d} ${VPERF_MONTHS[m - 1]} ${y}`;
}

/* ======================================================
   BAR CHART (single metric, SVG) — date axis + hover/tap tooltip
====================================================== */
function renderVperfBarChart(svgId, rows, key, color, formatValue, opts = {}) {
  const svg = document.getElementById(svgId);
  const wrap = svg?.closest('.vperf-chart-wrap');
  if (!svg || !wrap) return;

  svg.innerHTML = '';
  wrap.querySelectorAll('.vperf-tooltip').forEach((t) => t.remove());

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
  const rawStep = vperfNiceStep(rawMax, 4);
  // Order counts are whole numbers — a sub-1 "nice" step (fine for money)
  // would round two different gridlines to the same displayed integer.
  const step = opts.integer ? Math.max(1, Math.round(rawStep)) : rawStep;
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
    label.textContent = vperfBucketLabel(r.bucket);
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
  tooltip.className = 'vperf-tooltip';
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
    tooltip.innerHTML = `<div style="opacity:.7">${vperfEsc(vperfBucketLabelFull(r.bucket))}</div><div><strong>${formatValue(r[key])}</strong></div>`;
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

/* ======================================================
   TOP PRODUCTS TABLE
====================================================== */
function renderVperfTopProducts(rows) {
  const el = document.getElementById('vperf-top-products');
  if (!el) return;
  if (!rows.length) {
    el.innerHTML = `<tr><td colspan="3" class="vperf-empty">No sales for this period</td></tr>`;
    return;
  }
  el.innerHTML = rows.map((r) => `
    <tr>
      <td>${vperfEsc(r.name)}</td>
      <td class="vperf-num">${r.unitsSold.toLocaleString()}</td>
      <td class="vperf-num">${vperfMoney(r.revenue)}</td>
    </tr>`).join('');
}

/* ======================================================
   LOAD
====================================================== */
async function loadVperfData(period) {
  try {
    const qs = period && period !== 'all' ? `?period=${period}` : '';
    const [tsRes, tpRes, txRes] = await Promise.all([
      vperfAuthFetch(`${window.API_BASE}/vendor/performance/timeseries${qs}`),
      vperfAuthFetch(`${window.API_BASE}/vendor/performance/top-products${qs}`),
      vperfAuthFetch(`${window.API_BASE}/vendor/transactions${qs}`),
    ]);
    const ts = tsRes.ok ? await tsRes.json() : { rows: [] };
    const tp = tpRes.ok ? await tpRes.json() : { rows: [] };
    // Same commission figure the Transactions/Payouts pages show — reused
    // as-is, not recomputed. Casual-tier vendors don't have access to this
    // endpoint (403), so the two commission cards just stay hidden for them.
    const tx = txRes.ok ? await txRes.json() : null;

    vperfDisplayCurrency = ts.displayCurrency || tp.displayCurrency || null;

    const rows = ts.rows || [];
    const totals = rows.reduce((acc, r) => ({
      orders: acc.orders + r.orders,
      unitsSold: acc.unitsSold + r.unitsSold,
      grossRevenue: acc.grossRevenue + r.grossRevenue,
      netRevenue: acc.netRevenue + r.netRevenue,
    }), { orders: 0, unitsSold: 0, grossRevenue: 0, netRevenue: 0 });

    document.getElementById('vperf-total-orders').textContent = totals.orders;
    document.getElementById('vperf-total-units').textContent = totals.unitsSold;
    document.getElementById('vperf-total-revenue').textContent = vperfMoney(totals.grossRevenue);

    const commissionCard = document.getElementById('vperf-commission-card');
    const earningsCard = document.getElementById('vperf-earnings-card');
    if (tx && tx.summary) {
      const commission = Number(tx.summary.totalCommission || 0);
      const earnings = Number((totals.netRevenue - commission).toFixed(2));
      document.getElementById('vperf-total-commission').textContent = vperfMoney(commission);
      const noteEl = document.getElementById('vperf-commission-note');
      noteEl.textContent = tx.truncated ? 'Commission may be incomplete (500 order limit).' : '';
      noteEl.style.color = tx.truncated ? '#b45309' : '';
      document.getElementById('vperf-total-earnings').textContent = vperfMoney(earnings);
      commissionCard.style.display = '';
      earningsCard.style.display = '';
      document.getElementById('vperf-net-note').textContent =
        'Gross revenue minus refunded and cancelled amounts. Commission is deducted below.';
    } else {
      commissionCard.style.display = 'none';
      earningsCard.style.display = 'none';
      document.getElementById('vperf-net-note').textContent =
        'Gross revenue minus refunded and cancelled amounts.';
    }
    document.getElementById('vperf-total-net').textContent = vperfMoney(totals.netRevenue);

    renderVperfBarChart('vperf-orders-svg', rows, 'orders', VPERF_COLORS.orders, (v) => Math.round(v).toLocaleString(), { integer: true });
    renderVperfBarChart('vperf-revenue-svg', rows, 'grossRevenue', VPERF_COLORS.revenue, (v) => vperfMoney(v));
    renderVperfTopProducts(tp.rows || []);
  } catch (err) {
    console.error('Vendor performance load error:', err);
  }
}

document.addEventListener('click', (e) => {
  const btn = e.target.closest('.period-btn');
  if (!btn) return;

  document.querySelectorAll('.period-btn').forEach((b) => b.classList.remove('active'));
  btn.classList.add('active');

  vperfCurrentPeriod = btn.dataset.period;
  loadVperfData(vperfCurrentPeriod);
});

loadVperfData(vperfCurrentPeriod);
