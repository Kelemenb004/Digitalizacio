/* ============================================================
   DIGITÁLIS HANGARCHÍVUM – app.js  (v2 – valódi lectures.json)
   Mezők: path, eloado, datum, ido, lectio, textus, megjegyzes,
          cim, kategoria, evkor, hossz_sec, tipus
   ============================================================ */

'use strict';

/* ---------- Állapot ---------- */
const state = {
  lectures:          [],       // összes felvétel (shuffle-kulccsal kiegészítve)
  filtered:          [],       // szűrt + rendezett lista
  current:           null,     // éppen lejátszott felvétel (path alapján azonosítjuk)
  isPlaying:         false,
  volume:            CONFIG.DEFAULT_VOLUME,
  showFavOnly:       false,
  favorites:         new Set(),
  seasonalHasContent: false,
};

/* ---------- DOM-referenciák ---------- */
let dom = {};

function cacheDOM() {
  const g = id => document.getElementById(id);
  dom = {
    searchInput:     g('searchInput'),
    searchBtn:       g('searchBtn'),
    categoryFilter:  g('categoryFilter'),
    speakerFilter:   g('speakerFilter'),
    yearFilter:      g('yearFilter'),
    igehelyFilter:   g('igehelyFilter'),
    sortSelect:      g('sortSelect'),
    favToggle:       g('favToggle'),
    filterReset:     g('filterReset'),
    resultsCount:    g('resultsCount'),
    statTotal:       g('statTotal'),
    statHours:       g('statHours'),
    statSpeakers:    g('statSpeakers'),
    statCategories:  g('statCategories'),
    grid:            g('lectureGrid'),
    loadMoreBtn:     g('loadMoreBtn'),
    emptyState:      g('emptyState'),
    loadingState:    g('loadingState'),
    errorState:      g('errorState'),
    errorMsg:        g('errorMsg'),
    seasonalSection: g('seasonalSection'),
    seasonalTitle:   g('seasonalTitle'),
    seasonalGrid:    g('seasonalGrid'),
    randomBtn:       g('randomBtn'),
    bgImage:         g('bgImage'),
    bgOverlay:       g('bgOverlay'),
    player:          g('audioPlayer'),
    audio:           g('audioElement'),
    playerTitle:     g('playerTitle'),
    playerSpeaker:   g('playerSpeaker'),
    playBtn:         g('playBtn'),
    skipBack:        g('skipBack'),
    skipFwd:         g('skipFwd'),
    speedSelect:     g('speedSelect'),
    progressBar:     g('progressBar'),
    timeCurrent:     g('timeCurrent'),
    timeTotal:       g('timeTotal'),
    volumeSlider:    g('volumeSlider'),
    playerShare:     g('playerShare'),
    playerClose:     g('playerClose'),
    playerError:     g('playerError'),
    themeToggle:     g('themeToggle'),
    themeColor:      document.querySelector('meta[name="theme-color"]'),
    playerInfo:      g('audioPlayer') ? document.querySelector('.player-info') : null,
  };
}

/* ---------- Inicializálás ---------- */
document.addEventListener('DOMContentLoaded', () => {
  cacheDOM();
  initTheme();
  loadFavorites();
  restoreVolume();
  restoreSpeed();
  setupEventListeners();
  initBackground();
  initHeroBackground();
  if (!dom.grid) eloadoiKartyak();   // igehirdetői oldal: a generált kártyák a közös lejátszót használják
  loadLectures();
});

/* ---------- Adatbetöltés ---------- */
async function loadLectures() {
  try {
    const res = await fetch('/lectures.json');
    if (!res.ok) throw new Error(`HTTP ${res.status} – ${res.statusText}`);
    const raw = await res.json();

    state.lectures = raw.map(l => ({ ...l, _rand: Math.random() }));

    if (!dom.grid) {
      if (state.current) {   // a kártya adataiból indult: most már teljes adat (kategória, sorozat)
        state.current = state.lectures.find(l => l.path === state.current.path) || state.current;
        updatePexView(); pexSorozatFrissit(); mediaSessionMetaadat();
      }
      eloadoiHash();
      return;
    }   // igehirdetői oldal: csak a lejátszóhoz kell (sorozatok, megosztott link)

    populateFilters();
    updateStats();
    applyFilters();
    renderSeasonalRecommendations();
    handleUrlHash();

    dom.loadingState.classList.add('hidden');
  } catch (err) {
    if (!dom.grid) { console.warn('lectures.json:', err.message); return; }   // a kártyák így is lejátszhatók
    dom.loadingState.classList.add('hidden');
    dom.errorState.classList.remove('hidden');
    dom.errorMsg.textContent = `Nem sikerült betölteni az archívumot: ${err.message}`;
  }
}

/* ---------- Hero háttérkép – véletlenszerű választás ---------- */
const HERO_BACKGROUNDS = [
  'images/hero-kazetta-biblia.jpg',
  'images/hero-kazetta.jpg',
  'images/hero-1.jpg',
  'images/hero-2.jpg',
  'images/hero-3.jpg',
  'images/hero-4.jpg',
  'images/2b4a6b5b-53a9-45f3-b229-f348044ae02a.jpg',
  'images/6acb67bc-a5c1-4b85-9e49-481b9143d5e1.jpg',
  'images/a9b90fc1-820a-418e-ad18-3ea2c8ad491e.jpg',
];

function initHeroBackground() {
  const hero = document.querySelector('.hero');
  if (!hero) return;
  const src = HERO_BACKGROUNDS[Math.floor(Math.random() * HERO_BACKGROUNDS.length)];
  // Előtöltjük, hogy ne villanjon
  const img = new Image();
  img.onload = () => { hero.style.backgroundImage = `url('${src}')`; };
  img.onerror = () => { hero.style.backgroundImage = "url('images/hero-kazetta.jpg')"; }; // fallback
  img.src = src;
}

/* ---------- Háttérkép – "függöny mögötti" hatás ---------- */
function initBackground() {
  const cfg = CONFIG.BACKGROUND;
  if (!cfg || !cfg.enabled || !cfg.images || !cfg.images.length) return;

  const src = cfg.mode === 'random'
    ? cfg.images[Math.floor(Math.random() * cfg.images.length)]
    : cfg.images[0];

  if (!dom.bgImage) return;

  const testImg = new Image();
  testImg.onload = () => {
    dom.bgImage.style.backgroundImage = `url('${src}')`;
    if (cfg.blur) dom.bgImage.style.filter = `blur(${cfg.blur}) sepia(0.08)`;
    dom.bgImage.style.display = 'block';
  };
  testImg.onerror = () => {}; // nincs kép → a bézs alap marad
  testImg.src = src;
}

/* ---------- Témaváltó ---------- */
function initTheme() {
  const saved = localStorage.getItem('hangarchivum_theme');
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  applyTheme(saved === 'dark' || (!saved && prefersDark), false);

  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', e => {
    if (!localStorage.getItem('hangarchivum_theme')) applyTheme(e.matches, false);
  });
}

function applyTheme(dark, save = true) {
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  if (dom.themeToggle) dom.themeToggle.setAttribute('aria-label', dark ? 'Világos mód' : 'Sötét mód');
  if (dom.themeColor)  dom.themeColor.content = dark ? '#0E1A2E' : '#1B2E5C';
  if (save) localStorage.setItem('hangarchivum_theme', dark ? 'dark' : 'light');
}

function toggleTheme() {
  applyTheme(document.documentElement.dataset.theme !== 'dark');
}

/* ---------- Kedvencek ---------- */
function loadFavorites() {
  try {
    const saved = JSON.parse(localStorage.getItem('hangarchivum_favorites') || '[]');
    state.favorites = new Set(Array.isArray(saved) ? saved : []);
  } catch { state.favorites = new Set(); }
}

function saveFavorites() {
  localStorage.setItem('hangarchivum_favorites', JSON.stringify([...state.favorites]));
}

function toggleFavorite(path) {
  if (state.favorites.has(path)) {
    state.favorites.delete(path);
  } else {
    state.favorites.add(path);
  }
  saveFavorites();

  // Frissítjük az összes kártyát ahol ez a felvétel szerepel
  document.querySelectorAll(`.lecture-card`).forEach(card => {
    if (card.dataset.path !== path) return;
    const btn = card.querySelector('.card-star-btn');
    if (!btn) return;
    const isFav = state.favorites.has(path);
    btn.classList.toggle('is-favorite', isFav);
    btn.setAttribute('aria-label', isFav ? 'Kedvencből eltávolítás' : 'Kedvencekhez adás');
    btn.textContent = isFav ? '★' : '☆';
  });

  // Ha kedvenc-nézetben vagyunk, az eltávolítás után szűrünk
  if (state.showFavOnly) applyFilters();
}

/* ---------- Szűrők feltöltése ---------- */
function populateFilters() {
  const kategoriák = [...new Set(state.lectures.map(l => l.kategoria).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'hu'));
  const előadók    = [...new Set(state.lectures.map(l => l.eloado).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'hu'));

  appendOptions(dom.categoryFilter, kategoriák);
  appendOptions(dom.speakerFilter, előadók);

  // Év-szűrő feltöltése (a datum mezőkből, csökkenő sorrendben)
  const evek = [...new Set(state.lectures
    .map(l => (l.datum || '').slice(0, 4))
    .filter(ev => /^\d{4}$/.test(ev)))].sort((a, b) => b.localeCompare(a));
  if (dom.yearFilter) {
    evek.forEach(ev => {
      const opt = document.createElement('option');
      opt.value = ev; opt.textContent = ev;
      dom.yearFilter.appendChild(opt);
    });
  }
}

function appendOptions(select, values) {
  if (!select) return;
  values.forEach(val => {
    if (!val) return;
    const opt = document.createElement('option');
    opt.value = val;
    opt.textContent = val;
    select.appendChild(opt);
  });
}

/* ---------- Egymásra épülő (dependent) szűrők ---------- */
function refreshFilterOptions() {
  const selCat = dom.categoryFilter?.value || '';
  const selSpeaker = dom.speakerFilter?.value || '';

  // A kategória-lista azon felvételek alapján, amik az AKTUÁLIS előadó-szűrésnek megfelelnek
  // (de a kategória-szűrést figyelmen kívül hagyva, hogy a saját opcióit ne szűkítse önmagára)
  const catPool = state.lectures.filter(l => {
    if (selSpeaker && l.eloado !== selSpeaker) return false;
    return true;
  });
  const kategoriak = [...new Set(catPool.map(l => l.kategoria).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, 'hu'));

  // Az előadó-lista azon felvételek alapján, amik az AKTUÁLIS kategória-szűrésnek megfelelnek
  const speakerPool = state.lectures.filter(l => {
    if (selCat && l.kategoria !== selCat) return false;
    return true;
  });
  const eloadok = [...new Set(speakerPool.map(l => l.eloado).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, 'hu'));

  // Újratöltjük a kategória legördülőt (megőrizve a kiválasztott értéket ha még érvényes)
  rebuildSelect(dom.categoryFilter, kategoriak, selCat, 'Minden kategória');
  // Újratöltjük az előadó legördülőt
  rebuildSelect(dom.speakerFilter, eloadok, selSpeaker, 'Minden előadó');
}

