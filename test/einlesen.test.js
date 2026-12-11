import { test } from 'node:test';
import assert from 'node:assert/strict';
import { balkenWeg, laengen, zeilenBilden, textZeilen, pdfZeilen, vokabeln } from '../app/vokabeln.js';

/* baut eine Zeile wie die Texterkennung: normale Lücke 6 px, "|3|" im Text = breite Lücke */
const zeile = (s, y = 0, h = 18) => {
  let x = 160;
  const w = [];
  for (const [k, teil] of s.split('||').entries()) {
    if (k) x += 10;
    for (const t of teil.trim().split(' ')) { w.push({ t, x0: x, x1: x + t.length * 8 }); x += t.length * 8 + 6; }
  }
  return { y0: y, y1: y + h, w };
};
const seite = (...z) => z.map((s, i) => zeile(s, i * 34));
const lies = (zeilen, sp = 'la', maori) => vokabeln(zeilenBilden(zeilen, maori), sp);

test('trennt Wort und Bedeutung an der breiten Lücke', () => {
  const { rows } = lies(seite('sed || aber, sondern', 'nihil || nichts'));
  assert.deepEqual(rows, [
    { wort: 'sed', formen: '', bedeutung: 'aber, sondern', notiz: '' },
    { wort: 'nihil', formen: '', bedeutung: 'nichts', notiz: '' }
  ]);
});

test('Stammformen kommen in die Formen', () => {
  const { rows } = lies(seite('dare, do, dedi, datum || geben', 'sed || aber'));
  assert.equal(rows[0].wort, 'dare');
  assert.equal(rows[0].formen, 'do, dedi, datum');
});

test('Geschlecht kommt in die Formen, auch wenn davor eine breite Lücke ist', () => {
  const { rows } = lies(seite('iter, itineris n || die Reise', 'clamor, oris || m || das Geschrei', 'frons, frontis £_ die Stirn'));
  assert.deepEqual(rows.map(r => [r.wort, r.formen, r.bedeutung]), [
    ['iter', 'itineris n.', 'die Reise'], ['clamor', 'oris m.', 'das Geschrei'], ['frons', 'frontis f.', 'die Stirn']]);
});

test('Adjektivendungen bekommen einen Strich', () => {
  const { rows } = lies(seite('ferus, a, um || wild', 'talis, e || derartig'));
  assert.deepEqual(rows.map(r => r.formen), ['-a, -um', '-e']);
});

test('Grammatik-Angaben kommen in die Notiz', () => {
  const { rows } = lies(seite('itaque Adv. || deshalb', 'sine Präp. m. Abl. || ohne', 'fugere, fugio, fugi m. Akk. || fliehen', 'gratia (+ Gen., nachgestellt) || wegen', 'n? || Subj. m. Konj. || dass nicht'));
  assert.deepEqual(rows.map(r => [r.wort, r.formen, r.bedeutung, r.notiz]), [
    ['itaque', '', 'deshalb', 'Adv.'], ['sine', '', 'ohne', 'Präp. m. Abl.'], ['fugere', 'fugio, fugi', 'fliehen', 'm. Akk.'],
    ['gratia', '', 'wegen', '+ Gen., nachgestellt'], ['n?', '', 'dass nicht', 'Subj. m. Konj.']]);
});

test('Klammern mitten in den Formen bleiben dort', () => {
  const { rows } = lies(seite('incipere, incipio, coepi (incepi), inceptum || anfangen', 'sed || aber'));
  assert.equal(rows[0].formen, 'incipio, coepi (incepi), inceptum');
  assert.equal(rows[0].notiz, '');
});

test('Verweise zum Nachschlagen werden erkannt', () => {
  const { rows } = lies(seite('sed || aber', 'Mercurius — EV', 'monitus, us || — W', 'Ulixes, is > EV', 'Circe, Circes (Akk. Circen) —> EV'));
  assert.deepEqual(rows.slice(1).map(r => [r.wort, r.formen, r.bedeutung, r.notiz]), [
    ['Mercurius', '', '', '→ EV'], ['monitus', 'us', '', '→ W'], ['Ulixes', 'is', '', '→ EV'], ['Circe', 'Circes', '', 'Akk. Circen, → EV']]);
});

test('Folgezeile gehört zur Bedeutung darüber', () => {
  const { rows } = lies(seite('qui, quae, quod || welcher, welche, welches;', 'der, die, das', 'sed || aber'));
  assert.equal(rows.length, 2);
  assert.equal(rows[0].bedeutung, 'welcher, welche, welches; der, die, das');
});

test('Überschriften werden weggelassen und gemeldet', () => {
  const { rows, ignoriert } = lies(seite('Lesebuch Latein — Mittelstufe 1', 'sed || aber', 'n'));
  assert.equal(rows.length, 1);
  assert.deepEqual(ignoriert, ['Lesebuch Latein — Mittelstufe 1']);
});

test('ohne breite Lücke trennt „hier:“', () => {
  const { rows } = lies(seite('conicere (Perf. conieci) hier: einnehmen', 'sed || aber'));
  assert.deepEqual(rows[0], { wort: 'conicere', formen: '', bedeutung: 'hier: einnehmen', notiz: 'Perf. conieci' });
});

test('eine Lücke nach einem Komma trennt nicht', () => {
  const { rows } = lies(seite('accipere, accipio, accepi, || acceptum || erhalten', 'sed || aber'));
  assert.equal(rows[0].formen, 'accipio, accepi, acceptum');
  assert.equal(rows[0].bedeutung, 'erhalten');
});

