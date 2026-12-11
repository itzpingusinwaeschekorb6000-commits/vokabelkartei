import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gespraechPrompt, ergebnisLesen } from '../app/gespraech.js';

const karten = [
  { id: 'a', sprache: 'la', wort: 'iter', formen: 'itineris n.', bedeutung: 'die Reise', notiz: '' },
  { id: 'b', sprache: 'la', wort: 'sed', formen: '', bedeutung: 'aber, sondern', notiz: '' }
];

test('Ergebniszeile wird gelesen', () => {
  assert.deepEqual(ergebnisLesen('1=r 2=f 3=r', 3), { 1: true, 2: false, 3: true });
});
test('andere Schreibweisen gehen auch', () => {
  assert.deepEqual(ergebnisLesen('ERGEBNIS: 1 = R, 2: F;\n3=richtig\n**4=falsch**', 4), { 1: true, 2: false, 3: true, 4: false });
  assert.deepEqual(ergebnisLesen('1. richtig\n2. falsch', 2), { 1: true, 2: false });
});
test('Nummern, die es nicht gibt, und fehlende Wörter', () => {
  assert.deepEqual(ergebnisLesen('1=r 7=f 0=r', 3), { 1: true });
  assert.deepEqual(ergebnisLesen('Das hat Spaß gemacht!', 3), {});
  assert.deepEqual(ergebnisLesen('', 3), {});
});
test('ein normaler Satz mit Zahlen ist kein Ergebnis', () => {
  assert.deepEqual(ergebnisLesen('Du hattest 2 richtig und 1 falsch.', 3), {});
});
test('der ganze Chat samt Anweisung wird eingefügt: nur das Ergebnis zählt', () => {
  const p = gespraechPrompt(karten, { a: 'fd', b: 'df' });
  assert.deepEqual(ergebnisLesen(p, 2), {});
  assert.deepEqual(ergebnisLesen(p + '\nErgebnis\n1=f 2=r', 2), { 1: false, 2: true });
});
test('Anweisung enthält alle Wörter mit Nummer und Richtung', () => {
  const p = gespraechPrompt(karten, { a: 'fd', b: 'df' });
  assert.match(p, /^1\. Frage: iter \| Lösung: die Reise \| Formen: itineris n\.$/m);
  assert.match(p, /^2\. Frage: aber, sondern \| Lösung: sed$/m);
  assert.match(p, /Latein/);
});
