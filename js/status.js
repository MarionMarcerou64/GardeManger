/* =====================================================================
   Statut de péremption (pastilles) et dates
   🟢 green  : péremption dans plus de 6 mois (ou pas de date)
   🟠 orange : dans 6 mois ou moins, pas encore dépassée
   🔴 red    : date dépassée
   ===================================================================== */

export const STATUSES = ['green', 'orange', 'red'];

// Libellés + symbole (accessibilité daltoniens : la couleur n'est jamais seule)
export const STATUS_INFO = {
  green:  { label: 'OK',          long: 'Plus de 6 mois',        emoji: '🟢', icon: '<path d="M5 12.5l4.5 4.5L19 7.5"/>' },
  orange: { label: 'Bientôt',     long: '6 mois ou moins',       emoji: '🟠', icon: '<path d="M12 6v7.5M12 18h.01"/>' },
  red:    { label: 'Périmé',      long: 'Date dépassée',         emoji: '🔴', icon: '<path d="M7 7l10 10M17 7 7 17"/>' }
};

/** Aujourd'hui à minuit (heure locale). */
export function today() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

/** 'YYYY-MM-DD' -> Date locale à minuit. */
export function parseISO(s) {
  if (!s) return null;
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** Date -> 'YYYY-MM-DD' (heure locale, sans décalage UTC). */
export function toISO(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Dernier jour du mois (pour les dates « mois/année seulement »). */
export function endOfMonthISO(year, month /* 1-12 */) {
  return toISO(new Date(year, month, 0));
}

export function addMonths(d, n) {
  const r = new Date(d);
  const day = r.getDate();
  r.setDate(1);
  r.setMonth(r.getMonth() + n);
  const last = new Date(r.getFullYear(), r.getMonth() + 1, 0).getDate();
  r.setDate(Math.min(day, last));
  return r;
}

/** Calcule le statut d'un lot à partir de la date du jour. */
export function statusOf(item, ref = today()) {
  if (!item.expiry) return 'green';
  const exp = parseISO(item.expiry);
  if (exp < ref) return 'red';
  return exp <= addMonths(ref, 6) ? 'orange' : 'green';
}

/** Nombre de jours avant péremption (négatif si dépassée). */
export function daysLeft(item, ref = today()) {
  if (!item.expiry) return Infinity;
  return Math.round((parseISO(item.expiry) - ref) / 86400000);
}

const MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

/** Affichage français de la date, selon la précision (jour ou mois). */
export function formatExpiry(item) {
  if (!item.expiry) return 'Sans date';
  const d = parseISO(item.expiry);
  if (item.expiry_precision === 'month') return `${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
  return d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

/** Texte relatif court : « dans 12 j », « périmé depuis 3 j »… */
export function relativeExpiry(item) {
  const n = daysLeft(item);
  if (n === Infinity) return '';
  if (n < 0) return `périmé depuis ${-n} j`;
  if (n === 0) return "aujourd'hui";
  if (n === 1) return 'demain';
  if (n < 60) return `dans ${n} j`;
  return `dans ${Math.round(n / 30.4)} mois`;
}

/** Pastille ronde avec symbole, en HTML. */
export function dotHTML(status, size = 18) {
  return `<span class="dot ${status}" style="width:${size}px;height:${size}px" role="img" aria-label="${STATUS_INFO[status].label}"><svg viewBox="0 0 24 24">${STATUS_INFO[status].icon}</svg></span>`;
}
