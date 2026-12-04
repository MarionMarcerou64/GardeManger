/* =====================================================================
   Interface : écrans, recherche, filtres, fiches, ajout de produits
   Routes (dans l'URL après #) :
     #/                 grille des catégories (ou résultats si recherche)
     #/cat/ID[/statut]  produits d'une catégorie (éventuellement filtrés)
     #/tout             tous les produits
     #/priorite         à consommer en priorité (orange + rouge)
     #/reglages         foyer, catégories, thème, notifications, données
     #/scan             ouvre directement le scanner (raccourci d'appli)
   ===================================================================== */

import {
  state, subscribe, activeItems, activeCategories, categoryById, categoryByKey, fallbackCategory,
  itemById, lotsOf, addItem, updateItem, consume, removeItem, restoreItem, rememberBarcode,
  addCategory, updateCategory, deleteCategory, moveCategory, setHousehold, leaveHousehold, importData
} from './store.js';
import { STATUSES, STATUS_INFO, statusOf, today, toISO, parseISO, addMonths, endOfMonthISO, formatExpiry, relativeExpiry, dotHTML } from './status.js';
import { ICONS, categoryIllu } from './categories.js';
import { scanBarcode } from './scanner.js';
import { lookupBarcode } from './openfacts.js';
import { loadDemo } from './demo.js';
import { exportJSON, exportCSV, readBackup } from './export.js';
import { isConfigured, createHousehold, joinHousehold, restartSync, onSyncStatus, fullSync } from './sync.js';
import { notifSupported, notifEnabled, enableNotifications, disableNotifications } from './notify.js';

const $ = (id) => document.getElementById(id);
const view = $('view');

/* ---------- État de l'interface ---------- */
const ui = {
  query: '',
  filters: { cats: [], status: [], from: '', to: '', preset: '' },
  sort: 'expiry',           // expiry | name | added
  route: { name: 'home' },
  deferredInstall: null     // invitation d'installation Android
};

/* ---------- Petits utilitaires ---------- */
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;

/* =====================================================================
   Toast (message éphémère avec « Annuler »)
   ===================================================================== */
let toastTimer;
export function toast(text, { action, onAction, duration = 5000 } = {}) {
  const el = $('toast');
  $('toastText').textContent = text;
  const btn = $('toastAction');
  btn.hidden = !action;
  btn.textContent = action || '';
  btn.onclick = () => { el.hidden = true; onAction?.(); };
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, duration);
}

/* =====================================================================
   Feuille modale (bas d'écran) — le bouton « retour » du téléphone la ferme
   ===================================================================== */
let sheetOpen = false;
let onSheetClose = null;

export function openSheet(title, html, mount) {
  $('sheetTitle').textContent = title;
  $('sheetBody').innerHTML = html;
  $('sheetBody').scrollTop = 0;
  if (!sheetOpen) {
    $('sheet').hidden = false;
    $('sheetBackdrop').hidden = false;
    document.body.style.overflow = 'hidden';
    history.pushState({ sheet: true }, '');
    sheetOpen = true;
  }
  onSheetClose = null;
  mount?.($('sheetBody'));
}

function hideSheet() {
  $('sheet').hidden = true;
  $('sheetBackdrop').hidden = true;
  document.body.style.overflow = '';
  sheetOpen = false;
  const cb = onSheetClose; onSheetClose = null; cb?.();
}

/** Ferme la feuille. La promesse est résolue une fois l'historique revenu en place. */
export function closeSheet() {
  if (!sheetOpen) return Promise.resolve();
  hideSheet();
  if (!history.state?.sheet) return Promise.resolve();
  return new Promise((resolve) => {
    window.addEventListener('popstate', () => resolve(), { once: true });
    history.back();
  });
}

window.addEventListener('popstate', () => { if (sheetOpen) hideSheet(); });
$('sheetClose').onclick = closeSheet;
$('sheetBackdrop').onclick = closeSheet;

/* =====================================================================
   Recherche & filtres
   ===================================================================== */
function hasFilters() {
  const f = ui.filters;
  return f.cats.length > 0 || f.status.length > 0 || Boolean(f.from || f.to);
}
const hasSearch = () => ui.query.trim().length > 0 || hasFilters();

function filtersCount() {
  const f = ui.filters;
  return f.cats.length + f.status.length + (f.from || f.to ? 1 : 0);
}

/** Applique recherche + filtres + tri à une liste de lots. */
function applyFilters(items) {
  const words = norm(ui.query).split(/\s+/).filter(Boolean);
  const f = ui.filters;
  const out = items.filter((it) => {
    if (words.length) {
      const hay = norm(`${it.name} ${it.brand || ''} ${it.barcode || ''} ${it.size || ''}`);
      if (!words.every((w) => hay.includes(w))) return false;
    }
    if (f.cats.length && !f.cats.includes(it.category_id)) return false;
    if (f.status.length && !f.status.includes(statusOf(it))) return false;
    if (f.from || f.to) {
      if (!it.expiry) return false;
      if (f.from && it.expiry < f.from) return false;
      if (f.to && it.expiry > f.to) return false;
    }
    return true;
  });
  return sortItems(out, ui.sort);
}

function sortItems(items, sort) {
  const byExpiry = (a, b) => (a.expiry || '9999').localeCompare(b.expiry || '9999') || a.name.localeCompare(b.name, 'fr');
  const fns = {
    expiry: byExpiry,
    name: (a, b) => a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' }),
    added: (a, b) => (b.added_at || '').localeCompare(a.added_at || '')
  };
  return [...items].sort(fns[sort] || byExpiry);
}

/** Raccourcis de dates. */
function presetRange(preset) {
  const t = today();
  if (preset === 'week') { const e = new Date(t); e.setDate(e.getDate() + 7); return [toISO(t), toISO(e)]; }
  if (preset === 'month') return [toISO(t), endOfMonthISO(t.getFullYear(), t.getMonth() + 1)];
  if (preset === '3months') return [toISO(t), toISO(addMonths(t, 3))];
  return ['', ''];
}
const PRESET_LABELS = { week: 'Cette semaine', month: 'Ce mois-ci', '3months': 'Dans les 3 mois' };

/** Puces des filtres actifs sous la barre de recherche (retirables d'un appui). */
function renderActiveChips() {
  const f = ui.filters;
  const chips = [];
  f.cats.forEach((id) => chips.push(`<button class="chip small removable" data-rm="cat" data-v="${id}">${esc(categoryById(id)?.name || 'Catégorie')}</button>`));
  f.status.forEach((s) => chips.push(`<button class="chip small removable" data-rm="status" data-v="${s}">${dotHTML(s, 16)} ${STATUS_INFO[s].label}</button>`));
  if (f.from || f.to) {
    const label = f.preset ? PRESET_LABELS[f.preset] : `${f.from ? 'du ' + parseISO(f.from).toLocaleDateString('fr-FR') : ''} ${f.to ? 'au ' + parseISO(f.to).toLocaleDateString('fr-FR') : ''}`.trim();
    chips.push(`<button class="chip small removable" data-rm="date">📅 ${esc(label)}</button>`);
  }
  if (chips.length > 1) chips.push(`<button class="chip small" data-rm="all">Tout effacer</button>`);
  $('activeChips').innerHTML = chips.join('');
  $('activeChips').hidden = chips.length === 0;
  const n = filtersCount();
  $('filtersCount').textContent = n;
  $('filtersCount').hidden = n === 0;
  $('btnFilters').classList.toggle('active', n > 0);
}