function rebuildSelect(select, values, currentValue, allLabel) {
  if (!select) return;
  select.innerHTML = '';
  const allOpt = document.createElement('option');
  allOpt.value = '';
  allOpt.textContent = allLabel;
  select.appendChild(allOpt);

  values.forEach(val => {
    const opt = document.createElement('option');
    opt.value = val;
    opt.textContent = val;
    select.appendChild(opt);
  });

  // Ha a korábban kiválasztott érték még létezik, tartsuk meg; különben visszaáll "minden"-re
  if (currentValue && values.includes(currentValue)) {
    select.value = currentValue;
  } else {
    select.value = '';
  }
}

/* ---------- Statisztika ---------- */
function updateStats() {
  const totalSec   = state.lectures.reduce((s, l) => s + (l.hossz_sec || 0), 0);
  const totalHours = Math.round(totalSec / 3600);
  const speakers   = new Set(state.lectures.map(l => l.eloado).filter(Boolean)).size;
  const categories = new Set(state.lectures.map(l => l.kategoria).filter(Boolean)).size;

  if (dom.statTotal)      dom.statTotal.textContent      = state.lectures.length.toLocaleString('hu-HU');
  if (dom.statHours)      dom.statHours.textContent      = totalHours.toLocaleString('hu-HU');
  if (dom.statSpeakers)   dom.statSpeakers.textContent   = speakers;
  if (dom.statCategories) dom.statCategories.textContent = categories;
}

/* ---------- Szűrés és rendezés ---------- */
function applyFilters() {
  const q       = normalizeStr(dom.searchInput?.value || '');
  const { szoveg: qSzoveg, evMintak, honapMintak } = parseDatumKereses(dom.searchInput?.value || '');
  const yearSel = dom.yearFilter?.value || '';
  const igehely = normalizeStr(dom.igehelyFilter?.value || '');
  const cat     = dom.categoryFilter?.value || '';
  const speaker = dom.speakerFilter?.value || '';
  const sortMode = dom.sortSelect?.value || 'random';


  state.filtered = state.lectures.filter(l => {
    if (state.showFavOnly && !state.favorites.has(l.path)) return false;
    if (cat     && l.kategoria !== cat)  return false;
    if (speaker && l.eloado !== speaker) return false;

    if (igehely) {
      const hay = normalizeStr((l.lectio || '') + ' ' + (l.textus || ''));
      if (!hay.includes(igehely)) return false;
    }

    // Év-szűrő (hamburger-menüből)
    if (yearSel && (l.datum || '').slice(0, 4) !== yearSel) return false;

    // Okos kereső: év / év-hónap minta (a datum kezdődjön a mintával)
    if (evMintak.length) {
      const d = l.datum || '';
      if (!evMintak.some(m => d.startsWith(m))) return false;
    }
    // Okos kereső: önálló hónap-minta (bármely évből) - a datum 5-7. karaktere a hónap
    if (honapMintak.length) {
      const d = l.datum || '';
      if (d.length < 7 || !honapMintak.some(m => d.slice(4, 7) === m)) return false;
    }

    // Okos kereső: a maradék szöveg a megszokott mezőkben
    if (qSzoveg) {
      const hay = normalizeStr([l.cim, l.eloado, l.lectio, l.textus, l.megjegyzes].join(' '));
      if (!hay.includes(qSzoveg)) return false;
    }

    return true;
  });

  state.filtered = sortLectures(state.filtered, sortMode);
  renderLectures(state.filtered);
  updateSeasonalVisibility();
}

function isDefaultMode() {
  return (
    !(dom.searchInput?.value?.trim()) &&
    !(dom.igehelyFilter?.value?.trim()) &&
    !dom.categoryFilter?.value &&
    !dom.speakerFilter?.value &&
    !state.showFavOnly
  );
}

function updateSeasonalVisibility() {
  // Ünnepi filmsáv (videok.js): kereséskor/szűréskor elrejtjük, hogy a találatok feljebb kerüljenek
  document.getElementById('filmekSection')?.classList.toggle('filmek-szurt', !isDefaultMode());
  if (!dom.seasonalSection) return;
  if (state.seasonalHasContent && isDefaultMode()) {
    dom.seasonalSection.classList.remove('hidden');
  } else {
    dom.seasonalSection.classList.add('hidden');
  }
}

function sortLectures(arr, mode) {
  const copy = [...arr];
  switch (mode) {
    case 'date-desc': return copy.sort((a, b) => (b.datum || '').localeCompare(a.datum || ''));
    case 'date-asc':  return copy.sort((a, b) => (a.datum || '').localeCompare(b.datum || ''));
    case 'speaker':   return copy.sort((a, b) => (a.eloado || '').localeCompare(b.eloado || '', 'hu'));
    case 'duration-desc': return copy.sort((a, b) => (b.hossz_sec || 0) - (a.hossz_sec || 0));
    case 'duration-asc':  return copy.sort((a, b) => (a.hossz_sec || 0) - (b.hossz_sec || 0));
    default:          return copy.sort((a, b) => (a._rand || 0) - (b._rand || 0));
  }
}

function resetFilters() {
  if (dom.searchInput)    dom.searchInput.value    = '';
  if (dom.igehelyFilter)  dom.igehelyFilter.value  = '';
  if (dom.categoryFilter) dom.categoryFilter.value = '';
  if (dom.speakerFilter)  dom.speakerFilter.value   = '';
  if (dom.yearFilter)     dom.yearFilter.value      = '';

  state.showFavOnly = false;
  if (dom.favToggle) {
    dom.favToggle.classList.remove('is-active');
    dom.favToggle.setAttribute('aria-pressed', 'false');
    setFavToggleIcon('☆');
  }

  refreshFilterOptions();
  applyFilters();
}

/* ---------- Kártyák renderelése (első oldal) ---------- */
function renderLectures(lectures) {
  dom.grid.innerHTML = '';
  dom.resultsCount.textContent = lectures.length;

  if (lectures.length === 0) {
    dom.emptyState.classList.remove('hidden');
    if (dom.loadMoreBtn) dom.loadMoreBtn.classList.add('hidden');
    return;
  }
  dom.emptyState.classList.add('hidden');

  const slice = lectures.slice(0, CONFIG.INITIAL_PAGE_SIZE);
  const frag = document.createDocumentFragment();
  slice.forEach(l => frag.appendChild(createCard(l)));
  dom.grid.appendChild(frag);

  updateLoadMoreBtn(lectures.length, slice.length);
}

function updateLoadMoreBtn(total, shown) {
  if (!dom.loadMoreBtn) return;
  const remaining = total - shown;
  if (remaining <= 0) {
    dom.loadMoreBtn.classList.add('hidden');
  } else {
    dom.loadMoreBtn.classList.remove('hidden');
    const nextBatch = Math.min(CONFIG.PAGE_SIZE, remaining);
    dom.loadMoreBtn.textContent = `Tovább – még ${nextBatch} felvétel (${remaining} maradt)`;
  }
}

function loadMoreLectures() {
  const currentlyShown = dom.grid.children.length;
  const slice = state.filtered.slice(currentlyShown, currentlyShown + CONFIG.PAGE_SIZE);

  const frag = document.createDocumentFragment();
  slice.forEach(l => frag.appendChild(createCard(l)));
  dom.grid.appendChild(frag);

  const totalShown = currentlyShown + slice.length;
  updateLoadMoreBtn(state.filtered.length, totalShown);
}

/* ---------- Szezonális ajánlás ---------- */
const HONAPOK = [
  'januári','februári','márciusi','áprilisi','májusi','júniusi',
  'júliusi','augusztusi','szeptemberi','októberi','novemberi','decemberi',
];

function renderSeasonalRecommendations() {
  if (!dom.seasonalSection || !dom.seasonalGrid || !dom.seasonalTitle) return;

  const month = new Date().getMonth(); // 0-alapú

  const matching = state.lectures.filter(l => {
    if (!l.datum) return false;
    const d = new Date(l.datum);
    return !isNaN(d.getTime()) && d.getMonth() === month;
  });

  if (matching.length === 0) {
    state.seasonalHasContent = false;
    dom.seasonalSection.classList.add('hidden');
    return;
  }

  // 3–5 véletlenszerű felvétel
  const count = Math.min(matching.length, 3 + Math.floor(Math.random() * 3));
  const shuffled = [...matching].sort(() => Math.random() - 0.5);
  const picks = shuffled.slice(0, count);

  dom.seasonalTitle.textContent = 'Napi ajánló';

  dom.seasonalGrid.innerHTML = '';
  const frag = document.createDocumentFragment();
  picks.forEach(l => frag.appendChild(createCard(l)));
  dom.seasonalGrid.appendChild(frag);

  state.seasonalHasContent = true;
  dom.seasonalSection.classList.remove('hidden');
}

/* ---------- Kártyakészítés ---------- */
function createCard(lecture) {
  const isActive  = state.current?.path === lecture.path;
  const isPlaying = isActive && state.isPlaying;
  const isFav     = state.favorites.has(lecture.path);
  const isSpecial = lecture.tipus === 'kulonleges';

  const article = document.createElement('article');
  article.className = `lecture-card${isActive ? ' is-active' : ''}${isSpecial ? ' is-special' : ''}`;
  article.dataset.path = lecture.path;
  article.setAttribute('role', 'listitem');

  const duration    = formatTime(lecture.hossz_sec);
  const dateParts   = [];
  if (lecture.datum) dateParts.push(formatDate(lecture.datum));
  if (lecture.ido)   dateParts.push(lecture.ido);
  const dateStr     = dateParts.join(' ');

  const url    = audioUrl(lecture.path);
  const dlName = downloadFilename(lecture);

  const lectioHtml = lecture.lectio
    ? `<p class="card-igehely"><span class="igehely-label">Lectió:</span> ${renderIgehely(lecture.lectio)}</p>` : '';
  const textusHtml = lecture.textus
    ? `<p class="card-igehely"><span class="igehely-label">Textus:</span> ${renderIgehely(lecture.textus)}</p>` : '';
  const megjegyzesHtml = lecture.megjegyzes
    ? `<p class="card-megjegyzes">📌 ${escHtml(lecture.megjegyzes)}</p>` : '';
  const specialBadge   = isSpecial
    ? `<span class="card-badge-special">Különleges</span>` : '';

  article.innerHTML = `
    <div class="card-header">
      <span class="card-category ${kategoriaCls(lecture.kategoria)}">${escHtml(lecture.kategoria || '—')}</span>
      ${specialBadge}
      <span class="card-duration">${escHtml(duration)}</span>
    </div>
    <h2 class="card-title">${escHtml(lecture.cim || lecture.eloado || '—')}</h2>
    <p class="card-speaker">${
      lecture.eloado
        ? `<a class="card-speaker-link" href="/igehirdeto/${slugify(lecture.eloado)}/" title="${escHtml(lecture.eloado)} összes igehirdetése">${escHtml(lecture.eloado)}</a>`
        : 'Ismeretlen előadó'
    }</p>
    ${lectioHtml}${textusHtml}${megjegyzesHtml}
    <div class="card-footer">
      <div class="card-meta">
        ${dateStr ? `<span class="card-date">${escHtml(dateStr)}</span>` : ''}
      </div>
      <div class="card-actions">
        <button class="card-star-btn${isFav ? ' is-favorite' : ''}"
                aria-label="${isFav ? 'Kedvencből eltávolítás' : 'Kedvencekhez adás'}"
                title="${isFav ? 'Kedvencből eltávolítás' : 'Kedvencekhez adás'}">${isFav ? '★' : '☆'}</button>
        <button class="card-play-btn${isPlaying ? ' playing' : ''}"
                aria-label="${isPlaying ? 'Szünet' : 'Lejátszás'}: ${escHtml(lecture.cim || '')}">
          <span class="play-icon">${playIcon(isPlaying)}</span>
          <span>${isPlaying ? 'Szünet' : 'Lejátszás'}</span>
        </button>
        <button class="card-download-btn"
                title="Letöltés: ${escHtml(lecture.cim || '')}"
                aria-label="Letöltés: ${escHtml(lecture.cim || '')}">⬇ Letöltés</button>
        <button class="card-share-btn"
                title="Megosztás: ${escHtml(lecture.cim || '')}"
                aria-label="Megosztás: ${escHtml(lecture.cim || '')}">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="13" height="13" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>
          Megosztás
        </button>
      </div>
    </div>
  `;

  article.querySelector('.card-play-btn').addEventListener('click', () => toggleLecture(lecture));
  article.querySelector('.card-star-btn').addEventListener('click', () => toggleFavorite(lecture.path));
  const dlBtn = article.querySelector('.card-download-btn');
  dlBtn.addEventListener('click', () => downloadLecture(lecture, dlBtn));
  const shareBtn = article.querySelector('.card-share-btn');
  shareBtn.addEventListener('click', () => shareLecture(lecture, shareBtn));
  return article;
}

