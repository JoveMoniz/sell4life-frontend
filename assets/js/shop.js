// ── URL params ─────────────────────────────────────────────
const params = new URLSearchParams(window.location.search);

const searchQuery = (params.get('q')         || '').toLowerCase().trim();
const vendorId    = (params.get('vendorId')  || '').trim();
const storeName   = (params.get('storeName') || '').trim();

// Category pages link with IDs like "home-garden"; products store "home"
const urlCategory = (params.get('category') || '').toLowerCase().trim();
const CAT_VALUE   = { 'home-garden': 'home', 'health-beauty': 'health' };
const catToFilter = id => CAT_VALUE[id] || id;

// ── Reviews config (fetched once; used by renderCard) ──────
let _rvCfg = { reviewsEnabled: false, reviewsMinCount: 3 };
fetch(`${window.API_BASE}/reviews/config`).then(r => r.ok ? r.json() : null).then(d => { if (d) _rvCfg = d; }).catch(() => {});

// ── State ──────────────────────────────────────────────────
let allProducts    = [];
let activeCategory = urlCategory;
let activeSort     = 'newest';
let categoryList   = [];
let pillsReady     = null; // Promise resolved when categoryList is populated

// ── DOM ────────────────────────────────────────────────────
const grid        = document.getElementById('product-list');
const browse      = document.getElementById('shop-browse');
const pillsWrap   = document.getElementById('shop-cat-pills');
const pillsLeftBtn  = document.getElementById('shop-cat-pills-left');
const pillsRightBtn = document.getElementById('shop-cat-pills-right');
const sortSel     = document.getElementById('shop-sort');
const countEl     = document.getElementById('shop-count');
const filterChip  = document.getElementById('shop-active-filter');
const filterLabel = document.getElementById('shop-filter-label');
const clearBtn    = document.getElementById('shop-clear-filter');
const shopControls = document.querySelector('.shop-controls');

// ── Browse mode flag ───────────────────────────────────────
function isBrowseMode() {
  return !searchQuery && !vendorId && !activeCategory;
}

// .shop-controls starts hidden via the shop-controls-pending CSS class (see
// shop.css) so there's never a window where it's visible before JS decides
// the mode. This toggles that class — not just inline style — since the
// class's display:none would otherwise persist once an inline override
// is cleared.
function setControlsVisible(visible) {
  if (!shopControls) return;
  shopControls.classList.toggle('shop-controls-pending', !visible);
}

// Decide visibility immediately (URL params are known synchronously) instead
// of waiting for applyFilters() to run after the products fetch resolves —
// otherwise the category pills render into an already-visible control bar
// and then get hidden a moment later, causing a visible flash.
setControlsVisible(!isBrowseMode());

// ── Vendor banner ──────────────────────────────────────────
if (vendorId && storeName) {
  const titleEl = document.getElementById('shop-title');
  if (titleEl) {
    titleEl.textContent = `Products by ${storeName}`;
    const back = document.createElement('p');
    back.className = 'shop-vendor-back';
    back.innerHTML = '<a href="/stores/">← Back to all stores</a>';
    titleEl.insertAdjacentElement('afterend', back);
  }
}

// ── Skeleton ───────────────────────────────────────────────
function showSkeleton() {
  if (isBrowseMode()) {
    if (browse) {
      browse.style.display = 'block';
      browse.innerHTML = Array(3).fill(`
        <section class="shop-row">
          <div class="shop-row-header">
            <div class="shop-skel-title"></div>
          </div>
          <div class="shop-row-outer">
            <div class="shop-row-track">
              ${Array(5).fill(`
                <div class="shop-skeleton shop-row-skel-card">
                  <div class="shop-skel-img"></div>
                  <div class="shop-skel-line"></div>
                  <div class="shop-skel-line short"></div>
                </div>`).join('')}
            </div>
          </div>
        </section>`).join('');
    }
    grid.style.display = 'none';
  } else {
    if (browse) browse.style.display = 'none';
    grid.style.display = '';
    grid.innerHTML = Array(8).fill(`
      <div class="shop-skeleton">
        <div class="shop-skel-img"></div>
        <div class="shop-skel-line"></div>
        <div class="shop-skel-line short"></div>
      </div>`).join('');
  }
}