$('activeChips').addEventListener('click', (e) => {
  const b = e.target.closest('[data-rm]');
  if (!b) return;
  const f = ui.filters;
  const kind = b.dataset.rm;
  if (kind === 'cat') f.cats = f.cats.filter((c) => c !== b.dataset.v);
  if (kind === 'status') f.status = f.status.filter((s) => s !== b.dataset.v);
  if (kind === 'date') { f.from = ''; f.to = ''; f.preset = ''; }
  if (kind === 'all') resetFilters();
  render();
});

function resetFilters() {
  ui.filters = { cats: [], status: [], from: '', to: '', preset: '' };
}

/* Barre de recherche : résultats instantanés */
$('searchInput').addEventListener('input', (e) => {
  ui.query = e.target.value;
  $('searchClear').hidden = !ui.query;
  if (['priorite', 'reglages'].includes(ui.route.name)) { location.hash = '#/tout'; return; }
  render();
});
$('searchClear').onclick = () => {
  ui.query = '';
  $('searchInput').value = '';
  $('searchClear').hidden = true;
  render();
  $('searchInput').focus();
};

/* Panneau « Filtres » */
$('btnFilters').onclick = openFiltersPanel;

function openFiltersPanel() {
  const draw = () => {
    const f = ui.filters;
    const count = applyFilters(activeItems()).length;
    return `
      <div class="field"><span class="field-label">Catégories</span>
        <div class="chips-wrap">${activeCategories().map((c) => `<button class="chip small" data-f="cat" data-v="${c.id}" aria-pressed="${f.cats.includes(c.id)}">${esc(c.name)}</button>`).join('')}</div>
      </div>
      <div class="field"><span class="field-label">Statut</span>
        <div class="chips-wrap">${STATUSES.map((s) => `<button class="chip" data-f="status" data-v="${s}" aria-pressed="${f.status.includes(s)}">${dotHTML(s, 20)} ${STATUS_INFO[s].label} <small>(${STATUS_INFO[s].long})</small></button>`).join('')}</div>
      </div>
      <div class="field"><span class="field-label">Date de péremption</span>
        <div class="chips-wrap" style="margin-bottom:10px">${Object.entries(PRESET_LABELS).map(([k, l]) => `<button class="chip small" data-f="preset" data-v="${k}" aria-pressed="${f.preset === k}">${l}</button>`).join('')}</div>
        <div class="two-cols">
          <label class="field" style="margin:0"><span>Du</span><input type="date" data-f="from" value="${f.from}"></label>
          <label class="field" style="margin:0"><span>Au</span><input type="date" data-f="to" value="${f.to}"></label>
        </div>
      </div>
      <div class="field"><span class="field-label">Trier par</span>
        <div class="seg">${[['expiry', 'Péremption'], ['name', 'Nom'], ['added', 'Ajout']].map(([k, l]) => `<button data-f="sort" data-v="${k}" aria-pressed="${ui.sort === k}">${l}</button>`).join('')}</div>
      </div>
      <div class="btn-row">
        <button class="btn" data-f="reset">Réinitialiser</button>
        <button class="btn btn-primary" data-f="apply">Voir ${plural(count, 'résultat', 'résultats')}</button>
      </div>`;
  };
  const mount = (body) => {
    body.onclick = (e) => {
      const b = e.target.closest('button[data-f]');
      if (!b) return;
      const f = ui.filters, v = b.dataset.v;
      switch (b.dataset.f) {
        case 'cat': f.cats = f.cats.includes(v) ? f.cats.filter((x) => x !== v) : [...f.cats, v]; break;
        case 'status': f.status = f.status.includes(v) ? f.status.filter((x) => x !== v) : [...f.status, v]; break;
        case 'preset':
          if (f.preset === v) { f.preset = ''; f.from = ''; f.to = ''; }
          else { f.preset = v; [f.from, f.to] = presetRange(v); }
          break;
        case 'sort': ui.sort = v; break;
        case 'reset': resetFilters(); break;
        case 'apply':
          closeSheet().then(() => {
            if (!['home', 'cat', 'tout', 'priorite'].includes(ui.route.name)) location.hash = '#/tout';
            render();
          });
          return;
      }
      body.innerHTML = draw();
      render();
    };
    body.onchange = (e) => {
      const k = e.target.dataset.f;
      if (k === 'from' || k === 'to') {
        ui.filters[k] = e.target.value;
        ui.filters.preset = '';
        body.innerHTML = draw();
        render();
      }
    };
  };
  openSheet('Filtres', draw(), mount);
}

/* =====================================================================
   Routage
   ===================================================================== */
function parseRoute() {
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  if (!parts.length) return { name: 'home' };
  if (parts[0] === 'cat') return { name: 'cat', id: parts[1], status: parts[2] };
  if (['tout', 'priorite', 'reglages', 'scan'].includes(parts[0])) return { name: parts[0] };
  return { name: 'home' };
}

function onRouteChange() {
  const prev = ui.route;
  const next = parseRoute();
  if (next.name === 'scan') { history.replaceState(null, '', '#/'); ui.route = { name: 'home' }; render(); startScan(); return; }
  // Entrée dans une catégorie : on filtre sur elle (et sur la couleur si pastille)
  if (next.name === 'cat' && (prev.name !== 'cat' || prev.id !== next.id || prev.status !== next.status)) {
    resetFilters();
    ui.filters.cats = [next.id];
    if (STATUSES.includes(next.status)) ui.filters.status = [next.status];
    clearQuery();
  }
  // En quittant une catégorie, on efface les filtres qu'elle avait posés
  if (next.name !== 'cat' && prev.name === 'cat') { resetFilters(); clearQuery(); }
  ui.route = next;
  render();
  window.scrollTo(0, 0);
}

function clearQuery() {
  ui.query = '';
  $('searchInput').value = '';
  $('searchClear').hidden = true;
}

window.addEventListener('hashchange', onRouteChange);

/* L'onglet « Catégories » remet tout à zéro */
document.querySelector('[data-nav="home"]').addEventListener('click', () => {
  resetFilters(); clearQuery();
  if (ui.route.name === 'home') render();
});

/* =====================================================================
   Rendu principal
   ===================================================================== */
export function render() {
  const r = ui.route;
  // Ne pas redessiner les réglages pendant une saisie (garde le clavier ouvert)
  if (r.name === 'reglages' && view.contains(document.activeElement) && document.activeElement.matches('input, select')) return;

  document.querySelectorAll('.bottom-nav a').forEach((a) => {
    const n = a.dataset.nav;
    a.classList.toggle('active', n === r.name || (n === 'home' && r.name === 'cat'));
  });
  const urgent = activeItems().filter((i) => statusOf(i) !== 'green').length;
  $('navBadge').hidden = urgent === 0;
  $('navBadge').textContent = urgent;
  renderActiveChips();

  if (r.name === 'priorite') return renderPriority();
  if (r.name === 'reglages') return renderSettings();
  if (r.name === 'tout') return renderResults('Tous les produits');
  if (r.name === 'cat') {
    const cat = categoryById(r.id);
    const onlyThis = ui.filters.cats.length === 1 && ui.filters.cats[0] === r.id;
    return renderResults(onlyThis && cat ? cat.name : 'Résultats', onlyThis ? cat : null, true);
  }
  if (hasSearch()) return renderResults('Résultats');
  return renderHome();
}