/* ---------- Igehirdetői oldalak (igehirdeto_generator.py) ----------
   A kártyák statikusak (SEO), a lejátszás a közös lejátszóval megy: mini-sáv, nagy nézet,
   sorozatléptetés, hangerő, megosztás – ugyanúgy, mint a főoldalon. */
function kartyaFelvetel(card) {
  const path = card.dataset.path;
  // amíg a lectures.json nem érkezett meg, a kártya adataiból (kategória, idő nélkül)
  return state.lectures.find(l => l.path === path) || {
    path, cim: card.dataset.title || '', eloado: card.dataset.speaker || '',
    lectio: card.dataset.lectio || '', textus: card.dataset.textus || '', datum: card.dataset.datum || '',
  };
}
function eloadoiKartyak() {
  document.querySelectorAll('.lecture-card[data-path]').forEach(card => {
    const path = card.dataset.path;
    card.querySelector('.card-play-btn')?.addEventListener('click', () => toggleLecture(kartyaFelvetel(card)));
    const star = card.querySelector('.card-star-btn');
    if (star) {
      const fav = state.favorites.has(path);
      star.classList.toggle('is-favorite', fav);
      star.textContent = fav ? '★' : '☆';
      star.setAttribute('aria-label', fav ? 'Kedvencből eltávolítás' : 'Kedvencekhez adás');
      star.addEventListener('click', () => toggleFavorite(path));
    }
    const dl = card.querySelector('.card-download-btn');
    if (dl) dl.addEventListener('click', e => { e.preventDefault(); downloadLecture(kartyaFelvetel(card), dl); });
    const sh = card.querySelector('.card-share-btn');
    if (sh) sh.addEventListener('click', () => shareLecture(kartyaFelvetel(card), sh));
  });
}
function eloadoiHash() {
  if (!location.hash.startsWith('#felvetel=')) return;
  try {
    const card = findCard(decodeURIComponent(location.hash.slice('#felvetel='.length)));
    if (!card) return;
    startPlaying(kartyaFelvetel(card));
    requestAnimationFrame(() => {
      scrollCardIntoView(card);
      card.classList.add('just-shared');
      setTimeout(() => card.classList.remove('just-shared'), 2600);
    });
  } catch {}
}

/* ---------- Audio URL és letöltési fájlnév ---------- */
function audioUrl(path) {
  // A / jeleket megtartjuk, a szegmenseket külön kódoljuk
  return CONFIG.R2_BASE_URL + '/' + path.split('/').map(encodeURIComponent).join('/');
}

function downloadFilename(lecture) {
  const slug = s => (s || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 35);
  const parts = [slug(lecture.eloado), lecture.datum || '', slug(lecture.cim)].filter(Boolean);
  return parts.join('_') + '.mp3';
}

/* ---------- Lejátszóvezérlés ---------- */
function toggleLecture(lecture) {
  if (state.current?.path === lecture.path) {
    togglePlayPause();
    return;
  }
  startPlaying(lecture);
}

function startPlaying(lecture) {
  state.current = lecture;
  clearPlayerError();

  dom.audio.src = audioUrl(lecture.path);
  dom.audio.volume = state.volume;
  if (dom.speedSelect) dom.audio.playbackRate = parseFloat(dom.speedSelect.value);

  const titleText   = lecture.cim || lecture.eloado || '—';
  const igehelyek   = [lecture.lectio, lecture.textus].filter(Boolean).join(' · ');
  const speakerText = [lecture.eloado, igehelyek].filter(Boolean).join(' – ');

  dom.playerTitle.textContent   = titleText;
  dom.playerSpeaker.textContent = speakerText || '—';
  dom.player.classList.remove('hidden');

  dom.audio.play().catch(err => {
    // AbortError: egy új lejátszás megszakította az előzőt (gyors váltás) - ártalmatlan.
    if (err.name === 'AbortError') return;
    // NotAllowedError: a böngésző interakció előtt nem indít hangot (pl. megosztott linkből
    // érkezéskor). Ez NEM hiba - a felhasználó a Lejátszás gombbal elindítja. Ne írjunk hibát.
    if (err.name === 'NotAllowedError') return;
    console.warn('Lejátszási hiba:', err.message);
    showPlayerError('A felvétel most nem indítható el. Próbáld meg újra.');
  });

  history.replaceState(null, '', '#felvetel=' + encodeURIComponent(lecture.path));
  updateCardStates();
  updatePexView();
  pexSorozatFrissit();
  kovetkezoElrejt();
  mediaSessionMetaadat();
}

function togglePlayPause() {
  if (!state.current) return;
  if (state.isPlaying) {
    dom.audio.pause();
  } else {
    dom.audio.play().catch(() => {});
  }
}

function stopPlayer() {
  dom.audio.pause();
  dom.audio.src = '';
  state.current  = null;
  state.isPlaying = false;
  dom.player.classList.add('hidden');
  tekeres.aktiv = null;
  dom.progressBar.value = 0;
  if (dom.pexProgress) dom.pexProgress.value = 0;
  updateProgressBarStyle(0);
  dom.timeCurrent.textContent  = '0:00';
  if (dom.pexTimeCurrent) dom.pexTimeCurrent.textContent = '0:00';
  dom.timeTotal.textContent    = '0:00';
  history.replaceState(null, '', location.pathname + location.search);
  updateCardStates();
  closePex();
  kovetkezoElrejt();
  toltesJelzes();
  (dom.reszGombok || []).forEach(b => { b.hidden = true; });
  if ('mediaSession' in navigator) {
    try { navigator.mediaSession.metadata = null; navigator.mediaSession.playbackState = 'none'; } catch {}
  }
}

function updateCardStates() {
  document.querySelectorAll('.lecture-card').forEach(card => {
    const path      = card.dataset.path;
    const isActive  = state.current?.path === path;
    const isPlaying = isActive && state.isPlaying;

    card.classList.toggle('is-active', isActive);

    const btn = card.querySelector('.card-play-btn');
    if (btn) {
      btn.classList.toggle('playing', isPlaying);
      btn.setAttribute('aria-label',
        `${isPlaying ? 'Szünet' : 'Lejátszás'}: ${state.current?.cim ?? ''}`);
      btn.querySelector('.play-icon').innerHTML = playIcon(isPlaying);
      btn.querySelector('span:last-child').textContent = isPlaying ? 'Szünet' : 'Lejátszás';
    }
  });

  dom.playBtn.innerHTML = state.isPlaying ? pauseIcon() : playIconLarge();
  dom.playBtn.setAttribute('aria-label', state.isPlaying ? 'Szünet' : 'Lejátszás');
}

/* ---------- Véletlen igehirdetés ---------- */
function playRandomLecture() {
  // A random a TELJES aktuális listából választ (szűrt lista, vagy ha nincs szűrő, az összes).
  const pool = state.filtered.length > 0 ? state.filtered : state.lectures.slice();
  if (!pool.length) return;

  const pick = pool[Math.floor(Math.random() * pool.length)];

  // A pick-et a lista ÉLÉRE emeljük, hogy a tetején jelenjen meg - így NEM kell több száz
  // kártyát betölteni a mélyből (ez fagyasztotta meg a telefont). A többi elem sorrendje marad.
  state.filtered = [pick, ...pool.filter(l => l.path !== pick.path)];

  // Újrarenderelés az első adaggal (a pick lesz az első kártya).
  renderLectures(state.filtered);

  startPlaying(pick);

  // Görgessünk a lap tetejére (a pick ott az első kártya) és emeljük ki.
  requestAnimationFrame(() => {
    const card = findCard(pick.path);
    if (card) {
      scrollCardIntoView(card);
      card.classList.add('just-shared');
      setTimeout(() => card.classList.remove('just-shared'), 2600);
    }
  });
}

function findCard(path) {
  return [...document.querySelectorAll('.lecture-card')].find(c => c.dataset.path === path) || null;
}

/* ---------- Audio esemény-figyelők ---------- */
function setupAudioListeners() {
  dom.audio.addEventListener('play', () => {
    state.isPlaying = true;
    updateCardStates();
    updatePexPlayIcon();
    clearPlayerError();
  });

  dom.audio.addEventListener('playing', () => {
    clearPlayerError();
  });

  dom.audio.addEventListener('pause', () => {
    state.isPlaying = false;
    updateCardStates();
    updatePexPlayIcon();
  });

  dom.audio.addEventListener('ended', () => {
    state.isPlaying = false;
    pozicioMegjelenites(100);
    updateCardStates();
  });

  dom.audio.addEventListener('timeupdate', () => {
    if (!dom.audio.duration) return;
    // Húzás közben és amíg az ugrás folyamatban van, nem írjuk felül a csúszkát
    // (különben a pöcök visszaugrana az ujj/egér alól).
    if (tekeres.aktiv || dom.audio.seeking) return;
    pozicioMegjelenites((dom.audio.currentTime / dom.audio.duration) * 100);
  });

  dom.audio.addEventListener('loadedmetadata', () => {
    dom.timeTotal.textContent = formatTime(dom.audio.duration);
    if (dom.pexTimeTotal) dom.pexTimeTotal.textContent = formatTime(dom.audio.duration);
  });

  // Töltés-jelzés (forgó kör a play gombon), egyenletes sáv, Media Session, sorozat következő része
  ['waiting', 'playing', 'canplay', 'seeking', 'seeked', 'pause', 'play', 'loadstart', 'emptied', 'error', 'stalled']
    .forEach(ev => dom.audio.addEventListener(ev, toltesJelzes));
  dom.audio.addEventListener('playing', simaSavIndit);
  dom.audio.addEventListener('progress', () => {             // a betöltött rész kijelzése szünet alatt is
    if (!state.isPlaying && !tekeres.aktiv) updateProgressBarStyle(parseFloat(dom.progressBar.value) || 0);
  });
  ['loadedmetadata', 'seeked', 'ratechange', 'play', 'pause'].forEach(ev => dom.audio.addEventListener(ev, mediaSessionPozicio));
  ['play', 'pause'].forEach(ev => dom.audio.addEventListener(ev, mediaSessionAllapot));
  dom.audio.addEventListener('ended', sorozatVegen);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) simaSavIndit(); });

  dom.audio.addEventListener('error', () => {
    // Csak akkor jelezzünk, ha tényleg van forrás és az nem tölthető be
    if (dom.audio.src && dom.audio.src !== window.location.href && dom.audio.networkState === HTMLMediaElement.NETWORK_NO_SOURCE) {
      showPlayerError('A hangfájl most nem tölthető be. Ellenőrizd az internetkapcsolatot, vagy próbáld később.');
    }
  });
}

