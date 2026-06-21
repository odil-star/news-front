'use strict';

const API_URL = 'https://news-back-7rgk.onrender.com/api/';
const $ = id => document.getElementById(id);

// ── State ──────────────────────────────────────────────────────────────────
let fontLevel   = 0;
let activeCat   = null;   // category slug for API filter
let searchQuery = '';
let prevUrl     = null;
let nextUrl     = null;
let totalCount  = 0;
let pageNum     = 1;
const FONT_MIN  = -2, FONT_MAX = 4;

let btnTheme, btnEye, btnFontUp, btnFontDown, iconSun, iconMoon;

// ── Palette ────────────────────────────────────────────────────────────────
const CAT_PALETTE = [
  '#1d4ed8','#dc2626','#047857','#7c3aed',
  '#0e7490','#b45309','#be185d','#0f766e',
  '#92400e','#1e40af','#065f46','#6d28d9',
];

function catColorFor(name) {
  if (!name) return '#6b7280';
  let h = 0;
  for (let i = 0; i < name.length; i++) h = Math.imul(31, h) + name.charCodeAt(i) | 0;
  return CAT_PALETTE[Math.abs(h) % CAT_PALETTE.length];
}

function getImage(item) {
  const src = item.image || item.thumbnail || item.cover || item.photo || null;
  if (!src) return null;
  if (/^https?:\/\//.test(src) || src.startsWith('//')) return src;
  if (src.startsWith('/')) return `https://news-back-7rgk.onrender.com/api/${src}`;
  return src;
}

// ── Utilities ──────────────────────────────────────────────────────────────
const store = {
  get: (k, fb = null) => { try { return localStorage.getItem(k) ?? fb; } catch { return fb; } },
  set: (k, v)         => { try { localStorage.setItem(k, v); } catch {} },
};

function debounce(fn, ms) {
  let t;
  return function(...args) { clearTimeout(t); t = setTimeout(() => fn.apply(this, args), ms); };
}

function escHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function formatDate(raw) {
  if (!raw) return '';
  try {
    const d = new Date(raw);
    if (isNaN(d)) return raw;
    return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
  } catch { return raw; }
}

function plural(n, one, few, many) {
  const m10 = n % 10, m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20)) return few;
  return many;
}

function slugify(str) {
  return (str || '').toLowerCase().replace(/\s+/g, '-').replace(/[^\w-]/g, '');
}

function readingTime(text) {
  const words = (text || '').trim().split(/\s+/).filter(Boolean).length;
  return `${Math.max(1, Math.round(words / 180))} мин`;
}

function contentToHtml(text) {
  if (!text || !text.trim()) return '<p>Нет содержимого</p>';
  return text.split(/\n\n+/).map(p => p.trim()).filter(Boolean)
    .map(p => `<p>${escHtml(p)}</p>`).join('');
}

// ── Category helpers ───────────────────────────────────────────────────────
function getCategoryName(item) {
  const c = item.category;
  if (!c) return item.category_name || null;
  if (typeof c === 'string') return c;
  if (typeof c === 'object' && c !== null) return c.name || null;
  return null;
}

function getCategorySlug(item) {
  const c = item.category;
  if (!c) return item.category_slug || null;
  if (typeof c === 'object' && c !== null) return c.slug || null;
  return null;
}

// Returns [{name, slug}]
function extractCategories(items) {
  const seen = new Set();
  return items.reduce((acc, item) => {
    const name = getCategoryName(item);
    if (name && !seen.has(name)) {
      seen.add(name);
      acc.push({ name, slug: getCategorySlug(item) || slugify(name) });
    }
    return acc;
  }, []);
}

// Fetch /api/categories/ or fall back to extraction from news items
async function fetchCategories(fallbackItems = []) {
  try {
    const res = await fetch(API_URL + 'categories/', { headers: { Accept: 'application/json' } });
    if (res.ok) {
      const data = await res.json();
      const list = Array.isArray(data) ? data : (data.results || []);
      if (list.length) return list.map(c => ({ name: c.name, slug: c.slug || slugify(c.name) }));
    }
  } catch {}
  return extractCategories(fallbackItems);
}