test('ein sehr großer Abstand danach wird zur Notiz (dritte Spalte)', () => {
  const z = seite('friend || der Freund', 'weather || das Wetter');
  z[0].w.push({ t: 'She', x0: 600, x1: 630 }, { t: 'is', x0: 636, x1: 650 });
  const { rows } = lies(z, 'en');
  assert.equal(rows[0].bedeutung, 'der Freund');
  assert.equal(rows[0].notiz, 'She is');
});

test('Englisch: Lautschrift fällt weg, Wort bleibt ganz', () => {
  const { rows } = lies(seite('to be afraid of || Angst haben vor', 'weather [ˈweðə] || das Wetter', 'to go, went, gone || gehen'), 'en');
  assert.deepEqual(rows.map(r => [r.wort, r.formen]), [['to be afraid of', ''], ['weather', ''], ['to go', 'went, gone']]);
});

test('Längenzeichen kommen aus der zweiten Lesung, Buchstaben aus der ersten', () => {
  assert.equal(laengen('cr&dere, cr&dö, cr&didT, cr&öditum', 'erēdere, erēdō, erēdidī, erēditum'), 'crēdere, crēdō, crēdidī, crēditum');
  assert.equal(laengen('neglegere, neglegö, negl&x1, neglöctum', 'neglegere, neglegō, neglēsī, neglēctum'), 'neglegere, neglegō, neglēxī, neglēctum');
  assert.equal(laengen('möl@es saxea', 'mōlēs sasea'), 'mōlēs saxea');
  assert.equal(laengen('Ensis, is m', 'ēnsis, is m'), 'ēnsis, is m');
  assert.equal(laengen('sed', 'sed'), 'sed');
});

test('Längenzeichen landen nur im Lateinteil', () => {
  const { rows } = lies(seite('timöre || Angst haben, fürchten', 'sed || aber'), 'la', seite('timēre || Angst haben, fūrchten', 'sed || aber'));
  assert.deepEqual([rows[0].wort, rows[0].bedeutung], ['timēre', 'Angst haben, fürchten']);
});

test('Text: Tabulator, mehrere Leerzeichen, Gleichheitszeichen, Gedankenstrich', () => {
  for (const t of ['amicus, -i m.\tder Freund\net\tund', 'amicus, -i m.   der Freund\net   und', 'amicus, -i m. = der Freund\net = und', 'amicus, -i m. – der Freund\net – und']) {
    const { rows } = vokabeln(textZeilen(t), 'la');
    assert.deepEqual(rows.map(r => [r.wort, r.formen, r.bedeutung]), [['amicus', '-i m.', 'der Freund'], ['et', '', 'und']], t);
  }
});

test('Text: Semikolon trennt nur, wenn sonst nichts trennt', () => {
  assert.equal(vokabeln(textZeilen('inde\tvon dort; darauf\net\tund'), 'la').rows[0].bedeutung, 'von dort; darauf');
  assert.equal(vokabeln(textZeilen('tree;der Baum\nhouse;das Haus'), 'en').rows[0].bedeutung, 'der Baum');
});

test('dunkle Balken werden weiß, Buchstaben bleiben', () => {
  const w = 200, h = 3, d = new Uint8ClampedArray(w * h * 4).fill(255);
  const px = (x, y) => { d[(y * w + x) * 4] = d[(y * w + x) * 4 + 1] = d[(y * w + x) * 4 + 2] = 30; };
  for (let y = 0; y < h; y++) { for (let x = 5; x < 45; x++) px(x, y); for (let x = 100; x < 104; x++) px(x, y); }
  balkenWeg(d, w, h);
  assert.equal(d[(1 * w + 20) * 4], 255);
  assert.equal(d[(1 * w + 101) * 4], 30);
});

test('dunkles Foto wird nicht angefasst', () => {
  const w = 100, h = 2, d = new Uint8ClampedArray(w * h * 4).fill(90), vorher = [...d];
  balkenWeg(d, w, h);
  assert.deepEqual([...d], vorher);
});

/* ein Textstück, wie es aus einer PDF kommt: y zählt von unten */
const stueck = (str, x, y, width = str.length * 5) => ({ str, width, height: 10, transform: [10, 0, 0, 10, x, y] });

test('PDF: Stücke einer Zeile gehören zusammen, oben kommt zuerst', () => {
  const { rows } = lies(pdfZeilen([stueck('nihil', 50, 660), stueck('nichts', 200, 660), stueck('sed', 50, 700), stueck('aber, sondern', 200, 701)]));
  assert.deepEqual(rows.map(r => [r.wort, r.bedeutung]), [['sed', 'aber, sondern'], ['nihil', 'nichts']]);
});
test('PDF: eine Zeile in einem einzigen Stück mit breiter Lücke', () => {
  const { rows } = lies(pdfZeilen([stueck('dare, do, dedi, datum      geben', 50, 700), stueck('sed      aber', 50, 680), { str: '', width: 0, height: 0, transform: [10, 0, 0, 10, 0, 0] }, stueck(' ', 80, 650)]));
  assert.deepEqual(rows.map(r => [r.wort, r.formen, r.bedeutung]), [['dare', 'do, dedi, datum', 'geben'], ['sed', '', 'aber']]);
});
test('PDF: zerhackte Wörter werden zusammengesetzt', () => {
  const { rows } = lies(pdfZeilen([stueck('am', 50, 700, 10), stueck('ī', 60, 700, 4), stueck('cus', 64, 700, 15), stueck('der Freund', 200, 700), stueck('sed', 50, 680), stueck('aber', 200, 680)]));
  assert.equal(rows[0].wort, 'amīcus');
});
