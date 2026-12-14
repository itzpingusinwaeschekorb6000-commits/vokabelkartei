import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aktuelleId, angefangen, bewerte, ergebnis, fortschritt, neueRunde, zuruecknehmen } from '../app/lernrunde.js';
import { heute, inTagen } from '../app/kasten.js';

const karten = n => new Map(Array.from({ length: n }, (_, i) => ['k' + i, { id: 'k' + i, fach: 2, richtig: 0, falsch: 0 }]));
const runde = (n, uebung) => { const m = karten(n), ids = [...m.keys()]; return { m, L: neueRunde(ids, {}, uebung), gibt: id => m.has(id) }; };

test('nicht gewusst: Karte kommt nach 4 Karten wieder, Fach 1, heute fällig', () => {
  const { m, L, gibt } = runde(8);
  const k = m.get(aktuelleId(L, gibt));
  const f = bewerte(L, k, false, [k]);
  assert.deepEqual(L.stapel.indexOf('k0'), 4);
  assert.equal(f.length, 1);
  assert.deepEqual([f[0][0], f[0][1].fach, f[0][1].faellig], ['k0', 1, heute()]);
});

test('erst nicht, dann gewusst: Fach 1 und morgen fällig', () => {
  const { m, L } = runde(1);
  const k = m.get('k0');
  bewerte(L, k, false, [k]);
  const [[, f]] = bewerte(L, k, true, [k]);
  assert.deepEqual([f.fach, f.faellig], [1, inTagen(1)]);
  assert.equal(L.stapel.length, 0);
});

test('gewusst schreibt auf alle Zwillinge', () => {
  const { m, L } = runde(2);
  const f = bewerte(L, m.get('k0'), true, [m.get('k0'), m.get('k1')]);
  assert.deepEqual(f.map(([id, s]) => [id, s.fach]), [['k0', 3], ['k1', 3]]);
});

test('Übungsrunde ändert den Kasten nicht', () => {
  const { m, L } = runde(2, true);
  assert.deepEqual(bewerte(L, m.get('k0'), true, [m.get('k0')]), []);
  assert.deepEqual(zuruecknehmen(L), []);
});

test('zurücknehmen: Stapel und alter Stand kommen zurück', () => {
  const { m, L, gibt } = runde(3);
  const k = m.get('k0');
  bewerte(L, k, false, [k]);
  const prev = zuruecknehmen(L);
  assert.deepEqual(L.stapel, ['k0', 'k1', 'k2']);
  assert.deepEqual(prev, [['k0', { fach: 2, faellig: heute(), richtig: 0, falsch: 0, zuletzt: null }]]);
  assert.ok(!angefangen(L));
  assert.equal(zuruecknehmen(L), null);
  assert.equal(aktuelleId(L, gibt), 'k0');
});

test('Verlauf hält höchstens 20 Schritte', () => {
  const { m, L } = runde(30);
  for (const k of m.values()) bewerte(L, k, true, [k]);
  assert.equal(L.hist.length, 20);
});

test('gelöschte Karten werden übersprungen und nicht gezählt', () => {
  const { m, L, gibt } = runde(3);
  m.delete('k0');
  assert.equal(aktuelleId(L, gibt), 'k1');
  bewerte(L, m.get('k1'), true, [m.get('k1')]);
  assert.deepEqual(fortschritt(L, gibt), { gesamt: 2, gewusst: 1 });
});

test('Ergebnis: beim ersten Mal gewusst und die falschen', () => {
  const { m, L, gibt } = runde(3);
  bewerte(L, m.get('k0'), false, [m.get('k0')]);
  bewerte(L, m.get('k1'), true, [m.get('k1')]);
  bewerte(L, m.get('k2'), true, [m.get('k2')]);
  bewerte(L, m.get('k0'), true, [m.get('k0')]);
  assert.equal(aktuelleId(L, gibt), null);
  assert.deepEqual(ergebnis(L, gibt), { gesamt: 3, gleichGewusst: 2, falsche: ['k0'] });
});

test('Zwillinge behalten beim Bewerten ihre eigenen Zähler', () => {
  const { m, L } = runde(2);
  m.get('k1').richtig = 7;
  const f = bewerte(L, m.get('k0'), true, [m.get('k0'), m.get('k1')]);
  assert.deepEqual(f.map(([id, s]) => [id, s.richtig]), [['k0', 1], ['k1', 8]]);
});