/* ---------- Accueil : grille de catégories ---------- */
function renderHome() {
  const items = activeItems();
  const counts = {};
  for (const it of items) {
    const c = (counts[it.category_id] ||= { green: 0, orange: 0, red: 0, total: 0 });
    c[statusOf(it)]++; c.total++;
  }
  const red = items.filter((i) => statusOf(i) === 'red').length;
  const orange = items.filter((i) => statusOf(i) === 'orange').length;

  let banner = '';
  if (!items.length) {
    banner = `
      <div class="card" style="text-align:center">
        <span style="font-size:2.4rem">🥫</span>
        <h3>Votre garde-manger est vide</h3>
        <p>Scannez un premier produit avec le bouton vert, ou essayez l'appli avec des produits de démonstration.</p>
        <button class="btn btn-primary btn-block" data-act="demo">Charger les données de démo</button>
      </div>`;
  } else if (red || orange) {
    banner = `
      <a href="#/priorite" class="card" style="display:flex;align-items:center;gap:12px;text-decoration:none;color:inherit">
        <span style="font-size:1.6rem">⏰</span>
        <span style="flex:1"><strong>À consommer en priorité</strong><br>
          <span style="color:var(--text-2);font-size:.92rem">${red ? `${plural(red, 'produit périmé', 'produits périmés')}` : ''}${red && orange ? ' · ' : ''}${orange ? `${orange} bientôt` : ''}</span></span>
        <span aria-hidden="true">›</span>
      </a>`;
  }

  view.innerHTML = `${banner}
    <div class="cat-grid">
      ${activeCategories().map((cat) => {
        const c = counts[cat.id] || { green: 0, orange: 0, red: 0, total: 0 };
        return `
        <div class="cat-card">
          <button class="cat-card-main" data-cat="${cat.id}" aria-label="${esc(cat.name)}, ${plural(c.total, 'produit', 'produits')}">
            ${categoryIllu(cat)}
            <span class="cat-name">${esc(cat.name)}<br><span class="cat-total">${plural(c.total, 'produit', 'produits')}</span></span>
          </button>
          <div class="cat-dots">
            ${STATUSES.map((s) => `<button class="dot-btn ${s} ${c[s] ? '' : 'zero'}" data-cat="${cat.id}" data-status="${s}" aria-label="${STATUS_INFO[s].label} : ${c[s]}">${dotHTML(s)}${c[s]}</button>`).join('')}
          </div>
        </div>`;
      }).join('')}
    </div>`;
}

view.addEventListener('click', async (e) => {
  const catBtn = e.target.closest('[data-cat]');
  if (catBtn && ui.route.name === 'home') {
    location.hash = catBtn.dataset.status ? `#/cat/${catBtn.dataset.cat}/${catBtn.dataset.status}` : `#/cat/${catBtn.dataset.cat}`;
    return;
  }
  const act = e.target.closest('[data-act]')?.dataset.act;
  if (act === 'demo') { await loadDemo(); toast('25 produits de démonstration ajoutés'); }
  if (act === 'back') history.length > 1 ? history.back() : (location.hash = '#/');
});

