import { test } from 'node:test';
import assert from 'node:assert/strict';
import { auswahl, doppelGruppen, fuerZwillinge, einmalig, frisch, heute, inTagen, istFaellig, naechsterStand, ohneDoppelte, schluessel, zusammenfuehren } from '../app/kasten.js';

test('gewusst: ein Fach weiter, fällig nach 2^(Fach-1) Tagen', () => {
  for (const [fach, tage] of [[1, 2], [2, 4], [3, 8], [4, 16], [5, 16]]) {
    const n = naechsterStand({ fach, richtig: 3, falsch: 1 }, true);
    assert.equal(n.fach, Math.min(5, fach + 1));
    assert.equal(n.faellig, inTagen(tage));
    assert.deepEqual([n.richtig, n.falsch], [4, 1]);
  }
});

test('nicht gewusst: Fach 1 und heute fällig', () => {
  const n = naechsterStand({ fach: 4, richtig: 3, falsch: 1 }, false);
  assert.deepEqual([n.fach, n.faellig, n.richtig, n.falsch], [1, heute(), 3, 2]);
});

test('fällig: ohne Datum, heute oder früher', () => {
  assert.ok(istFaellig({}));
  assert.ok(istFaellig({ faellig: heute() }));
  assert.ok(istFaellig({ faellig: '2000-01-01' }));
  assert.ok(!istFaellig({ faellig: inTagen(1) }));
  assert.ok(istFaellig(frisch()));
});

test('doppelt: Längenzeichen, Großschreibung und „hier:“ sind egal', () => {
  assert.equal(schluessel({ wort: 'Amīcus', bedeutung: 'der Freund' }), schluessel({ wort: 'amicus', bedeutung: 'hier: der  Freund' }));
  assert.notEqual(schluessel({ wort: 'amicus', bedeutung: 'Freund' }), schluessel({ wort: 'amicus', bedeutung: 'der Freund' }));
});

test('einmalig: je Lektion eine Karte, die zuletzt gelernte', () => {
  const a = { id: 'a', lektion: 'l1', wort: 'sed', bedeutung: 'aber', zuletzt: 5 };
  const b = { id: 'b', lektion: 'l1', wort: 'SED', bedeutung: 'aber', zuletzt: 9 };
  const c = { id: 'c', lektion: 'l2', wort: 'sed', bedeutung: 'aber' };
  assert.deepEqual(einmalig([a, b, c]).map(x => x.id), ['b', 'c']);
});

test('ohneDoppelte: lässt Vorhandenes und Wiederholungen weg', () => {
  const rows = [{ wort: 'sed', bedeutung: 'aber' }, { wort: 'et', bedeutung: 'und' }, { wort: 'et', bedeutung: 'und' }];
  assert.deepEqual(ohneDoppelte(rows, [{ wort: 'sēd', bedeutung: 'aber' }]).map(r => r.wort), ['et']);
});

test('zusammenführen: neueste bleibt, längste Formen und Notiz, erste Position', () => {
  const [g] = doppelGruppen([
    { id: 'a', lektion: 'l', pos: 3, wort: 'amicus', bedeutung: 'Freund', formen: '-i m.', notiz: '', zuletzt: 1 },
    { id: 'b', lektion: 'l', pos: 7, wort: 'amicus', bedeutung: 'Freund', formen: '', notiz: 'Plural amici', zuletzt: 8 },
    { id: 'c', lektion: 'l', pos: 1, wort: 'et', bedeutung: 'und' }
  ]);
  const r = zusammenfuehren(g);
  assert.equal(r.bleibt.id, 'b');
  assert.deepEqual(r.aenderung, { formen: '-i m.', pos: 3 });
  assert.deepEqual(r.weg, ['a']);
});

test('auswahl: höchstens n Karten, fällige vor gut gelernten', () => {
  const faellig = Array.from({ length: 5 }, (_, i) => ({ id: 'f' + i, fach: 1, faellig: heute() }));
  const gut = Array.from({ length: 5 }, (_, i) => ({ id: 'g' + i, fach: 5, faellig: inTagen(10) }));
  const r = auswahl([...gut, ...faellig], 5);
  assert.equal(r.length, 5);
  assert.ok(r.every(c => c.id.startsWith('f')));
});

test('Zwillinge: gleicher Fach-Stand, aber jeder behält seine eigenen Zähler', () => {
  const a = { id: 'a', fach: 2, richtig: 5, falsch: 1 }, b = { id: 'b', fach: 2, richtig: 0, falsch: 3 };
  const [[ia, fa], [ib, fb]] = fuerZwillinge(a, [a, b], true);
  assert.deepEqual([ia, fa.fach, fa.faellig, fa.richtig, fa.falsch], ['a', 3, inTagen(4), 6, 1]);
  assert.deepEqual([ib, fb.fach, fb.faellig, fb.richtig, fb.falsch], ['b', 3, inTagen(4), 1, 3]);
  const [, [, nb]] = fuerZwillinge(a, [a, b], false);
  assert.deepEqual([nb.fach, nb.richtig, nb.falsch], [1, 0, 4]);
});
