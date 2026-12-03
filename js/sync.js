/* =====================================================================
   Synchronisation avec Supabase (gratuit)
   - Connexion anonyme automatique (aucun compte à créer)
   - Foyer partagé via un code d'invitation
   - File d'envoi : les modifications faites hors ligne partent
     dès le retour du réseau
   - Temps réel : les modifications des autres téléphones arrivent
     instantanément (Supabase Realtime)
   ===================================================================== */

import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';
import { db } from './db.js';
import { state, emit, applyRemote, setLocalChangeHandler } from './store.js';

// Nom des tables côté serveur
const REMOTE_TABLE = { items: 'items', categories: 'categories', barcodes: 'barcode_categories' };
const CONFLICT = { items: 'id', categories: 'id', barcodes: 'household_id,barcode' };

let sb = null;
let channel = null;
let flushing = false;
let flushAgain = false;
let timer = null;

const statusListeners = new Set();
export let syncStatus = 'local'; // local | offline | syncing | online | error

export const isConfigured = () => Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
const canSync = () => isConfigured() && state.household && navigator.onLine;

export function onSyncStatus(fn) { statusListeners.add(fn); fn(syncStatus); }
function setStatus(s) { syncStatus = s; statusListeners.forEach((fn) => fn(s)); }

/** Charge la bibliothèque Supabase à la demande (mise en cache par le service worker). */
async function client() {
  if (sb) return sb;
  const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm');
  sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, storageKey: 'gm-auth' }
  });
  return sb;
}

/** Connexion anonyme (un identifiant invisible propre à ce téléphone). */
async function ensureAuth() {
  const c = await client();
  const { data } = await c.auth.getSession();
  if (data.session) return data.session.user;
  const { data: d, error } = await c.auth.signInAnonymously();
  if (error) throw new Error("Connexion impossible : vérifiez que « Anonymous sign-ins » est activé dans Supabase. (" + error.message + ')');
  return d.user;
}

/* ---------- Foyer ---------- */
export async function createHousehold(name) {
  await ensureAuth();
  const { data, error } = await (await client()).rpc('create_household', { p_name: name });
  if (error) throw new Error(error.message);
  return pickHousehold(data);
}

export async function joinHousehold(code) {
  await ensureAuth();
  const { data, error } = await (await client()).rpc('join_household', { p_code: code.trim().toUpperCase() });
  if (error) throw new Error(error.message.includes('introuvable') ? "Code d'invitation introuvable." : error.message);
  return pickHousehold(data);
}

function pickHousehold(data) {
  const h = Array.isArray(data) ? data[0] : data;
  if (!h) throw new Error('Réponse vide du serveur.');
  return { id: h.id, name: h.name, invite_code: h.invite_code };
}

/* ---------- Démarrage ---------- */
export function initSync() {
  setLocalChangeHandler(schedule);
  window.addEventListener('online', () => { fullSync(); startRealtime(); });
  window.addEventListener('offline', () => { if (state.household) setStatus('offline'); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') fullSync(); });
  if (!isConfigured() || !state.household) { setStatus('local'); return; }
  if (!navigator.onLine) { setStatus('offline'); return; }
  fullSync();
  startRealtime();
}

/** À appeler après avoir créé / rejoint / quitté un foyer. */
export async function restartSync() {
  stopRealtime();
  if (!state.household) { setStatus('local'); return; }
  await fullSync();
  startRealtime();
}

/** Envoi de la file + récupération complète. */
export async function fullSync() {
  if (!canSync()) { setStatus(state.household && isConfigured() ? 'offline' : 'local'); return; }
  setStatus('syncing');
  try {
    await ensureAuth();
    await flush();
    await pull();
    setStatus('online');
  } catch (e) {
    console.warn('[sync]', e);
    setStatus(navigator.onLine ? 'error' : 'offline');
  }
}

/** Planifie un envoi peu après une modification locale (regroupe les rafales). */
function schedule() {
  clearTimeout(timer);
  timer = setTimeout(async () => {
    if (!canSync()) return;
    try { setStatus('syncing'); await flush(); setStatus('online'); }
    catch (e) { console.warn('[sync]', e); setStatus(navigator.onLine ? 'error' : 'offline'); }
  }, 400);
}

/** Envoie les modifications en attente (dernière version de chaque ligne). */
async function flush() {
  if (flushing) { flushAgain = true; return; }
  flushing = true;
  try {
    do {
      flushAgain = false;
      const entries = await db.getAll('outbox');
      if (!entries.length) break;
      const latest = { items: new Map(), categories: new Map(), barcodes: new Map() };
      for (const e of entries) {
        if (e.row.household_id !== state.household.id) continue; // reste d'un ancien foyer
        latest[e.table].set(e.table === 'barcodes' ? e.row.barcode : e.row.id, e.row);
      }
      const c = await client();
      // Catégories d'abord (les produits y font référence)
      for (const table of ['categories', 'items', 'barcodes']) {
        const rows = [...latest[table].values()];
        if (!rows.length) continue;
        const { error } = await c.from(REMOTE_TABLE[table]).upsert(rows, { onConflict: CONFLICT[table] });
        if (error) throw new Error(error.message);
      }
      for (const e of entries) await db.delete('outbox', e.seq);
    } while (flushAgain);
  } finally {
    flushing = false;
  }
}

/** Récupère toutes les données du foyer (y compris les suppressions). */
async function pull() {
  const c = await client();
  const hid = state.household.id;
  for (const table of ['categories', 'items', 'barcodes']) {
    const { data, error } = await c.from(REMOTE_TABLE[table]).select('*').eq('household_id', hid);
    if (error) throw new Error(error.message);
    for (const row of data) await applyRemote(table, row, { silent: true });
  }
  emit();
}

/* ---------- Temps réel ---------- */
async function startRealtime() {
  if (!canSync() || channel) return;
  const c = await client();
  await ensureAuth();
  const hid = state.household.id;
  channel = c.channel(`foyer-${hid}`);
  for (const table of ['items', 'categories', 'barcodes']) {
    channel.on('postgres_changes',
      { event: '*', schema: 'public', table: REMOTE_TABLE[table], filter: `household_id=eq.${hid}` },
      (payload) => { if (payload.new && Object.keys(payload.new).length) applyRemote(table, payload.new); });
  }
  channel.subscribe((s) => {
    if (s === 'SUBSCRIBED') setStatus('online');
  });
}

function stopRealtime() {
  if (channel && sb) sb.removeChannel(channel);
  channel = null;
}