// ── Theme ──────────────────────────────────────────────────────────────────
function applyTheme(dark) {
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : '');
  if (iconSun)  iconSun.style.display  = dark ? 'none' : '';
  if (iconMoon) iconMoon.style.display = dark ? ''     : 'none';
  if (btnTheme) btnTheme.setAttribute('aria-pressed', String(dark));
}
function toggleTheme() {
  const next = document.documentElement.getAttribute('data-theme') !== 'dark';
  applyTheme(next);
  store.set('theme', next ? 'dark' : 'light');
}

// ── Eye mode ───────────────────────────────────────────────────────────────
function applyEye(on) {
  document.documentElement.setAttribute('data-eye', on ? 'on' : '');
  if (btnEye) btnEye.setAttribute('aria-pressed', String(on));
}
function toggleEye() {
  const next = document.documentElement.getAttribute('data-eye') !== 'on';
  applyEye(next);
  store.set('eye', next ? 'on' : 'off');
}

// ── Font size ──────────────────────────────────────────────────────────────
function applyFont(level) {
  fontLevel = Math.min(FONT_MAX, Math.max(FONT_MIN, level));
  document.documentElement.style.setProperty('--font-base', (21 + fontLevel) + 'px');
  if (btnFontDown) btnFontDown.disabled = fontLevel <= FONT_MIN;
  if (btnFontUp)   btnFontUp.disabled   = fontLevel >= FONT_MAX;
}

// ─────────────────────────────────────────────────────────────────────────
// INDEX PAGE — RENDER
// ─────────────────────────────────────────────────────────────────────────

// ── Hero ───────────────────────────────────────────────────────────────────
function renderHero(item) {
  const heroEl = $('heroSection');
  if (!item || !heroEl) return;

  const img   = getImage(item);
  const cat   = getCategoryName(item);
  const color = catColorFor(cat);
  const href  = item.slug ? `news.html?slug=${encodeURIComponent(item.slug)}` : `news.html?id=${item.id}`;

  const catBadge = cat
    ? `<span class="hero-cat" style="background:${color}">${escHtml(cat)}</span>`
    : '';

  const meta = `
    <div class="hero-meta">
      <time>${escHtml(formatDate(item.created_at || item.published_at))}</time>
      <span class="hero-meta-dot">·</span>
      
    </div>`;

  const cta = `
    <a class="hero-btn" href="${href}">
      Читать статью
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true">
        <polyline points="9 18 15 12 9 6"/>
      </svg>
    </a>`;

  if (img) {
    heroEl.innerHTML = `
      <div class="hero-card hero-card--img">
        <div class="hero-img-bg" style="background-image:url('${escHtml(img)}')"></div>
        <div class="hero-overlay"></div>
        <div class="hero-content">
          ${catBadge}
          <h2 class="hero-title">${escHtml(item.title || 'Без заголовка')}</h2>
          ${meta}
          ${cta}
        </div>
      </div>`;
  } else {
    heroEl.innerHTML = `
      <div class="hero-card hero-card--text" style="border-left-color:${color}">
        <div class="hero-content">
          ${catBadge}
          <h2 class="hero-title">${escHtml(item.title || 'Без заголовка')}</h2>
          ${meta}
          ${cta}
        </div>
      </div>`;
  }
}