/* ===== NAGY LEJÁTSZÓ NÉZET – logika ===== */
// Elv: NINCS külön lejátszó. A nagy nézet ugyanazt az #audioElement-et és state.current-et
// használja, mint a mini-sáv. A nagy nézet vezérlői ugyanazokat a függvényeket hívják.
// Csak a MEGJELENÍTÉST kell szinkronban tartani (updatePexView).

function cachePexDom() {
  dom.pex            = document.getElementById('playerExpanded');
  dom.pexCollapse    = document.getElementById('pexCollapse');
  dom.pexCategory    = document.getElementById('pexCategory');
  dom.pexTitle       = document.getElementById('pexTitle');
  dom.pexSpeaker     = document.getElementById('pexSpeaker');
  dom.pexIgehely     = document.getElementById('pexIgehely');
  dom.pexDate        = document.getElementById('pexDate');
  dom.pexProgress    = document.getElementById('pexProgress');
  dom.pexTimeCurrent = document.getElementById('pexTimeCurrent');
  dom.pexTimeTotal   = document.getElementById('pexTimeTotal');
  dom.pexPlay        = document.getElementById('pexPlay');
  dom.pexSkipBack    = document.getElementById('pexSkipBack');
  dom.pexSkipFwd     = document.getElementById('pexSkipFwd');
  dom.pexSpeed       = document.getElementById('pexSpeed');
  dom.pexShare       = document.getElementById('pexShare');
  dom.pexDownload    = document.getElementById('pexDownload');
  // Sorozat: „⏮ Előző rész / Következő rész ⏭” – a fő vezérlősorban (nagy nézet) és a mini-sávon (gépen)
  const RESZ_IKON = {
    '-1': '<svg viewBox="0 0 24 24" fill="currentColor" width="22" height="22" aria-hidden="true"><rect x="4" y="5" width="2.6" height="14" rx="1"/><polygon points="20,5 20,19 8.5,12"/></svg>',
    '1':  '<svg viewBox="0 0 24 24" fill="currentColor" width="22" height="22" aria-hidden="true"><rect x="17.4" y="5" width="2.6" height="14" rx="1"/><polygon points="4,5 4,19 15.5,12"/></svg>',
  };
  const reszGomb = (osztaly, irany, felirat) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = osztaly; b.dataset.irany = irany; b.hidden = true;
    b.innerHTML = RESZ_IKON[irany] + (felirat ? `<span class="pex-ctrl-label">${felirat}</span>` : '');
    b.addEventListener('click', () => {
      const x = sorozatSzomszed(state.current, +irany);
      if (x) { rezges(); startPlaying(x); }
    });
    return b;
  };
  const vezerlok = dom.pex && dom.pex.querySelector('.pex-controls');
  if (vezerlok && !document.getElementById('pexElozoResz')) {
    const e = reszGomb('pex-ctrl pex-resz', '-1', 'Előző rész'); e.id = 'pexElozoResz';
    const k = reszGomb('pex-ctrl pex-resz', '1', 'Következő rész'); k.id = 'pexKovResz';
    vezerlok.prepend(e); vezerlok.append(k);
  }
  const mini = document.querySelector('.player-controls');
  if (mini && !document.getElementById('miniElozoResz')) {
    const e = reszGomb('ctrl-btn mini-resz', '-1'); e.id = 'miniElozoResz';
    const k = reszGomb('ctrl-btn mini-resz', '1');  k.id = 'miniKovResz';
    mini.prepend(e); mini.append(k);
  }
  dom.reszGombok = [...document.querySelectorAll('#pexElozoResz, #pexKovResz, #miniElozoResz, #miniKovResz')];
}

function openPex() {
  if (!dom.pex || !state.current) return;
  updatePexView();
  dom.pex.classList.add('open');
  dom.pex.setAttribute('aria-hidden', 'false');
  document.body.classList.add('pex-open');
}
function closePex() {
  if (!dom.pex) return;
  dom.pex.classList.remove('open');
  dom.pex.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('pex-open');
}

// A nagy nézet tartalmának feltöltése az aktuális felvételből
function updatePexView() {
  const l = state.current;
  if (!l || !dom.pex) return;

  if (dom.pexCategory) {
    dom.pexCategory.textContent = l.kategoria || '';
    dom.pexCategory.style.display = l.kategoria ? '' : 'none';
  }
  if (dom.pexTitle)   dom.pexTitle.textContent = l.cim || l.eloado || '—';
  if (dom.pexSpeaker) {
    dom.pexSpeaker.innerHTML = l.eloado
      ? `<a href="/igehirdeto/${slugify(l.eloado)}/">${escHtml(l.eloado)}</a>`
      : 'Ismeretlen előadó';
  }
  if (dom.pexIgehely) {
    const parts = [];
    if (l.lectio) parts.push(`<span class="igehely-label">Lectió:</span> ${renderIgehely(l.lectio)}`);
    if (l.textus) parts.push(`<span class="igehely-label">Textus:</span> ${renderIgehely(l.textus)}`);
    dom.pexIgehely.innerHTML = parts.join('<br>');
    dom.pexIgehely.style.display = parts.length ? '' : 'none';
  }
  if (dom.pexDate) {
    const dp = [];
    if (l.datum) dp.push(formatDate(l.datum));
    if (l.ido)   dp.push(l.ido);
    dom.pexDate.textContent = dp.join(' · ');
  }
  pexSzinezes(l);
  pexSorozatFrissit();
  updatePexPlayIcon();
}

function updatePexPlayIcon() {
  if (!dom.pexPlay) return;
  if (dom.pex) dom.pex.classList.toggle('szol', state.isPlaying);   // a borító finoman „kinyílik” lejátszáskor
  dom.pexPlay.classList.toggle('is-playing', state.isPlaying);
  dom.pexPlay.setAttribute('aria-label', state.isPlaying ? 'Szünet' : 'Lejátszás');
  dom.pexPlay.innerHTML = state.isPlaying
    ? '<svg viewBox="0 0 24 24" fill="currentColor" width="34" height="34" aria-hidden="true"><rect x="5" y="3" width="5" height="18" rx="1.2"/><rect x="14" y="3" width="5" height="18" rx="1.2"/></svg>'
    : '<svg viewBox="0 0 24 24" fill="currentColor" width="34" height="34" aria-hidden="true"><polygon points="6,3 21,12 6,21"/></svg>';
}

function setupExpandedPlayer() {
  cachePexDom();
  if (!dom.pex) return;

  // --- Nyitás: (1) a mini-sáv info-részére kattintva, (2) a felfelé-nyíl gombbal ---
  const expandBtn = document.getElementById('playerExpandBtn');
  if (expandBtn) expandBtn.addEventListener('click', openPex);
  if (dom.playerInfo) {
    dom.playerInfo.classList.add('is-expandable');
    dom.playerInfo.addEventListener('click', openPex);
  }

  // --- Zárás: a lehúzó fogantyú/nyíl ---
  if (dom.pexCollapse) dom.pexCollapse.addEventListener('click', closePex);

  // --- Esc zár ---
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && dom.pex.classList.contains('open')) { e.preventDefault(); closePex(); }
  });

  // --- (3) Húzás-gesztusok ---
  // a) A MINI-sávon FELFELÉ húzás -> nyit
  attachSwipe(dom.player, {
    onUp: () => { if (!dom.pex.classList.contains('open')) openPex(); }
  });
  // b) A NAGY nézeten LEFELÉ húzás -> zár (csak ha a tetejénél vagyunk, hogy ne ütközzön a görgetéssel)
  pexHuzas();   // a nagy nézet az ujjal együtt mozog lefelé, és rugalmasan zár / visszapattan

  // --- A nagy nézet vezérlői ugyanazokat a függvényeket hívják, mint a mini-sáv ---
  if (dom.pexPlay)     dom.pexPlay.addEventListener('click', () => { rezges(); togglePlayPause(); });
  if (dom.pexSkipBack) dom.pexSkipBack.addEventListener('click', () => {
    rezges();
    dom.audio.currentTime = Math.max(0, dom.audio.currentTime - CONFIG.SKIP_SECONDS);
  });
  if (dom.pexSkipFwd)  dom.pexSkipFwd.addEventListener('click', () => {
    rezges();
    if (dom.audio.duration) dom.audio.currentTime = Math.min(dom.audio.duration, dom.audio.currentTime + CONFIG.SKIP_SECONDS);
  });
  tekeroCsuszka(dom.pexProgress);
  if (dom.pexSpeed) dom.pexSpeed.addEventListener('change', () => {
    dom.audio.playbackRate = parseFloat(dom.pexSpeed.value);
    if (dom.speedSelect) dom.speedSelect.value = dom.pexSpeed.value; // szinkron a mini-sávval
  });
  if (dom.pexShare)    dom.pexShare.addEventListener('click', () => {
    if (state.current) shareLecture(state.current, dom.pexShare);
  });
  if (dom.pexDownload) dom.pexDownload.addEventListener('click', () => {
    if (state.current) downloadLecture(state.current);
  });
}

// Egyszerű swipe-detektor (touch). onUp/onDown callbackek.
function attachSwipe(el, { onUp, onDown } = {}) {
  if (!el) return;
  let startY = null, startX = null, moved = false;
  el.addEventListener('touchstart', e => {
    // Csúszkán (tekerés, hangerő) indított érintés nem gesztus – ne nyissa/zárja a lejátszót.
    if (e.target.closest && e.target.closest('input[type="range"]')) { startY = startX = null; return; }
    startY = e.touches[0].clientY; startX = e.touches[0].clientX; moved = false;
  }, { passive: true });
  el.addEventListener('touchmove', e => {
    if (startY === null) return;
    const dy = e.touches[0].clientY - startY;
    const dx = e.touches[0].clientX - startX;
    if (Math.abs(dy) > 8 || Math.abs(dx) > 8) moved = true;
  }, { passive: true });
  el.addEventListener('touchend', e => {
    if (startY === null) return;
    const dy = e.changedTouches[0].clientY - startY;
    const dx = e.changedTouches[0].clientX - startX;
    // függőleges gesztus, nem túl vízszintes, elég nagy elmozdulás
    if (moved && Math.abs(dy) > 55 && Math.abs(dy) > Math.abs(dx) * 1.5) {
      if (dy < 0 && onUp)   onUp();
      if (dy > 0 && onDown) onDown();
    }
    startY = startX = null;
  }, { passive: true });
}

