/* =====================================================================
   Jeu de données de démonstration (25 produits)
   Les dates sont calculées par rapport à aujourd'hui, pour avoir
   toujours des produits verts, orange et rouges.
   Marques fictives.
   ===================================================================== */

import { addItem, categoryByKey, fallbackCategory, activeItems, removeItem } from './store.js';
import { today, toISO, endOfMonthISO } from './status.js';

// [nom, marque, contenance, catégorie, jours avant péremption (négatif = périmé), précision, quantité, code-barres]
const DEMO = [
  ['Spaghetti n°5',               'Pasta Bella',          '500 g',      'feculents',       420, 'month', 3, '2000000000015'],
  ['Riz basmati',                 'Les Rizières',         '1 kg',       'feculents',       150, 'month', 1, '2000000000022'],
  ['Lentilles vertes',            "Terroir d'ici",        '500 g',      'feculents',       600, 'month', 2, null],
  ['Thon au naturel',             'Océan Bleu',           '3 × 93 g',   'conserves',       900, 'day',   4, '2000000000039'],
  ['Petits pois carottes',        'Le Potager',           '400 g',      'conserves',       -20, 'day',   1, null],
  ['Sauce tomate basilic',        'Mamma Rosa',           '420 g',      'conserves',        60, 'day',   2, null],
  ["Huile d'olive vierge extra",  'Soleil du Sud',        '1 L',        'epicerie-salee',  500, 'month', 1, null],
  ['Chips nature',                'Croustille',           '150 g',      'epicerie-salee',   25, 'day',   2, null],
  ['Moutarde de Dijon',           'La Fine Graine',       '210 g',      'epicerie-salee',   -5, 'day',   1, null],
  ['Chocolat noir 70 %',          'Cacao & Co',           '100 g',      'epicerie-sucree', 300, 'day',   2, null],
  ['Biscuits petit-beurre',       'Biscuiterie du Port',  '200 g',      'epicerie-sucree',  45, 'day',   1, null],
  ['Pâte à tartiner noisettes',   'Noisetta',             '400 g',      'petit-dejeuner',  120, 'day',   1, null],
  ['Café moulu pur arabica',      'Le Torréfacteur',      '250 g',      'petit-dejeuner',  380, 'month', 2, null],
  ['Muesli aux fruits',           'Bon Matin',            '500 g',      'petit-dejeuner',  -40, 'day',   1, null],
  ["Jus d'orange",                'Verger Doré',          '1 L',        'boissons',         90, 'day',   6, null],
  ['Eau minérale',                'Source Claire',        '6 × 1,5 L',  'boissons',        700, 'day',   1, null],
  ['Yaourts nature',              'Ferme du Coin',        '4 × 125 g',  'frais',             6, 'day',   1, null],
  ['Beurre doux',                 'Ferme du Coin',        '250 g',      'frais',            -2, 'day',   1, null],
  ['Petits pois extra-fins',      'Givré',                '1 kg',       'surgeles',        250, 'month', 1, null],
  ['Pizza 4 fromages',            'Givré',                '400 g',      'surgeles',         30, 'day',   2, null],
  ['Pommes Golden',               '',                     '1 kg',       'fruits-legumes',    4, 'day',   6, null],
  ['Compotes pomme',              'Verger Doré',          '4 × 100 g',  'bebe',            -10, 'day',   1, null],
  ['Croquettes chat',             'Félin Gourmet',        '2 kg',       'animaux',         240, 'month', 1, null],
  ['Shampooing doux',             'Douceur',              '250 ml',     'hygiene',         720, 'month', 1, null],
  ['Lessive liquide',             'Clair Linge',          '2 L',        'entretien',       800, 'month', 1, null]
];

/** Ajoute (ou remplace) les produits de démonstration. */
export async function loadDemo({ replace = false } = {}) {
  if (replace) for (const it of activeItems()) await removeItem(it.id);
  const t = today();
  for (const [i, [name, brand, size, catKey, days, precision, quantity, barcode]] of DEMO.entries()) {
    const d = new Date(t);
    d.setDate(d.getDate() + days);
    const expiry = precision === 'month' ? endOfMonthISO(d.getFullYear(), d.getMonth() + 1) : toISO(d);
    const added = new Date(Date.now() - (DEMO.length - i) * 3600e3 * 7).toISOString();
    await addItem({
      name, brand, size, barcode, quantity, expiry, expiry_precision: precision,
      category_id: (categoryByKey(catKey) || fallbackCategory()).id,
      added_at: added
    });
  }
}
