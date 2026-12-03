/* =====================================================================
   Base locale (IndexedDB) — fonctionne hors ligne
   Magasins :
     items       lots de produits            (clé : id)
     categories  catégories du foyer         (clé : id)
     barcodes    mémoire code-barres → catégorie (clé : barcode)
     outbox      modifications en attente d'envoi au serveur (auto)
     meta        réglages divers             (clé : key)
   ===================================================================== */

const DB_NAME = 'garde-manger';
const DB_VERSION = 1;
let dbPromise = null;

function open() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('items')) db.createObjectStore('items', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('categories')) db.createObjectStore('categories', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('barcodes')) db.createObjectStore('barcodes', { keyPath: 'barcode' });
      if (!db.objectStoreNames.contains('outbox')) db.createObjectStore('outbox', { keyPath: 'seq', autoIncrement: true });
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

/** Exécute une opération dans une transaction et attend sa fin. */
async function tx(stores, mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(stores, mode);
    let result;
    Promise.resolve(fn(t)).then((r) => { result = r; });
    t.oncomplete = () => resolve(result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

function reqP(r) {
  return new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
}

export const db = {
  getAll(store) {
    return tx([store], 'readonly', (t) => reqP(t.objectStore(store).getAll()));
  },
  get(store, key) {
    return tx([store], 'readonly', (t) => reqP(t.objectStore(store).get(key)));
  },
  put(store, value) {
    return tx([store], 'readwrite', (t) => { t.objectStore(store).put(value); });
  },
  putMany(store, values) {
    return tx([store], 'readwrite', (t) => { const s = t.objectStore(store); values.forEach((v) => s.put(v)); });
  },
  delete(store, key) {
    return tx([store], 'readwrite', (t) => { t.objectStore(store).delete(key); });
  },
  clear(store) {
    return tx([store], 'readwrite', (t) => { t.objectStore(store).clear(); });
  },

  /** Enregistre un objet ET ajoute la modification à la file d'envoi, de façon atomique. */
  putAndQueue(store, value) {
    return tx([store, 'outbox'], 'readwrite', (t) => {
      t.objectStore(store).put(value);
      t.objectStore('outbox').add({ table: store, row: value });
    });
  },

  async getMeta(key, fallback) {
    const r = await this.get('meta', key);
    return r ? r.value : fallback;
  },
  setMeta(key, value) {
    return this.put('meta', { key, value });
  }
};