/* ---------- Esemény-figyelők ---------- */
function setupEventListeners() {
  setupAudioListeners();
  setupExpandedPlayer();

  dom.playBtn.addEventListener('click', () => { rezges(); togglePlayPause(); });
  mediaSessionBeallit();

  dom.skipBack.addEventListener('click', () => {
    rezges();
    dom.audio.currentTime = Math.max(0, dom.audio.currentTime - CONFIG.SKIP_SECONDS);
  });
  dom.skipFwd.addEventListener('click', () => {
    rezges();
    if (dom.audio.duration)
      dom.audio.currentTime = Math.min(dom.audio.duration, dom.audio.currentTime + CONFIG.SKIP_SECONDS);
  });

  dom.playerClose.addEventListener('click', stopPlayer);

  if (dom.playerShare) {
    dom.playerShare.addEventListener('click', () => {
      if (state.current) shareLecture(state.current, dom.playerShare);
    });
  }

  tekeroCsuszka(dom.progressBar);

  dom.volumeSlider.addEventListener('input', () => {
    state.volume = parseFloat(dom.volumeSlider.value);
    dom.audio.volume = state.volume;
    localStorage.setItem('hangarchivum_volume', state.volume);
  });
  dom.volumeSlider.addEventListener('click', e => e.stopPropagation());

  if (dom.speedSelect) {
    dom.speedSelect.addEventListener('change', () => {
      dom.audio.playbackRate = parseFloat(dom.speedSelect.value);
      localStorage.setItem('hangarchivum_speed', dom.speedSelect.value);
    });
  }

  if (dom.themeToggle) dom.themeToggle.addEventListener('click', toggleTheme);

  const homeLogo = document.getElementById('homeLogo');
  function goHome() {
    // Valódi főoldal-visszatérés: tiszta újratöltés a hash (#felvetel=...) NÉLKÜL.
    // Ez mindent alaphelyzetbe tesz - lejátszó leáll, link tisztul, szűrők/keresés törlődik.
    // Ha már a tiszta főoldalon vagyunk (nincs hash), csak felgörgetünk, nem töltünk újra feleslegesen.
    if (window.location.hash || window.location.search) {
      window.location.href = window.location.pathname;   // pl. "/" -> teljes újratöltés
    } else {
      resetFilters();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }
  if (homeLogo) {
    homeLogo.addEventListener('click', goHome);
    homeLogo.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); goHome(); }
    });
  }

  if (dom.randomBtn) dom.randomBtn.addEventListener('click', playRandomLecture);

  if (dom.searchInput) {
    dom.searchInput.addEventListener('input', debounce(applyFilters, 250));
    dom.searchInput.addEventListener('keydown', e => { if (e.key === 'Enter') applyFilters(); });
  }
  dom.searchBtn?.addEventListener('click', applyFilters);

  if (dom.igehelyFilter) {
    dom.igehelyFilter.addEventListener('input', debounce(applyFilters, 250));
    dom.igehelyFilter.addEventListener('keydown', e => { if (e.key === 'Enter') applyFilters(); });
  }

  dom.categoryFilter?.addEventListener('change', () => { refreshFilterOptions(); applyFilters(); });
  dom.speakerFilter?.addEventListener('change', () => { refreshFilterOptions(); applyFilters(); });
  dom.yearFilter?.addEventListener('change', () => { refreshFilterOptions(); applyFilters(); });
  if (dom.sortSelect) dom.sortSelect.addEventListener('change', applyFilters);

  if (dom.favToggle) {
    dom.favToggle.addEventListener('click', () => {
      state.showFavOnly = !state.showFavOnly;
      dom.favToggle.classList.toggle('is-active', state.showFavOnly);
      dom.favToggle.setAttribute('aria-pressed', String(state.showFavOnly));
      setFavToggleIcon(state.showFavOnly ? '★' : '☆');
      applyFilters();
    });
  }

  dom.filterReset?.addEventListener('click', resetFilters);

  if (dom.loadMoreBtn) dom.loadMoreBtn.addEventListener('click', loadMoreLectures);

  const filtersToggle = document.getElementById('filtersToggle');
  const filtersPanel = document.getElementById('filtersPanel');
  const filtersBackdrop = document.getElementById('filtersBackdrop');
  const filtersPanelClose = document.getElementById('filtersPanelClose');
  const filtersPanelDone = document.getElementById('filtersPanelDone');

  function openFilters() {
    filtersPanel.hidden = false;
    filtersBackdrop.hidden = false;
    filtersToggle.setAttribute('aria-expanded', 'true');
    document.body.style.overflow = 'hidden';
  }
  function closeFilters() {
    filtersPanel.hidden = true;
    filtersBackdrop.hidden = true;
    filtersToggle.setAttribute('aria-expanded', 'false');
    document.body.style.overflow = '';
  }
  if (filtersToggle) filtersToggle.addEventListener('click', openFilters);
  if (filtersPanelClose) filtersPanelClose.addEventListener('click', closeFilters);
  if (filtersPanelDone) filtersPanelDone.addEventListener('click', closeFilters);
  if (filtersBackdrop) filtersBackdrop.addEventListener('click', closeFilters);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && filtersPanel && !filtersPanel.hidden) { e.preventDefault(); closeFilters(); } });

  document.addEventListener('keydown', handleKeyboard);
}

/* ---------- Billentyűzet ---------- */
function handleKeyboard(e) {
  // Ha egy panel (nagy lejatszo / szuropanel) mar lekezelte az Esc-et, ne allitsuk le a lejatszast
  if (e.defaultPrevented) return;
  const tag = e.target.tagName;
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
  if (!state.current) return;

  switch (e.key) {
    case ' ':         e.preventDefault(); togglePlayPause(); break;
    case 'ArrowLeft': e.preventDefault();
      dom.audio.currentTime = Math.max(0, dom.audio.currentTime - CONFIG.SKIP_SECONDS); break;
    case 'ArrowRight': e.preventDefault();
      if (dom.audio.duration)
        dom.audio.currentTime = Math.min(dom.audio.duration, dom.audio.currentTime + CONFIG.SKIP_SECONDS);
      break;
    case 'Escape':    stopPlayer(); break;
  }
}

/* ---------- Hangerő és sebesség visszaállítás ---------- */
function restoreVolume() {
  const saved = parseFloat(localStorage.getItem('hangarchivum_volume'));
  if (!isNaN(saved) && saved >= 0 && saved <= 1) state.volume = saved;
  if (dom.volumeSlider) dom.volumeSlider.value = state.volume;
}

function restoreSpeed() {
  const saved = localStorage.getItem('hangarchivum_speed');
  if (saved && dom.speedSelect) {
    dom.speedSelect.value = saved;
    // A tényleges playbackRate-t startPlaying() állítja be
  }
}

/* ---------- Hibaüzenet a lejátszóban ---------- */
function showPlayerError(msg) {
  if (dom.playerError) {
    dom.playerError.textContent = msg;
    dom.playerError.classList.remove('hidden');
  }
}

function clearPlayerError() {
  if (dom.playerError) dom.playerError.classList.add('hidden');
}

/* ---------- Segédfüggvények ---------- */
function formatDate(iso) {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return iso;
    return d.toLocaleDateString('hu-HU', { year: 'numeric', month: 'long', day: 'numeric' });
  } catch { return iso; }
}