// ── News card ──────────────────────────────────────────────────────────────
function cardHtml(item, idx) {
  const img   = getImage(item);
  const cat   = getCategoryName(item);
  const color = catColorFor(cat);
  const href  = item.slug
    ? `news.html?slug=${encodeURIComponent(item.slug)}`
    : `news.html?id=${item.id}`;

  const imageHtml = img
    ? `<div class="card-img"><img src="${escHtml(img)}" alt="${escHtml(item.title || '')}" loading="eager" onerror="this.closest('.card-img').remove()" /></div>`
    : `<div class="card-accent" style="background:${color}"></div>`;

  const catHtml = cat
    ? `<span class="card-cat" style="color:${color}">${escHtml(cat)}</span>`
    : '';

  return `
    <article class="news-card" role="listitem" style="animation-delay:${idx * 45}ms">
      ${imageHtml}
      <div class="card-body">
        ${catHtml}
        <h3 class="card-title"><a href="${href}">${escHtml(item.title || 'Без заголовка')}</a></h3>
        <time class="card-date">${escHtml(formatDate(item.created_at || item.published_at))}</time>
      </div>
    </article>`;
}

// ── Grid ───────────────────────────────────────────────────────────────────
function renderGrid(items, startIdx = 0) {
  const grid    = $('newsGrid');
  const emptyEl = $('emptyBox');
  if (!grid) return;

  if (!items.length) {
    grid.innerHTML = '';
    grid.style.display   = 'none';
    if (emptyEl) emptyEl.style.display = '';
    return;
  }

  if (emptyEl) emptyEl.style.display = 'none';
  grid.style.display = '';
  grid.innerHTML = items.map((item, i) => cardHtml(item, startIdx + i)).join('');

  grid.querySelectorAll('.news-card').forEach((card, i) => {
    const id   = items[i]?.id;
    const slug = items[i]?.slug;
    if (id || slug) card.addEventListener('click', e => {
      if (!e.target.closest('a')) {
        window.location.href = slug
          ? `news.html?slug=${encodeURIComponent(slug)}`
          : `news.html?id=${id}`;
      }
    });
  });
}

// ── Sidebar trending ───────────────────────────────────────────────────────
function renderSidebar(items) {
  const listEl = $('trendingList');
  if (!listEl) return;
  listEl.innerHTML = items.slice(0, 6).map((item, i) => {
    const img   = getImage(item);
    const cat   = getCategoryName(item);
    const color = catColorFor(cat);
    const href  = item.slug ? `news.html?slug=${encodeURIComponent(item.slug)}` : `news.html?id=${item.id}`;
    return `
      <a class="trending-item" href="${href}">
        <span class="trending-num">${String(i + 1).padStart(2, '0')}</span>
        <div class="trending-body">
          ${cat ? `<span class="trending-cat" style="color:${color}">${escHtml(cat)}</span>` : ''}
          <h4 class="trending-title">${escHtml(item.title || 'Без заголовка')}</h4>
          <time class="trending-date">${escHtml(formatDate(item.created_at || item.published_at))}</time>
        </div>
        ${img ? `<div class="trending-thumb" style="background-image:url('${escHtml(img)}')"></div>` : ''}
      </a>`;
  }).join('');
}

// ── Category nav buttons ───────────────────────────────────────────────────
function catBtn(cls, cat) {
  return `<button class="${cls}" data-slug="${escHtml(cat.slug)}" data-name="${escHtml(cat.name)}">${escHtml(cat.name)}</button>`;
}

function renderHeaderNav(cats) {
  const nav = $('headerNav');
  if (!nav) return;
  const allBtn = `<button class="nav-link ${!activeCat ? 'active' : ''}" data-slug="">Все</button>`;
  nav.innerHTML = allBtn + cats.slice(0, 8).map(c => catBtn('nav-link', c)).join('');
  nav.querySelectorAll('.nav-link').forEach(btn => {
    btn.addEventListener('click', () => {
      activeCat = btn.dataset.slug || null;
      pageNum = 1;
      prevUrl = null;
      nextUrl = null;
      syncAllCatUI();
      fetchNews(buildNewsUrl());
    });
  });
}