// ── Category pills ─────────────────────────────────────────
function loadPills() {
  if (!pillsWrap) { pillsReady = Promise.resolve(); return; }
  pillsReady = (async () => {
    try {
      const [catRes, countRes] = await Promise.all([
        fetch('/data/category.json'),
        fetch(`${window.API_BASE}/products/category/counts`),
      ]);
      const allCats = await catRes.json();
      const counts  = countRes.ok ? await countRes.json() : null;

      const cats = counts
        ? allCats.filter(cat => (counts[catToFilter(cat.id)] || 0) > 0)
        : allCats;

      categoryList = cats;

      pillsWrap.innerHTML = [{ id: '', name: 'All' }, ...cats].map(cat => {
        const active = cat.id === '' ? !activeCategory : cat.id === activeCategory;
        return `<button class="shop-cat-pill${active ? ' active' : ''}"
                  type="button" data-cat="${cat.id}">${cat.name}</button>`;
      }).join('');

      pillsWrap.addEventListener('click', e => {
        const btn = e.target.closest('.shop-cat-pill');
        if (!btn) return;
        activeCategory = btn.dataset.cat;
        pillsWrap.querySelectorAll('.shop-cat-pill').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        applyFilters();
      });
    } catch { /* pills are non-critical */ }
  })();
}

// ── Active filter chip ─────────────────────────────────────
// Only shown when the category pills aren't available (e.g. /data/category.json
// failed to load) — when pills are visible, their own highlight already shows
// the active filter, so the chip would just duplicate it.
function updateChip() {
  if (!filterChip) return;
  if (activeCategory) {
    const pill = pillsWrap ? pillsWrap.querySelector(`[data-cat="${activeCategory}"]`) : null;
    if (pill) {
      filterChip.classList.remove('show');
      return;
    }
    if (filterLabel) filterLabel.textContent = activeCategory;
    filterChip.classList.add('show');
  } else {
    filterChip.classList.remove('show');
  }
}

if (clearBtn) {
  clearBtn.addEventListener('click', () => {
    activeCategory = '';
    if (pillsWrap) {
      pillsWrap.querySelectorAll('.shop-cat-pill').forEach(b => b.classList.remove('active'));
      const all = pillsWrap.querySelector('[data-cat=""]');
      if (all) all.classList.add('active');
    }
    applyFilters();
  });
}

if (sortSel) sortSel.addEventListener('change', () => { activeSort = sortSel.value; applyFilters(); });

if (pillsLeftBtn)  pillsLeftBtn.addEventListener('click', () => pillsWrap?.scrollBy({ left: -160, behavior: 'smooth' }));
if (pillsRightBtn) pillsRightBtn.addEventListener('click', () => pillsWrap?.scrollBy({ left: 160, behavior: 'smooth' }));
// No wheel takeover on the pills (or the product rows below): a normal
// vertical mouse wheel always scrolls the page. Sideways scrolling uses the
// arrow buttons, a touchpad sideways swipe, Shift+wheel or touch — all
// handled natively by the browser since the containers are overflow-x:auto.

// ── Sort ───────────────────────────────────────────────────
function sorted(list) {
  const s = [...list];
  if (activeSort === 'price-asc')  return s.sort((a, b) => Number(a.price) - Number(b.price));
  if (activeSort === 'price-desc') return s.sort((a, b) => Number(b.price) - Number(a.price));
  if (activeSort === 'name-asc')   return s.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  return s; // newest = API order
}

// ── Recently viewed ────────────────────────────────────────
function getRecentlyViewed() {
  try {
    const ids = JSON.parse(localStorage.getItem('s4l_recently_viewed') || '[]');
    const map = new Map(allProducts.map(p => [p._id || p.id, p]));
    return ids.map(id => map.get(id)).filter(Boolean).slice(0, 12);
  } catch { return []; }
}

