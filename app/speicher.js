export const ARTEN = ['lektionen', 'karten'];

export async function openDb(name = 'vokabelkartei') {
  const idb = await new Promise((ja, nein) => {
    const r = indexedDB.open(name, 1);
    r.onupgradeneeded = () => ARTEN.forEach(n => r.result.createObjectStore(n, { keyPath: 'id' }));
    r.onsuccess = () => ja(r.result);
    r.onerror = () => nein(r.error);
  });
  const tx = (n, art, fn) => new Promise((ja, nein) => {
    const t = idb.transaction(n, art), q = fn(t.objectStore(n));
    t.oncomplete = () => ja(q.result);
    t.onerror = t.onabort = () => nein(t.error || q.error);
  });
  return {
    alle: n => tx(n, 'readonly', s => s.getAll()),
    schreibe: (n, o) => tx(n, 'readwrite', s => s.put(o)),
    loesche: (n, id) => tx(n, 'readwrite', s => s.delete(id))
  };
}