function renderCatFilters(cats) {
  const el = $('catFilters');
  if (!el) return;
  const allBtn = `<button class="cat-filter ${!activeCat ? 'active' : ''}" data-slug="">Все</button>`;
  el.innerHTML = allBtn + cats.map(c => catBtn('cat-filter', c)).join('');
  el.querySelectorAll('.cat-filter').forEach(btn => {
    btn.addEventListener('click', () => {
      activeCat = btn.dataset.slug || null;
      pageNum = 1;
      prevUrl = null;
      nextUrl = null;
      syncAllCatUI();
      fetchNews(buildNewsUrl());
    });
  });
}

function renderSidebarCats(cats) {
  const el = $('sidebarCats');
  if (!el) return;
  el.innerHTML = cats.map(c => catBtn('sidebar-cat-btn', c)).join('');
  el.querySelectorAll('.sidebar-cat-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      activeCat = btn.dataset.slug || null;
      pageNum = 1;
      prevUrl = null;
      nextUrl = null;
      syncAllCatUI();
      fetchNews(buildNewsUrl());
    });
  });
}

function syncAllCatUI() {
  const sel = s => document.querySelectorAll(s).forEach(b =>
    b.classList.toggle('active', (b.dataset.slug || null) === activeCat)
  );
  sel('.nav-link');
  sel('.cat-filter');
  sel('.sidebar-cat-btn');
}

// ── Pagination ─────────────────────────────────────────────────────────────
function renderPagination() {
  const wrap     = $('pagination');
  const prevBtn  = $('paginPrev');
  const nextBtn  = $('paginNext');
  const infoEl   = $('paginInfo');
  if (!wrap) return;

  wrap.style.display = (prevUrl || nextUrl) ? '' : 'none';
  if (prevBtn) prevBtn.disabled = !prevUrl;
  if (nextBtn) nextBtn.disabled = !nextUrl;
  if (infoEl)  infoEl.textContent = `Страница ${pageNum}`;
}

// ── Status text ────────────────────────────────────────────────────────────
async function loadExchangeRates() {
  try {
    const res = await fetch(
      'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/uzs.json'
    );
    const data = await res.json();
    const uzs = data.uzs;

    const usdRate = uzs ? (1 / uzs.usd).toFixed(0) : null;
    const eurRate = uzs ? (1 / uzs.eur).toFixed(0) : null;
    const rubRate = uzs ? (1 / uzs.rub).toFixed(2) : null;

    const rateUSD = $('rateUSD');
    const rateEUR = $('rateEUR');
    const rateRUB = $('rateRUB');

    if (rateUSD && usdRate) rateUSD.textContent = `${Number(usdRate).toLocaleString('ru')} сум`;
    if (rateEUR && eurRate) rateEUR.textContent = `${Number(eurRate).toLocaleString('ru')} сум`;
    if (rateRUB && rubRate) rateRUB.textContent = `${rubRate} сум`;
  } catch (err) {
    console.warn('[exchangeRates] не удалось загрузить:', err);
  }
}

function renderStatus() {}

// ── Build API URL ──────────────────────────────────────────────────────────
function buildNewsUrl() {
  const url = new URL(API_URL + 'news/');
  if (activeCat && activeCat.trim()) {
    url.searchParams.set('category__slug', activeCat.trim());
  }
  if (searchQuery && searchQuery.trim()) {
    url.searchParams.set('search', searchQuery.trim());
  }
  console.log('buildNewsUrl →', url.toString());
  return url.toString();
}

