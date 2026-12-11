/* Speichert Lektionen und Karten auf diesem Gerät (IndexedDB).
   Die Aufrufe sehen aus wie bei der früheren Online-Datenbank: collection(n).onSnapshot, doc('n/id').set/update/delete. */
const ARTEN = ['lektionen', 'karten'];

export async function openDb(name = 'vokabelkartei') {
  const idb = await new Promise((ja, nein) => {
    const r = indexedDB.open(name, 1);
    r.onupgradeneeded = () => ARTEN.forEach(n => r.result.createObjectStore(n, { keyPath: 'id' }));
    r.onsuccess = () => ja(r.result);
    r.onerror = () => nein(r.error);
  });
  const tx = (n, art, fn) => new Promise((ja, nein) => {
    const t = idb.transaction(n, art), q = fn(t.objectStore(n));
    t.oncomplete = () => ja(q?.result);
    t.onerror = t.onabort = () => nein(t.error || q?.error);
  });
  const stand = {}, hoerer = {}, geplant = {};
  for (const n of ARTEN) { stand[n] = new Map((await tx(n, 'readonly', s => s.getAll())).map(o => [o.id, o])); hoerer[n] = []; }
  const melde = n => {
    if (geplant[n]) return;
    geplant[n] = setTimeout(() => { // mehrere Änderungen auf einmal nur einmal melden
      geplant[n] = 0;
      const docs = [...stand[n].values()].map(o => ({ id: o.id, data: () => ({ ...o }) }));
      hoerer[n].forEach(f => f({ docs }));
    }, 5);
  };
  return {
    collection: n => ({ onSnapshot(next) { hoerer[n].push(next); melde(n); return () => { hoerer[n] = hoerer[n].filter(f => f !== next); }; } }),
    doc(pfad) {
      const [n, id] = pfad.split('/');
      const set = async o => { await tx(n, 'readwrite', s => s.put({ ...o, id })); stand[n].set(id, { ...o, id }); melde(n); };
      return {
        set,
        async update(f) { if (stand[n].has(id)) await set({ ...stand[n].get(id), ...f }); },
        async delete() { await tx(n, 'readwrite', s => s.delete(id)); stand[n].delete(id); melde(n); }
      };
    }
  };
}
