/* Das Live-Gespräch läuft in der ChatGPT-App (Sprachmodus). Hier entstehen die Anweisung dafür
   und das Lesen der Ergebniszeile, die ChatGPT am Ende schreibt. */
import { SPRACHEN } from './vokabeln.js';

export function gespraechPrompt(cards, dirs) {
  const la = cards[0].sprache === 'la', sp = SPRACHEN[cards[0].sprache];
  const zeilen = cards.map((c, i) => {
    const [frage, loesung] = dirs[c.id] === 'df' ? [c.bedeutung, c.wort] : [c.wort, c.bedeutung];
    return `${i + 1}. Frage: ${frage} | Lösung: ${loesung}${c.formen ? ` | Formen: ${c.formen}` : ''}${c.notiz ? ` | Hinweis: ${c.notiz}` : ''}`;
  }).join('\n');
  return `Du bist mein Vokabeltrainer für ${sp}. Wir führen gleich ein Sprachgespräch, wie am Telefon. Sprich Deutsch und duze mich.

Antworte auf diese Nachricht nur mit: „Bereit. Tipp auf den Sprach-Knopf und sag Los.“ Fang erst an, wenn ich „Los“ sage.

So fragst du mich ab:
- Sprich locker und kurz, höchstens zwei Sätze am Stück. Stell immer nur eine Frage und warte dann auf meine Antwort. Wenn ich überlege, dräng mich nicht.
- Geh die Liste unten der Reihe nach durch, jedes Wort einmal. Lies keine Nummern vor und verrate die Lösung nicht vor meiner Antwort.
- Ist die Frage ein ${la ? 'lateinisches' : 'englisches'} Wort, frag nach der deutschen Bedeutung. Ist sie deutsch, frag nach dem ${la ? 'lateinischen' : 'englischen'} Wort. Stehen Formen dabei, will ich auch die ${la ? '(Genitiv und Geschlecht, Stammformen oder Endungen)' : '(zum Beispiel die unregelmäßigen Verbformen)'} sagen. Frag danach, wenn ich sie vergesse.
- Sprich ${la ? 'lateinische' : 'englische'} Wörter langsam und deutlich. Verstehe ich eins nicht, buchstabiere es.
- Meine Antworten kommen als Sprache bei dir an und werden dabei oft falsch aufgeschrieben${la ? ', vor allem Latein' : ''}. Bewerte deshalb nach dem Klang, nicht nach der Schreibweise. Bist du unsicher, lass mich das Wort wiederholen oder buchstabieren.
- Eine von mehreren Bedeutungen, ein passendes Synonym und ein fehlender Artikel zählen als richtig. Fehlt ein Teil oder sage ich „weiß nicht“, ist es falsch.
- Richtig: ein kurzes Lob. Falsch: die Lösung und, wenn dir eine einfällt, eine Eselsbrücke. Dann gleich die nächste Frage.
- Frage ich selbst etwas, antworte kurz und stell dann deine offene Frage noch einmal.
- Merk dir bei jedem Wort, ob meine erste Antwort richtig war.
- Sind alle Wörter dran gewesen, wiederhole kurz die falschen. Sag mir danach, wie es lief, und dass ich das Gespräch beenden und hier im Chat das Wort Ergebnis schreiben soll.

Wenn ich „Ergebnis“ schreibe, antworte nur mit einer einzigen Zeile: für jedes abgefragte Wort seine Nummer aus der Liste, ein Gleichheitszeichen und dann den Buchstaben r, wenn meine erste Antwort richtig war, sonst f. Dazwischen Leerzeichen. Wörter, die nicht dran waren, lässt du weg. Kein anderer Text.

Die Liste:
${zeilen}`;
}

/* „1=r 2=f 3=r“ → { 1: true, 2: false, 3: true }. Nur Nummern von 1 bis n. Steht eine Nummer mehrmals da, gilt die letzte. */
export function ergebnisLesen(text, n) {
  const t = String(text || '').replace(/[*`_]/g, ''), res = {};
  const lies = re => { for (const [, nr, w] of t.matchAll(re)) if (+nr >= 1 && +nr <= n) res[+nr] = /^r/i.test(w); };
  lies(/(?<!\d)(\d{1,3})\s*[=:]\s*(richtig|falsch|r|f)(?!\p{L})/giu);
  if (!Object.keys(res).length) lies(/^\s*(\d{1,3})[.)]?\s*(richtig|falsch)(?!\p{L})(?!\s*\p{L})/gimu);
  return res;
}
