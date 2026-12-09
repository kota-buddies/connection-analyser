// Connection Analyser web app: a small stand-in for the Chrome extension APIs the app uses.
// Everything is kept in this browser's IndexedDB (on this device only).
(() => {
  const VERSION = '1.0.1';
  const listeners = [];
  let db = null, cache = {};
  const open = () => new Promise(res => {
    try {
      const rq = indexedDB.open('connection-analyser', 1);
      rq.onupgradeneeded = () => rq.result.createObjectStore('kv');
      rq.onsuccess = () => { db = rq.result; const all = {}; const tx = db.transaction('kv').objectStore('kv').openCursor();
        tx.onsuccess = e => { const c = e.target.result; if (c) { all[c.key] = c.value; c.continue(); } else { cache = all; res(); } };
        tx.onerror = () => res(); };
      rq.onerror = () => res();
    } catch (e) { res(); }
  });
  const ready = open();
  const put = (k, v) => { if (!db) return; try { const s = db.transaction('kv', 'readwrite').objectStore('kv'); v === undefined ? s.delete(k) : s.put(v, k); } catch (e) { } };
  const clone = v => v === undefined ? undefined : JSON.parse(JSON.stringify(v));
  const notify = ch => { if (Object.keys(ch).length) setTimeout(() => listeners.forEach(f => { try { f(ch, 'local'); } catch (e) { console.error(e); } }), 0); };
  const local = {
    get(keys, cb) {
      ready.then(() => {
        let out = {};
        if (keys == null) out = clone(cache);
        else if (typeof keys === 'string') { if (keys in cache) out[keys] = clone(cache[keys]); }
        else if (Array.isArray(keys)) keys.forEach(k => { if (k in cache) out[k] = clone(cache[k]); });
        else Object.keys(keys).forEach(k => { out[k] = k in cache ? clone(cache[k]) : keys[k]; });
        cb && cb(out);
      });
    },
    set(obj, cb) {
      ready.then(() => {
        const ch = {};
        for (const [k, v] of Object.entries(obj)) { const nv = clone(v); ch[k] = { oldValue: cache[k], newValue: nv }; cache[k] = nv; put(k, nv); }
        cb && cb(); notify(ch);
      });
    },
    remove(keys, cb) {
      ready.then(() => {
        const ch = {};
        [].concat(keys).forEach(k => { if (k in cache) { ch[k] = { oldValue: cache[k] }; delete cache[k]; put(k, undefined); } });
        cb && cb(); notify(ch);
      });
    },
    clear(cb) {
      ready.then(() => { cache = {}; try { db && db.transaction('kv', 'readwrite').objectStore('kv').clear(); } catch (e) { } cb && cb(); });
    }
  };
  window.chrome = {
    storage: { local, onChanged: { addListener: f => listeners.push(f) } },
    runtime: { sendMessage() { }, getManifest: () => ({ version: VERSION }) }
  };
  // ask the browser to keep this data (not clear it under storage pressure)
  try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (e) { }
})();