// ── Card ───────────────────────────────────────────────────
function renderCard(p) {
  return window.s4lProductCardHTML(p, { reviewsConfig: _rvCfg, showBasketButton: true });
}

// ── Build a horizontal scroll row ─────────────────────────
function buildRow(title, products, seeAllHref) {
  if (!products.length) return '';
  const cards  = products.map(renderCard).join('');
  const seeAll = seeAllHref
    ? `<a class="shop-row-see-all" href="${seeAllHref}">See all →</a>`
    : '';
  return `
    <section class="shop-row">
      <div class="shop-row-header">
        <h2 class="shop-row-title">${title}</h2>
        ${seeAll}
      </div>
      <div class="shop-row-outer">
        <button class="shop-row-arrow arrow-left" aria-label="Scroll left" tabindex="-1">‹</button>
        <div class="shop-row-track">${cards}</div>
        <button class="shop-row-arrow arrow-right" aria-label="Scroll right" tabindex="-1">›</button>
      </div>
    </section>`;
}

// ── Render browse mode ─────────────────────────────────────
function renderBrowseMode() {
  if (!browse) return;

  let html = '';

  // New Arrivals (first 12, API order = newest)
  html += buildRow('New Arrivals', allProducts.slice(0, 12), '/shop/');

  // Per-category rows
  const catMap = new Map();
  allProducts.forEach(p => {
    const cat = (p.category || '').toLowerCase();
    if (!cat) return;
    if (!catMap.has(cat)) catMap.set(cat, []);
    catMap.get(cat).push(p);
  });

  const cats = categoryList.length
    ? categoryList
    : [...catMap.keys()].map(id => ({ id, name: id.charAt(0).toUpperCase() + id.slice(1) }));

  cats.forEach(cat => {
    const catVal   = catToFilter(cat.id);
    const products = catMap.get(catVal) || [];
    if (products.length < 2) return;
    html += buildRow(cat.name, products.slice(0, 12), `/shop/?category=${cat.id}`);
  });

  // Recently Viewed
  const recent = getRecentlyViewed();
  if (recent.length >= 2) {
    html += buildRow('Recently Viewed', recent, '');
  }

  browse.innerHTML = html;
  browse.style.display = 'block';
  grid.style.display = 'none';
  window.s4l_markOwnListings?.();

  // Arrow click handlers
  browse.querySelectorAll('.shop-row').forEach(row => {
    const track = row.querySelector('.shop-row-track');
    row.querySelector('.arrow-left')?.addEventListener('click', () =>
      track.scrollBy({ left: -600, behavior: 'smooth' }));
    row.querySelector('.arrow-right')?.addEventListener('click', () =>
      track.scrollBy({ left: 600, behavior: 'smooth' }));

    setupRowScrollHint(row, track);
  });
}

// ── "Shift + scroll" hint ──────────────────────────────────
// Mouse users often don't know Shift+wheel scrolls a row sideways. Every
// time the pointer rests ~1s on a row that has more products off-screen,
// a small label appears right beside the pointer (styled like the sticky
// bar) and follows it while it moves over the row. Gone the moment they
// scroll, leave the row or scroll it sideways; it comes back on the next
// pause. Desktop mouse/touchpad only — touch screens swipe natively.
const ROW_HINT_DELAY_MS = 1000;
let rowHintEl = null;
let rowHintPointer = { x: 0, y: 0 };

function rowHintAllowed() {
  try { return window.matchMedia('(hover: hover) and (pointer: fine)').matches; } catch { return false; }
}

function getRowHint() {
  if (rowHintEl) return rowHintEl;
  rowHintEl = document.createElement('div');
  rowHintEl.className = 'shop-row-hint';
  rowHintEl.setAttribute('aria-hidden', 'true');
  rowHintEl.innerHTML = '<kbd>Shift</kbd> + scroll to see more →';
  document.body.appendChild(rowHintEl);
  return rowHintEl;
}