/* ---------- Liste de résultats (catégorie, recherche, tout) ---------- */
function renderResults(title, cat = null, withBack = false) {
  const items = applyFilters(activeItems());
  view.innerHTML = `
    <div class="view-title">
      ${withBack ? `<button class="back-btn" data-act="back" aria-label="Retour"><svg viewBox="0 0 24 24"><path d="M15 18l-6-6 6-6"/></svg></button>` : ''}
      ${cat ? categoryIllu(cat, 'cat-illu cat-illu-sm') : ''}
      <h2>${esc(title)}</h2>
    </div>
    <div class="list-toolbar">
      <span class="count">${plural(items.length, 'produit', 'produits')}</span>
      <select class="select" id="sortSelect" aria-label="Trier">
        <option value="expiry" ${ui.sort === 'expiry' ? 'selected' : ''}>Péremption proche</option>
        <option value="name" ${ui.sort === 'name' ? 'selected' : ''}>Nom (A→Z)</option>
        <option value="added" ${ui.sort === 'added' ? 'selected' : ''}>Ajout récent</option>
      </select>
    </div>
    ${items.length ? productListHTML(items) + `<p class="hint-swipe">← Glissez un produit vers la gauche quand vous l'avez consommé</p>`
      : `<div class="empty"><span class="big">🔍</span>Aucun produit ne correspond.${hasFilters() ? '<br><br><button class="btn" data-act="reset">Effacer les filtres</button>' : ''}</div>`}`;
  $('sortSelect').onchange = (e) => { ui.sort = e.target.value; render(); };
  view.querySelector('[data-act="reset"]')?.addEventListener('click', () => { resetFilters(); clearQuery(); render(); });
}

function thumbHTML(it) {
  if (it.image_url) return `<span class="thumb"><img src="${esc(it.image_url)}" alt="" loading="lazy" onerror="this.remove()"></span>`;
  const cat = categoryById(it.category_id);
  return categoryIllu(cat, 'thumb');
}

function productListHTML(items) {
  return `<ul class="product-list">${items.map((it) => {
    const s = statusOf(it);
    return `
    <li class="product-row" data-id="${it.id}">
      <div class="swipe-bg" aria-hidden="true">−1 Consommé ✓</div>
      <button class="product-card" data-open="${it.id}">
        ${thumbHTML(it)}
        <span class="p-info">
          <span class="p-name">${esc(it.name)}</span>
          <span class="p-brand">${esc([it.brand, it.size].filter(Boolean).join(' · ')) || '&nbsp;'}</span>
          <span class="p-meta"><span class="p-qty">×${it.quantity}</span><span>${formatExpiry(it)}</span></span>
        </span>
        <span class="p-side">${dotHTML(s, 30)}<small>${STATUS_INFO[s].label}</small></span>
      </button>
    </li>`;
  }).join('')}</ul>`;
}

/* ---------- Glisser vers la gauche = consommé ---------- */
let drag = null;
view.addEventListener('pointerdown', (e) => {
  const card = e.target.closest('.product-card');
  if (!card || e.button > 0) return;
  drag = { card, x: e.clientX, y: e.clientY, dx: 0, active: false, id: card.dataset.open };
});
view.addEventListener('pointermove', (e) => {
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (!drag.active) {
    if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) { drag = null; return; } // défilement vertical
    if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy)) { drag.active = true; drag.card.classList.add('dragging'); drag.card.setPointerCapture?.(e.pointerId); }
  }
  if (drag.active) {
    drag.dx = Math.min(0, dx);
    drag.card.style.transform = `translateX(${drag.dx}px)`;
  }
});
const endDrag = async () => {
  if (!drag) return;
  const d = drag; drag = null;
  d.card.classList.remove('dragging');
  if (!d.active) return;
  d.suppressClick = true;
  lastDragEnd = Date.now();
  if (d.dx < -90) {
    d.card.style.transform = 'translateX(-100%)';
    await consumeWithUndo(d.id);
  } else {
    d.card.style.transform = '';
  }
};
let lastDragEnd = 0;
view.addEventListener('pointerup', endDrag);
view.addEventListener('pointercancel', endDrag);

// Appui simple sur un produit = ouvrir sa fiche
view.addEventListener('click', (e) => {
  const card = e.target.closest('[data-open]');
  if (!card || Date.now() - lastDragEnd < 300) return;
  openProduct(card.dataset.open);
});

async function consumeWithUndo(id) {
  const before = await consume(id, 1);
  if (!before) return;
  const left = before.quantity - 1;
  toast(left > 0 ? `${before.name} : 1 consommé (reste ${left})` : `${before.name} retiré du stock`, {
    action: 'Annuler', onAction: () => restoreItem(before)
  });
}

/* ---------- À consommer en priorité ---------- */
function renderPriority() {
  const items = sortItems(applyFilters(activeItems()), 'expiry');
  const red = items.filter((i) => statusOf(i) === 'red');
  const orange = items.filter((i) => statusOf(i) === 'orange');
  view.innerHTML = `
    <div class="view-title"><h2>À consommer en priorité</h2></div>
    <p class="view-sub">Produits périmés ou qui périment dans les 6 mois, du plus urgent au moins urgent.</p>
    ${!red.length && !orange.length ? `<div class="empty"><span class="big">🎉</span>Rien d'urgent : tout est au vert !</div>` : ''}
    ${red.length ? `<h3 class="section-title">${dotHTML('red', 22)} Date dépassée (${red.length})</h3>${productListHTML(red)}` : ''}
    ${orange.length ? `<h3 class="section-title">${dotHTML('orange', 22)} Dans 6 mois ou moins (${orange.length})</h3>${productListHTML(orange)}` : ''}
    ${red.length || orange.length ? `<p class="hint-swipe">← Glissez un produit vers la gauche quand vous l'avez consommé</p>` : ''}`;
}

/* =====================================================================
   Composants de formulaire réutilisables
   ===================================================================== */
const MONTH_NAMES = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];

/** Sélecteur de date : jour précis, mois/année seulement, ou sans date. */
function dateEditorHTML(item = {}) {
  const mode = !item.expiry && item.id ? 'none' : item.expiry_precision === 'month' ? 'month' : 'day';
  const d = item.expiry ? parseISO(item.expiry) : addMonths(today(), 6);
  const y0 = today().getFullYear();
  return `
  <div class="field" data-date-editor data-mode="${mode}">
    <span class="field-label">Date de péremption (DLC ou DDM)</span>
    <div class="seg" style="margin-bottom:8px">
      <button type="button" data-mode-btn="day" aria-pressed="${mode === 'day'}">Jour précis</button>
      <button type="button" data-mode-btn="month" aria-pressed="${mode === 'month'}">Mois / année</button>
      <button type="button" data-mode-btn="none" aria-pressed="${mode === 'none'}">Sans date</button>
    </div>
    <div data-pane="day" ${mode === 'day' ? '' : 'hidden'}><input type="date" name="exp_day" value="${item.expiry && mode === 'day' ? item.expiry : ''}" class="input"></div>
    <div data-pane="month" class="two-cols" ${mode === 'month' ? '' : 'hidden'}>
      <select name="exp_month" class="input">${MONTH_NAMES.map((m, i) => `<option value="${i + 1}" ${d.getMonth() === i ? 'selected' : ''}>${m}</option>`).join('')}</select>
      <select name="exp_year" class="input">${Array.from({ length: 13 }, (_, k) => y0 - 2 + k).map((y) => `<option ${d.getFullYear() === y ? 'selected' : ''}>${y}</option>`).join('')}</select>
    </div>
    <div class="chips-wrap" data-pane="quick" style="margin-top:8px" ${mode === 'none' ? 'hidden' : ''}>
      ${[['+1 sem.', 0, 7], ['+1 mois', 1, 0], ['+3 mois', 3, 0], ['+6 mois', 6, 0], ['+1 an', 12, 0], ['+2 ans', 24, 0]].map(([l, m, dd]) => `<button type="button" class="chip small" data-quick="${m},${dd}">${l}</button>`).join('')}
    </div>
  </div>`;
}

function mountDateEditor(root) {
  const ed = root.querySelector('[data-date-editor]');
  const setMode = (mode) => {
    ed.dataset.mode = mode;
    ed.querySelectorAll('[data-mode-btn]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.modeBtn === mode));
    ed.querySelector('[data-pane="day"]').hidden = mode !== 'day';
    ed.querySelector('[data-pane="month"]').hidden = mode !== 'month';
    ed.querySelector('[data-pane="quick"]').hidden = mode === 'none';
  };
  ed.addEventListener('click', (e) => {
    const m = e.target.closest('[data-mode-btn]');
    if (m) setMode(m.dataset.modeBtn);
    const q = e.target.closest('[data-quick]');
    if (q) {
      const [months, days] = q.dataset.quick.split(',').map(Number);
      const d = addMonths(today(), months);
      d.setDate(d.getDate() + days);
      ed.querySelector('[name="exp_day"]').value = toISO(d);
      ed.querySelector('[name="exp_month"]').value = d.getMonth() + 1;
      ed.querySelector('[name="exp_year"]').value = d.getFullYear();
      ed.querySelectorAll('[data-quick]').forEach((b) => b.setAttribute('aria-pressed', b === q));
    }
  });
  return () => {
    const mode = ed.dataset.mode;
    if (mode === 'none') return { expiry: null, expiry_precision: 'day' };
    if (mode === 'month') {
      return { expiry: endOfMonthISO(+ed.querySelector('[name="exp_year"]').value, +ed.querySelector('[name="exp_month"]').value), expiry_precision: 'month' };
    }
    return { expiry: ed.querySelector('[name="exp_day"]').value || null, expiry_precision: 'day' };
  };
}

function stepperHTML(value, label = 'Quantité') {
  return `<div class="field"><span class="field-label">${label}</span>
    <div class="stepper" data-stepper><button type="button" data-step="-1" aria-label="Moins">−</button><output>${value}</output><button type="button" data-step="1" aria-label="Plus">+</button></div></div>`;
}
function mountStepper(root, min = 1) {
  const st = root.querySelector('[data-stepper]');
  const out = st.querySelector('output');
  st.addEventListener('click', (e) => {
    const b = e.target.closest('[data-step]');
    if (b) out.textContent = Math.max(min, Math.min(999, +out.textContent + +b.dataset.step));
  });
  return () => +out.textContent;
}

function categorySelectHTML(selectedId) {
  return `<label class="field"><span>Catégorie</span>
    <select name="category" class="input">${activeCategories().map((c) => `<option value="${c.id}" ${c.id === selectedId ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>`;
}

/** Photo prise avec le téléphone, réduite (≈ 20 Ko) pour être synchronisée. */
function resizePhoto(file, max = 360) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      resolve(c.toDataURL('image/jpeg', 0.72));
    };
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}

