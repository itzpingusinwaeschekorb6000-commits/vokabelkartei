import { fuerZwillinge, spaetGewusst, stand } from './kasten.js';

const WIEDER_NACH = 4, VERLAUF = 20;

export const neueRunde = (ids, dirs, uebung = false) => ({ v: 2, alle: ids, stapel: [...ids], dirs, flip: false, gewusst: [], verpasst: {}, hist: [], uebung, ende: false });

export const aktuelleId = (L, gibt) => L && !L.ende ? L.stapel.find(gibt) ?? null : null;

export function bewerte(L, karte, ok, zwillinge) {
  const id = karte.id, schon = !!L.verpasst[id];
  L.hist.push({ stapel: [...L.stapel], gewusst: [...L.gewusst], verpasst: { ...L.verpasst }, prev: L.uebung ? [] : zwillinge.map(z => [z.id, stand(z)]) });
  if (L.hist.length > VERLAUF) L.hist.shift();
  L.stapel = L.stapel.slice(L.stapel.indexOf(id) + 1);
  L.flip = false;
  let aenderungen;
  if (ok) {
    L.gewusst.push(id);
    aenderungen = schon ? zwillinge.map(z => [z.id, spaetGewusst()]) : fuerZwillinge(karte, zwillinge, true);
  } else {
    L.verpasst[id] = true;
    L.stapel.splice(Math.min(WIEDER_NACH, L.stapel.length), 0, id);
    aenderungen = schon ? [] : fuerZwillinge(karte, zwillinge, false);
  }
  return L.uebung ? [] : aenderungen;
}

export function zuruecknehmen(L) {
  const h = L.hist.pop();
  if (!h) return null;
  Object.assign(L, { stapel: h.stapel, gewusst: h.gewusst, verpasst: h.verpasst, flip: false });
  return h.prev;
}

export const angefangen = L => L.gewusst.length > 0 || Object.keys(L.verpasst).length > 0;

export function ergebnis(L, gibt) {
  const verpasst = Object.keys(L.verpasst);
  return {
    gesamt: new Set([...L.gewusst, ...verpasst]).size,
    gleichGewusst: L.gewusst.filter(id => !L.verpasst[id]).length,
    falsche: verpasst.filter(gibt)
  };
}

export const fortschritt = (L, gibt) => ({ gesamt: L.alle.filter(gibt).length, gewusst: L.gewusst.filter(gibt).length });
