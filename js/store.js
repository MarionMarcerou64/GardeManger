/* =====================================================================
   Store : état de l'appli en mémoire + toutes les modifications.
   Chaque modification :
     1. est horodatée (updated_at) — « la dernière modification gagne »
     2. est écrite en local (IndexedDB) + ajoutée à la file d'envoi
     3. prévient l'interface (subscribe) et la synchronisation
   ===================================================================== */

import { db } from './db.js';
import { DEFAULT_CATEGORIES } from './categories.js';

export const LOCAL_HOUSEHOLD = 'local';

export const state = {
  items: [],          // lots (y compris supprimés : deleted = true)
  categories: [],
  barcodes: {},       // { '3017620422003': { category_id, ... } }
  household: null     // { id, name, invite_code } ou null (mode local)
};

const listeners = new Set();
let onLocalChange = () => {};

export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function emit() { listeners.forEach((fn) => fn(state)); }
/** Appelé par sync.js pour être prévenu des modifications locales. */
export function setLocalChangeHandler(fn) { onLocalChange = fn; }

export function newId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  // Repli pour vieux navigateurs
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

const now = () => new Date().toISOString();
const householdId = () => state.household?.id || LOCAL_HOUSEHOLD;

/* ---------- Chargement ---------- */
export async function load() {
  const [items, categories, barcodes, household] = await Promise.all([
    db.getAll('items'), db.getAll('categories'), db.getAll('barcodes'), db.getMeta('household', null)
  ]);
  state.items = items;
  state.categories = categories;
  state.barcodes = Object.fromEntries(barcodes.map((b) => [b.barcode, b]));
  state.household = household;
  if (!categories.length) await createDefaultCategories();
  emit();
}

export async function createDefaultCategories() {
  const t = now();
  for (const [i, c] of DEFAULT_CATEGORIES.entries()) {
    await persist('categories', { id: newId(), household_id: householdId(), key: c.key, name: c.name, icon: c.icon, position: i, deleted: false, updated_at: t });
  }
}

/* ---------- Lecture ---------- */
export const activeItems = () => state.items.filter((i) => !i.deleted && i.quantity > 0);
export const activeCategories = () => state.categories.filter((c) => !c.deleted).sort((a, b) => a.position - b.position);
export const categoryById = (id) => state.categories.find((c) => c.id === id);
export const categoryByKey = (key) => activeCategories().find((c) => c.key === key);
export const itemById = (id) => state.items.find((i) => i.id === id);
export const fallbackCategory = () => categoryByKey('divers') || activeCategories().at(-1);

/** Lots d'un même produit (même code-barres, ou même nom sans code-barres). */
export function lotsOf(item) {
  return activeItems().filter((i) => (item.barcode ? i.barcode === item.barcode : !i.barcode && i.name.toLowerCase() === item.name.toLowerCase()));
}

/* ---------- Écriture générique ---------- */
function upsertInState(table, row) {
  if (table === 'barcodes') { state.barcodes[row.barcode] = row; return; }
  const list = state[table];
  const idx = list.findIndex((r) => r.id === row.id);
  if (idx >= 0) list[idx] = row; else list.push(row);
}

async function persist(table, row) {
  row.updated_at = now();
  row.household_id = householdId();
  upsertInState(table, row);
  await db.putAndQueue(table, row);
}

async function save(table, row) {
  await persist(table, row);
  emit();
  onLocalChange();
  return row;
}

/* ---------- Produits (lots) ---------- */
export function addItem(data) {
  const item = {
    id: newId(),
    barcode: data.barcode || null,
    name: data.name?.trim() || 'Produit sans nom',
    brand: data.brand?.trim() || null,
    image_url: data.image_url || null,
    size: data.size || null,             // contenance (ex. « 500 g »)
    category_id: data.category_id,
    expiry: data.expiry || null,         // 'YYYY-MM-DD'
    expiry_precision: data.expiry_precision || 'day', // 'day' | 'month'
    quantity: Math.max(1, data.quantity || 1),
    added_at: data.added_at || now(),
    deleted: false
  };
  return save('items', item);
}

export function updateItem(id, patch) {
  const cur = itemById(id);
  if (!cur) return null;
  return save('items', { ...cur, ...patch });
}

