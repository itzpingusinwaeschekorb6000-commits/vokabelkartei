export const FAECHER = [1, 2, 3, 4, 5];
const pad = n => String(n).padStart(2, '0');
const datum = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const heute = () => datum(new Date());
export const inTagen = n => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return datum(d); };

export const istFaellig = c => !c.faellig || c.faellig <= heute();
export const frisch = () => ({ fach: 1, faellig: heute(), richtig: 0, falsch: 0, zuletzt: null });
export const stand = c => ({ fach: c.fach || 1, faellig: c.faellig || heute(), richtig: c.richtig || 0, falsch: c.falsch || 0, zuletzt: c.zuletzt ?? null });
export const naechsterStand = (c, ok) => {
  const fach = ok ? Math.min(FAECHER.length, (c.fach || 1) + 1) : 1;
  return { fach, faellig: ok ? inTagen(2 ** (fach - 1)) : heute(), richtig: (c.richtig || 0) + (ok ? 1 : 0), falsch: (c.falsch || 0) + (ok ? 0 : 1), zuletzt: Date.now() };
};
export const fuerZwillinge = (karte, zwillinge, ok) => {
  const f = naechsterStand(karte, ok);
  return zwillinge.map(z => [z.id, { ...f, richtig: (z.richtig || 0) + (ok ? 1 : 0), falsch: (z.falsch || 0) + (ok ? 0 : 1) }]);
};
export const spaetGewusst = () => ({ fach: 1, faellig: inTagen(1), zuletzt: Date.now() });

export const mischen = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
export function auswahl(cards, n) {
  const wertung = c => (istFaellig(c) ? 0 : 6) + (c.fach || 1) * 2 - Math.min(c.falsch || 0, 4) + Math.random() * 4;
  return mischen(cards.map(c => ({ c, w: wertung(c) })).sort((a, b) => a.w - b.w).slice(0, n).map(x => x.c));
}

const norm = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/^\s*hier:\s*/, '').replace(/[^a-zß0-9]+/g, ' ').trim() || String(t || '').trim();
export const schluessel = c => norm(c.wort) + '|' + norm(c.bedeutung);
const zuletzt = (a, b) => (b.zuletzt || 0) > (a.zuletzt || 0) ? b : a;

export function einmalig(cards) {
  const m = new Map();
  for (const c of cards) { const k = c.lektion + '|' + schluessel(c), a = m.get(k); m.set(k, a ? zuletzt(a, c) : c); }
  return [...m.values()];
}
export const ohneDoppelte = (rows, schonDa) => {
  const da = new Set(schonDa.map(schluessel));
  return rows.filter(x => { const k = schluessel(x); if (da.has(k)) return false; da.add(k); return true; });
};
export function doppelGruppen(cards) {
  const g = new Map();
  for (const c of cards) { const k = c.lektion + '|' + schluessel(c); g.set(k, [...(g.get(k) || []), c]); }
  return [...g.values()].filter(a => a.length > 1);
}
export function zusammenfuehren(gruppe) {
  const bleibt = gruppe.reduce(zuletzt), aenderung = {};
  for (const k of ['formen', 'notiz']) {
    const best = gruppe.reduce((x, c) => (c[k] || '').length > x.length ? c[k] : x, bleibt[k] || '');
    if (best !== (bleibt[k] || '')) aenderung[k] = best;
  }
  const pos = Math.min(...gruppe.map(c => c.pos ?? 0));
  if (pos !== bleibt.pos) aenderung.pos = pos;
  return { bleibt, aenderung, weg: gruppe.filter(c => c !== bleibt).map(c => c.id) };
}