/* =====================================================================
   Fiche produit
   ===================================================================== */
export function openProduct(id) {
  const it = itemById(id);
  if (!it || it.deleted) return;
  const s = statusOf(it);
  const lots = sortItems(lotsOf(it), 'expiry');
  const html = `
    <div class="prod-head">
      ${thumbHTML(it)}
      <div><h3>${esc(it.name)}</h3><p>${esc([it.brand, it.size].filter(Boolean).join(' · '))}</p>
        ${it.barcode ? `<p style="font-size:.8rem">Code : ${esc(it.barcode)}</p>` : ''}</div>
    </div>
    <p><span class="status-label ${s}">${dotHTML(s, 20)} ${STATUS_INFO[s].label}</span>
      &nbsp;${formatExpiry(it)} <span style="color:var(--text-2)">${relativeExpiry(it)}</span></p>

    ${lots.length > 1 ? `
      <div class="field"><span class="field-label">Lots de ce produit (${lots.length})</span>
        <div class="lot-list">${lots.map((l) => `
          <button class="lot ${l.id === it.id ? 'current' : ''}" data-lot="${l.id}" type="button">
            ${dotHTML(statusOf(l), 22)}<span class="grow">${formatExpiry(l)}</span><strong>×${l.quantity}</strong>
          </button>`).join('')}</div>
      </div>` : ''}

    ${stepperHTML(it.quantity, 'Quantité de ce lot')}
    ${dateEditorHTML(it)}
    ${categorySelectHTML(it.category_id)}
    <details style="margin-bottom:16px"><summary style="font-weight:600;color:var(--text-2);padding:6px 0">Modifier le nom, la marque…</summary>
      <label class="field" style="margin-top:10px"><span>Nom</span><input type="text" name="name" value="${esc(it.name)}"></label>
      <label class="field"><span>Marque</span><input type="text" name="brand" value="${esc(it.brand || '')}"></label>
      <label class="field"><span>Contenance</span><input type="text" name="size" value="${esc(it.size || '')}"></label>
    </details>
    <button class="btn btn-primary btn-block" data-a="save">Enregistrer</button>
    <div class="btn-row" style="margin-top:10px">
      <button class="btn" data-a="newlot">+ Nouveau lot</button>
      <button class="btn btn-danger" data-a="delete">Supprimer</button>
    </div>`;

  openSheet('Fiche produit', html, (body) => {
    const getQty = mountStepper(body, 0);
    const getDate = mountDateEditor(body);
    body.onclick = async (e) => {
      const lot = e.target.closest('[data-lot]');
      if (lot && lot.dataset.lot !== it.id) return openProduct(lot.dataset.lot);
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (a === 'save') {
        const category_id = body.querySelector('[name="category"]').value;
        const qty = getQty();
        const patch = {
          ...getDate(), category_id, quantity: qty,
          name: body.querySelector('[name="name"]').value.trim() || it.name,
          brand: body.querySelector('[name="brand"]').value.trim() || null,
          size: body.querySelector('[name="size"]').value.trim() || null
        };
        if (qty === 0) { closeSheet(); const before = await removeItem(it.id); toast(`${it.name} retiré du stock`, { action: 'Annuler', onAction: () => restoreItem(before) }); return; }
        if (category_id !== it.category_id) {
          // La correction est mémorisée pour ce code-barres et appliquée aux autres lots
          await rememberBarcode(it.barcode, category_id);
          for (const l of lots) if (l.id !== it.id) await updateItem(l.id, { category_id });
        }
        await updateItem(it.id, patch);
        closeSheet();
        toast('Modifications enregistrées');
      }
      if (a === 'delete') {
        closeSheet();
        const before = await removeItem(it.id);
        toast(`${it.name} supprimé`, { action: 'Annuler', onAction: () => restoreItem(before) });
      }
      if (a === 'newlot') {
        addForm({ barcode: it.barcode, name: it.name, brand: it.brand, size: it.size, image_url: it.image_url, category_id: it.category_id }, { title: 'Nouveau lot' });
      }
    };
  });
}

/* =====================================================================
   Ajout de produits : scan → identification → formulaire
   ===================================================================== */
export async function startScan() {
  const res = await scanBarcode();
  if (!res) return;
  if (res.noCode) return addForm({}, { title: 'Ajout manuel' });
  if (res.manual) return manualCodeForm();
  return handleCode(res.code);
}

$('fabScan').onclick = startScan;

function manualCodeForm() {
  openSheet('Saisir le code-barres', `
    <label class="field"><span>Les chiffres sous le code-barres</span>
      <input type="text" name="code" inputmode="numeric" pattern="[0-9]*" autocomplete="off" placeholder="ex. 3017620422003" class="input"></label>
    <button class="btn btn-primary btn-block" data-a="go">Rechercher</button>
    <button class="btn btn-block" data-a="nocode" style="margin-top:10px">Ajouter sans code-barres</button>`,
  (body) => {
    const input = body.querySelector('[name="code"]');
    setTimeout(() => input.focus(), 200);
    const go = () => { const v = input.value.replace(/\D/g, ''); if (v.length >= 6) handleCode(v); else input.focus(); };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
    body.onclick = (e) => {
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (a === 'go') go();
      if (a === 'nocode') addForm({}, { title: 'Ajout manuel' });
    };
  });
}

/** Catégorie proposée : d'abord la mémoire des corrections, puis l'API. */
function suggestedCategory(barcode, categoryKey) {
  const remembered = barcode && state.barcodes[barcode]?.category_id;
  const mem = remembered && categoryById(remembered);
  if (mem && !mem.deleted) return mem.id;
  return (categoryByKey(categoryKey) || fallbackCategory())?.id;
}

async function handleCode(code) {
  openSheet('Recherche du produit…', `<div class="loading"><div class="spinner"></div>Identification de ${esc(code)}…</div>`);
  const existing = sortItems(activeItems().filter((i) => i.barcode === code), 'expiry');

  // Déjà en stock : on réutilise les infos connues, sans appel réseau
  if (existing.length) return existingChoice(code, existing);

  const prod = navigator.onLine ? await lookupBarcode(code) : null;
  if (!sheetOpen) return; // fermé entre-temps
  if (!prod) {
    return addForm({ barcode: code, category_id: suggestedCategory(code, null) }, {
      title: 'Produit inconnu',
      notice: navigator.onLine
        ? "Ce code-barres n'est pas dans les bases Open Food Facts / Beauty / Products. Complétez la fiche (vous pouvez prendre une photo)."
        : 'Pas de connexion : complétez la fiche à la main.'
    });
  }
  addForm({ ...prod, category_id: suggestedCategory(code, prod.categoryKey) }, { title: 'Nouveau produit', autoCategory: (categoryByKey(prod.categoryKey) || fallbackCategory())?.id });
}

/**
 * Retire `n` unités d'un produit, en commençant par le lot qui périme le plus tôt
 * (ou uniquement dans `onlyLot`). Renvoie les copies d'avant pour « Annuler ».
 */
