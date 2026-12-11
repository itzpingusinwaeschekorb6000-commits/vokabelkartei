/* Macht aus gelesenem Text (Foto, PDF, Word, Textdatei) eine Vokabelliste.
   Nur Rechnen, keine Oberfläche, deshalb auch ohne Browser testbar.

   Ablauf: Wörter mit Position  → zeilenBilden() ┐
           reiner Text          → textZeilen()   ┴→ Zeilen mit Teilen [Lateinteil, Bedeutung, …] → vokabeln() */

export const SPRACHEN = { la: 'Latein', en: 'Englisch' };
export const FELDER = ['wort', 'formen', 'bedeutung', 'notiz'];
/* eine Vokabel auf die vier Felder bringen; ohne Wort und Bedeutung: null */
export const clean = r => { const o = {}; for (const k of FELDER) o[k] = String(r?.[k] ?? '').trim(); return (o.wort || o.bedeutung) ? o : null; };

const KOMBI = /[̀-ͯ]/g;
const basis = c => c === 'ı' ? 'i' : c.normalize('NFD').replace(KOMBI, '').toLowerCase();
const langerVokal = c => /[āēīōūȳĀĒĪŌŪ]/.test(c);
const buchstabe = c => /\p{L}/u.test(c);
const mitte = a => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };

/* ---------- Bild ---------- */
/* Dunkle Balken und Linien (breiter als jeder Buchstabe) weiß machen, sonst schluckt die Erkennung Buchstaben daneben. */
export function balkenWeg(d, w, h) {
  const hell = i => (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000;
  const probe = [];
  for (let i = 0; i < d.length; i += 4 * Math.max(1, Math.floor(w * h / 5000))) probe.push(hell(i));
  if (mitte(probe) < 170) return; // dunkles Foto: lieber nichts verändern
  const min = Math.max(24, Math.round(w * 0.022));
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w;) {
      if (hell((y * w + x) * 4) >= 160) { x++; continue; }
      const s = x;
      while (x < w && hell((y * w + x) * 4) < 160) x++;
      if (x - s >= min) d.fill(255, (y * w + s) * 4, (y * w + x) * 4);
    }
  }
}

/* ---------- Längenzeichen ---------- */
/* Zwei Lesungen derselben Zeile: a vom deutschen Modell (Buchstaben stimmen, ā wird zu ä oder &),
   b vom Maori-Modell (kennt ā ē ī ō ū, verwechselt aber Buchstaben). Ergebnis: für jedes Zeichen von a der richtige Text. */
function abgleich(a, b) {
  const A = [...a], B = [...b], n = A.length, m = B.length;
  const punkt = c => /[\s,()/.\-]/.test(c);
  const kosten = (x, y) => basis(x) === basis(y) ? 0
    : /\s/.test(x) !== /\s/.test(y) ? 1.5
    : langerVokal(y) && x !== ',' ? 0.5
    : !buchstabe(x) && !punkt(x) ? 0.5 : 1;
  const D = Array.from({ length: n + 1 }, (_, i) => new Float64Array(m + 1).fill(0).map((_, j) => i ? (j ? 0 : i * 0.8) : j * 0.8));
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++)
    D[i][j] = Math.min(D[i - 1][j - 1] + kosten(A[i - 1], B[j - 1]), D[i - 1][j] + 0.8, D[i][j - 1] + 0.8);
  const aus = new Array(n).fill('');
  const ohne = c => buchstabe(c) ? c.normalize('NFD').replace(KOMBI, '') : punkt(c) || /[→>—–…+:;“„"?!]/.test(c) ? c : '';
  for (let i = n, j = m; i > 0 || j > 0;) {
    if (i && j && D[i][j] === D[i - 1][j - 1] + kosten(A[i - 1], B[j - 1])) {
      const x = A[i - 1], y = B[j - 1];
      aus[i - 1] += (buchstabe(x) && basis(x) === basis(y)) || (langerVokal(y) && !/[\s,]/.test(x)) ? y
        : !buchstabe(x) && !punkt(x) && buchstabe(y) ? y : ohne(x);
      i--; j--;
    } else if (i && D[i][j] === D[i - 1][j] + 0.8) { aus[i - 1] += ohne(A[i - 1]); i--; }
    else { if (i && langerVokal(B[j - 1]) && A[i - 1] !== ' ') aus[i - 1] = B[j - 1] + aus[i - 1]; j--; }
  }
  return { A, aus };
}
export const laengen = (a, b) => abgleich(a, b).aus.join('');

