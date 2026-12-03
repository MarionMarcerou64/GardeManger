/* =====================================================================
   Catégories : liste par défaut, illustrations et classement automatique
   Les illustrations sont des icônes SVG dessinées pour l'appli
   (libres de droits, même style trait pour toutes).
   ===================================================================== */

/** Illustrations disponibles (tracés SVG 24×24, style trait). */
export const ICONS = {
  salt:     '<path d="M8 9h8l-1 12H9z"/><path d="M9 9V6a3 3 0 0 1 6 0v3"/><path d="M11 5h.01M13 5h.01M12 3.5h.01"/>',
  cookie:   '<circle cx="12" cy="12" r="9"/><path d="M8.5 9h.01M14 8h.01M15.5 13h.01M10 15.5h.01M12 12h.01"/>',
  cup:      '<path d="M4 9h13v5a6 6 0 0 1-6 6h-1a6 6 0 0 1-6-6z"/><path d="M17 10h1.5a2.5 2.5 0 0 1 0 5H17"/><path d="M8 3c0 1.5 1 1.5 1 3M12 3c0 1.5 1 1.5 1 3"/>',
  can:      '<ellipse cx="12" cy="5.5" rx="7" ry="2.5"/><path d="M5 5.5v13c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5v-13"/><path d="M5 10c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5"/>',
  wheat:    '<path d="M12 21V8"/><path d="M12 8c-2-1-3-3-3-5 2 1 3 3 3 5zM12 8c2-1 3-3 3-5-2 1-3 3-3 5zM12 13c-2.5 0-4-1.5-4.5-3.5 2.5 0 4 1.5 4.5 3.5zM12 13c2.5 0 4-1.5 4.5-3.5-2.5 0-4 1.5-4.5 3.5zM12 18c-2.5 0-4-1.5-4.5-3.5 2.5 0 4 1.5 4.5 3.5zM12 18c2.5 0 4-1.5 4.5-3.5-2.5 0-4 1.5-4.5 3.5z"/>',
  bottle:   '<path d="M10 2h4v3l1.5 2.5V20a2 2 0 0 1-2 2h-3a2 2 0 0 1-2-2V7.5L10 5z"/><path d="M8.5 11h7M8.5 16h7"/>',
  milk:     '<path d="M8 2h8v3l2 3v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V8l2-3z"/><path d="M6 8h12M8 5h8M10 13h4"/>',
  snow:     '<path d="M12 2v20M3.3 7l17.4 10M3.3 17l17.4-10M9 3.5l3 2 3-2M9 20.5l3-2 3 2"/>',
  apple:    '<path d="M12 7c-1.5-1-5-1.5-6.5 1.5S5 17 8 20c1.5 1.5 2.5 1 4 .5 1.5.5 2.5 1 4-.5 3-3 4-8.5 2.5-11.5S13.5 6 12 7z"/><path d="M12 7c0-2 1-4 3-4.5"/>',
  baby:     '<path d="M9 7h6v2l1 2v9a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2v-9l1-2z"/><path d="M10 7V5a2 2 0 0 1 4 0v2M8 14h3M8 17h3"/>',
  paw:      '<circle cx="6.5" cy="10.5" r="1.8"/><circle cx="10" cy="6.5" r="1.8"/><circle cx="14" cy="6.5" r="1.8"/><circle cx="17.5" cy="10.5" r="1.8"/><path d="M12 11.5c-2.5 0-5 3.5-5 6 0 2 1.5 3 3 3 1 0 1.5-.5 2-.5s1 .5 2 .5c1.5 0 3-1 3-3 0-2.5-2.5-6-5-6z"/>',
  pump:     '<path d="M8 11h8v9a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2z"/><path d="M10 11V8h4v3M12 8V5h4M12 5h-2M10.5 15h3"/>',
  spray:    '<path d="M8 10h7l1 4v6a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2v-6z"/><path d="M9 10V6h5l3 2h2M14 6V4h-4M20.5 5h.01M21.5 8h.01M20.5 11h.01"/>',
  box:      '<path d="M3 7.5 12 3l9 4.5v9L12 21l-9-4.5z"/><path d="M3 7.5 12 12l9-4.5M12 12v9"/>',
  basket:   '<path d="M3 10h18l-2 10H5z"/><path d="m8 10 3-6M16 10l-3-6M9 14v3M12 14v3M15 14v3"/>',
  bread:    '<path d="M5 11a4 4 0 0 1 0-7h14a4 4 0 0 1 0 7v9H5z"/><path d="M9 15l2-2M13 17l2-2"/>',
  fish:     '<path d="M3 12c3-5 9-6 13-3l5-3v12l-5-3c-4 3-10 2-13-3z"/><path d="M8 11h.01"/>',
  wine:     '<path d="M8 2h8c0 5-1 9-4 9s-4-4-4-9z"/><path d="M12 11v10M8 21h8"/>',
  heart:    '<path d="M12 20s-8-4.5-8-10a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.5-8 10-8 10z"/>',
  pill:     '<rect x="3" y="8" width="18" height="8" rx="4" transform="rotate(-35 12 12)"/><path d="m9.5 8.5 5 7"/>'
};

/** Teinte (0-360) associée à chaque illustration, pour des couleurs harmonieuses. */
export const ICON_HUES = {
  salt: 28, cookie: 340, cup: 22, can: 0, wheat: 42, bottle: 200, milk: 210, snow: 190,
  apple: 110, baby: 300, paw: 30, pump: 280, spray: 175, box: 220, basket: 60, bread: 35,
  fish: 195, wine: 330, heart: 350, pill: 160
};

