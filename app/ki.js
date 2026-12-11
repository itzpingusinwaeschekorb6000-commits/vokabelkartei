/* Texte zum Kopieren für ChatGPT und das Lesen der Antworten. Die App ruft selbst keine KI auf. */
import { clean, FELDER } from './vokabeln.js';

const FORMEN = {
  la: 'alle Lernformen ohne das erste Wort: bei Nomen Genitiv und Geschlecht (z. B. "-i m." oder "amici m."), bei Verben die Stammformen (z. B. "laudo, laudavi, laudatum"), bei Adjektiven die Endungen (z. B. "-a, -um"). Leerer Text nur bei Wörtern ohne Lernformen (z. B. "et", "in", "non")',
  en: 'unregelmäßige Formen (z. B. "went, gone" oder der Plural "children"). Leerer Text bei regelmäßigen Wörtern'
};
const FORMAT = 'Antworte nur mit JSON in einem Code-Block, ohne Text davor oder danach: ein Array von Objekten mit den Schlüsseln';

/* Fotos schickt man selbst an ChatGPT; das hier ist der Text dazu. */
export function fotoPrompt(sp) {
  const la = sp === 'la';
  return `Auf den Fotos ist eine ${la ? 'lateinische' : 'englische'} Vokabelliste aus einem Schulbuch oder Heft, mit deutschen Bedeutungen. Lies ALLE Vokabeln ab, in der Reihenfolge der Liste, bei mehreren Fotos nacheinander.

${FORMAT} "wort", "formen", "bedeutung" und "notiz".

- "wort": ${la ? 'die erste Form, so wie sie in der Liste steht (z. B. "amicus", "laudare", "magnus").' : 'das englische Wort oder der Ausdruck (z. B. "to go", "to be afraid of"). Lautschrift weglassen.'}
- "formen": ${FORMEN[la ? 'la' : 'en']}. Stehen sie in der Liste, übernimm sie genau so. Fehlen sie, ergänze sie aus deinem Wissen.
- "bedeutung": die deutschen Bedeutungen wie angegeben, mehrere mit Komma getrennt. Steht dort nur ein Verweis wie "→ W" oder "→ EV" (Eigenname) oder gar nichts, trag selbst die Bedeutung ein, die zu den anderen Wörtern der Liste passt, bei Eigennamen eine kurze Erklärung wie "Merkur (Götterbote)".
- "notiz": kurze Zusatzinfos aus der Liste, z. B. ${la ? '"+ Akk."' : 'Beispielsatz oder Gegenteil'}. Hast du die Bedeutung selbst ergänzt, schreib "nachgeschlagen" dazu. Leerer Text, wenn nichts.

Übernimm die Schreibweise${la ? ' und die Längenzeichen (ā, ē, ī, ō, ū)' : ''} genau wie im Bild. Kannst du etwas nicht sicher lesen, schreib deine beste Lesung und häng " ?" an. Überschriften, Seitenzahlen, Übungen und Grammatik-Kästen lässt du weg.`;
}

export function ergaenzenPrompt(rows, sp) {
  const la = sp === 'la';
  return `Das ist eine ${la ? 'lateinische' : 'englische'} Vokabelliste mit deutschen Bedeutungen. Ein Programm hat sie von einem Foto abgelesen, deshalb können Lesefehler drin sein.

Prüf jede Zeile:
- "wort" und "formen": Verbessere klare Lesefehler${la ? ' (zum Beispiel "aceipere" zu "accipere")' : ''}. "formen" sind ${FORMEN[la ? 'la' : 'en']}. Fehlen sie, ergänze sie.${la ? ' Behalte die Längenzeichen (ā, ē, ī, ō, ū).' : ''}
- "bedeutung": Lass sie so, wie sie ist. Fehlt sie, trag die deutsche Bedeutung ein, die zu den anderen Wörtern passt, bei Eigennamen eine kurze Erklärung wie "Merkur (Götterbote)".
- "notiz": Lass sie so, wie sie ist.

${FORMAT} "nr", "wort", "formen", "bedeutung" und "notiz". Jede Zeile kommt genau einmal vor, mit ihrer Nummer.

${rows.map((r, i) => `nr: ${r.nr || i + 1} | wort: ${r.wort} | formen: ${r.formen || '(fehlt)'} | bedeutung: ${r.bedeutung || '(fehlt)'} | notiz: ${r.notiz || ''}`).join('\n')}`;
}

/* Sucht im Text nach einem JSON-Array mit Objekten. Eine abgeschnittene Liste wird bis zum letzten ganzen Eintrag gelesen. */
function jsonListe(text) {
  const t = String(text || '').replace(/```(?:json)?/gi, '');
  const a = t.search(/\[\s*\{/);
  if (a < 0) return [];
  for (const versuch of [t.slice(a, t.lastIndexOf(']') + 1), t.slice(a, t.lastIndexOf('}') + 1) + ']']) {
    try { const l = JSON.parse(versuch); if (Array.isArray(l)) return l.filter(o => o && typeof o === 'object'); } catch { /* nächster Versuch */ }
  }
  return [];
}
export const zeilenLesen = text => jsonListe(text).map(clean).filter(Boolean);

/* Antwort auf ergaenzenPrompt in die Zeilen übernehmen. Leere Felder der Antwort löschen nichts. Passt die Antwort nicht: null.
   Haben die Zeilen eine feste Nummer (nr), zählt die, sonst die Reihenfolge. */
export function ergaenzen(rows, text) {
  const l = jsonListe(text), fest = rows.some(r => r.nr), mitNr = l.length && l.every(o => +o.nr >= 1);
  if (!l.length || (!mitNr && l.length !== rows.length)) return null;
  const aus = rows.map(r => ({ ...r }));
  let treffer = 0;
  l.forEach((o, i) => {
    const ziel = !mitNr ? aus[i] : fest ? aus.find(r => r.nr === +o.nr) : aus[+o.nr - 1];
    if (!ziel) return;
    treffer++;
    for (const f of FELDER) { const v = String(o[f] ?? '').trim(); if (v && v !== '(fehlt)') ziel[f] = v; }
  });
  return treffer ? aus : null;
}
