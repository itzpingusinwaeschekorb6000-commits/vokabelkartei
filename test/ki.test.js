import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fotoPrompt, ergaenzenPrompt, zeilenLesen, ergaenzen } from '../app/ki.js';

const z = (wort, formen = '', bedeutung = '', notiz = '') => ({ wort, formen, bedeutung, notiz });

test('JSON aus der Antwort lesen, auch mit Text und Code-Block drumherum', () => {
  const a = 'Hier ist die Liste:\n```json\n[{"wort":"sed","formen":"","bedeutung":"aber","notiz":""}]\n```\nViel Erfolg!';
  assert.deepEqual(zeilenLesen(a), [z('sed', '', 'aber')]);
});
test('abgeschnittene Antwort: was da ist, wird gerettet', () => {
  assert.deepEqual(zeilenLesen('[{"wort":"sed","bedeutung":"aber"},{"wort":"et","bedeu'), [z('sed', '', 'aber')]);
});
test('kein JSON ergibt eine leere Liste', () => {
  for (const t of ['', null, 'hallo', '[1,2]', '[]']) assert.deepEqual(zeilenLesen(t), []);
});
test('Ergänzen füllt über die Nummer und lässt nichts verloren gehen', () => {
  const rows = [{ ...z('Mercurius', '', '', '→ EV'), id: 'k1' }, z('aceipere', 'accipio', 'erhalten'), z('sed', '', 'aber')];
  const neu = ergaenzen(rows, '[{"nr":2,"wort":"accipere","formen":"accipio, accepi, acceptum","bedeutung":"","notiz":""},{"nr":1,"wort":"Mercurius","formen":"","bedeutung":"Merkur (Götterbote)","notiz":""}]');
  assert.deepEqual(neu, [{ ...z('Mercurius', '', 'Merkur (Götterbote)', '→ EV'), id: 'k1' }, z('accipere', 'accipio, accepi, acceptum', 'erhalten'), z('sed', '', 'aber')]);
});
test('Antwort ohne Nummern: nur bei gleicher Anzahl der Reihe nach', () => {
  const rows = [z('sed'), z('et')];
  assert.deepEqual(ergaenzen(rows, '[{"wort":"sed","bedeutung":"aber"},{"wort":"et","bedeutung":"und"}]').map(r => r.bedeutung), ['aber', 'und']);
  assert.equal(ergaenzen(rows, '[{"wort":"sed","bedeutung":"aber"}]'), null);
  assert.equal(ergaenzen(rows, 'quatsch'), null);
});
test('die Anweisung selbst eingefügt ist keine Antwort', () => {
  assert.equal(ergaenzen([z('sed'), z('et')], ergaenzenPrompt([z('sed'), z('et')], 'la')), null);
  assert.deepEqual(zeilenLesen(fotoPrompt('la')), []);
});
test('Anweisungen nennen Sprache und Wörter', () => {
  assert.match(ergaenzenPrompt([z('Mercurius', '', '', '→ EV')], 'la'), /lateinisch[\s\S]*nr: 1[\s\S]*Mercurius/);
  assert.match(fotoPrompt('en'), /englische/);
});
test('Zeilen mit fester Nummer: Gelöschtes und Neues bringt nichts durcheinander', () => {
  const rows = [{ ...z('et'), nr: 2 }, z('neu')];
  const neu = ergaenzen(rows, '[{"nr":1,"wort":"sed","bedeutung":"aber"},{"nr":2,"wort":"et","bedeutung":"und"}]');
  assert.deepEqual(neu.map(r => r.bedeutung), ['und', '']);
});
