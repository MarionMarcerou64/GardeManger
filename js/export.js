/* =====================================================================
   Export / sauvegarde des données (JSON complet ou CSV pour tableur)
   ===================================================================== */

import { state, activeItems, activeCategories, categoryById } from './store.js';
import { statusOf, STATUS_INFO } from './status.js';

function download(filename, content, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

const stamp = () => new Date().toISOString().slice(0, 10);

/** Sauvegarde complète, réimportable depuis les réglages. */
export function exportJSON() {
  const data = {
    app: 'mon-garde-manger',
    version: 1,
    exported_at: new Date().toISOString(),
    categories: activeCategories(),
    items: activeItems(),
    barcodes: Object.values(state.barcodes)
  };
  download(`garde-manger-${stamp()}.json`, JSON.stringify(data, null, 2), 'application/json');
}

/** Tableau lisible dans Excel / LibreOffice (séparateur « ; », encodage UTF-8 avec BOM). */
export function exportCSV() {
  const esc = (v) => {
    const s = v == null ? '' : String(v);
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = ['Produit', 'Marque', 'Contenance', 'Catégorie', 'Quantité', 'Péremption', 'Précision', 'Statut', 'Code-barres', 'Ajouté le'];
  const rows = activeItems().map((i) => [
    i.name, i.brand, i.size, categoryById(i.category_id)?.name, i.quantity, i.expiry,
    i.expiry_precision === 'month' ? 'mois/année' : 'jour', STATUS_INFO[statusOf(i)].label, i.barcode, i.added_at?.slice(0, 10)
  ]);
  const csv = '﻿' + [header, ...rows].map((r) => r.map(esc).join(';')).join('\r\n');
  download(`garde-manger-${stamp()}.csv`, csv, 'text/csv;charset=utf-8');
}

/** Lit un fichier de sauvegarde JSON. */
export async function readBackup(file) {
  const data = JSON.parse(await file.text());
  if (data.app !== 'mon-garde-manger' || !Array.isArray(data.items)) throw new Error("Ce fichier n'est pas une sauvegarde de Mon Garde-Manger.");
  return data;
}