// ── Core fetch ─────────────────────────────────────────────────────────────
async function fetchNews(url) {
  const heroEl   = $('heroSection');
  const skelEl   = $('skeleton');
  const gridEl   = $('newsGrid');
  const errBox   = $('errorBox');
  const emptyEl  = $('emptyBox');

  if (heroEl)  heroEl.style.display = 'none';
  if (skelEl)  skelEl.style.display = '';
  if (gridEl)  gridEl.style.display = 'none';
  if (errBox)  errBox.style.display = 'none';
  if (emptyEl) emptyEl.style.display = 'none';
  renderStatus();
  renderPagination();

  window.scrollTo({ top: 0, behavior: 'smooth' });

  try {
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`Сервер вернул ${res.status} ${res.statusText}`);

    const data  = await res.json();
    const items = Array.isArray(data) ? data : (data.results || []);
    totalCount  = data.count ?? items.length;
    prevUrl     = data.previous ?? null;
    nextUrl     = data.next ?? null;

    if (skelEl) skelEl.style.display = 'none';

    const isFiltering = !!(activeCat || searchQuery.trim());

    if (heroEl) {
      if (items.length && !isFiltering) {
        heroEl.style.display = '';
        renderHero(items[0]);
        renderGrid(items.slice(1), 1);
      } else {
        heroEl.style.display = 'none';
        renderGrid(items, 0);
      }
    } else {
      renderGrid(items, 0);
    }

    renderSidebar(items);
    renderStatus();
    renderPagination();

  } catch (err) {
    if (skelEl) skelEl.style.display = 'none';
    if (errBox) {
      errBox.style.display = '';
      const msgEl = $('errorMsg');
      if (msgEl) msgEl.textContent = err.message || 'Не удалось загрузить новости';
    }
    console.error('[fetchNews]', err);
  }
}

// ── Initial load ───────────────────────────────────────────────────────────
async function loadNews() {
  pageNum = 1;
  prevUrl = null;
  nextUrl = null;

  showLoader('Загрузка новостей…');

  // Fetch first news page + categories in parallel
  const newsPromise = fetch(buildNewsUrl(), { headers: { Accept: 'application/json' } });
  const catPromise  = fetch(API_URL + 'categories/', { headers: { Accept: 'application/json' } });

  const [newsRes, catRes] = await Promise.allSettled([newsPromise, catPromise]);

  // Process news
  if (newsRes.status === 'rejected' || !newsRes.value.ok) {
    hideLoader();
    $('skeleton').style.display = 'none';
    const errBox = $('errorBox');
    if (errBox) {
      errBox.style.display = '';
      $('errorMsg').textContent = newsRes.reason?.message || 'Не удалось загрузить новости';
    }
    return;
  }

  const newsData  = await newsRes.value.json();
  const items     = Array.isArray(newsData) ? newsData : (newsData.results || []);
  totalCount      = newsData.count ?? items.length;
  prevUrl         = newsData.previous ?? null;
  nextUrl         = newsData.next ?? null;

  // Build categories: try API first, fall back to extraction from news
  let cats = [];
  if (catRes.status === 'fulfilled' && catRes.value.ok) {
    const catData = await catRes.value.json();
    const catList = Array.isArray(catData) ? catData : (catData.results || []);
    cats = catList.map(c => ({ name: c.name, slug: c.slug || slugify(c.name) })).filter(c => c.name);
  }
  if (!cats.length) cats = extractCategories(items);

  renderHeaderNav(cats);
  renderCatFilters(cats);
  renderSidebarCats(cats);
  renderSidebar(items);

  $('skeleton').style.display = 'none';

  const heroEl = $('heroSection');
  if (items.length) {
    if (heroEl) { heroEl.style.display = ''; renderHero(items[0]); }
    renderGrid(items.slice(1), 1);
  } else {
    if (heroEl) heroEl.style.display = 'none';
    renderGrid([], 0);
  }

  renderStatus();
  renderPagination();
  hideLoader();
}

// ─────────────────────────────────────────────────────────────────────────
// DETAIL PAGE
// ─────────────────────────────────────────────────────────────────────────