// Just below-right of the pointer, kept inside the window.
function placeRowHint() {
  const el = getRowHint();
  const pad = 8;
  let x = rowHintPointer.x + 16;
  let y = rowHintPointer.y + 20;
  const w = el.offsetWidth;
  const h = el.offsetHeight;
  if (x + w > window.innerWidth - pad) x = rowHintPointer.x - w - 12;
  if (y + h > window.innerHeight - pad) y = rowHintPointer.y - h - 12;
  el.style.left = `${Math.max(pad, x)}px`;
  el.style.top = `${Math.max(pad, y)}px`;
}

function setupRowScrollHint(row, track) {
  const outer = row.querySelector('.shop-row-outer');
  if (!outer || !track) return;

  let timer = null;
  let visible = false;

  const hide = () => {
    clearTimeout(timer);
    timer = null;
    if (visible) { getRowHint().classList.remove('is-visible'); visible = false; }
  };
  const arm = () => {
    clearTimeout(timer);
    if (track.scrollWidth <= track.clientWidth + 4 || !rowHintAllowed()) return;
    timer = setTimeout(() => {
      placeRowHint();
      getRowHint().classList.add('is-visible');
      visible = true;
    }, ROW_HINT_DELAY_MS);
  };

  outer.addEventListener('mouseenter', (e) => { rowHintPointer = { x: e.clientX, y: e.clientY }; arm(); });
  outer.addEventListener('mouseleave', hide);
  outer.addEventListener('mousemove', (e) => {
    rowHintPointer = { x: e.clientX, y: e.clientY };
    if (visible) placeRowHint(); // follow the pointer while shown
    else arm();                  // still moving → restart the pause timer
  });
  // Any wheel/scroll hides it (never blocks the scroll itself).
  outer.addEventListener('wheel', hide, { passive: true });
  window.addEventListener('scroll', hide, { passive: true });
  outer.querySelectorAll('.shop-row-arrow').forEach((btn) => btn.addEventListener('click', hide));
}

// ── Filter → render pipeline ───────────────────────────────
function applyFilters() {
  const browseMode = isBrowseMode();

  setControlsVisible(!browseMode);
  updateChip();

  if (browseMode) {
    if (countEl) countEl.textContent = '';
    renderBrowseMode();
    return;
  }

  let list = allProducts;

  if (vendorId) {
    list = list.filter(p => {
      const pv = p.vendor?._id ? String(p.vendor._id) : String(p.vendor || '');
      return pv === vendorId;
    });
  }

  if (activeCategory) {
    const val = catToFilter(activeCategory);
    list = list.filter(p => (p.category || '').toLowerCase() === val);
  }

  list = sorted(list);

  if (countEl) countEl.textContent = `${list.length} product${list.length !== 1 ? 's' : ''}`;

  if (browse) browse.style.display = 'none';
  grid.style.display = '';
  renderProducts(list);
}

// ── Grid render ────────────────────────────────────────────
function renderProducts(list) {
  grid.innerHTML = list.length
    ? list.map(renderCard).join('')
    : `<div class="shop-empty">
         <strong>No products found</strong>
         Try a different category or clear the filter.
       </div>`;
  window.s4l_markOwnListings?.();
}

// ── Load ───────────────────────────────────────────────────
async function loadProducts() {
  showSkeleton();

  const qs  = ['limit=500'];
  if (searchQuery) qs.push(`search=${encodeURIComponent(searchQuery)}`);
  if (vendorId)    qs.push(`vendor=${encodeURIComponent(vendorId)}`);
  const url = `${window.API_BASE}/products?${qs.join('&')}`;

  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error('API error');
    const data = await res.json();
    allProducts = Array.isArray(data) ? data : (Array.isArray(data.products) ? data.products : []);
  } catch {
    if (browse) browse.style.display = 'none';
    grid.style.display = '';
    grid.innerHTML = `<div class="shop-empty">
      <strong>Could not load products</strong>Please try again later.</div>`;
    return;
  }

  // Ensure categoryList is loaded before rendering browse rows
  if (pillsReady) await pillsReady;

  if (window.S4L_CURRENCY_READY) await window.S4L_CURRENCY_READY;

  applyFilters();
}

// ── Start ──────────────────────────────────────────────────
loadPills();
loadProducts();
