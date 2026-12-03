/* =====================================================================
   Mon Garde-Manger — point d'entrée
   Ordre de démarrage :
     1. chargement des données locales (fonctionne hors ligne)
     2. affichage
     3. synchronisation avec le foyer (si configurée)
     4. service worker (cache hors ligne) + notifications
     5. mise à jour automatique des pastilles chaque jour à minuit
   ===================================================================== */

import { load } from './store.js';
import { initUI, render, doJoin, toast } from './ui.js';
import { initSync, isConfigured } from './sync.js';
import { checkAndNotify } from './notify.js';

async function main() {
  await load();
  initUI();
  initSync();

  // Lien d'invitation (QR code) : ?join=CODE
  const params = new URLSearchParams(location.search);
  const join = params.get('join');
  if (join) {
    history.replaceState(null, '', location.pathname + location.hash);
    if (!isConfigured()) toast("Cette version de l'appli n'est pas reliée à un serveur : impossible de rejoindre un foyer.", { duration: 8000 });
    else doJoin(join).catch((e) => toast(e.message, { duration: 8000 }));
  }

  registerServiceWorker();
  scheduleMidnight();
  checkAndNotify().catch(() => {});

  // Au retour sur l'appli (téléphone déverrouillé…), on recalcule les pastilles
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') { render(); checkAndNotify().catch(() => {}); }
  });
}

/** Recalcule les pastilles chaque jour à minuit (si l'appli reste ouverte). */
function scheduleMidnight() {
  const next = new Date();
  next.setHours(24, 0, 5, 0);
  setTimeout(() => {
    render();
    checkAndNotify().catch(() => {});
    scheduleMidnight();
  }, next - Date.now());
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('Service worker :', e));
}

main().catch((e) => {
  console.error(e);
  document.getElementById('view').innerHTML = `<div class="empty"><span class="big">⚠️</span>Impossible de démarrer l'appli.<br><small>${String(e.message || e)}</small></div>`;
});