async function takeFromLots(lots, n, onlyLot = null) {
  const snapshots = [];
  let left = n;
  for (const lot of onlyLot ? [onlyLot] : lots) {
    if (left <= 0) break;
    const take = Math.min(left, lot.quantity);
    snapshots.push(await consume(lot.id, take));
    left -= take;
  }
  return { snapshots, removed: n - left };
}

/** Produit déjà présent : ajouter au stock existant, créer un nouveau lot, ou le retirer. */
function existingChoice(code, lots) {
  const ref = lots[0];
  const total = lots.reduce((s, l) => s + l.quantity, 0);
  openSheet('Déjà en stock', `
    <div class="prod-head">${thumbHTML(ref)}<div><h3>${esc(ref.name)}</h3><p>${esc([ref.brand, ref.size].filter(Boolean).join(' · '))}</p></div></div>
    <div class="notice">Ce produit est déjà dans le garde-manger : ${total} en stock${lots.length > 1 ? ` (${lots.length} lots)` : ''}.</div>
    ${stepperHTML(1, 'Quantité')}

    <button class="btn btn-danger btn-block" data-a="remove" style="margin-bottom:6px">− Retirer du garde-manger</button>
    <p style="margin:0 0 16px;color:var(--text-2);font-size:.85rem">${lots.length > 1 ? 'Retire en priorité le lot qui périme le plus tôt.' : `Lot du ${formatExpiry(ref)}.`}</p>
    ${lots.length > 1 ? `
      <span class="field-label">Ou retirer d'un lot précis :</span>
      <div class="lot-list" style="margin-top:6px">${lots.map((l) => `
        <button class="lot" type="button" data-remove="${l.id}">${dotHTML(statusOf(l), 22)}<span class="grow">${formatExpiry(l)} · ×${l.quantity}</span><strong style="color:var(--red)">− Retirer</strong></button>`).join('')}
      </div>` : ''}

    <span class="field-label">Ajouter au stock existant :</span>
    <div class="lot-list" style="margin-top:6px">${lots.map((l) => `
      <button class="lot" type="button" data-add="${l.id}">${dotHTML(statusOf(l), 22)}<span class="grow">${formatExpiry(l)} · ×${l.quantity}</span><strong style="color:var(--accent)">+ Ajouter</strong></button>`).join('')}
    </div>
    <button class="btn btn-primary btn-block" data-a="newlot">Nouveau lot avec une autre date</button>`,
  (body) => {
    const getQty = mountStepper(body, 1);
    body.onclick = async (e) => {
      const rmLot = e.target.closest('[data-remove]');
      if (rmLot || e.target.closest('[data-a="remove"]')) {
        const { snapshots, removed } = await takeFromLots(lots, getQty(), rmLot ? itemById(rmLot.dataset.remove) : null);
        closeSheet();
        const left = activeItems().filter((i) => i.barcode === code).reduce((s, l) => s + l.quantity, 0);
        toast(left ? `${ref.name} : −${removed} (reste ${left})` : `${ref.name} retiré du garde-manger`, {
          action: 'Annuler', onAction: async () => { for (const s of snapshots) await restoreItem(s); }
        });
        return;
      }
      const add = e.target.closest('[data-add]');
      if (add) {
        const lot = itemById(add.dataset.add);
        const n = getQty();
        await updateItem(lot.id, { quantity: lot.quantity + n });
        closeSheet();
        toast(`${lot.name} : +${n} (total ${lot.quantity + n})`, { action: 'Annuler', onAction: () => updateItem(lot.id, { quantity: lot.quantity }) });
      }
      if (e.target.closest('[data-a="newlot"]')) {
        addForm({ barcode: code, name: ref.name, brand: ref.brand, size: ref.size, image_url: ref.image_url, category_id: ref.category_id, quantity: getQty() }, { title: 'Nouveau lot' });
      }
    };
  });
}

/** Formulaire d'ajout (pré-rempli après un scan, ou vide pour un ajout manuel). */
function addForm(data, { title = 'Nouveau produit', notice = '', autoCategory = null } = {}) {
  let photo = data.image_url || null;
  const catId = data.category_id || fallbackCategory()?.id;
  const html = `
    ${notice ? `<div class="notice warn">${esc(notice)}</div>` : ''}
    <div class="prod-head">
      <label class="photo-pick" aria-label="Prendre une photo">
        <span class="thumb" id="addThumb">${photo ? `<img src="${esc(photo)}" alt="">` : '<svg viewBox="0 0 24 24"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>'}</span>
        <input type="file" accept="image/*" capture="environment" name="photo">
      </label>
      <div style="flex:1">
        ${data.barcode ? `<p style="font-size:.85rem">Code-barres : ${esc(data.barcode)}</p>` : ''}
        <p style="font-size:.85rem">Touchez l'image pour ${photo ? 'changer la' : 'prendre une'} photo</p>
      </div>
    </div>
    <label class="field"><span>Nom du produit *</span><input type="text" name="name" value="${esc(data.name || '')}" required placeholder="ex. Lentilles corail"></label>
    <div class="two-cols">
      <label class="field"><span>Marque</span><input type="text" name="brand" value="${esc(data.brand || '')}"></label>
      <label class="field"><span>Contenance</span><input type="text" name="size" value="${esc(data.size || '')}" placeholder="500 g"></label>
    </div>
    ${categorySelectHTML(catId)}
    ${dateEditorHTML({})}
    ${stepperHTML(data.quantity || 1)}
    <button class="btn btn-primary btn-block" data-a="add">Ajouter au garde-manger</button>`;

  openSheet(title, html, (body) => {
    const getQty = mountStepper(body, 1);
    const getDate = mountDateEditor(body);
    if (!data.name) setTimeout(() => body.querySelector('[name="name"]').focus(), 250);
    body.querySelector('[name="photo"]').addEventListener('change', async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      photo = await resizePhoto(f);
      $('addThumb').innerHTML = `<img src="${photo}" alt="">`;
    });
    body.onclick = async (e) => {
      if (!e.target.closest('[data-a="add"]')) return;
      const nameEl = body.querySelector('[name="name"]');
      if (!nameEl.value.trim()) { nameEl.focus(); nameEl.style.borderColor = 'var(--red)'; return; }
      const category_id = body.querySelector('[name="category"]').value;
      const item = await addItem({
        barcode: data.barcode || null,
        name: nameEl.value, brand: body.querySelector('[name="brand"]').value, size: body.querySelector('[name="size"]').value.trim(),
        image_url: photo, category_id, quantity: getQty(), ...getDate()
      });
      // Mémorise la catégorie choisie si elle diffère du classement automatique
      if (data.barcode && (category_id !== (autoCategory ?? data.category_id) || state.barcodes[data.barcode])) await rememberBarcode(data.barcode, category_id);
      closeSheet();
      toast(`${item.name} ajouté (${categoryById(category_id)?.name})`, { action: 'Annuler', onAction: () => removeItem(item.id) });
    };
  });
}

/* =====================================================================
   Réglages
   ===================================================================== */