/** Catégories par défaut (inspirées des drives de supermarché). */
export const DEFAULT_CATEGORIES = [
  { key: 'epicerie-salee',   name: 'Épicerie salée',          icon: 'salt' },
  { key: 'epicerie-sucree',  name: 'Épicerie sucrée',         icon: 'cookie' },
  { key: 'petit-dejeuner',   name: 'Petit-déjeuner',          icon: 'cup' },
  { key: 'conserves',        name: 'Conserves & bocaux',      icon: 'can' },
  { key: 'feculents',        name: 'Pâtes / riz / féculents', icon: 'wheat' },
  { key: 'boissons',         name: 'Boissons',                icon: 'bottle' },
  { key: 'frais',            name: 'Produits frais',          icon: 'milk' },
  { key: 'surgeles',         name: 'Surgelés',                icon: 'snow' },
  { key: 'fruits-legumes',   name: 'Fruits & légumes',        icon: 'apple' },
  { key: 'bebe',             name: 'Bébé',                    icon: 'baby' },
  { key: 'animaux',          name: 'Animaux',                 icon: 'paw' },
  { key: 'hygiene',          name: 'Hygiène & beauté',        icon: 'pump' },
  { key: 'entretien',        name: 'Entretien & nettoyage',   icon: 'spray' },
  { key: 'divers',           name: 'Divers',                  icon: 'box' }
];

/** Illustration HTML d'une catégorie (carré coloré + icône). */
export function categoryIllu(cat, cls = 'cat-illu') {
  const icon = ICONS[cat?.icon] ? cat.icon : 'box';
  return `<span class="${cls}" style="--h:${ICON_HUES[icon]}" aria-hidden="true"><svg viewBox="0 0 24 24">${ICONS[icon]}</svg></span>`;
}

/* ---------------------------------------------------------------------
   Classement automatique à partir des catégories Open Food Facts
   Les étiquettes OFF ressemblent à « en:breakfast-cereals ».
   Une règle correspond si une étiquette vaut exactement le mot-clé,
   ou commence par « mot-clé- ». Les règles sont testées dans l'ordre.
   --------------------------------------------------------------------- */
const RULES = [
  ['bebe',            ['baby', 'baby-foods', 'baby-milks', 'infant-formulas', 'infant-milks', 'diapers', 'nappies']],
  ['animaux',         ['pet', 'pet-food', 'pet-foods', 'dog-food', 'cat-food', 'dogs', 'cats', 'pet-supplies']],
  ['surgeles',        ['frozen', 'frozen-foods', 'ice-creams', 'ice-creams-and-sorbets']],
  ['conserves',       ['canned', 'canned-foods', 'jarred', 'canned-vegetables', 'canned-fishes', 'canned-meals', 'pickles']],
  ['petit-dejeuner',  ['breakfast', 'breakfasts', 'breakfast-cereals', 'coffees', 'teas', 'herbal-teas', 'jams', 'honeys', 'sweet-spreads', 'spreads', 'hazelnut-spreads', 'rusks', 'breads', 'sliced-breads', 'viennoiseries', 'brioches', 'cocoa-powders', 'chocolate-powders', 'mueslis']],
  ['boissons',        ['beverages', 'drinks', 'waters', 'juices', 'fruit-juices', 'sodas', 'carbonated-drinks', 'wines', 'beers', 'alcoholic-beverages', 'syrups', 'plant-based-milks']],
  ['frais',           ['dairies', 'dairy', 'cheeses', 'yogurts', 'milks', 'butters', 'creams', 'fresh-creams', 'eggs', 'meats', 'fresh-meats', 'prepared-meats', 'hams', 'sausages', 'fishes', 'seafood', 'dairy-desserts', 'fresh-foods', 'refrigerated-foods', 'fresh-pasta', 'tofu']],
  ['feculents',       ['pastas', 'rices', 'cereal-grains', 'noodles', 'semolinas', 'couscous', 'quinoa', 'flours', 'potatoes', 'dried-legumes', 'legumes', 'lentils', 'cereals-and-potatoes']],
  ['epicerie-sucree', ['sweet-snacks', 'biscuits', 'biscuits-and-cakes', 'cakes', 'chocolates', 'candies', 'confectioneries', 'sugars', 'desserts', 'compotes', 'dessert-mixes', 'baking-decorations']],
  ['epicerie-salee',  ['salty-snacks', 'appetizers', 'chips', 'crisps', 'sauces', 'condiments', 'oils', 'vegetable-oils', 'vinegars', 'spices', 'soups', 'salts', 'mustards', 'mayonnaises', 'ketchup', 'olives', 'crackers', 'meals', 'stocks', 'groceries']],
  ['fruits-legumes',  ['fresh-fruits', 'fresh-vegetables', 'fruits', 'vegetables', 'nuts', 'dried-fruits']],
  ['hygiene',         ['shampoos', 'shower-gels', 'soaps', 'toothpastes', 'deodorants', 'cosmetics', 'make-up', 'body', 'hair', 'skin-care', 'hygiene', 'personal-care']],
  ['entretien',       ['cleaning', 'cleaners', 'detergents', 'laundry', 'dishwashing', 'dishwasher', 'household', 'household-products', 'paper-towels', 'toilet-paper', 'trash-bags', 'sponges']]
];

/**
 * Devine la clé de catégorie d'un produit.
 * @param {string[]} tags  categories_tags renvoyées par l'API
 * @param {'food'|'beauty'|'products'} source  base qui a trouvé le produit
 */
export function guessCategoryKey(tags = [], source = 'food') {
  const clean = tags.map((t) => String(t).toLowerCase().replace(/^[a-z]{2}:/, ''));
  for (const [key, words] of RULES) {
    if (clean.some((t) => words.some((w) => t === w || t.startsWith(w + '-')))) return key;
  }
  if (source === 'beauty') return 'hygiene';
  if (source === 'products') return 'entretien';
  return 'divers';
}
