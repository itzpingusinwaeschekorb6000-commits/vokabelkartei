/* Lektion als Link verschicken und alles als Datei sichern. Daten von außen werden hier geprüft. */
import { clean, FELDER, SPRACHEN } from './vokabeln.js';

const GRENZE = 2_000_000; // so viele Bytes darf eine ausgepackte Lektion höchstens haben
const b64 = bytes => btoa(Array.from(bytes, b => String.fromCharCode(b)).join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const ausB64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

/* Code für den Link: nur Name, Sprache und Wörter, kein Lernstand. */
export async function packen(lektion, karten) {
  const json = JSON.stringify({ v: 1, n: lektion.name, s: lektion.sprache, k: karten.map(c => FELDER.map(f => c[f] || '')) });
  const strom = new Blob([json]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return b64(new Uint8Array(await new Response(strom).arrayBuffer()));
}
export async function auspacken(code) {
  const leser = new Blob([ausB64(code)]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const teile = [];
  for (let n = 0; ;) {
    const { done, value } = await leser.read();
    if (done) break;
    if ((n += value.length) > GRENZE) { await leser.cancel(); throw new Error('zu groß'); }
    teile.push(value);
  }
  const d = JSON.parse(await new Blob(teile).text());
  const rows = Array.isArray(d?.k) ? d.k.map(z => Array.isArray(z) ? clean(Object.fromEntries(FELDER.map((f, i) => [f, z[i]]))) : null).filter(Boolean) : [];
  if (d?.v !== 1 || !Object.hasOwn(SPRACHEN, d.s) || !rows.length) throw new Error('keine Lektion');
  return { name: String(d.n || '').slice(0, 100), sprache: d.s, rows };
}
export const codeAus = text => /#teilen=([\w-]+)/.exec(String(text || ''))?.[1] ?? null;

export const sicherung = (lektionen, karten) => JSON.stringify({ app: 'vokabelkartei', v: 1, lektionen, karten }, null, 1);

const zahl = (x, min = 0, max = 1e15) => Math.min(max, Math.max(min, Number.isFinite(x) ? x : min));
const heute = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
export function sicherungLesen(text) {
  let d;
  try { d = JSON.parse(text); } catch { return null; }
  if (d?.app !== 'vokabelkartei' || !Array.isArray(d.lektionen) || !Array.isArray(d.karten)) return null;
  const id = x => typeof x === 'string' && /^[\w-]{1,80}$/.test(x);
  const lektionen = d.lektionen.filter(l => id(l?.id) && Object.hasOwn(SPRACHEN, l.sprache))
    .map(l => ({ id: l.id, name: String(l.name || '').slice(0, 100), sprache: l.sprache, erstellt: zahl(l.erstellt) }));
  const sprache = new Map(lektionen.map(l => [l.id, l.sprache]));
  const karten = d.karten.filter(c => id(c?.id) && sprache.has(c.lektion) && clean(c)).map(c => ({
    id: c.id, lektion: c.lektion, sprache: sprache.get(c.lektion), pos: zahl(c.pos), ...clean(c),
    fach: Math.round(zahl(c.fach, 1, 5)), faellig: /^\d{4}-\d\d-\d\d$/.test(c.faellig) ? c.faellig : heute(),
    richtig: zahl(c.richtig), falsch: zahl(c.falsch), zuletzt: Number.isFinite(c.zuletzt) ? c.zuletzt : null, erstellt: zahl(c.erstellt)
  }));
  return { lektionen, karten };
}
/* Was aus einer Sicherung übernommen wird: alles Fehlende und alles, was dort zuletzt später gelernt wurde. */
export const abgleich = (da, neu) => neu.filter(x => { const a = da.get(x.id); return !a || (x.zuletzt || 0) > (a.zuletzt || 0); });
