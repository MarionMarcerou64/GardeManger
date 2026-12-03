/* =====================================================================
   Identification d'un produit par son code-barres
   Bases ouvertes et gratuites (pas de clé nécessaire) :
     - Open Food Facts      (alimentaire)
     - Open Beauty Facts    (hygiène, beauté)
     - Open Products Facts  (entretien, autres produits)
   ===================================================================== */

import { guessCategoryKey } from './categories.js';

const SOURCES = [
  { id: 'food',     host: 'https://world.openfoodfacts.org' },
  { id: 'beauty',   host: 'https://world.openbeautyfacts.org' },
  { id: 'products', host: 'https://world.openproductsfacts.org' }
];
const FIELDS = 'product_name,product_name_fr,generic_name_fr,brands,image_front_small_url,image_front_url,image_url,quantity,categories_tags';

async function fetchProduct(host, code) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(`${host}/api/v2/product/${encodeURIComponent(code)}.json?fields=${FIELDS}&lc=fr`, { signal: ctrl.signal });
    if (!res.ok) return null;
    const data = await res.json();
    return data.status === 1 && data.product ? data.product : null;
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

/**
 * Cherche un produit. Renvoie null s'il est introuvable (ou hors ligne).
 * @returns {Promise<null|{barcode,name,brand,image_url,size,categoryKey,source}>}
 */
export async function lookupBarcode(code) {
  const codes = [code];
  if (/^\d{12}$/.test(code)) codes.push('0' + code); // UPC-A -> EAN-13

  for (const c of codes) {
    // L'alimentaire d'abord (le plus fréquent), puis les deux autres en parallèle
    let found = await fetchProduct(SOURCES[0].host, c);
    let source = 'food';
    if (!found) {
      const others = await Promise.all(SOURCES.slice(1).map((s) => fetchProduct(s.host, c)));
      const i = others.findIndex(Boolean);
      if (i >= 0) { found = others[i]; source = SOURCES[i + 1].id; }
    }
    if (found) {
      const name = found.product_name_fr || found.product_name || found.generic_name_fr || '';
      return {
        barcode: code,
        name: name.trim(),
        brand: (found.brands || '').split(',')[0].trim(),
        image_url: found.image_front_small_url || found.image_front_url || found.image_url || null,
        size: (found.quantity || '').replace(/\s*[e℮]$/u, '').trim(), // retire le « ℮ » (quantité estimée)
        categoryKey: guessCategoryKey(found.categories_tags || [], source),
        source
      };
    }
  }
  return null;
}