function renderSettings() {
  const h = state.household;
  const theme = localStorage.getItem('gm-theme') || 'auto';
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);

  let household;
  if (!isConfigured()) {
    household = `<p><strong>Mode local</strong> : les données restent sur ce téléphone.</p>
      <p>Pour partager le garde-manger avec tout le foyer, configurez le serveur gratuit Supabase (voir le fichier README, étape 1) puis redéployez l'appli.</p>`;
  } else if (!h) {
    household = `<p>Créez un foyer puis partagez son code avec les autres membres, ou rejoignez un foyer existant.</p>
      <label class="field"><span>Nom du foyer</span><input type="text" id="hhName" placeholder="ex. Famille Martin"></label>
      <button class="btn btn-primary btn-block" data-s="create">Créer le foyer</button>
      <hr style="border:0;border-top:1px solid var(--border);margin:18px 0">
      <label class="field"><span>Code d'invitation reçu</span><input type="text" id="hhCode" placeholder="ex. K7P2QX" autocapitalize="characters" style="text-transform:uppercase;letter-spacing:.2em"></label>
      <button class="btn btn-block" data-s="join">Rejoindre ce foyer</button>`;
  } else {
    household = `<p>Foyer <strong>${esc(h.name)}</strong> · partagez ce code ou ce QR code avec les membres du foyer :</p>
      <div class="invite-code">${esc(h.invite_code)}</div>
      <div class="qr" id="qrBox"><div class="spinner"></div></div>
      <button class="btn btn-primary btn-block" data-s="share">Partager l'invitation</button>
      <button class="btn btn-block" data-s="sync">Synchroniser maintenant</button>
      <button class="btn btn-block" data-s="leave">Quitter ce foyer</button>`;
  }

  const install = standalone ? '' : `
    <div class="card"><h3>📲 Installer l'appli</h3>
      ${ui.deferredInstall ? `<button class="btn btn-primary btn-block" data-s="install">Installer sur ce téléphone</button>` : isIOS
        ? `<p>Dans Safari : touchez <strong>Partager</strong> <span aria-hidden="true">⎋</span> puis <strong>« Sur l'écran d'accueil »</strong>.</p>`
        : `<p>Dans Chrome : menu <strong>⋮</strong> puis <strong>« Ajouter à l'écran d'accueil »</strong> (ou « Installer l'application »).</p>`}
    </div>`;

  view.innerHTML = `
    <div class="view-title"><h2>Réglages</h2></div>
    ${install}
    <div class="card"><h3>👨‍👩‍👧 Foyer partagé</h3>${household}</div>

    <div class="card"><h3>🗂️ Catégories</h3>
      <p>Renommez (touchez le nom), changez l'illustration, réordonnez ou supprimez.</p>
      <div id="catEditor">${activeCategories().map((c, i, arr) => `
        <div class="cat-edit" data-id="${c.id}">
          <button class="cat-illu-btn" data-s="icon" aria-label="Changer l'illustration" style="border:0;background:none;padding:0">${categoryIllu(c)}</button>
          <input type="text" value="${esc(c.name)}" data-s="rename" aria-label="Nom de la catégorie">
          <button class="mini-btn" data-s="up" ${i === 0 ? 'disabled' : ''} aria-label="Monter">▲</button>
          <button class="mini-btn" data-s="down" ${i === arr.length - 1 ? 'disabled' : ''} aria-label="Descendre">▼</button>
          <button class="mini-btn" data-s="del" aria-label="Supprimer" ${arr.length <= 1 ? 'disabled' : ''}>🗑</button>
        </div>`).join('')}</div>
      <div style="display:flex;gap:8px;margin-top:12px">
        <input type="text" id="newCat" class="input" placeholder="Nouvelle catégorie">
        <button class="btn btn-primary" data-s="addcat">Ajouter</button>
      </div>
    </div>

    <div class="card"><h3>🎨 Apparence</h3>
      <div class="seg">${[['auto', 'Automatique'], ['light', 'Clair'], ['dark', 'Sombre']].map(([k, l]) => `<button data-s="theme" data-v="${k}" aria-pressed="${theme === k}">${l}</button>`).join('')}</div>
    </div>

    <div class="card"><h3>🔔 Notifications</h3>
      <label class="switch-row"><span>Me prévenir quand un produit passe à l'orange ou au rouge</span>
        <input type="checkbox" class="switch" id="notifSwitch" ${notifSupported() ? '' : 'disabled'}></label>
      ${notifSupported() ? '' : `<p style="margin-top:10px">${isIOS ? "Sur iPhone (iOS 16.4 ou plus), installez d'abord l'appli sur l'écran d'accueil." : 'Non disponible sur ce navigateur.'}</p>`}
    </div>

    <div class="card"><h3>💾 Données</h3>
      <button class="btn btn-block" data-s="json">Sauvegarder (JSON)</button>
      <button class="btn btn-block" data-s="csv">Exporter pour tableur (CSV)</button>
      <label class="btn btn-block" style="margin-top:8px">Restaurer une sauvegarde<input type="file" accept="application/json,.json" id="importFile" hidden></label>
      <button class="btn btn-block" data-s="demo">Charger les données de démo</button>
      <button class="btn btn-block" data-s="wipe" style="color:var(--red)">Vider le garde-manger</button>
    </div>
    <p class="small-print">Mon Garde-Manger · données produits : Open Food Facts, Open Beauty Facts, Open Products Facts (licence ODbL)</p>`;

  notifEnabled().then((on) => { const sw = $('notifSwitch'); if (sw) sw.checked = on; });
  if (h) drawQR($('qrBox'), inviteURL(h.invite_code));
}

const inviteURL = (code) => `${location.origin}${location.pathname}?join=${encodeURIComponent(code)}`;

/** QR code de l'invitation (bibliothèque qrcode-generator, dessiné en SVG). */
async function drawQR(box, text) {
  try {
    const mod = await import('https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/+esm');
    const qrcode = mod.default || mod;
    const qr = qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    const n = qr.getModuleCount();
    let path = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) path += `M${c} ${r}h1v1h-1z`;
    box.innerHTML = `<svg viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges" role="img" aria-label="QR code d'invitation"><path d="${path}" fill="#000"/></svg>`;
  } catch {
    box.innerHTML = '<small>QR code indisponible hors ligne</small>';
  }
}