function formatTime(secs) {
  if (!secs || isNaN(secs)) return '0:00';
  const h  = Math.floor(secs / 3600);
  const m  = Math.floor((secs % 3600) / 60);
  const s  = Math.floor(secs % 60);
  const mm = String(m).padStart(h ? 2 : 1, '0');
  const ss = String(s).padStart(2, '0');
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

function kategoriaCls(kat) {
  // A 12 kategoria mindegyike sajat szint kap (a generator kategoria_cls-evel EGYEZZEN)
  const k = (kat || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (k.includes('istentisztelet'))  return 'kat-istentisztelet';
  if (k.includes('bibliaor'))        return 'kat-bibliakor';
  if (k.includes('evangelizac'))     return 'kat-evangelizacio';
  if (k.includes('kulonleges'))      return 'kat-kulonleges';
  if (k.includes('unnepi'))          return 'kat-unnepi';
  if (k.includes('imahet'))          return 'kat-imaheti';      // Imahet + Alliance Imahet
  if (k.includes('diakonia'))        return 'kat-diakonia';
  if (k.includes('reformacio'))      return 'kat-reformacio';
  if (k.includes('bunbanati'))       return 'kat-bunbanati';
  if (k.includes('tortenelmi'))      return 'kat-tortenelmi';
  if (k.includes('zenei'))           return 'kat-zenei';
  if (k.includes('konfirmac'))       return 'kat-konfirmacio';
  return 'kat-alap';
}

function normalizeStr(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Hónapnevek -> sorszám. A felismerés PREFIX-alapú: egy min. 3 betűs szó akkor
// számít hónapnak, ha egy hónapnév ELEJE (pl. "már"/"márc" -> március, de "márk" nem,
// mert a "marcius" nem kezdődik "mark"-kal). Így nincs névütközés (János, Júlia, Márk...).
const HONAP_NEVEK = [
  ['januar','01'], ['februar','02'], ['marcius','03'], ['aprilis','04'],
  ['majus','05'], ['junius','06'], ['julius','07'], ['augusztus','08'],
  ['szeptember','09'], ['oktober','10'], ['november','11'], ['december','12']
];
function honapPrefix(szo) {
  if (szo.length < 3) return null;
  for (const [hnev, hszam] of HONAP_NEVEK) {
    if (hnev.startsWith(szo)) return hszam;
  }
  return null;
}
function parseDatumKereses(q) {
  let qn = normalizeStr(q);
  const evMintak = [];
  const honapMintak = [];
  qn = qn.replace(/\b(19\d{2}|20[01]\d)[\s.\-]+(\d{1,2})\b/g, (all, ev, ho) => {
    const h = ho.padStart(2, '0');
    if (+h >= 1 && +h <= 12) { evMintak.push(`${ev}-${h}`); return ' '; }
    return all;
  });
  qn = qn.replace(/\b(19\d{2}|20[01]\d)\s+([a-z]{3,})\b/g, (all, ev, szo) => {
    const h = honapPrefix(szo);
    if (h) { evMintak.push(`${ev}-${h}`); return ' '; }
    return all;
  });
  qn = qn.replace(/\b([a-z]{3,})\s+(19\d{2}|20[01]\d)\b/g, (all, szo, ev) => {
    const h = honapPrefix(szo);
    if (h) { evMintak.push(`${ev}-${h}`); return ' '; }
    return all;
  });
  qn = qn.replace(/\b(19\d{2}|20[01]\d)\b/g, (a, ev) => { evMintak.push(ev); return ' '; });
  qn = qn.replace(/\b[a-z]{3,}\b/g, (szo) => {
    const h = honapPrefix(szo);
    if (h) { honapMintak.push(`-${h}`); return ' '; }
    return szo;
  });
  return { szoveg: qn.replace(/\s+/g, ' ').trim(), evMintak, honapMintak };
}

function escHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function slugify(s) {
  return (s || '')
    .trim().toLowerCase()
    .replace(/á/g,'a').replace(/é/g,'e').replace(/í/g,'i')
    .replace(/ó/g,'o').replace(/ö/g,'o').replace(/ő/g,'o')
    .replace(/ú/g,'u').replace(/ü/g,'u').replace(/ű/g,'u')
    .normalize('NFD').replace(/[̀-ͯ]/g,'')
    .replace(/[^a-z0-9]+/g,'-')
    .replace(/-+/g,'-')
    .replace(/^-+|-+$/g,'');
}

const BIBLIAI_KONYVEK = {
  '1mozes':'1Móz','2mozes':'2Móz','3mozes':'3Móz','4mozes':'4Móz','5mozes':'5Móz',
  '1moz':'1Móz','2moz':'2Móz','3moz':'3Móz','4moz':'4Móz','5moz':'5Móz',
  'jozsue':'Józs','jozs':'Józs','birak':'Bír','bir':'Bír','ruth':'Ruth','rut':'Ruth',
  '1samuel':'1Sám','2samuel':'2Sám','1sam':'1Sám','2sam':'2Sám','sam':'1Sám','samson':'Bír',
  '1kiralyok':'1Kir','2kiralyok':'2Kir','1kir':'1Kir','2kir':'2Kir','kir':'1Kir',
  '1kronikak':'1Krón','2kronikak':'2Krón','1kron':'1Krón','2kron':'2Krón','kro':'1Krón',
  'ezsdras':'Ezsd','nehemias':'Neh','neh':'Neh','eszter':'Eszt','job':'Jób',
  'zsoltarok':'Zsolt','zsoltar':'Zsolt','zsolt':'Zsolt','zsol':'Zsolt','zsoltrarok':'Zsolt',
  'peldabeszedek':'Péld','peld':'Péld','predikator':'Préd','enekek':'Énekek',
  'ezsaias':'Ézs','ezs':'Ézs','ezsias':'Ézs','ezsiias':'Ézs','izaias':'Ézs',
  'jeremias':'Jer','jer':'Jer',
  'ezekiel':'Ez','ez':'Ez','daniel':'Dán','dan':'Dán',
  'hoseas':'Hós','hoseias':'Hós','hosias':'Hós','hos':'Hós',
  'joel':'Jóel','amos':'Ám','abdias':'Abd','jonas':'Jón','jon':'Jón',
  'mikeas':'Mik','mik':'Mik','nahum':'Náh','habakuk':'Hab','sofonias':'Zof',
  'aggeus':'Hag','agg':'Hag','hag':'Hag','zakarias':'Zak','zak':'Zak','malakias':'Mal',
  'mate':'Mt','mt':'Mt','mark':'Mk','mk':'Mk','lukacs':'Lk','luk':'Lk','lk':'Lk',
  'janos':'Jn','jano':'Jn','jn':'Jn',
  'apostolokcselekedetei':'ApCsel','apostolok':'ApCsel','apcsel':'ApCsel','ap':'ApCsel','apcse':'ApCsel',
  'roma':'Róm','romaiak':'Róm','rom':'Róm','rm':'Róm',
  '1korintus':'1Kor','2korintus':'2Kor','1korinthus':'1Kor','2korinthus':'2Kor',
  '1kor':'1Kor','2kor':'2Kor','kor':'1Kor',
  'galata':'Gal','galatak':'Gal','gal':'Gal',
  'efezus':'Ef','efezusiak':'Ef','ef':'Ef',
  'filippi':'Fil','fil':'Fil','fk':'Fil','kolosse':'Kol','kol':'Kol',
  '1thesszalonika':'1Thessz','2thesszalonika':'2Thessz','1thess':'1Thessz','2thess':'2Thessz','thess':'1Thessz','thessalonika':'1Thessz',
  '1timoteus':'1Tim','2timoteus':'2Tim','1tim':'1Tim','2tim':'2Tim','tim':'1Tim',
  'titus':'Tit','titusz':'Tit','tit':'Tit','filemon':'Filem',
  'zsidok':'Zsid','zsido':'Zsid','zsid':'Zsid','zsd':'Zsid',
  'jakab':'Jak','jak':'Jak','jk':'Jak',
  '1peter':'1Pt','2peter':'2Pt','peter':'1Pt','pt':'1Pt',
  '1janos':'1Jn','2janos':'2Jn','3janos':'3Jn',
  'judas':'Júd','jud':'Júd','jelenesek':'Jel','jel':'Jel',
};

// ===== ÖSSZETETT IGEHELY-LINKELÉS (több szakasz külön link) =====
function igehelySzakaszok(raw) {
  if (!raw) return [];
  let s = String(raw).trim();
  s = s.replace(/^(lecti[oó]|textus|lextus)\s*:?\s*/i, '').trim();
  s = s.split(/\s+(?:lecti[oó]|te[xz3]+tus)\s*[:.]?\s*/i)[0].trim();
  s = s.replace(/\bev\.?\s*/i, '');
  s = s.replace(/[:\s]*\bv\.?\s*v\.?\b\.?/gi, '').trim();  // "v.v." (válogatott versek) törlése a link URL-hez
  const zsoltM = s.match(/^(\d+)\.\s*(zsolt[a-záéó]*)\s*(.*)$/i);
  if (zsoltM) {
    const fej = zsoltM[1];
    let mar = zsoltM[3].trim().replace(/\s+/g, '').replace(/[-–,;.\s]+$/, '').replace(/:/g, ',');
    const url = 'https://szentiras.eu/RUF/' + encodeURIComponent(mar ? `Zsolt${fej},${mar}` : `Zsolt${fej}`);
    return [{ text: raw, url }];
  }
  const tokens = s.split(/(\s*[;,]\s*)/);
  const parsed = [];
  let ukonyv = null, ufej = null, voltVers = false;
  for (const tok of tokens) {
    const r = tok.trim();
    if (!r || /^[;,\s]*$/.test(r)) continue;
    const km = r.match(/^((?:[IVXivx]+\.?\s*)?(?:\d\.?\s*)?[A-Za-zÁÉÍÓÖŐÚÜŰáéíóöőúüű][A-Za-zÁÉÍÓÖŐÚÜŰáéíóöőúüű.\s]*?)\s*([:\d].*)?$/);
    let mar;
    if (km && km[1].trim() && /[A-Za-zÁÉÍÓÖŐÚÜŰáéíóöőúüű]/.test(km[1])) {
      ukonyv = km[1].trim();
      mar = (km[2] || '').trim().replace(/^:/, '').trim();
    } else {
      mar = r;
    }
    if (!mar) {
      parsed.push({ text: r, konyv: ukonyv, fej: null, vers: null }); voltVers = false;
    } else if (mar.includes(':')) {
      const idx = mar.indexOf(':');
      ufej = mar.slice(0, idx).trim();
      parsed.push({ text: r, konyv: ukonyv, fej: ufej, vers: mar.slice(idx + 1).trim() }); voltVers = true;
    } else {
      if (voltVers && ufej) parsed.push({ text: r, konyv: ukonyv, fej: ufej, vers: mar });
      else { ufej = mar; parsed.push({ text: r, konyv: ukonyv, fej: mar, vers: null }); voltVers = false; }
    }
  }
  return parsed.map(p => {
    const rov = p.konyv ? konyvRovidites(p.konyv) : null;
    if (!rov) return { text: p.text, url: null };
    let url;
    if (p.fej === null) {
      url = 'https://szentiras.eu/RUF/' + encodeURIComponent(rov);
    } else {
      let hiv = p.fej + (p.vers ? ':' + p.vers : '');
      hiv = hiv.replace(/\s+/g, '').replace(/[-–;,.\s]+$/, '').replace(/:/g, ',');
      url = 'https://szentiras.eu/RUF/' + encodeURIComponent(hiv ? rov + hiv : rov);
    }
    return { text: p.text, url };
  });
}

function konyvRovidites(konyv) {
  let norm = konyv.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const rom = { v:'5', iv:'4', iii:'3', ii:'2', i:'1' };
  const rm = norm.match(/^(iv|iii|ii|i|v)[.,:]?\s*([a-z])/);
  if (rm) norm = rom[rm[1]] + norm.slice(rm.index + rm[1].length).replace(/^[.,:\s]+/, '');
  norm = norm.replace(/[.\s:,]/g, '');
  return BIBLIAI_KONYVEK[norm] || null;
}

function valogatottVersek(text) {
  // "v.v." és változatai -> " (válogatott versek)" a MEGJELENÍTETT szövegben
  return text.replace(/[:\s.]*\bv\.?\s*v\.?\b\.?/gi, ' (válogatott versek)').replace(/\s+/g, ' ').trim();
}

function renderIgehely(raw) {
  if (!raw) return '';
  const segs = igehelySzakaszok(raw);
  const hasLink = segs.some(s => s.url);
  if (!hasLink) return escHtml(raw);
  if (segs.length === 1) {
    return `<a class="igehely-link" href="${segs[0].url}" target="_blank" rel="noopener" title="Megnyitás a szentiras.eu-n">${escHtml(valogatottVersek(raw))}</a>`;
  }
  return segs.map(s => s.url
    ? `<a class="igehely-link" href="${s.url}" target="_blank" rel="noopener" title="Megnyitás a szentiras.eu-n">${escHtml(valogatottVersek(s.text))}</a>`
    : escHtml(valogatottVersek(s.text))
  ).join(', ');
}

function debounce(fn, ms) {
  let timer;
  return (...args) => { clearTimeout(timer); timer = setTimeout(() => fn(...args), ms); };
}

function setFavToggleIcon(star) {
  if (!dom.favToggle) return;
  const starEl = dom.favToggle.querySelector('.fav-star');
  if (starEl) starEl.textContent = star;
}

function handleUrlHash() {
  const hash = window.location.hash;
  if (!hash.startsWith('#felvetel=')) return;
  try {
    const path = decodeURIComponent(hash.slice('#felvetel='.length));
    const lecture = state.lectures.find(l => l.path === path);
    if (!lecture) return;

    // A megosztott felvételt a lista ÉLÉRE emeljük, hogy a tetején jelenjen meg - így NEM
    // kell több száz kártyát betölteni a mélyből (ez fagyasztaná meg a telefont, ugyanúgy
    // mint a randomnál). A szűrők/keresés alaphelyzetbe, hogy a felvétel biztosan látszódjon.
    const pool = state.filtered.length > 0 ? state.filtered : state.lectures.slice();
    state.filtered = [lecture, ...pool.filter(l => l.path !== lecture.path)];
    renderLectures(state.filtered);

    startPlaying(lecture);

    requestAnimationFrame(() => {
      const card = findCard(lecture.path);
      if (card) {
        scrollCardIntoView(card);
        card.classList.add('just-shared');
        setTimeout(() => card.classList.remove('just-shared'), 2600);
      }
    });
  } catch {}
}

// A kártyát úgy görgeti a képbe, hogy a FIX FEJLÉC ne takarja el.
// A --header-h CSS-változóból olvassa ki a fejléc magasságát (asztali 72px, mobil 116px).
function scrollCardIntoView(card) {
  const headerH = parseInt(
    getComputedStyle(document.documentElement).getPropertyValue('--header-h'),
    10
  ) || 72;
  const margin = 16; // kis levegő a fejléc alatt
  const rect = card.getBoundingClientRect();
  const absoluteTop = window.pageYOffset + rect.top;
  // Középre próbáljuk, de úgy hogy a kártya teteje SOSE csússzon a fejléc alá.
  const viewport = window.innerHeight;
  let target = absoluteTop - (viewport - rect.height) / 2;   // középre igazítás
  const minTop = absoluteTop - headerH - margin;             // felső határ (fejléc alatt)
  if (target > minTop) target = minTop;                      // ne takarja a fejléc
  window.scrollTo({ top: Math.max(0, target), behavior: 'smooth' });
}

async function shareLecture(lecture, btn) {
  const shareUrl = location.origin + location.pathname + '#felvetel=' + encodeURIComponent(lecture.path);
  const title = lecture.cim || 'Igehirdetés';
  const text = [lecture.eloado, lecture.datum].filter(Boolean).join(' – ');

  if (navigator.share) {
    try {
      await navigator.share({ title, text: text + '\n' + title, url: shareUrl });
      return;
    } catch (err) {
      if (err.name === 'AbortError') return;
    }
  }

  const origHtml = btn ? btn.innerHTML : null;
  try {
    await navigator.clipboard.writeText(shareUrl);
    if (btn) {
      btn.innerHTML = '✓ Másolva!';
      setTimeout(() => { btn.innerHTML = origHtml; }, 2000);
    }
  } catch {
    prompt('Másold ki a linket:', shareUrl);
  }
}

/* ---------- Tekerés (mini-sáv + nagy nézet csúszkája) ----------
   Húzás közben CSAK a kijelzés frissül (a pöcök nem ugrik vissza, és nem indul
   minden apró mozdulatra új letöltés az R2-ről); a tényleges ugrás elengedéskor,
   egyszer történik. Koppintásra is odaugrik (iPhone-on is, ahol a natív csúszka
   csak a pöcök húzására reagál). Billentyűzettel (nyilak) is működik. */
const tekeres = { aktiv: null };

function pozicioMegjelenites(pct) {
  pct = Math.min(100, Math.max(0, pct || 0));
  const t = (dom.audio.duration || 0) * pct / 100;
  dom.progressBar.value = pct;
  if (dom.pexProgress) dom.pexProgress.value = pct;
  updateProgressBarStyle(pct);
  const szoveg = formatTime(t);
  if (dom.timeCurrent.textContent !== szoveg) dom.timeCurrent.textContent = szoveg;
  if (dom.pexTimeCurrent && dom.pexTimeCurrent.textContent !== szoveg) dom.pexTimeCurrent.textContent = szoveg;
}

function ugrasSzazalekra(pct) {
  const d = dom.audio.duration;
  if (!d || !isFinite(d)) return;
  const t = Math.min(d, Math.max(0, d * pct / 100));
  if (Math.abs(t - dom.audio.currentTime) > 0.25) dom.audio.currentTime = t;
}

function szazalekPontbol(el, clientX) {
  const r = el.getBoundingClientRect();
  if (!r.width) return parseFloat(el.value) || 0;
  return Math.min(100, Math.max(0, (clientX - r.left) / r.width * 100));
}

function tekeroCsuszka(el) {
  if (!el) return;
  el.step = 'any';   // folyamatos pöcök (nem 0,1%-os lépésekben); billentyűvel 1%-ot lép
  el.addEventListener('pointerdown', e => {
    if (!dom.audio.duration || (e.pointerType === 'mouse' && e.button !== 0)) return;
    tekeres.aktiv = el;
    el.classList.add('huzas');
    try { el.setPointerCapture(e.pointerId); } catch {}
    const pct = szazalekPontbol(el, e.clientX);
    pozicioMegjelenites(pct);
    buborek(el, pct, e.pointerType !== 'mouse');
  });
  el.addEventListener('pointermove', e => {
    const pct = szazalekPontbol(el, e.clientX);
    if (tekeres.aktiv === el) { pozicioMegjelenites(pct); buborek(el, pct, e.pointerType !== 'mouse'); }
    else if (e.pointerType === 'mouse' && dom.audio.duration) buborek(el, pct, false);   // egérrel: hová ugrana
  });
  el.addEventListener('pointerleave', () => { if (tekeres.aktiv !== el) buborek(el, null); });
  const vege = e => {
    if (tekeres.aktiv !== el) return;
    tekeres.aktiv = null;
    el.classList.remove('huzas');
    const pct = e.type === 'pointercancel' ? parseFloat(el.value) : szazalekPontbol(el, e.clientX);
    pozicioMegjelenites(pct);
    ugrasSzazalekra(pct);
    if (e.pointerType !== 'mouse') { buborek(el, null); rezges(); }
  };
  el.addEventListener('pointerup', vege);
  el.addEventListener('pointercancel', vege);
  // Billentyűzet: az 'input' csak kijelez, a 'change' ugrik. Húzás közben a natív események nem számítanak.
  el.addEventListener('input', () => { if (!tekeres.aktiv) pozicioMegjelenites(parseFloat(el.value)); });
  el.addEventListener('change', () => { if (!tekeres.aktiv) ugrasSzazalekra(parseFloat(el.value)); });
}

function updateProgressBarStyle(pct) {
  // A kitöltés háttérképként, középre igazított vékony csíkként rajzolódik (a CSS adja a méretét),
  // így a csúszka érinthető területe nagyobb lehet, mint a látható sáv.
  // Három szakasz: lejátszott (arany) | már letöltött (halvány) | még nem letöltött.
  const puf = Math.max(pct, pufferSzazalek());
  const sav = (alap, toltott) =>
    `linear-gradient(to right, var(--gold) 0%, var(--gold) ${pct}%, ${toltott} ${pct}%, ${toltott} ${puf}%, ${alap} ${puf}%, ${alap} 100%)`;
  if (dom.progressBar) dom.progressBar.style.backgroundImage = sav('rgba(255,255,255,0.16)', 'rgba(255,255,255,0.34)');
  if (dom.pexProgress) dom.pexProgress.style.backgroundImage = sav('rgba(255,255,255,0.18)', 'rgba(255,255,255,0.38)');
}

function pufferSzazalek() {
  const a = dom.audio, d = a && a.duration;
  if (!d || !isFinite(d) || !a.buffered) return 0;
  try {
    for (let i = 0; i < a.buffered.length; i++) {
      if (a.buffered.start(i) <= a.currentTime + 0.5 && a.buffered.end(i) >= a.currentTime) return a.buffered.end(i) / d * 100;
    }
  } catch {}
  return 0;
}

/* ---------- Egyenletes sáv: lejátszás közben képkockánként frissül (a timeupdate csak ~4×/mp) ---------- */
let simaSavId = 0;
function simaSav() {
  simaSavId = 0;
  if (!state.isPlaying || document.hidden) return;          // szünetben / háttérben nem fut (akkumulátor)
  if (!tekeres.aktiv && !dom.audio.seeking && dom.audio.duration) {
    pozicioMegjelenites(dom.audio.currentTime / dom.audio.duration * 100);
  }
  simaSavId = requestAnimationFrame(simaSav);
}
function simaSavIndit() { if (!simaSavId && state.isPlaying) simaSavId = requestAnimationFrame(simaSav); }

/* ---------- Töltés-jelzés: forgó kör a play gombon, amíg a hang tölt / az ugrás tart ---------- */
function toltesJelzes() {
  const a = dom.audio;
  const tolt = !!state.current && !!a.src && (a.seeking || (!a.paused && a.readyState < 3));
  dom.playBtn.classList.toggle('tolt', tolt);
  if (dom.pexPlay) dom.pexPlay.classList.toggle('tolt', tolt);
}

/* ---------- Időbuborék a csúszka fölött (húzáskor, egérrel rámutatva) ---------- */
function buborek(el, pct, erintes) {
  let b = el._buborek;
  if (pct === null) { if (b) b.classList.remove('lathato'); return; }
  if (!b) {
    b = document.createElement('span');
    b.className = 'ido-buborek';
    b.setAttribute('aria-hidden', 'true');
    el.parentNode.appendChild(b);
    el._buborek = b;
  }
  b.textContent = formatTime((dom.audio.duration || 0) * pct / 100);
  b.classList.toggle('erintes', !!erintes);
  b.style.left = (el.offsetLeft + el.offsetWidth * pct / 100) + 'px';
  b.classList.add('lathato');
}

/* ---------- Finom rezgés érintéskor (csak Androidon működik; máshol nem csinál semmit) ---------- */
function rezges(ms = 8) {
  try {
    if (navigator.vibrate && window.matchMedia && matchMedia('(pointer: coarse)').matches) navigator.vibrate(ms);
  } catch {}
}

/* ---------- Lezárt képernyő / értesítés / fülhallgató-gombok (Media Session) ---------- */
function mediaSessionBeallit() {
  if (!('mediaSession' in navigator)) return;
  const ms = navigator.mediaSession;
  const h = (akcio, fn) => { try { ms.setActionHandler(akcio, fn); } catch {} };
  h('play',  () => { dom.audio.play().catch(() => {}); });
  h('pause', () => dom.audio.pause());
  h('stop',  () => stopPlayer());
  h('seekbackward', d => { dom.audio.currentTime = Math.max(0, dom.audio.currentTime - ((d && d.seekOffset) || CONFIG.SKIP_SECONDS)); });
  h('seekforward',  d => { if (dom.audio.duration) dom.audio.currentTime = Math.min(dom.audio.duration, dom.audio.currentTime + ((d && d.seekOffset) || CONFIG.SKIP_SECONDS)); });
  h('seekto', d => {
    if (!d || typeof d.seekTime !== 'number') return;
    if (d.fastSeek && 'fastSeek' in dom.audio) dom.audio.fastSeek(d.seekTime); else dom.audio.currentTime = d.seekTime;
  });
}
function mediaSessionMetaadat() {
  if (!('mediaSession' in navigator) || !state.current) return;
  const l = state.current, ms = navigator.mediaSession;
  try {
    ms.metadata = new MediaMetadata({
      title:  l.cim || l.eloado || 'Felvétel',
      artist: l.eloado || 'Kelenföldi Református Egyházközség',
      album:  [l.kategoria, l.datum ? formatDate(l.datum) : ''].filter(Boolean).join(' · ') || 'Digitális Hangarchívum',
      artwork: [
        { src: new URL('/icon-192.png', location.href).href, sizes: '192x192', type: 'image/png' },
        { src: new URL('/icon-512.png', location.href).href, sizes: '512x512', type: 'image/png' },
      ],
    });
  } catch {}
  // Sorozatnál előző / következő rész gomb (ha nincs ilyen rész, a gomb eltűnik)
  const elozo = sorozatSzomszed(l, -1), kov = sorozatSzomszed(l, 1);
  try { ms.setActionHandler('previoustrack', elozo ? () => startPlaying(elozo) : null); } catch {}
  try { ms.setActionHandler('nexttrack',     kov   ? () => startPlaying(kov)   : null); } catch {}
}
function mediaSessionAllapot() {
  if (!('mediaSession' in navigator)) return;
  try { navigator.mediaSession.playbackState = dom.audio.paused ? 'paused' : 'playing'; } catch {}
}
function mediaSessionPozicio() {
  if (!('mediaSession' in navigator) || !navigator.mediaSession.setPositionState) return;
  const a = dom.audio;
  if (!a.duration || !isFinite(a.duration)) return;
  try { navigator.mediaSession.setPositionState({ duration: a.duration, playbackRate: a.playbackRate || 1, position: Math.min(a.currentTime, a.duration) }); } catch {}
}

/* ---------- Sorozatok: „Evangelizációs hét IV.” → „V.”, „Bibliaiskola …, 4. rész” → „5. rész” ----------
   Ugyanaz a cím-alap, eggyel nagyobb sorszám, legfeljebb 62 nappal később (így a különböző évek
   azonos nevű sorozatai nem keverednek). Az előadó lehet más (pl. evangelizációs hét több igehirdetővel). */
const ROMAI_SZAM = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8, IX: 9, X: 10, XI: 11, XII: 12, XIII: 13, XIV: 14, XV: 15 };
let sorozatIndex = null;
function sorozatBont(cim) {
  cim = (cim || '').trim();
  let m = cim.match(/^(.*?)[\s,]+([IVX]{1,4})\.?$/);
  if (m && ROMAI_SZAM[m[2]]) return { alap: m[1].replace(/[\s,–-]+$/, '').toLowerCase(), n: ROMAI_SZAM[m[2]] };
  m = cim.match(/^(.*?),?\s+(\d{1,2})\.\s*rész(?![a-záéíóöőúüű])/i);
  if (m) return { alap: m[1].replace(/[\s,–-]+$/, '').toLowerCase(), n: +m[2] };
  return null;
}
function sorozatSzomszed(l, irany) {
  if (!l) return null;
  const b = sorozatBont(l.cim);
  if (!b) return null;
  if (!sorozatIndex || sorozatIndex.meret !== state.lectures.length) {
    sorozatIndex = new Map();
    sorozatIndex.meret = state.lectures.length;
    for (const x of state.lectures) {
      const bx = sorozatBont(x.cim);
      if (!bx) continue;
      if (!sorozatIndex.has(bx.alap)) sorozatIndex.set(bx.alap, []);
      sorozatIndex.get(bx.alap).push([bx.n, x]);
    }
  }
  const d0 = l.datum ? Date.parse(l.datum) : NaN;
  let legjobb = null;
  for (const [n, x] of sorozatIndex.get(b.alap) || []) {
    if (n !== b.n + irany || x === l) continue;
    const d = x.datum ? Date.parse(x.datum) : NaN;
    let tav;
    if (!isNaN(d0) && !isNaN(d)) {
      tav = Math.round((d - d0) / 86400000) * irany;
      if (tav < 0 || tav > 62) continue;
    } else if (isNaN(d0) && isNaN(d) && x.eloado === l.eloado) {
      tav = 0;
    } else continue;
    if (!legjobb || tav < legjobb.tav || (tav === legjobb.tav && (x.ido || '') < (legjobb.x.ido || ''))) legjobb = { tav, x };
  }
  return legjobb ? legjobb.x : null;
}
function pexSorozatFrissit() {
  // Sorozatnál mindkét gomb a helyén marad (a vezérlősor szimmetrikus); amelyik irányban nincs
  // több rész, az halvány és nem kattintható. Ha a felvétel nem sorozat része, a gombok eltűnnek.
  const elozo = sorozatSzomszed(state.current, -1), kov = sorozatSzomszed(state.current, 1);
  const sorozat = !!(elozo || kov);
  (dom.reszGombok || []).forEach(b => {
    const x = b.dataset.irany === '-1' ? elozo : kov;
    b.hidden = !sorozat;
    b.disabled = !x;
    const nev = b.dataset.irany === '-1' ? 'Előző rész' : 'Következő rész';
    b.title = x ? `${nev}: ${x.cim}` : `Nincs ${b.dataset.irany === '-1' ? 'előző' : 'következő'} rész`;
    b.setAttribute('aria-label', b.title);
  });
}

/* A felvétel végén, ha van következő rész: 8 mp-es visszaszámlálás, „Lejátszás” / „Mégse” */
let kovetkezoIdozito = null;
function kovetkezoElrejt() {
  if (kovetkezoIdozito) { clearInterval(kovetkezoIdozito); kovetkezoIdozito = null; }
  const t = document.getElementById('kovetkezoErtesito');
  if (t) t.hidden = true;
}
function sorozatVegen() {
  const kov = sorozatSzomszed(state.current, 1);
  if (!kov) return;
  let t = document.getElementById('kovetkezoErtesito');
  if (!t) {
    t = document.createElement('div');
    t.id = 'kovetkezoErtesito'; t.className = 'kovetkezo';
    t.setAttribute('role', 'status');
    document.body.appendChild(t);
  }
  let mp = 8;
  t.innerHTML =
    '<div class="kovetkezo-szoveg"><span class="kovetkezo-cimke">Következő rész</span>' +
    `<strong>${escHtml(kov.cim)}</strong>` + (kov.eloado ? `<span class="kovetkezo-eloado">${escHtml(kov.eloado)}</span>` : '') + '</div>' +
    `<div class="kovetkezo-gombok"><button type="button" class="kovetkezo-most">Lejátszás <span class="kovetkezo-mp">${mp}</span></button>` +
    '<button type="button" class="kovetkezo-megse">Mégse</button></div>';
  t.hidden = false;
  t.querySelector('.kovetkezo-most').addEventListener('click', () => { kovetkezoElrejt(); startPlaying(kov); });
  t.querySelector('.kovetkezo-megse').addEventListener('click', kovetkezoElrejt);
  if (kovetkezoIdozito) clearInterval(kovetkezoIdozito);
  kovetkezoIdozito = setInterval(() => {
    mp--;
    const s = t.querySelector('.kovetkezo-mp');
    if (s) s.textContent = mp;
    if (mp <= 0) { kovetkezoElrejt(); startPlaying(kov); }
  }, 1000);
}

/* ---------- Nagy nézet: kategória-színű háttér ---------- */
const KAT_SZIN = {
  istentisztelet: '#90B0E0', bibliakor: '#50C0B8', evangelizacio: '#70C0A0', kulonleges: '#E0B840',
  unnepi: '#E8C870', imaheti: '#D49060', diakonia: '#8EC0EE', reformacio: '#F0A0A0', bunbanati: '#C2CAD6',
  tortenelmi: '#E0B088', zenei: '#B4AAF0', konfirmacio: '#B888E8', alap: '#C9A44A',
};
function pexSzinezes(l) {
  if (!dom.pex) return;
  const kulcs = kategoriaCls(l.kategoria).replace('kat-', '');
  const hex = KAT_SZIN[kulcs] || KAT_SZIN.alap;
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  dom.pex.style.setProperty('--pex-tint', hex);
  dom.pex.style.setProperty('--pex-tint-halvany', `rgba(${r},${g},${b},0.30)`);
  dom.pex.style.setProperty('--pex-tint-gyuru', `rgba(${r},${g},${b},0.28)`);
}

/* ---------- Nagy nézet lehúzása: az ujjal együtt mozog, elengedéskor zár vagy visszapattan ---------- */
function pexHuzas() {
  const el = dom.pex;
  if (!el) return;
  let y0 = null, x0 = 0, t0 = 0, dy = 0, irany = null, aktiv = false;
  el.addEventListener('touchstart', e => {
    y0 = null;
    if (e.target.closest && e.target.closest('input[type="range"], select')) return;
    if (el.scrollTop > 2) return;                     // ha a tartalom görgetve van, előbb az görögjön
    y0 = e.touches[0].clientY; x0 = e.touches[0].clientX; t0 = performance.now();
    dy = 0; irany = null; aktiv = false;
  }, { passive: true });
  el.addEventListener('touchmove', e => {
    if (y0 === null) return;
    const ddy = e.touches[0].clientY - y0, ddx = e.touches[0].clientX - x0;
    if (!irany) {
      if (Math.abs(ddy) < 6 && Math.abs(ddx) < 6) return;
      irany = Math.abs(ddy) > Math.abs(ddx) ? 'fuggoleges' : 'vizszintes';
    }
    if (irany !== 'fuggoleges') return;
    dy = Math.max(0, ddy);
    aktiv = dy > 0;
    el.style.transition = 'none';
    el.style.transform = `translateY(${dy}px)`;
  }, { passive: true });
  const vege = () => {
    if (y0 === null) return;
    const sebesseg = dy / Math.max(1, performance.now() - t0);    // px/ms
    el.style.transition = '';
    el.style.transform = '';
    if (aktiv && (dy > 140 || (dy > 40 && sebesseg > 0.6))) closePex();   // különben visszapattan
    y0 = null; aktiv = false; dy = 0;
  };
  el.addEventListener('touchend', vege, { passive: true });
  el.addEventListener('touchcancel', vege, { passive: true });
}

async function downloadLecture(lecture, btn) {
  const url = audioUrl(lecture.path);
  const filename = downloadFilename(lecture);
  const originalHtml = btn ? btn.innerHTML : '';

  if (btn) { btn.innerHTML = '⏳ Letöltés…'; btn.disabled = true; }

  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const blob = await response.blob();
    const objectUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objectUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(objectUrl);
    if (btn) { btn.innerHTML = originalHtml; btn.disabled = false; }
  } catch (err) {
    console.error('Letöltési hiba:', err);
    if (btn) btn.innerHTML = '❌ Hiba';
    setTimeout(() => { if (btn) { btn.innerHTML = originalHtml; btn.disabled = false; } }, 2500);
  }
}

function playIcon(playing) {
  return playing
    ? `<svg viewBox="0 0 16 16" fill="currentColor" width="14" height="14"><rect x="3" y="2" width="4" height="12" rx="1"/><rect x="9" y="2" width="4" height="12" rx="1"/></svg>`
    : `<svg viewBox="0 0 16 16" fill="currentColor" width="14" height="14"><polygon points="3,1 14,8 3,15"/></svg>`;
}

function playIconLarge() {
  return `<svg viewBox="0 0 24 24" fill="currentColor" width="20" height="20"><polygon points="5,2 21,12 5,22"/></svg>`;
}

function pauseIcon() {
  return `<svg viewBox="0 0 24 24" fill="currentColor" width="20" height="20"><rect x="4" y="2" width="6" height="20" rx="2"/><rect x="14" y="2" width="6" height="20" rx="2"/></svg>`;
}