/** « Consommé » : quantité -1 ; à 0 le lot est retiré. Renvoie une copie pour « Annuler ». */
export async function consume(id, n = 1) {
  const cur = itemById(id);
  if (!cur) return null;
  const before = { ...cur };
  const quantity = Math.max(0, cur.quantity - n);
  await save('items', { ...cur, quantity, deleted: quantity === 0 });
  return before;
}

export async function removeItem(id) {
  const cur = itemById(id);
  if (!cur) return null;
  const before = { ...cur };
  await save('items', { ...cur, deleted: true });
  return before;
}

/** Restaure un lot tel qu'il était (bouton « Annuler »). */
export function restoreItem(snapshot) {
  return save('items', { ...snapshot });
}

/* ---------- Mémoire des corrections de catégorie ---------- */
export function rememberBarcode(barcode, category_id) {
  if (!barcode) return;
  if (state.barcodes[barcode]?.category_id === category_id) return;
  return save('barcodes', { barcode, category_id });
}

/* ---------- Catégories ---------- */
export function addCategory(name, icon = 'box') {
  const pos = Math.max(-1, ...state.categories.map((c) => c.position)) + 1;
  return save('categories', { id: newId(), key: null, name: name.trim(), icon, position: pos, deleted: false });
}

export function updateCategory(id, patch) {
  const cur = categoryById(id);
  return save('categories', { ...cur, ...patch });
}

/** Supprime une catégorie ; ses produits sont déplacés dans `moveToId`. */
export async function deleteCategory(id, moveToId) {
  for (const it of state.items.filter((i) => i.category_id === id && !i.deleted)) {
    await persist('items', { ...it, category_id: moveToId });
  }
  await save('categories', { ...categoryById(id), deleted: true });
}

/** Déplace une catégorie d'un cran (dir = -1 vers le haut, +1 vers le bas). */
export async function moveCategory(id, dir) {
  const list = activeCategories();
  const i = list.findIndex((c) => c.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
  for (const [pos, c] of list.entries()) {
    if (c.position !== pos) await persist('categories', { ...c, position: pos });
  }
  emit();
  onLocalChange();
}

/* ---------- Données venant du serveur (synchronisation) ---------- */
/**
 * Fusionne une ligne reçue du serveur. On ignore la ligne si notre copie
 * locale est plus récente (elle sera envoyée par la file d'attente).
 */
export async function applyRemote(table, row, { silent = false } = {}) {
  const local = table === 'barcodes' ? state.barcodes[row.barcode] : state[table].find((r) => r.id === row.id);
  if (local && local.updated_at && new Date(local.updated_at) > new Date(row.updated_at)) return false;
  upsertInState(table, row);
  await db.put(table, row);
  if (!silent) emit();
  return true;
}

/* ---------- Foyer ---------- */
/**
 * Associe l'appareil à un foyer.
 * migrate = true : les données locales sont copiées dans le nouveau foyer (création).
 * migrate = false : les données locales sont effacées puis remplacées (rejoindre).
 */
export async function setHousehold(h, { migrate }) {
  state.household = h;
  await db.setMeta('household', h);
  await db.clear('outbox');
  if (migrate) {
    for (const table of ['categories', 'items']) {
      for (const row of [...state[table]]) await persist(table, { ...row });
    }
    for (const row of Object.values(state.barcodes)) await persist('barcodes', { ...row });
  } else {
    await wipeLocalData();
  }
  emit();
  onLocalChange();
}

export async function leaveHousehold() {
  state.household = null;
  await db.setMeta('household', null);
  await db.clear('outbox');
  await wipeLocalData();
  await createDefaultCategories();
  await db.clear('outbox');
  emit();
}

export async function wipeLocalData() {
  await Promise.all(['items', 'categories', 'barcodes'].map((s) => db.clear(s)));
  state.items = []; state.categories = []; state.barcodes = {};
}

/* ---------- Import (sauvegarde JSON / démo) ---------- */
export async function importData({ items = [], categories = [], barcodes = [] }, { replace = true } = {}) {
  if (replace) {
    // Les anciens éléments sont marqués supprimés (pour propager la suppression aux autres téléphones)
    for (const it of state.items.filter((i) => !i.deleted)) await persist('items', { ...it, deleted: true });
    for (const c of state.categories.filter((c) => !c.deleted)) await persist('categories', { ...c, deleted: true });
  }
  for (const c of categories) await persist('categories', { ...c });
  for (const it of items) await persist('items', { ...it });
  for (const b of barcodes) await persist('barcodes', { ...b });
  emit();
  onLocalChange();
}
