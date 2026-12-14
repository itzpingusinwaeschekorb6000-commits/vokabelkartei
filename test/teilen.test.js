import { test } from 'node:test';
import assert from 'node:assert/strict';
import { packen, auspacken, codeAus, sicherung, sicherungLesen, zuUebernehmen } from '../app/teilen.js';

const k = (o = {}) => ({ id: 'k1', lektion: 'l1', sprache: 'la', pos: 0, wort: 'mōlēs', formen: '-is f.', bedeutung: 'die Masse', notiz: '', fach: 3, faellig: '2026-12-20', richtig: 4, falsch: 1, zuletzt: 5, erstellt: 1, ...o });
const l = (o = {}) => ({ id: 'l1', name: 'Lektion 12', sprache: 'la', erstellt: 1, ...o });

test('Lektion packen und auspacken', async () => {
  const code = await packen(l(), [k(), k({ id: 'k2', wort: 'sed', formen: '', bedeutung: 'aber' })]);
  assert.match(code, /^[\w-]+$/);
  assert.deepEqual(await auspacken(code), { name: 'Lektion 12', sprache: 'la', rows: [
    { wort: 'mōlēs', formen: '-is f.', bedeutung: 'die Masse', notiz: '' }, { wort: 'sed', formen: '', bedeutung: 'aber', notiz: '' }] });
});
test('der Lernstand geht nicht mit', async () => {
  const a = await packen(l(), [k()]), b = await packen(l(), [k({ fach: 1, faellig: '2020-01-01', richtig: 0, falsch: 9 })]);
  assert.equal(a, b);
});
test('100 Vokabeln passen in einen Link unter 8000 Zeichen', async () => {
  const viele = Array.from({ length: 100 }, (_, i) => k({ wort: 'wort' + (i * 7919 % 1000), formen: 'form' + (i * 31 % 97) + ', form' + i, bedeutung: 'bedeutung ' + (i * 613 % 777) }));
  assert.ok((await packen(l(), viele)).length < 8000);
});
test('kaputter Code wird abgelehnt', async () => {
  const code = await packen(l(), [k()]);
  for (const t of ['', 'abc', code.slice(0, 12), 'A'.repeat(50)]) await assert.rejects(() => auspacken(t), undefined, t);
});
test('riesiger ausgepackter Inhalt wird abgelehnt', async () => {
  const bombe = await packen(l({ name: 'x'.repeat(9e6) }), [k()]);
  await assert.rejects(() => auspacken(bombe));
});
test('Code aus einem Link oder einer Nachricht holen', () => {
  assert.equal(codeAus('Schau mal: https://x.de/#teilen=ab-C_9 viel Spaß'), 'ab-C_9');
  assert.equal(codeAus('#teilen=abc'), 'abc');
  assert.equal(codeAus('hallo'), null);
  assert.equal(codeAus(null), null);
});
test('Sicherung speichern und laden', () => {
  const s = sicherung([l()], [k()]);
  assert.deepEqual(sicherungLesen(s), { lektionen: [l()], karten: [k()] });
});
test('Sicherung: Fremdes und Kaputtes wird abgelehnt oder bereinigt', () => {
  assert.equal(sicherungLesen('hallo'), null);
  assert.equal(sicherungLesen('{"lektionen":[],"karten":[]}'), null);
  assert.equal(sicherungLesen('[]'), null);
  const s = JSON.stringify({ app: 'vokabelkartei', v: 1, lektionen: [l(), l({ id: 'l2', sprache: '"><b>' }), null, l({ id: 7 })],
    karten: [k({ fach: 99, faellig: 'x', pos: 'y', richtig: -3, boese: 1 }), k({ id: 'k2', lektion: 'weg' }), k({ id: 'k3', wort: '', bedeutung: '' }), k({ id: 'k4', sprache: 'en' })] });
  const r = sicherungLesen(s);
  assert.deepEqual(r.lektionen, [l()]);
  assert.deepEqual(r.karten.map(c => c.id), ['k1', 'k4']);
  assert.equal(r.karten[0].fach, 5);
  assert.match(r.karten[0].faellig, /^\d{4}-\d\d-\d\d$/);
  assert.equal(r.karten[0].pos, 0);
  assert.equal(r.karten[0].richtig, 0);
  assert.equal('boese' in r.karten[0], false);
  assert.equal(r.karten[1].sprache, 'la');
});

test('Sicherung laden: neuerer Lernstand gewinnt, nichts wird gelöscht', () => {
  const da = new Map([['a', { id: 'a', zuletzt: 10 }], ['b', { id: 'b', zuletzt: null }], ['c', { id: 'c', zuletzt: 5 }]]);
  const neu = zuUebernehmen(da, [{ id: 'a', zuletzt: 5 }, { id: 'b', zuletzt: 3 }, { id: 'd', zuletzt: null }]);
  assert.deepEqual(neu.map(x => x.id), ['b', 'd']);
});
