/* =====================================================================
   Notifications facultatives : un produit passe à l'orange ou au rouge
   - Vérifié à chaque ouverture de l'appli et chaque jour à minuit
   - Sur Android (appli installée), vérification aussi en arrière-plan
     via « Periodic Background Sync » (voir sw.js)
   - iPhone : nécessite iOS 16.4+ et l'appli ajoutée à l'écran d'accueil
   ===================================================================== */

import { db } from './db.js';
import { activeItems } from './store.js';
import { statusOf } from './status.js';

export const notifSupported = () => 'Notification' in window && 'serviceWorker' in navigator;

export async function notifEnabled() {
  return notifSupported() && Notification.permission === 'granted' && (await db.getMeta('notifEnabled', false)) === true;
}

/** Active les notifications (demande l'autorisation). Renvoie true si c'est accepté. */
export async function enableNotifications() {
  if (!notifSupported()) throw new Error("Les notifications ne sont pas disponibles ici. Sur iPhone, ajoutez d'abord l'appli à l'écran d'accueil.");
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') return false;
  await db.setMeta('notifEnabled', true);
  // Les produits déjà orange/rouges ne déclenchent pas de notification : on part de l'état actuel
  await db.setMeta('notified', currentStatuses());
  await registerPeriodic();
  return true;
}

export async function disableNotifications() {
  await db.setMeta('notifEnabled', false);
  try {
    const reg = await navigator.serviceWorker.ready;
    await reg.periodicSync?.unregister('check-expiry');
  } catch {}
}

function currentStatuses() {
  const map = {};
  for (const it of activeItems()) {
    const s = statusOf(it);
    if (s !== 'green') map[it.id] = s;
  }
  return map;
}

async function registerPeriodic() {
  try {
    const reg = await navigator.serviceWorker.ready;
    if (!reg.periodicSync) return;
    const p = await navigator.permissions.query({ name: 'periodic-background-sync' });
    if (p.state === 'granted') await reg.periodicSync.register('check-expiry', { minInterval: 12 * 3600 * 1000 });
  } catch {}
}

/** Compare avec le dernier état connu et notifie les produits qui ont changé de couleur. */
export async function checkAndNotify() {
  if (!(await notifEnabled())) return;
  const previous = await db.getMeta('notified', {});
  const current = currentStatuses();
  const red = [], orange = [];
  for (const it of activeItems()) {
    const s = current[it.id];
    if (s && previous[it.id] !== s) (s === 'red' ? red : orange).push(it.name);
  }
  await db.setMeta('notified', current);
  if (!red.length && !orange.length) return;
  const list = (a) => a.slice(0, 4).join(', ') + (a.length > 4 ? '…' : '');
  const body = [red.length && `🔴 Périmé : ${list(red)}`, orange.length && `🟠 À consommer bientôt : ${list(orange)}`].filter(Boolean).join('\n');
  const reg = await navigator.serviceWorker.ready;
  reg.showNotification('Mon Garde-Manger', { body, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: 'gm-expiry' });
}