function renderArticle(item) {
  const img   = getImage(item);
  const cat   = getCategoryName(item);
  const color = catColorFor(cat);

  document.title = `${item.title || 'Статья'} — Новости Ангрена`;

  $('articleView').innerHTML = `
    <div class="article-container">
      <nav class="article-breadcrumb">
        <a href="index.html">Главная</a>
        ${cat ? `<span class="breadcrumb-sep">›</span>
                 <span style="color:${color}">${escHtml(cat)}</span>` : ''}
      </nav>

      ${img ? `
        <div class="article-image-wrap">
          <img src="${escHtml(img)}" alt="${escHtml(item.title || '')}" loading="eager"
               onerror="this.closest('.article-image-wrap').remove()" />
        </div>` : ''}

      <div class="article-content-wrap">
        ${cat ? `<span class="article-badge" style="background:${color}">${escHtml(cat)}</span>` : ''}
        <h1 class="article-title">${escHtml(item.title || 'Без заголовка')}</h1>
        <div class="article-meta">
          <time>${escHtml(formatDate(item.created_at || item.published_at))}</time>
          <span class="meta-dot">·</span>
        </div>
        <hr class="article-divider" />
        <div class="article-body">${contentToHtml(item.content)}</div>
        <footer class="article-footer">
          <a class="btn-back" href="index.html">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true">
              <polyline points="15 18 9 12 15 6"/>
            </svg>
            К новостям
          </a>
        </footer>
      </div>
    </div>`;
}

async function loadRelated(currentId) {
  try {
    const res = await fetch(API_URL + 'news/', { headers: { Accept: 'application/json' } });
    if (!res.ok) return;
    const data = await res.json();
    const all  = Array.isArray(data) ? data : (data.results || []);
    const items = all.filter(item => String(item.id) !== String(currentId)).slice(0, 3);
    if (!items.length) return;
    $('relatedGrid').innerHTML = items.map((item, i) => cardHtml(item, i)).join('');
    $('relatedGrid').querySelectorAll('.news-card').forEach((card, i) => {
      const id   = items[i]?.id;
      const slug = items[i]?.slug;
      if (id || slug) card.addEventListener('click', e => {
        if (!e.target.closest('a')) {
          window.location.href = slug
            ? `news.html?slug=${encodeURIComponent(slug)}`
            : `news.html?id=${id}`;
        }
      });
    });
    $('relatedSection').style.display = '';
  } catch {}
}

async function loadArticle() {
  const params = new URLSearchParams(location.search);
  const slug   = params.get('slug');
  const id     = params.get('id');

  if (!slug && !id) {
    $('articleSkeleton').style.display = 'none';
    $('errorBox').style.display = '';
    $('errorMsg').textContent = 'Не указан ID или slug новости';
    return;
  }

  showLoader('Загрузка статьи…');

  const skelEl = $('articleSkeleton');
  const viewEl = $('articleView');
  const errBox = $('errorBox');

  skelEl.style.display = 'none';
  viewEl.style.display = 'none';
  errBox.style.display = 'none';

  const endpoint = slug
    ? `${API_URL}news/${encodeURIComponent(slug)}/`
    : `${API_URL}news/${encodeURIComponent(id)}/`;

  try {
    let res = await fetch(endpoint, { headers: { Accept: 'application/json' } });

    if (!res.ok && slug && id) {
      res = await fetch(`${API_URL}news/${encodeURIComponent(id)}/`, {
        headers: { Accept: 'application/json' },
      });
    }

    if (res.status === 404) throw new Error('Новость не найдена');
    if (!res.ok) throw new Error(`Сервер вернул ${res.status} ${res.statusText}`);

    const item = await res.json();
    viewEl.style.display = '';
    renderArticle(item);
    hideLoader();
    loadRelated(item.id);

  } catch (err) {
    errBox.style.display = '';
    $('errorMsg').textContent = err.message || 'Не удалось загрузить статью';
    hideLoader();
    console.error('[Article]', err);
  }
}

// ─────────────────────────────────────────────────────────────────────────
// INIT
// ─────────────────────────────────────────────────────────────────────────
// PAGE LOADER
// ─────────────────────────────────────────────────────────────────────────

let _ldrTimer = null;
let _ldrPct   = 0;

function _ldrStep() {
  if (_ldrPct < 82) {
    _ldrPct = Math.min(82, _ldrPct + Math.random() * 11 + 2);
    const bar = $('loaderBar');
    if (bar) bar.style.width = _ldrPct + '%';
    _ldrTimer = setTimeout(_ldrStep, 200 + Math.random() * 300);
  }
}

