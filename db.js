/* Datenhaltung: IndexedDB (lokal im Browser / auf dem Handy). Keine Cloud. */
'use strict';

const DB_NAME = 'bonsai-verwaltung';
const DB_VERSION = 1;
const STORES = ['trees', 'events', 'tasks', 'notes', 'photos', 'meta'];

let _dbPromise = null;

function openDB() {
  if (_dbPromise) return _dbPromise;
  _dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const name of STORES) {
        if (!db.objectStoreNames.contains(name)) {
          const s = db.createObjectStore(name, { keyPath: 'id' });
          if (name !== 'trees' && name !== 'meta') s.createIndex('treeId', 'treeId');
        }
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return _dbPromise;
}

function _tx(store, mode, fn) {
  return openDB().then(db => new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    let result;
    t.oncomplete = () => resolve(result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error('Transaktion abgebrochen'));
    result = fn(t.objectStore(store), t);
  }));
}

function _req(r) {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

const DB = {
  uid() {
    return (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
  },
  async all(store) {
    const db = await openDB();
    return _req(db.transaction(store).objectStore(store).getAll());
  },
  async get(store, id) {
    const db = await openDB();
    return _req(db.transaction(store).objectStore(store).get(id));
  },
  async byTree(store, treeId) {
    const db = await openDB();
    return _req(db.transaction(store).objectStore(store).index('treeId').getAll(treeId));
  },
  put(store, obj) {
    if (!obj.id) obj.id = DB.uid();
    obj.updatedAt = new Date().toISOString();
    return _tx(store, 'readwrite', s => { s.put(obj); return obj; });
  },
  del(store, id) {
    return _tx(store, 'readwrite', s => { s.delete(id); });
  },
  async deleteTree(treeId) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const t = db.transaction(['trees', 'events', 'tasks', 'notes', 'photos'], 'readwrite');
      t.objectStore('trees').delete(treeId);
      for (const st of ['events', 'tasks', 'notes', 'photos']) {
        const idx = t.objectStore(st).index('treeId');
        idx.openKeyCursor(IDBKeyRange.only(treeId)).onsuccess = e => {
          const c = e.target.result;
          if (c) { t.objectStore(st).delete(c.primaryKey); c.continue(); }
        };
      }
      t.oncomplete = () => resolve();
      t.onerror = () => reject(t.error);
    });
  },
  async clearAll() {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const t = db.transaction(STORES, 'readwrite');
      for (const s of STORES) t.objectStore(s).clear();
      t.oncomplete = () => resolve();
      t.onerror = () => reject(t.error);
    });
  },
  async bulkPut(store, items) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const t = db.transaction(store, 'readwrite');
      const s = t.objectStore(store);
      for (const it of items) s.put(it);
      t.oncomplete = () => resolve();
      t.onerror = () => reject(t.error);
    });
  },
  async getMeta(key, fallback) {
    const r = await DB.get('meta', key);
    return r ? r.value : fallback;
  },
  setMeta(key, value) {
    return _tx('meta', 'readwrite', s => { s.put({ id: key, value }); });
  }
};