/* ---------- Zeilen ---------- */
const GRAMMATIK = /^\(?(Adv|Pr.p|Subj|Akk|Dat|Abl|Gen|indekl|Pron|Interj|Konj)\b/;
const GESCHLECHT = /^[mfn]\.?$/;

export function zeilenBilden(zeilen, maori) {
  const abstand = zeilen.flatMap(z => z.w.slice(1).map((w, i) => w.x0 - z.w[i].x1)).filter(x => x > 0);
  const normal = Math.min(mitte(abstand) || 6, 0.4 * mitte(zeilen.map(z => z.y1 - z.y0))); // bei Listen mit lauter kurzen Einträgen sind die meisten Lücken breit
  return zeilen.map(z => {
    const h = z.y1 - z.y0, woerter = z.w.map(w => ({ ...w, l: w.t }));
    if (maori) {
      const deck = m => Math.min(z.y1, m.y1) - Math.max(z.y0, m.y0);
      const m = maori.reduce((x, y) => !x || deck(y) > deck(x) ? y : x, null);
      if (m && deck(m) > 0) {
        const { aus } = abgleich(woerter.map(w => w.t).join(' '), m.w.map(w => w.t).join(' '));
        let p = 0;
        for (const w of woerter) { const n = [...w.t].length; w.l = aus.slice(p, p + n).join(''); p += n + 1; }
      }
    }
    const teile = [[]];
    let bruch = false;
    for (let i = 0; i < woerter.length; i++) {
      const w = woerter[i], vor = woerter[i - 1], akt = teile[teile.length - 1], luecke = vor ? w.x0 - vor.x1 : 0;
      if (/^[|_¦]+$/.test(w.t)) { bruch = true; continue; }
      const strich = /_$/.test(w.t);
      for (const k of ['t', 'l']) w[k] = w[k].replace(/_+$/, '').replace(/^£(\.?)$/, 'f$1');
      if (/^(→|[-—–]+[>»^]*|>)$/.test(w.t) && i === woerter.length - 2 && /^(W|EV)\.?$/.test(woerter[i + 1].t)) {
        const ziel = '→ ' + woerter[i + 1].t.replace('.', '');
        teile.push([{ t: ziel, l: ziel }]); break;
      }
      const breit = bruch || (luecke >= Math.max(1.6 * normal, 0.55 * h) && !/,$/.test(vor?.t || ''));
      bruch = false;
      if (teile.length === 1 && akt.length && (GESCHLECHT.test(w.t) || GRAMMATIK.test(w.t))) {
        akt.push(w);
        if (GESCHLECHT.test(w.t) && (breit || strich)) bruch = true;
        continue;
      }
      if (akt.length && breit && (teile.length === 1 || luecke >= 3 * h)) teile.push([w]); else akt.push(w);
      if (strich) bruch = true;
    }
    return { teile: teile.filter(t => t.length).map(t => ({ t: t.map(w => w.t).join(' '), l: t.map(w => w.l).filter(Boolean).join(' ') })) };
  });
}

/* Textstücke einer PDF-Seite (pdf.js getTextContent) → Zeilen mit Wörtern wie bei der Texterkennung */
export function pdfZeilen(items) {
  const stuecke = items.filter(i => i.str?.trim())
    .map(i => ({ str: i.str, x: i.transform[4], y: -i.transform[5], b: i.width, h: i.height || Math.abs(i.transform[3]) || 10 }))
    .sort((a, b) => a.y - b.y);
  const zeilen = [];
  for (const s of stuecke) {
    const z = zeilen[zeilen.length - 1];
    if (z && s.y - z.y < 0.5 * Math.max(z.h, s.h)) { z.s.push(s); z.h = Math.max(z.h, s.h); } else zeilen.push({ y: s.y, h: s.h, s: [s] });
  }
  return zeilen.map(z => {
    const w = [];
    for (const s of z.s.sort((a, b) => a.x - b.x)) {
      const c = s.b / s.str.length; // Breite eines Buchstabens, geschätzt
      let neu = true;
      for (const m of s.str.matchAll(/\S+/g)) {
        const x0 = s.x + m.index * c, x1 = x0 + m[0].length * c, vor = w[w.length - 1];
        if (neu && vor && x0 - vor.x1 < 0.12 * z.h) { vor.t += m[0]; vor.x1 = x1; } else w.push({ t: m[0], x0, x1 });
        neu = false;
      }
    }
    return { y0: z.y - z.h, y1: z.y, w };
  });
}

const TRENNER = [[/\t+/, true], [/ {2,}/, true], [/\s+=\s+/, false], [/\s+[–—-]\s+/, false], [/\s*;\s*/, true], [/:\s+/, false]];
export function textZeilen(text) {
  const zeilen = String(text || '').split(/\r?\n/).map(z => z.replace(/ /g, ' ').replace(/^ +| +$/g, '')).filter(z => z.trim());
  const [re, alle] = TRENNER.find(([r]) => zeilen.filter(z => r.test(z)).length >= zeilen.length * 0.6)
    || TRENNER.find(([r]) => zeilen.some(z => r.test(z))) || [/\t/, true];
  return zeilen.map(z => {
    const m = z.match(re);
    const teile = alle ? z.split(re) : m ? [z.slice(0, m.index), z.slice(m.index + m[0].length)] : [z];
    return { teile: teile.map(t => t.trim()).filter(Boolean).map(t => ({ t, l: t })) };
  });
}

/* ---------- Vokabeln ---------- */
const DEUTSCH = { á: 'ä', à: 'ä', ó: 'ö', ò: 'ö', ú: 'ü', ù: 'ü' };
const putz = s => s.replace(/\s+/g, ' ').replace(/\s+([,;])/g, '$1').replace(/^[|—–=]\s*/, '').trim();
const deutsch = s => putz(s).replace(/[áàóòúù]/g, c => DEUTSCH[c]);
const ANGABE = /\s(?=(?:Adv\.|Pr.p\.|Subj\.|Akk\.|Dat\.|Abl\.|Gen\.|indekl\.|Pron\.|Interj\.|Konj\.|m\.\s?(?:Akk|Dat|Abl|Gen|Ind|Konj|Inf)\b|\([^()]*\)\s*$))/;

function kopf(roh, sp) {
  let s = putz(roh.replace(/^\d+[.)]\s+/, '').replace(/^[•·*▪‚'’;,"“„]+\s*/, '')), notiz = '';
  if (sp === 'en') {
    s = putz(s.replace(/\[[^\]]*\]|\/[^/\s][^/]*\//g, ' '));
    const k = s.match(/^(.+?)\s*\(([^()]*)\)$/);
    if (k) { s = k[1]; notiz = k[2]; }
    const t = s.split(/\s*,\s*/);
    return /^to\s/.test(s) && t.length > 1 ? { wort: t[0], formen: t.slice(1).join(', '), notiz } : { wort: s, formen: '', notiz };
  }
  const i = s.search(ANGABE);
  if (i > 0) { notiz = putz(s.slice(i)).replace(/Pr.p\./g, 'Präp.').replace(/^\((.*)\)$/, '$1'); s = s.slice(0, i).trim(); }
  let g = '';
  const m = s.match(/^(.*\S)\s+([mfn])\.?$/);
  if (m) { s = m[1]; g = m[2] + '.'; }
  const [wort, ...rest] = s.split(/\s*,\s*/).map(x => x.trim()).filter(Boolean);
  const endung = rest.length && rest.every(x => /^(a|um|e|ae)$/.test(x));
  return { wort: wort || '', formen: [rest.map(x => endung ? '-' + x : x).join(', '), g].filter(Boolean).join(' '), notiz };
}

export function vokabeln(zeilen, sp) {
  const rows = [], ignoriert = [];
  for (const { teile } of zeilen) {
    if (!teile.length) continue;
    let [a, ...rest] = teile;
    const letzte = rows[rows.length - 1];
    if (!rest.length) {
      if (letzte && /[,;(]$/.test(letzte.bedeutung)) { letzte.bedeutung += ' ' + deutsch(a.t); continue; }
      const h = a.t.match(/^(.+?)\s+(hier:.*)$/), hl = a.l.match(/^(.+?)\s+hier:/);
      if (!h) { if (a.t.replace(/[^\p{L}]/gu, '').length > 2) ignoriert.push(a.t); continue; }
      a = { t: h[1], l: hl?.[1] || h[1] }; rest = [{ t: h[2], l: h[2] }];
    }
    const k = kopf(sp === 'la' ? a.l : a.t, sp);
    const ziel = rest.find(t => t.t.startsWith('→'));
    const [bed, ...mehr] = rest.filter(t => t !== ziel).map(t => deutsch(t.t));
    if (!k.wort && !bed) continue;
    rows.push({ wort: k.wort, formen: k.formen, bedeutung: bed || '', notiz: [k.notiz, ...mehr, ziel?.t].filter(Boolean).join(', ') });
  }
  return { rows, ignoriert };
}