function showLoader(status = 'Загрузка…') {
  const el = $('pageLoader');
  if (!el) return;
  el.classList.remove('ldr-out', 'ldr-hidden');
  const st = $('loaderStatus');
  if (st) st.textContent = status;
  _ldrPct = 0;
  const bar = $('loaderBar');
  if (bar) bar.style.width = '0%';
  clearTimeout(_ldrTimer);
  _ldrTimer = setTimeout(_ldrStep, 60);
}

function hideLoader() {
  clearTimeout(_ldrTimer);
  const bar = $('loaderBar');
  if (bar) { bar.style.width = '100%'; }
  const el = $('pageLoader');
  if (!el) return;
  setTimeout(() => {
    el.classList.add('ldr-out');
    el.addEventListener('transitionend', () => el.classList.add('ldr-hidden'), { once: true });
  }, 260);
}

// ─────────────────────────────────────────────────────────────────────────

function initCommon() {
  btnTheme    = $('btnTheme');
  btnEye      = $('btnEye');
  btnFontUp   = $('btnFontUp');
  btnFontDown = $('btnFontDown');
  iconSun     = $('iconSun');
  iconMoon    = $('iconMoon');

  applyTheme(store.get('theme') === 'dark');
  applyEye(store.get('eye') === 'on');
  applyFont(parseInt(store.get('font', '0'), 10) || 0);

  btnTheme?.addEventListener('click', toggleTheme);
  btnEye?.addEventListener('click', toggleEye);
  btnFontUp?.addEventListener('click', () => { applyFont(fontLevel + 1); store.set('font', fontLevel); });
  btnFontDown?.addEventListener('click', () => { applyFont(fontLevel - 1); store.set('font', fontLevel); });
}

function initIndex() {
  loadExchangeRates();

  const btnSearch   = $('btnSearch');
  const searchPanel = $('searchPanel');
  const searchInput = $('searchInput');
  const searchClear = $('searchClear');
  const searchClose = $('searchClose');

  // Search panel toggle
  btnSearch?.addEventListener('click', () => {
    const open = searchPanel.classList.toggle('is-open');
    searchPanel.setAttribute('aria-hidden', String(!open));
    if (open) setTimeout(() => searchInput?.focus(), 50);
  });

  searchClose?.addEventListener('click', () => {
    searchPanel.classList.remove('is-open');
    searchPanel.setAttribute('aria-hidden', 'true');
    if (searchInput) searchInput.value = '';
    searchClear?.classList.remove('visible');
    if (searchQuery) { searchQuery = ''; pageNum = 1; fetchNews(buildNewsUrl()); }
  });

  // Debounced server-side search
  const debouncedFetch = debounce(() => {
    pageNum = 1;
    prevUrl = null;
    nextUrl = null;
    fetchNews(buildNewsUrl());
  }, 400);

  searchInput?.addEventListener('input', () => {
    searchQuery = searchInput.value.trim();
    searchClear?.classList.toggle('visible', !!searchQuery);
    debouncedFetch();
  });

  searchClear?.addEventListener('click', () => {
    searchQuery = '';
    if (searchInput) searchInput.value = '';
    searchClear.classList.remove('visible');
    searchInput?.focus();
    pageNum = 1;
    fetchNews(buildNewsUrl());
  });

  // Pagination
  $('paginPrev')?.addEventListener('click', () => {
    if (!prevUrl) return;
    pageNum--;
    fetchNews(prevUrl);
  });
  $('paginNext')?.addEventListener('click', () => {
    if (!nextUrl) return;
    pageNum++;
    fetchNews(nextUrl);
  });

  $('btnRetry')?.addEventListener('click', loadNews);
  loadNews();
}

function initDetail() {
  $('btnRetry')?.addEventListener('click', loadArticle);
  loadArticle();
}

// ── Bootstrap ──────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  initCommon();
  if ($('newsGrid'))    initIndex();
  if ($('articleView')) initDetail();
});