view.addEventListener('click', async (e) => {
  if (ui.route.name !== 'reglages') return;
  const b = e.target.closest('[data-s]');
  if (!b) return;
  const row = b.closest('.cat-edit');
  const catId = row?.dataset.id;
  try {
    switch (b.dataset.s) {
      case 'create': {
        const name = $('hhName').value.trim() || 'Mon foyer';
        b.disabled = true; b.textContent = 'Création…';
        const h = await createHousehold(name);
        await setHousehold(h, { migrate: true });
        await restartSync();
        toast(`Foyer « ${h.name} » créé. Partagez le code ${h.invite_code} !`, { duration: 8000 });
        break;
      }
      case 'join': {
        const code = $('hhCode').value.trim();
        if (code.length < 4) return $('hhCode').focus();
        await doJoin(code);
        break;
      }
      case 'share': {
        const h = state.household;
        const text = `Rejoins notre garde-manger « ${h.name} » ! Code : ${h.invite_code}`;
        if (navigator.share) await navigator.share({ title: 'Mon Garde-Manger', text, url: inviteURL(h.invite_code) }).catch(() => {});
        else { await navigator.clipboard?.writeText(`${text}\n${inviteURL(h.invite_code)}`); toast('Invitation copiée'); }
        break;
      }
      case 'sync': await fullSync(); toast('Synchronisation terminée'); break;
      case 'leave':
        if (!confirm('Quitter ce foyer ? Les produits seront retirés de CE téléphone (ils restent pour les autres membres).')) return;
        await leaveHousehold(); await restartSync(); toast('Vous avez quitté le foyer');
        break;
      case 'install':
        ui.deferredInstall?.prompt();
        ui.deferredInstall = null;
        break;
      case 'icon': return openIconPicker(catId);
      case 'up': return moveCategory(catId, -1);
      case 'down': return moveCategory(catId, 1);
      case 'del': {
        const cat = categoryById(catId);
        const n = activeItems().filter((i) => i.category_id === catId).length;
        const target = activeCategories().find((c) => c.key === 'divers' && c.id !== catId) || activeCategories().find((c) => c.id !== catId);
        if (!confirm(`Supprimer « ${cat.name} » ?${n ? `\nSes ${n} produit(s) seront déplacés dans « ${target.name} ».` : ''}`)) return;
        await deleteCategory(catId, target.id);
        toast(`Catégorie « ${cat.name} » supprimée`);
        break;
      }
      case 'addcat': {
        const name = $('newCat').value.trim();
        if (!name) return $('newCat').focus();
        await addCategory(name, 'basket');
        toast(`Catégorie « ${name} » ajoutée`);
        break;
      }
      case 'theme': setTheme(b.dataset.v); render(); break;
      case 'json': exportJSON(); break;
      case 'csv': exportCSV(); break;
      case 'demo': await loadDemo(); toast('25 produits de démonstration ajoutés'); break;
      case 'wipe': {
        const items = activeItems();
        if (!items.length) return toast('Le garde-manger est déjà vide');
        if (!confirm(`Retirer les ${items.length} produits du garde-manger ?${state.household ? '\nCela les retire aussi pour tous les membres du foyer.' : ''}\n\nConseil : faites d'abord une sauvegarde.`)) return;
        for (const it of items) await removeItem(it.id);
        toast('Garde-manger vidé');
        break;
      }
    }
  } catch (err) {
    console.error(err);
    toast(err.message || 'Une erreur est survenue', { duration: 7000 });
    render();
  }
});

view.addEventListener('change', async (e) => {
  if (ui.route.name !== 'reglages') return;
  const t = e.target;
  if (t.dataset.s === 'rename') {
    const name = t.value.trim();
    const id = t.closest('.cat-edit').dataset.id;
    t.blur();
    if (name && name !== categoryById(id)?.name) { await updateCategory(id, { name }); toast('Catégorie renommée'); }
    else render();
  }
  if (t.id === 'notifSwitch') {
    try {
      if (t.checked) {
        const ok = await enableNotifications();
        t.checked = ok;
        toast(ok ? 'Notifications activées' : 'Notifications refusées par le téléphone');
      } else { await disableNotifications(); toast('Notifications désactivées'); }
    } catch (err) { t.checked = false; toast(err.message, { duration: 7000 }); }
  }
  if (t.id === 'importFile' && t.files[0]) {
    try {
      const data = await readBackup(t.files[0]);
      if (!confirm(`Restaurer cette sauvegarde (${data.items.length} produits, ${data.categories.length} catégories) ?\nLe contenu actuel sera remplacé.`)) return;
      await importData(data, { replace: true });
      toast('Sauvegarde restaurée');
    } catch (err) { toast(err.message, { duration: 7000 }); }
    t.value = '';
  }
});
view.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.matches('input[data-s="rename"], #newCat, #hhCode, #hhName')) {
    e.preventDefault();
    if (e.target.id === 'newCat') view.querySelector('[data-s="addcat"]').click();
    else if (e.target.id === 'hhCode') view.querySelector('[data-s="join"]').click();
    else if (e.target.id === 'hhName') view.querySelector('[data-s="create"]').click();
    else e.target.blur();
  }
});
// Valide le renommage quand on quitte le champ
view.addEventListener('focusout', (e) => {
  if (e.target.matches?.('input[data-s="rename"]')) setTimeout(render, 0);
});

function openIconPicker(catId) {
  const cat = categoryById(catId);
  openSheet(`Illustration : ${cat.name}`, `<div class="icon-grid">${Object.keys(ICONS).map((k) => `
    <button type="button" data-icon="${k}" aria-pressed="${cat.icon === k}" aria-label="${k}" style="background:none">${categoryIllu({ icon: k })}</button>`).join('')}</div>`,
  (body) => {
    body.onclick = async (e) => {
      const b = e.target.closest('[data-icon]');
      if (!b) return;
      await updateCategory(catId, { icon: b.dataset.icon });
      closeSheet();
    };
  });
}

/** Rejoindre un foyer (depuis le formulaire ou un lien / QR code). */
export async function doJoin(code) {
  if (activeItems().length && !confirm('Rejoindre ce foyer ? Les produits actuellement sur CE téléphone seront remplacés par ceux du foyer.\n(Faites une sauvegarde avant si besoin.)')) return;
  toast('Connexion au foyer…');
  const h = await joinHousehold(code);
  await setHousehold(h, { migrate: false });
  await restartSync();
  location.hash = '#/';
  toast(`Bienvenue dans le foyer « ${h.name} » !`);
}

/* =====================================================================
   Thème, état de synchro, installation
   ===================================================================== */
const darkQuery = matchMedia('(prefers-color-scheme: dark)');
export function setTheme(t) {
  localStorage.setItem('gm-theme', t);
  applyTheme();
}
function applyTheme() {
  const t = localStorage.getItem('gm-theme') || 'auto';
  const root = document.documentElement;
  root.dataset.theme = t;
  root.classList.toggle('is-dark', t === 'dark' || (t === 'auto' && darkQuery.matches));
}
darkQuery.addEventListener?.('change', applyTheme);

const SYNC_TITLES = { local: 'Mode local (ce téléphone uniquement)', offline: 'Hors ligne : les modifications seront envoyées au retour du réseau', syncing: 'Synchronisation…', online: 'Synchronisé avec le foyer', error: 'Erreur de synchronisation' };
onSyncStatus((s) => {
  const dot = $('syncDot');
  dot.className = 'sync-dot ' + ({ online: 'online', syncing: 'syncing', offline: 'offline', error: 'offline' }[s] || '');
  dot.title = SYNC_TITLES[s];
  dot.setAttribute('aria-label', SYNC_TITLES[s]);
});
$('syncDot').addEventListener('click', () => toast($('syncDot').title));

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  ui.deferredInstall = e;
  if (ui.route.name === 'reglages') render();
});

/* =====================================================================
   Démarrage de l'interface
   ===================================================================== */
export function initUI() {
  applyTheme();
  subscribe(() => render());
  onRouteChange();
}
