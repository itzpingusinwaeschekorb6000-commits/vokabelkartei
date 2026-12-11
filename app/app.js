import { openDb } from './speicher.js';
import { clean, FELDER, SPRACHEN, textZeilen, vokabeln } from './vokabeln.js';
import { gespraechPrompt, ergebnisLesen } from './gespraech.js';
import { fotoPrompt, ergaenzenPrompt, zeilenLesen, ergaenzen } from './ki.js';
import { packen, auspacken, codeAus, sicherung, sicherungLesen, abgleich } from './teilen.js';

/* ---------- Hilfen ---------- */
const $ = (s, r = document) => r.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const dstr = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => dstr(new Date());
const plusDays = n => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return dstr(d); };
const isDue = c => !c.faellig || c.faellig <= today();
const newId = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const natural = (a, b) => String(a).localeCompare(String(b), 'de', { numeric: true, sensitivity: 'base' });
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const store = {
  get(k) { try { return localStorage.getItem('vk-' + k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem('vk-' + k, v); } catch { /* egal */ } }
};
const PH = {
  la: { wort: 'Wort, z. B. amicus', formen: 'Formen, z. B. -i m.', bedeutung: 'Bedeutung, z. B. der Freund', notiz: 'Notiz (freiwillig)' },
  en: { wort: 'Wort, z. B. to go', formen: 'Formen, z. B. went, gone', bedeutung: 'Bedeutung, z. B. gehen', notiz: 'Notiz (freiwillig)' }
};
const FLABEL = { wort: 'Wort', formen: 'Formen', bedeutung: 'Bedeutung', notiz: 'Notiz' };
const KAMERA = '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round" aria-hidden="true"><path d="M6 15h9l3-5h12l3 5h9v24H6z"/><circle cx="24" cy="26" r="8"/></svg>';

/* Karteikasten: gewusst = ein Fach weiter. Nicht gewusst = zurück in Fach 1 und heute weiter fällig.
   Fach n kommt alle 2^(n-1) Tage dran: 1, 2, 4, 8, 16. */
const nextState = (c, ok) => {
  const fach = ok ? Math.min(5, (c.fach || 1) + 1) : 1;
  return { fach, faellig: ok ? plusDays(2 ** (fach - 1)) : today(), richtig: (c.richtig || 0) + (ok ? 1 : 0), falsch: (c.falsch || 0) + (ok ? 0 : 1), zuletzt: Date.now() };
};
const stand = c => ({ fach: c.fach || 1, faellig: c.faellig || today(), richtig: c.richtig || 0, falsch: c.falsch || 0, zuletzt: c.zuletzt ?? null });

/* ---------- Zustand ---------- */
const S = {
  mode: 'laden', db: null, lessons: new Map(), cards: new Map(),
  filter: store.get('filter') || 'alle', view: 'kartei',
  sel: { sprache: store.get('sprache') === 'en' ? 'en' : 'la', lessons: [], dir: 'fd', nur: 'faellig', anzahl: 15 },
  edit: null, draft: null, learn: null, talk: null,
  pending: 0, install: null
};

/* ---------- Speichern ---------- */
/* Bis zu 4 Vorgänge gleichzeitig, aber nie zwei für dasselbe Dokument. */
const jobs = [], aktiv = new Set(), waiting = {}, server = {};
let gescheitert = false;
const mapOf = n => n === 'lektionen' ? S.lessons : S.cards;
function setMap(n, docs) { const m = new Map(); for (const d of docs) m.set(d.id, d); if (n === 'lektionen') S.lessons = m; else S.cards = m; }
function write(pfad, fn) { jobs.push({ pfad, fn }); S.pending++; status(); pump(); }
function pump() {
  while (aktiv.size < 4) {
    const i = jobs.findIndex(j => !aktiv.has(j.pfad));
    if (i < 0) return;
    const [j] = jobs.splice(i, 1);
    aktiv.add(j.pfad);
    schreibe(j);
  }
}
async function schreibe(j) {
  try {
    for (let v = 1; ; v++) {
      try { await j.fn(); break; } catch (e) {
        if (v > 5 || !/rate|exhaust|unavailable/i.test(e?.code || '')) throw e;
        await new Promise(r => setTimeout(r, 1500 * v));
      }
    }
  } catch (e) {
    console.error(e); gescheitert = true;
    toast('Speichern hat nicht geklappt. Vielleicht ist der Speicher auf dem Gerät voll.');
  }
  aktiv.delete(j.pfad); S.pending--; status();
  if (S.pending) return pump();
  if (gescheitert) { gescheitert = false; Object.assign(waiting, server); } // zeigen, was wirklich gespeichert ist
  setTimeout(uebernehmen, 400); // kurz warten, damit kein veralteter Stand die letzte Änderung überschreibt
}
function uebernehmen() {
  if (S.pending) return;
  let neu = false;
  for (const n in waiting) { setMap(n, waiting[n]); delete waiting[n]; neu = true; }
  if (neu) refresh();
}
function put(n, o) { mapOf(n).set(o.id, o); if (S.db) write(n + '/' + o.id, () => S.db.doc(n + '/' + o.id).set(o)); }
function patch(n, id, f) { const m = mapOf(n), o = m.get(id); if (!o) return; m.set(id, { ...o, ...f }); if (S.db) write(n + '/' + id, () => S.db.doc(n + '/' + id).update(f)); }
function drop(n, id) { mapOf(n).delete(id); if (S.db) write(n + '/' + id, () => S.db.doc(n + '/' + id).delete()); }
window.addEventListener('beforeunload', e => { if (S.pending) { e.preventDefault(); e.returnValue = ''; } });

/* fertig, sobald alles geladen ist (oder feststeht, dass es nicht geht) */
async function initDb() {
  try { S.db = await openDb(); } catch (e) { console.error(e); S.mode = 'lokal'; return; }
  await new Promise(fertig => {
    const got = {};
    const timer = setTimeout(() => { S.mode = 'fehler'; fertig(); }, 10000);
    for (const n of ['lektionen', 'karten']) {
      S.db.collection(n).onSnapshot(snap => {
        got[n] = true;
        const docs = snap.docs.map(d => d.data());
        server[n] = docs;
        if (S.pending) waiting[n] = docs; else { delete waiting[n]; setMap(n, docs); }
        if (!got.lektionen || !got.karten) return;
        if (S.mode !== 'db') { clearTimeout(timer); S.mode = 'db'; fertig(); }
        refresh();
      });
    }
  });
}

/* ---------- Daten abfragen ---------- */
const lessonsOf = sp => [...S.lessons.values()].filter(l => sp === 'alle' || l.sprache === sp).sort((a, b) => natural(a.name || '', b.name || ''));
const cardsOf = lid => [...S.cards.values()].filter(c => c.lektion === lid).sort((a, b) => (a.pos ?? 0) - (b.pos ?? 0));
const cardsSp = sp => [...S.cards.values()].filter(c => (sp === 'alle' || c.sprache === sp) && S.lessons.has(c.lektion));
const emptyRow = () => ({ wort: '', formen: '', bedeutung: '', notiz: '' });
const newCard = (l, vals, pos) => ({ id: newId('k'), lektion: l.id, sprache: l.sprache, ...vals, pos, fach: 1, faellig: today(), richtig: 0, falsch: 0, zuletzt: null, erstellt: Date.now() });

/* Doppelte: gleiches Wort mit gleicher Bedeutung in derselben Lektion (Längenzeichen und Großschreibung egal) */
const norm = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/^\s*hier:\s*/, '').replace(/[^a-zß0-9]+/g, ' ').trim() || String(t || '').trim();
const gleich = c => norm(c.wort) + '|' + norm(c.bedeutung);
const zwillinge = c => { const k = gleich(c); return cardsOf(c.lektion).filter(x => gleich(x) === k); };
function einmalig(cards) {
  const m = new Map();
  for (const c of cards) { const k = c.lektion + '|' + gleich(c), a = m.get(k); if (!a || (c.zuletzt || 0) > (a.zuletzt || 0)) m.set(k, c); }
  return [...m.values()];
}
const ohneDoppelte = (rows, schonDa) => { const da = new Set(schonDa.map(gleich)); return rows.filter(x => { const k = gleich(x); if (da.has(k)) return false; da.add(k); return true; }); };
function entferneDoppelte(lid) {
  const g = new Map();
  for (const c of cardsOf(lid)) { const k = gleich(c); g.set(k, [...(g.get(k) || []), c]); }
  let n = 0;
  for (const a of g.values()) {
    if (a.length < 2) continue;
    const bleibt = a.reduce((x, y) => (y.zuletzt || 0) > (x.zuletzt || 0) ? y : x), f = {}; // zuletzt gelernte Karte behalten
    for (const k of ['formen', 'notiz']) { const best = a.reduce((x, c) => (c[k] || '').length > x.length ? c[k] : x, bleibt[k] || ''); if (best !== (bleibt[k] || '')) f[k] = best; }
    const pos = Math.min(...a.map(c => c.pos ?? 0));
    if (pos !== bleibt.pos) f.pos = pos;
    if (Object.keys(f).length) patch('karten', bleibt.id, f);
    for (const c of a) if (c.id !== bleibt.id) { drop('karten', c.id); n++; }
  }
  if (S.edit?.lid === lid) S.edit = null;
  renderKartei();
  toast(`${plural(n, 'doppelte Karte', 'doppelte Karten')} entfernt`);
}

/* ---------- Oberfläche allgemein ---------- */
function status() {
  const el = $('#status');
  if (el) el.textContent = S.pending ? (S.pending > 5 ? `Speichert … noch ${S.pending}` : 'Speichert …') : S.mode === 'laden' ? 'Lädt …' : '';
}
function hinweis() {
  const el = $('#speicherhinweis');
  const t = S.mode === 'lokal' ? 'In diesem Browser kann die App nichts speichern, vielleicht ist es ein privates Fenster. Beim Schließen sind deine Karten weg.'
    : S.mode === 'fehler' ? 'Die Kartei konnte nicht geladen werden. Lade die Seite neu.' : '';
  el.textContent = t; el.hidden = !t;
}
let toastT;
function toast(t) { const el = $('#toast'); el.textContent = t; el.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { el.hidden = true; }, 4000); }
function armed(btn) {
  if (btn.dataset.armed) return true;
  btn.dataset.armed = '1'; const old = btn.textContent; btn.textContent = 'Sicher? Nochmal tippen';
  setTimeout(() => { if (btn.isConnected) { delete btn.dataset.armed; btn.textContent = old; } }, 4000);
  return false;
}
const focusLast = sel => { const rows = document.querySelectorAll(sel + ' .t-zeile'); rows[rows.length - 1]?.querySelector('input')?.focus(); };

const VIEWS = ['kartei', 'lernen', 'abfrage', 'neu'];
const fromHash = () => { const h = location.hash.slice(1); return VIEWS.includes(h) ? h : 'kartei'; };
function show(v) {
  const changed = S.view !== v;
  S.view = v;
  for (const x of VIEWS) $('#v-' + x).hidden = x !== v;
  document.querySelectorAll('.reiterleiste a').forEach(a => a.setAttribute('aria-current', a.dataset.v === v ? 'page' : 'false'));
  render();
  if (changed) window.scrollTo(0, 0);
}
function go(v) { if (fromHash() === v && location.hash) show(v); else location.hash = v; }
function render() {
  status(); hinweis();
  ({ kartei: renderKartei, lernen: renderLernen, abfrage: renderAbfrage, neu: renderNeu })[S.view]();
}
/* Neue Daten: nur neu zeichnen, wo dabei nichts verloren geht */
function refresh() {
  status(); hinweis();
  if (S.view === 'kartei') renderKartei(true);
  else if (S.view === 'lernen' && !S.learn) renderLernen();
  else if (S.view === 'abfrage' && !S.talk) renderAbfrage();
  else if (S.view === 'neu' && !S.draft?.rows.length && S.draft?.phase !== 'lesen') renderNeu();
}

/* ---------- Kartei ---------- */
function renderKartei(editorBehalten) {
  const f = S.filter;
  $('#filter').innerHTML = [['alle', 'Alle'], ['la', 'Latein'], ['en', 'Englisch']]
    .map(([k, t]) => `<button class="chip" data-filter="${k}" aria-pressed="${f === k}">${t}</button>`).join('');
  const cards = cardsSp(f);
  const per = [1, 2, 3, 4, 5].map(n => cards.filter(c => (c.fach || 1) === n));
  const max = Math.max(1, ...per.map(a => a.length));
  const cls = f === 'alle' ? 'mix' : f;
  $('#kasten').innerHTML = `
    <div class="kasten" role="img" aria-label="${esc(per.map((a, i) => `Fach ${i + 1}: ${a.length} Karten`).join(', '))}">
      <div class="innen">${per.map((a, i) => `<div class="fach"><div class="trenner"><span class="reiter">${i + 1}</span></div>${a.length ? `<div class="stapel ${cls}" style="height:${Math.round(42 + 44 * a.length / max)}%"></div>` : ''}</div>`).join('')}</div>
      <div class="wand"><span class="schild">${f === 'alle' ? 'Latein und Englisch' : SPRACHEN[f]}</span>
        <div class="zahlen">${per.map(a => `<div><b>${a.length}</b><small>${a.filter(isDue).length} fällig</small></div>`).join('')}</div>
      </div>
    </div>`;

  const due = einmalig(cards.filter(isDue)).length;
  $('#heute').innerHTML = S.mode === 'laden' ? '<p>Kartei wird geladen …</p>'
    : cards.length ? `
      <div class="gross">${due}</div>
      <p>${due ? `${due === 1 ? 'Karte ist' : 'Karten sind'} heute fällig, von ${plural(cards.length, 'Karte', 'Karten')} im Kasten.` : 'Heute ist nichts mehr fällig. Üben kannst du trotzdem, zum Beispiel in der Live-Abfrage.'}</p>
      <div class="knopfreihe"><button class="btn hell" data-act="lerne-faellig" ${due ? '' : 'disabled'}>Fällige lernen</button><button class="btn rand-hell" data-act="abfrage-start">Live-Abfrage</button></div>`
    : `<p>Der Kasten ist noch leer. Fotografier deine Vokabelliste, dann füllt er sich.</p><div class="knopfreihe"><a class="btn hell" href="#neu">Vokabeln hinzufügen</a></div>`;

  if (editorBehalten && S.edit && $('#editor') && S.lessons.has(S.edit.lid)) return; // laufende Bearbeitung nicht wegwerfen
  if (S.edit && !S.lessons.has(S.edit.lid)) S.edit = null;
  const el = $('#lektionen');
  if (S.mode === 'laden') { el.innerHTML = '<p class="leise">Kartei wird geladen …</p>'; return; }
  const ls = lessonsOf(f);
  let h = `<div class="lektionen-kopf"><div><h2>Lektionen</h2>
    <div class="legende-reihe" aria-hidden="true">${[1, 2, 3, 4, 5].map(k => `<span><i class="f${k}"></i>Fach ${k}</span>`).join('')}</div></div>
    <a class="btn leer" href="#neu">Neue Lektion</a></div>`;
  if (!ls.length) {
    h += `<div class="leer-zustand"><h3>${f === 'alle' ? 'Noch keine Lektion' : `Noch keine Lektion in ${SPRACHEN[f]}`}</h3>
      <p>Fotografier eine Vokabelliste aus deinem Buch oder Heft, oder nimm eine PDF- oder Word-Datei. Die App liest die Wörter ab, du prüfst sie und speicherst.</p>
      <div class="knopfreihe"><a class="btn" href="#neu">Vokabeln hinzufügen</a>${S.lessons.size || !['db', 'lokal'].includes(S.mode) ? '' : '<button class="btn leer" data-act="beispiel">Beispiel-Lektionen laden</button>'}</div></div>`;
  } else {
    for (const sp of ['la', 'en']) {
      const g = ls.filter(l => l.sprache === sp);
      if (!g.length) continue;
      h += `<div class="gruppe"><h2><i style="background:var(--${sp})"></i>${SPRACHEN[sp]}</h2>${g.map(lessonRow).join('')}</div>`;
    }
  }
  el.innerHTML = h + extrasHTML();
}

function lessonRow(l) {
  const cs = cardsOf(l.id), n = cs.length, due = einmalig(cs.filter(isDue)).length, dop = n - einmalig(cs).length;
  const seg = [1, 2, 3, 4, 5].map(k => { const m = cs.filter(c => (c.fach || 1) === k).length; return m ? `<span class="f${k}" style="width:${(100 * m / n).toFixed(2)}%" title="Fach ${k}: ${m}"></span>` : ''; }).join('');
  const open = S.edit?.lid === l.id;
  return `<div class="lektion" data-lid="${esc(l.id)}">
    <div class="l-zeile">
      <div><div class="l-name">${esc(l.name || 'Ohne Namen')}</div><div class="l-info">${plural(n, 'Karte', 'Karten')}, ${due} heute fällig</div></div>
      <div class="leiste" role="img" aria-label="Verteilung auf die Fächer 1 bis 5">${seg}</div>
      <div class="knopfreihe"><button class="btn klein" data-act="l-lernen" ${n ? '' : 'disabled'}>Lernen</button><button class="btn klein leer" data-act="l-abfrage" ${n ? '' : 'disabled'}>Abfragen</button><button class="btn klein leer" data-act="l-teilen" ${n ? '' : 'disabled'}>Teilen</button><button class="btn klein leer" data-act="l-edit" aria-expanded="${open}">Bearbeiten</button></div>
    </div>${dop ? `<div class="l-doppelt"><span>${plural(dop, 'Karte ist', 'Karten sind')} doppelt.</span><button class="btn klein leer" data-act="l-doppelt">Doppelte entfernen</button></div>` : ''}${open ? editorHTML(l) : ''}</div>`;
}

function tableHTML(rows, sp) {
  const ph = PH[sp] || PH.la;
  return `<div class="tabelle" data-tabelle>
    <div class="t-kopf" aria-hidden="true"><span>${SPRACHEN[sp] || 'Wort'}</span><span>Formen</span><span>Bedeutung</span><span>Notiz</span><span></span></div>
    ${rows.map((r, i) => `<div class="t-zeile" data-i="${i}">${FELDER.map(f => `<input type="text" data-f="${f}" value="${esc(r[f])}" placeholder="${esc(ph[f])}" aria-label="${FLABEL[f]}, Zeile ${i + 1}" autocomplete="off" spellcheck="false">`).join('')}<button type="button" class="x" data-del="${i}" aria-label="Zeile ${i + 1} löschen">×</button></div>`).join('')}
  </div>`;
}

function openEdit(lid) {
  const l = S.lessons.get(lid); if (!l) return;
  S.edit = { lid, name: l.name || '', rows: cardsOf(lid).map(c => ({ id: c.id, wort: c.wort || '', formen: c.formen || '', bedeutung: c.bedeutung || '', notiz: c.notiz || '' })), removed: [] };
  if (!S.edit.rows.length) S.edit.rows.push(emptyRow());
  $('#editor')?.remove();
  renderKartei();
}
function editorHTML(l) {
  const E = S.edit;
  return `<div class="editor panel" id="editor">
    <label class="feld"><span>Name der Lektion</span><input type="text" id="e-name" value="${esc(E.name)}"></label>
    ${tableHTML(E.rows, l.sprache)}
    <div class="knopfreihe"><button class="btn leer klein" data-act="e-zeile">Zeile hinzufügen</button></div>
    <div class="knopfreihe">
      <button class="btn" data-act="e-speichern">Änderungen speichern</button>
      <button class="btn leer" data-act="e-abbrechen">Abbrechen</button>
      <button class="btn rot" data-act="e-reset">Fortschritt zurücksetzen</button>
      <button class="btn rot" data-act="e-loeschen">Lektion löschen</button>
    </div>
  </div>`;
}
function closeEdit() { S.edit = null; $('#editor')?.remove(); renderKartei(); }
function saveEdit() {
  const E = S.edit, l = S.lessons.get(E?.lid);
  if (!l) return closeEdit();
  const name = E.name.trim();
  if (name && name !== l.name) patch('lektionen', l.id, { name });
  E.rows.forEach((r, i) => {
    const vals = clean(r);
    if (!vals) { if (r.id) drop('karten', r.id); return; }
    if (r.id) {
      const c = S.cards.get(r.id); if (!c) return;
      const f = {};
      for (const k of FELDER) if ((c[k] || '') !== vals[k]) f[k] = vals[k];
      if (c.pos !== i) f.pos = i;
      if (Object.keys(f).length) patch('karten', r.id, f);
    } else put('karten', newCard(l, vals, i));
  });
  E.removed.forEach(id => drop('karten', id));
  closeEdit();
  toast('Änderungen gespeichert');
}
function resetLesson(lid) {
  for (const c of cardsOf(lid)) patch('karten', c.id, { fach: 1, faellig: today(), richtig: 0, falsch: 0, zuletzt: null });
  closeEdit(); toast('Alle Karten liegen wieder in Fach 1');
}
function deleteLesson(lid) {
  const l = S.lessons.get(lid);
  for (const c of cardsOf(lid)) drop('karten', c.id);
  drop('lektionen', lid);
  closeEdit(); toast(`„${l?.name || 'Lektion'}“ gelöscht`);
}
async function loadBeispiel() {
  try {
    const r = await fetch('beispiel.json');
    const d = await r.json();
    for (const l of d.lektionen) if (!S.lessons.has(l.id)) put('lektionen', { ...l, erstellt: Date.now() });
    for (const c of d.karten) if (!S.cards.has(c.id)) {
      const fach = c.fach || 1;
      put('karten', { ...c, fach, faellig: plusDays(Math.max(0, fach - 2)), richtig: 0, falsch: 0, zuletzt: null, erstellt: Date.now() });
    }
    renderKartei();
    toast('Beispiel-Lektionen geladen. Du kannst sie später löschen.');
  } catch (e) {
    console.error(e); toast('Die Beispiel-Lektionen konnten nicht geladen werden.');
  }
}

/* ---------- Sichern, teilen, einfügen ---------- */
const alsApp = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const iOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
function extrasHTML() {
  const inst = alsApp() || store.get('install-weg') || !(iOS || S.install) ? '' : `<div class="panel extra">
      <h3>Als App aufs ${iOS ? 'iPhone' : 'Gerät'}</h3>
      <p>${iOS ? 'Tipp in Safari auf „Teilen“ und dann auf „Zum Home-Bildschirm“. Mach das, bevor du Karten anlegst: Die App dort hat ihren eigenen Speicher, und Safari löscht Karten, wenn du eine Woche nicht da warst.' : 'Dann liegt die Kartei zwischen deinen anderen Apps und geht auch ohne Internet.'}</p>
      <div class="knopfreihe">${iOS ? '' : '<button class="btn" data-act="installieren">App installieren</button>'}<button class="btn leer" data-act="install-weg">Nicht mehr zeigen</button></div></div>`;
  return `${inst}<div class="panel extra">
      <h3>Sichern und tauschen</h3>
      <p>Deine Karten liegen nur auf diesem Gerät. Speicher ab und zu eine Sicherung, mit ihr kannst du auch auf ein anderes Gerät umziehen.</p>
      <div class="knopfreihe">${S.cards.size ? '<button class="btn leer" data-act="s-speichern">Sicherung speichern</button>' : ''}<button class="btn leer" data-act="s-laden">Sicherung laden</button><button class="btn leer" data-act="einfuegen">Geteilte Lektion einfügen</button></div>
      <input type="file" id="s-datei" hidden></div>`;
}
/* Kopieren, das auch dann klappt, wenn im selben Moment eine andere App aufgeht */
function kopiere(text) {
  const ta = document.createElement('textarea');
  ta.value = text; ta.className = 'unsichtbar';
  (document.querySelector('dialog[open]') || document.body).append(ta);
  ta.select(); ta.setSelectionRange(0, text.length);
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { /* egal */ }
  ta.remove();
  if (!ok) navigator.clipboard?.writeText(text).catch(() => toast('Kopieren hat nicht geklappt.'));
  return ok;
}
function herunterladen(name, text) {
  const a = document.createElement('a'), url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
async function teileLektion(lid) {
  const l = S.lessons.get(lid); if (!l) return;
  const link = location.origin + location.pathname + '#teilen=' + await packen(l, einmalig(cardsOf(lid)));
  if (link.length > 8000) { herunterladen(`${l.name || 'Lektion'}.json`, sicherung([l], cardsOf(lid).map(c => ({ ...c, fach: 1, faellig: today(), richtig: 0, falsch: 0, zuletzt: null })))); return toast('Die Lektion ist zu groß für einen Link. Schick stattdessen diese Datei.'); }
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try { return await navigator.share({ title: `Vokabeln: ${l.name}`, text: `Vokabeln „${l.name}“ für die Vokabelkartei:`, url: link }); } catch (e) { if (e?.name === 'AbortError') return; }
  }
  kopiere(link); toast('Link kopiert. Schick ihn deinen Freunden.');
}
async function lektionAnnehmen(code) {
  let d;
  try { d = await auspacken(code); } catch { toast('Dieser Link ist kaputt oder unvollständig.'); return false; }
  if (S.draft?.rows.some(clean) && !confirm('Du hast noch ungespeicherte Vokabeln. Für die geteilte Lektion verwerfen?')) return false;
  const da = [...S.lessons.values()].find(l => l.sprache === d.sprache && l.name === d.name);
  S.draft = { ...neuerEntwurf(d.sprache), lid: da ? da.id : 'neu', name: d.name, rows: d.rows, info: `Das ist die geteilte Lektion „${d.name}“. Speicher sie, dann liegt sie in deinem Kasten.` };
  if (S.view === 'neu') renderNeu();
  go('neu');
  return true;
}
function pruefeLink() {
  const code = codeAus(location.hash); if (!code) return false;
  history.replaceState(null, '', location.pathname + location.search + '#kartei');
  lektionAnnehmen(code);
  return true;
}
function ladeSicherung(d) {
  const l = abgleich(S.lessons, d.lektionen), k = abgleich(S.cards, d.karten);
  l.forEach(x => put('lektionen', x)); k.forEach(x => put('karten', x));
  S.filter = 'alle'; store.set('filter', 'alle');
  toast(k.length ? `${plural(k.length, 'Karte', 'Karten')} aus der Sicherung geladen` : 'Aus der Sicherung war schon alles da.');
  go('kartei'); renderKartei();
}

/* Ein Fenster zum Einfügen für alles: Ergebnis aus ChatGPT, Liste, KI-Antwort, geteilte Lektion, Sicherung */
const EINF = {
  lektion: ['Geteilte Lektion einfügen', 'Füg den Link oder die Nachricht ein, die du bekommen hast.', 'Darin steckt kein Link zu einer Lektion.'],
  liste: ['Liste einfügen', 'Eine Vokabel pro Zeile, Wort und Bedeutung mit Tabulator, = oder Strich getrennt. Die Antwort von ChatGPT geht auch.', 'Darin ist keine Vokabelliste zu erkennen.'],
  ki: ['Antwort von ChatGPT einfügen', 'Kopier in ChatGPT die ganze Antwort und füg sie hier ein.', 'Das passt nicht zur Liste. Kopier die ganze Antwort von ChatGPT.'],
  ergebnis: ['Ergebnis einfügen', 'Kopier in ChatGPT die Antwort auf „Ergebnis“. Sie sieht so aus: 1=r 2=f 3=r', 'Darin steht kein Ergebnis. Schreib in ChatGPT in denselben Chat „Ergebnis“ und kopier die Antwort.']
};
let einfArt = null;
function oeffneEinfuegen(art) {
  einfArt = art;
  const [titel, hilfe] = EINF[art];
  $('#einf-titel').textContent = titel; $('#einf-hilfe').textContent = hilfe;
  $('#einf-text').value = ''; $('#einf-fehler').hidden = true;
  $('#einf-lesen').hidden = !navigator.clipboard?.readText;
  $('#einfuegen').showModal();
}
async function einfuegen() {
  const text = $('#einf-text').value, zu = () => $('#einfuegen').close(), code = codeAus(text), sich = sicherungLesen(text);
  if (code) { if (await lektionAnnehmen(code)) return zu(); }
  else if (sich) { zu(); return ladeSicherung(sich); }
  else if (einfArt === 'ergebnis' && S.talk) {
    const res = ergebnisLesen(text, S.talk.ids.length);
    if (Object.keys(res).length) { zu(); S.talk.res = Object.fromEntries(Object.entries(res).map(([n, ok]) => [S.talk.ids[n - 1], ok])); S.talk.phase = 'pruefen'; return renderAbfrage(); }
  } else if (einfArt === 'ki' && S.draft) {
    const neu = ergaenzen(S.draft.rows, text);
    if (neu) { zu(); S.draft.rows = neu; S.draft.info = 'Ergänzt. Schau nochmal drüber, ob alles stimmt.'; return renderNeu(); }
  } else if (einfArt === 'liste') {
    const json = zeilenLesen(text), rows = json.length ? json : /^\s*[\[{]/.test(text) ? [] : vokabeln(textZeilen(text), draft().sprache).rows;
    if (rows.length) { zu(); dazu(rows); return renderNeu(); }
  }
  const f = $('#einf-fehler'); f.textContent = EINF[einfArt][2]; f.hidden = false;
}

/* ---------- Auswahl für Lernen und Abfrage ---------- */
function setupHTML(kind) {
  const s = S.sel, sp = s.sprache, ls = lessonsOf(sp), name = SPRACHEN[sp];
  const dirs = [['fd', `${name} → Deutsch`], ['df', `Deutsch → ${name}`], ['mix', 'Gemischt']];
  const radios = (nm, list, cur) => `<div class="wahl">${list.map(([k, t]) => `<label><input type="radio" name="${nm}" value="${k}" ${String(k) === String(cur) ? 'checked' : ''}>${t}</label>`).join('')}</div>`;
  return `
    <fieldset><legend class="legende">Sprache</legend>${radios('sprache', Object.entries(SPRACHEN), sp)}</fieldset>
    <fieldset><legend class="legende">Lektionen</legend>${ls.length
      ? `<div class="wahl">${ls.map(l => `<label><input type="checkbox" name="lek" value="${esc(l.id)}" ${s.lessons.includes(l.id) ? 'checked' : ''}>${esc(l.name)} <span class="leise">(${cardsOf(l.id).length})</span></label>`).join('')}</div><p class="leise">Nichts angehakt heißt: alle Lektionen.</p>`
      : `<p class="leise">Noch keine Lektion in ${name}. <a href="#neu">Vokabeln hinzufügen</a></p>`}</fieldset>
    <fieldset><legend class="legende">Richtung</legend>${radios('dir', dirs, s.dir)}</fieldset>
    ${kind === 'lernen'
      ? `<fieldset><legend class="legende">Welche Karten</legend>${radios('nur', [['faellig', 'Nur fällige'], ['alle', 'Alle, zum Beispiel vor einem Test']], s.nur)}</fieldset>`
      : `<fieldset><legend class="legende">Wie viele Wörter</legend>${radios('anzahl', [[10, '10'], [15, '15'], [20, '20'], [30, '30']], s.anzahl)}</fieldset>`}`;
}
function pool(kind) {
  const s = S.sel;
  const lids = s.lessons.filter(id => S.lessons.get(id)?.sprache === s.sprache);
  let cs = cardsSp(s.sprache).filter(c => !lids.length || lids.includes(c.lektion));
  if (kind === 'lernen' && s.nur === 'faellig') cs = cs.filter(isDue);
  return einmalig(cs);
}
function updateStart(kind) {
  const n = pool(kind).length;
  if (kind === 'lernen') {
    const b = $('#lern-start'); if (!b) return;
    b.textContent = n ? `${plural(n, 'Karte', 'Karten')} lernen` : 'Keine Karten fällig';
    b.disabled = !n;
    const t = $('#lern-tipp'); if (t) t.hidden = !!n || S.sel.nur === 'alle' || !pool('alle').length;
  } else {
    const b = $('#abfrage-start'); if (!b) return;
    const m = Math.min(n, S.sel.anzahl);
    b.textContent = m ? `Gespräch mit ${plural(m, 'Wort', 'Wörtern')} vorbereiten` : 'Keine Karten ausgewählt';
    b.disabled = !m;
  }
}

/* ---------- Lernen (Karteikarten umdrehen) ---------- */
function renderLernen() {
  const el = $('#lernen');
  if (S.learn) return renderSession(el);
  el.innerHTML = `<h1>Lernen</h1>
    <p class="leise" style="margin:8px 0 22px">Karte ansehen, im Kopf beantworten, umdrehen und ehrlich bewerten. Gewusste Karten wandern ein Fach weiter. Die anderen kommen in dieser Runde nochmal und bleiben in Fach 1.</p>
    <form class="panel stapel-form" id="lern-form">${setupHTML('lernen')}
      <div class="knopfreihe"><button class="btn" type="submit" id="lern-start"></button></div>
      <p class="leise" id="lern-tipp" hidden>Heute ist hier nichts fällig. Wähl „Alle“, um trotzdem zu üben.</p>
    </form>`;
  updateStart('lernen');
}
/* stapel: was in dieser Runde noch kommt. Gewusst = raus aus dem Stapel, nicht gewusst = kommt nach ein paar Karten wieder. */
const neueRunde = (ids, dirs, uebung) => ({ v: 2, alle: ids, stapel: [...ids], dirs, flip: false, gewusst: [], verpasst: {}, hist: [], uebung, ende: false });
function lernKarte() {
  const L = S.learn;
  if (!L || L.ende) return null;
  while (L.stapel.length && !S.cards.has(L.stapel[0])) L.stapel.shift(); // inzwischen gelöschte Karten überspringen
  return S.cards.get(L.stapel[0]) || null;
}
function startLearn(cards, dir) {
  const ids = shuffle(einmalig(cards).map(c => c.id));
  if (!ids.length) return;
  const dirs = {};
  ids.forEach(id => { dirs[id] = dir === 'mix' ? (Math.random() < 0.5 ? 'fd' : 'df') : dir; });
  S.learn = neueRunde(ids, dirs, false);
  if (S.view === 'lernen') renderLernen(); else go('lernen');
}
const rateButtons = flipped => flipped
  ? '<button class="btn rot" data-act="nicht">Nicht gewusst</button><button class="btn" data-act="gewusst">Gewusst</button>'
  : '<button class="btn" data-act="flip" style="grid-column:1/-1">Umdrehen</button>';
function renderSession(el) {
  const L = S.learn, c = lernKarte();
  if (!c) return renderLearnEnd(el);
  const da = id => S.cards.has(id), n = L.alle.filter(da).length, k = L.gewusst.filter(da).length;
  const dir = L.dirs[c.id] || 'fd', sp = c.sprache, name = SPRACHEN[sp] || '';
  const ecke = `<span class="k-ecke">${esc(name)}, ${esc(S.lessons.get(c.lektion)?.name || '')}</span>`;
  const front = dir === 'fd'
    ? `<span class="k-wort">${esc(c.wort)}</span><span class="k-frage">${c.formen ? 'Bedeutung und Formen?' : 'Bedeutung?'}</span>`
    : `<span class="k-wort">${esc(c.bedeutung)}</span><span class="k-frage">Wie heißt das auf ${name}?${c.formen ? ' Mit allen Formen.' : ''}</span>`;
  const back = `<span class="k-wort">${esc(c.wort)}</span>${c.formen ? `<span class="k-formen">${esc(c.formen)}</span>` : ''}<span class="k-bed">${esc(c.bedeutung)}</span>${c.notiz ? `<span class="k-notiz">${esc(c.notiz)}</span>` : ''}`;
  el.innerHTML = `<div class="sitzung">
    <div class="fortschritt"><span>${k} von ${n} gewusst${L.uebung ? ', Übungsrunde' : ''}</span><span class="fbalken"><span style="width:${(100 * k / n).toFixed(1)}%"></span></span><button class="btn klein leer" data-act="lern-ende">Beenden</button></div>
    <button class="karte ${sp}" id="karte" type="button" data-flip="${L.flip ? 1 : 0}" title="Karte umdrehen">
      <span class="dreh"><span class="seite vorn" aria-hidden="${L.flip}">${ecke}${front}</span><span class="seite hinten" aria-hidden="${!L.flip}">${ecke}${back}</span></span>
    </button>
    <div class="bewerten">${rateButtons(L.flip)}</div>
    <p class="tasten"><kbd>Leertaste</kbd> umdrehen, <kbd>←</kbd> nicht gewusst, <kbd>→</kbd> gewusst</p>
    ${L.hist.length ? '<button class="btn klein leer" data-act="undo">Letzte Bewertung zurücknehmen</button>' : ''}
  </div>`;
}
function focusCard() { $('#karte')?.focus({ preventScroll: true }); }
function flip() {
  const L = S.learn; if (!lernKarte()) return;
  L.flip = !L.flip;
  const k = $('#karte');
  if (k) { k.dataset.flip = L.flip ? '1' : '0'; k.querySelector('.vorn').setAttribute('aria-hidden', L.flip); k.querySelector('.hinten').setAttribute('aria-hidden', !L.flip); }
  const b = $('.bewerten'); if (b) b.innerHTML = rateButtons(L.flip);
}
function rate(ok) {
  const L = S.learn, c = lernKarte();
  if (!c || !L.flip) return;
  const id = c.id, schon = !!L.verpasst[id], paar = zwillinge(c);
  L.hist.push({ stapel: [...L.stapel], gewusst: [...L.gewusst], verpasst: { ...L.verpasst }, prev: L.uebung ? [] : paar.map(z => [z.id, stand(z)]) });
  if (L.hist.length > 20) L.hist.shift();
  L.stapel.shift();
  let f = null;
  if (ok) {
    L.gewusst.push(id);
    f = schon ? { fach: 1, faellig: plusDays(1), zuletzt: Date.now() } : nextState(c, true); // erst nach Wiederholen gewusst: kein Fach weiter
  } else {
    L.verpasst[id] = true;
    L.stapel.splice(Math.min(4, L.stapel.length), 0, id);
    if (!schon) f = nextState(c, false);
  }
  if (f && !L.uebung) paar.forEach(z => patch('karten', z.id, f));
  L.flip = false;
  renderLernen(); focusCard();
}
function undo() {
  const L = S.learn, h = L?.hist.pop(); if (!h) return;
  h.prev.forEach(([id, f]) => patch('karten', id, f));
  L.stapel = h.stapel; L.gewusst = h.gewusst; L.verpasst = h.verpasst; L.flip = false;
  renderLernen(); focusCard();
}
function renderLearnEnd(el) {
  const L = S.learn, n = new Set([...L.gewusst, ...Object.keys(L.verpasst)]).size;
  const ok = L.gewusst.filter(id => !L.verpasst[id]).length;
  const wrong = Object.keys(L.verpasst).map(id => S.cards.get(id)).filter(Boolean);
  el.innerHTML = `<div class="ergebnis">
    <h1>${n && ok === n ? 'Alles gewusst!' : 'Runde geschafft'}</h1>
    <p class="gross">${ok} von ${n}</p>
    <p>${ok === n ? '' : 'beim ersten Mal gewusst. '}${L.uebung ? 'Das war eine Übungsrunde, sie zählt nicht für den Kasten.' : `Gewusste Karten sind ein Fach weiter gewandert.${wrong.length ? ' Die anderen liegen in Fach 1.' : ''}`}</p>
    ${wrong.length ? `<h2>Nochmal anschauen</h2><ul class="wortliste">${wrong.map(c => `<li><b>${esc(c.wort)}${c.formen ? ', ' + esc(c.formen) : ''}</b><span>${esc(c.bedeutung)}</span></li>`).join('')}</ul>` : ''}
    <div class="knopfreihe">${wrong.length ? '<button class="btn" data-act="lern-nochmal">Falsche nochmal üben</button>' : ''}<button class="btn ${wrong.length ? 'leer' : ''}" data-act="zur-kartei">Zur Kartei</button><button class="btn leer" data-act="lern-neu">Neue Runde</button></div>
  </div>`;
}

/* ---------- Live-Abfrage: Gespräch in ChatGPT ---------- */
function renderAbfrage() {
  const el = $('#abfrage');
  if (S.talk) return renderTalk(el);
  el.innerHTML = `<h1>Live-Abfrage</h1>
    <p class="leise" style="margin:8px 0 22px">Ein Gespräch wie am Telefon: ChatGPT stellt dir die Fragen und du antwortest mit deiner Stimme. Du brauchst dafür nur ein kostenloses ChatGPT-Konto.</p>
    <form class="panel stapel-form" id="abfrage-form">${setupHTML('abfrage')}
      <div class="knopfreihe"><button class="btn" type="submit" id="abfrage-start"></button></div>
    </form>`;
  updateStart('abfrage');
}
function pickCards(cards, n) {
  const scored = cards.map(c => ({ c, s: (isDue(c) ? 0 : 6) + (c.fach || 1) * 2 - Math.min(c.falsch || 0, 4) + Math.random() * 4 }));
  return shuffle(scored.sort((a, b) => a.s - b.s).slice(0, n).map(x => x.c));
}
/* Die Anweisung wird beim Start festgehalten, damit die Nummern zum Ergebnis passen, auch wenn sich Karten ändern. */
function startTalk(cards) {
  if (!cards.length) return;
  const s = S.sel, picked = pickCards(cards, s.anzahl), dirs = {};
  picked.forEach(c => { dirs[c.id] = s.dir === 'mix' ? (Math.random() < 0.5 ? 'fd' : 'df') : s.dir; });
  S.talk = { v: 1, ids: picked.map(c => c.id), text: gespraechPrompt(picked, dirs), res: {}, phase: 'los' };
  if (S.view === 'abfrage') { renderAbfrage(); window.scrollTo(0, 0); } else go('abfrage');
}
const talkKarten = () => S.talk.ids.map(id => S.cards.get(id)).filter(Boolean);
function renderTalk(el) {
  const T = S.talk, karten = talkKarten();
  const wortHTML = c => `<b>${esc(c.wort)}${c.formen ? ', ' + esc(c.formen) : ''}</b><span>${esc(c.bedeutung)}</span>`;
  if (T.phase === 'los') {
    el.innerHTML = `<h1>Gespräch mit ${plural(T.ids.length, 'Wort', 'Wörtern')}</h1>
      <ol class="schritte">
        <li><h3>Anweisung mitnehmen</h3><p>Sie wird kopiert, und ChatGPT geht auf.</p><a class="btn" href="https://chatgpt.com/" target="_blank" rel="noopener noreferrer" data-act="g-kopieren">Kopieren und ChatGPT öffnen</a></li>
        <li><h3>Einfügen und anrufen</h3><p>Füg sie in ChatGPT in einen neuen Chat ein und schick sie ab. Tipp dann auf den Sprach-Knopf und sag „Los“.</p></li>
        <li><h3>Auflegen</h3><p>Wenn ihr fertig seid, beende das Gespräch und schreib in denselben Chat: <b>Ergebnis</b>. Kopier die Antwort.</p></li>
        <li><h3>Ergebnis abholen</h3><p>Dann wandern die Karten ins richtige Fach.</p><button class="btn" data-act="g-ergebnis">Ergebnis einfügen</button></li>
      </ol>
      <details class="panel"><summary>Anweisung ansehen</summary><textarea id="g-text" rows="10" readonly aria-label="Anweisung für ChatGPT">${esc(T.text)}</textarea></details>
      <div class="knopfreihe" style="margin-top:18px"><button class="btn leer" data-act="g-selbst">Selbst abhaken</button><button class="btn leer" data-act="g-ende">Gespräch verwerfen</button></div>`;
  } else if (T.phase === 'pruefen') {
    const n = karten.filter(c => c.id in T.res).length;
    el.innerHTML = `<h1>Wie war’s?</h1>
      <p class="leise" style="margin:8px 0 18px">Tipp an, was richtig und was falsch war. Wörter ohne Haken bleiben, wo sie sind.</p>
      <ul class="wortliste abhaken">${karten.map(c => `<li data-id="${esc(c.id)}"><span class="w">${wortHTML(c)}</span><span class="rf"><button class="rf-r" data-ok="1" aria-pressed="${T.res[c.id] === true}">richtig</button><button class="rf-f" data-ok="0" aria-pressed="${T.res[c.id] === false}">falsch</button></span></li>`).join('')}</ul>
      <div class="knopfreihe" style="margin-top:18px"><button class="btn" data-act="g-uebernehmen" ${n ? '' : 'disabled'}>${n ? `${plural(n, 'Wort', 'Wörter')} in den Kasten übernehmen` : 'In den Kasten übernehmen'}</button><button class="btn leer" data-act="g-zurueck">Zurück</button></div>`;
  } else {
    const wrong = karten.filter(c => T.res[c.id] === false), n = Object.keys(T.res).length, ok = Object.values(T.res).filter(Boolean).length;
    el.innerHTML = `<div class="ergebnis">
      <h1>${ok === n ? 'Alles gewusst!' : 'Gespräch geschafft'}</h1>
      <p class="gross">${ok} von ${n}</p>
      <p>Gewusste Karten sind ein Fach weiter gewandert.${wrong.length ? ' Die anderen liegen in Fach 1.' : ''}</p>
      ${wrong.length ? `<h2>Nochmal anschauen</h2><ul class="wortliste">${wrong.map(c => `<li>${wortHTML(c)}</li>`).join('')}</ul>` : ''}
      <div class="knopfreihe">${wrong.length ? '<button class="btn" data-act="g-lernen">Falsche Wörter lernen</button>' : ''}<button class="btn ${wrong.length ? 'leer' : ''}" data-act="zur-kartei">Zur Kartei</button><button class="btn leer" data-act="g-ende">Neues Gespräch</button></div>
    </div>`;
  }
}
function talkUebernehmen() {
  const T = S.talk;
  T.res = Object.fromEntries(Object.entries(T.res).filter(([id]) => S.cards.has(id)));
  for (const [id, ok] of Object.entries(T.res)) { const c = S.cards.get(id), f = nextState(c, ok); zwillinge(c).forEach(z => patch('karten', z.id, f)); }
  T.phase = 'fertig'; renderAbfrage(); window.scrollTo(0, 0);
}

/* ---------- Hinzufügen: Fotos, Dateien, Text ---------- */
const neuerEntwurf = sprache => ({ sprache, lid: 'neu', name: '', rows: [], phase: 'fotos', fotos: [], msg: '', info: '', weg: [] });
function draft() {
  return S.draft || (S.draft = neuerEntwurf(S.filter !== 'alle' ? S.filter : S.sel.sprache));
}
const CHATGPT = 'href="https://chatgpt.com/" target="_blank" rel="noopener noreferrer"';
function renderNeu() {
  const D = draft(), el = $('#neu'), ls = lessonsOf(D.sprache), reading = D.phase === 'lesen';
  if (D.lid !== 'neu' && !S.lessons.has(D.lid)) D.lid = 'neu';
  const gute = D.rows.map(clean).filter(Boolean), okRows = gute.length, ohne = gute.filter(r => !r.bedeutung).length;
  const offen = D.fotos.filter(f => !f.gelesen).length;
  el.innerHTML = `
    <h1>Vokabeln hinzufügen</h1>
    <p class="leise" style="margin:8px 0 24px">Fotografier die Vokabelliste gerade, hell und scharf, oder nimm eine Datei. Die App liest sie auf deinem Gerät, nichts wird hochgeladen. Du prüfst die Wörter und speicherst.</p>
    <div class="neu-raster">
      <div class="stapel-form">
        <fieldset ${reading ? 'disabled' : ''}><legend class="legende">Sprache</legend><div class="wahl">${Object.entries(SPRACHEN).map(([k, t]) => `<label><input type="radio" name="n-sprache" value="${k}" ${k === D.sprache ? 'checked' : ''}>${t}</label>`).join('')}</div></fieldset>
        <label class="feld"><span>Lektion</span><select id="n-lek" ${reading ? 'disabled' : ''}><option value="neu">Neue Lektion anlegen</option>${ls.map(l => `<option value="${esc(l.id)}" ${D.lid === l.id ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}</select></label>
        ${D.lid === 'neu' ? `<label class="feld"><span>Name der neuen Lektion</span><input type="text" id="n-name" value="${esc(D.name)}" placeholder="${D.sprache === 'la' ? 'z. B. Lektion 12' : 'z. B. Unit 3'}"></label>` : ''}
        <button type="button" class="ablage" id="ablage" data-act="foto-waehlen">${KAMERA}<span><b>Foto oder Datei auswählen</b><br><span class="leise">Fotos, PDF, Word oder Text, auch mehrere auf einmal. Hierher ziehen oder einfügen klappt auch.</span></span></button>
        <input type="file" id="n-datei" accept="image/*,.pdf,.docx,.txt,.csv,.tsv" multiple hidden>
        ${D.fotos.length ? `<div class="fotos">${D.fotos.map((f, i) => `<div class="foto">${f.url ? `<img src="${f.url}" alt="Foto ${i + 1}, antippen zum Vergrößern">` : `<div class="datei">${esc(f.name)}</div>`}${f.gelesen ? '<span class="gelesen">gelesen</span>' : ''}<button type="button" ${reading ? 'disabled' : ''} data-foto-weg="${i}" aria-label="${esc(f.name || 'Foto ' + (i + 1))} entfernen">×</button></div>`).join('')}</div>` : ''}
        <div class="knopfreihe"><button class="btn" data-act="erkennen" ${offen && !reading ? '' : 'disabled'}>Vokabeln erkennen</button><button class="btn leer" data-act="liste-einfuegen">Liste einfügen</button><button class="btn leer" data-act="n-zeile">Eintippen</button></div>
        <details class="panel extra"><summary>Das Foto wird schlecht erkannt?</summary>
          <p>Bei Handschrift oder dunklen Fotos liest ChatGPT besser. Kopier die Anweisung, schick sie dort zusammen mit deinen Fotos ab und füg die Antwort hier ein.</p>
          <div class="knopfreihe"><a class="btn leer klein" ${CHATGPT} data-act="ki-foto">Kopieren und ChatGPT öffnen</a><button class="btn leer klein" data-act="liste-einfuegen">Antwort einfügen</button></div></details>
      </div>
      <div class="stapel-form">
        ${reading ? '<div class="lesen"><span class="spinner"></span><span id="lese-status" aria-live="polite">Texterkennung startet …</span><button class="btn klein leer" data-act="lesen-stop" style="margin-left:auto">Abbrechen</button></div>' : ''}
        ${D.msg ? `<p class="meldung">${esc(D.msg)}</p>` : ''}
        ${D.rows.length ? `
          <div class="lektionen-kopf" id="pruefen"><h2>${plural(D.rows.length, 'Vokabel', 'Vokabeln')} prüfen</h2><span class="leise">Korrigier, was falsch erkannt wurde.</span></div>
          ${D.info ? `<p class="meldung gut">${esc(D.info)}</p>` : ''}
          ${tableHTML(D.rows, D.sprache)}
          <div class="knopfreihe"><button class="btn leer klein" data-act="n-zeile">Zeile hinzufügen</button></div>
          ${D.weg?.length ? `<details class="panel extra"><summary>${plural(D.weg.length, 'Zeile', 'Zeilen')} weggelassen</summary><p>${D.weg.map(esc).join('<br>')}</p></details>` : ''}
          ${okRows && !reading ? `<div class="panel extra"><h3>Mit KI ergänzen</h3><p>${ohne ? `Bei ${plural(ohne, 'Wort', 'Wörtern')} fehlt die Bedeutung. ` : ''}ChatGPT kann Fehlendes nachtragen und Lesefehler verbessern: kopieren, in ChatGPT einfügen, die Antwort hier einfügen.</p>
            <div class="knopfreihe"><a class="btn leer klein" ${CHATGPT} data-act="ki-kopieren">Kopieren und ChatGPT öffnen</a><button class="btn leer klein" data-act="ki-antwort">Antwort einfügen</button></div></div>` : ''}
          <div class="knopfreihe"><button class="btn" data-act="n-speichern" ${okRows && !reading ? '' : 'disabled'}>${plural(okRows, 'Karte', 'Karten')} speichern</button><button class="btn leer" data-act="n-verwerfen">Verwerfen</button></div>`
        : reading ? '' : '<div class="panel leise">Hier erscheinen die erkannten Vokabeln zum Prüfen.</div>'}
      </div>
    </div>`;
}
async function shrink(file) {
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, 2200 / Math.max(bmp.width, bmp.height));
    const cv = document.createElement('canvas');
    cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
    cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
    bmp.close?.();
    return await new Promise(r => cv.toBlob(b => r(b), 'image/jpeg', 0.92));
  } catch { return null; }
}
async function addDateien(list) {
  const D = draft();
  let bild = 0, fremd = 0;
  for (const f of list) {
    const name = f.name || '';
    if (f.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|heic|heif)$/i.test(name)) {
      const blob = await shrink(f);
      if (S.draft !== D) return;
      if (blob) D.fotos.push({ datei: blob, name, url: URL.createObjectURL(blob) }); else bild++;
    } else if (/\.(pdf|docx|txt|csv|tsv|md)$/i.test(name)) D.fotos.push({ datei: f, name });
    else fremd++;
  }
  D.msg = bild ? 'Ein Foto konnte nicht geöffnet werden. Mach einen Screenshot davon und nimm den.'
    : fremd ? 'Diese Datei kann die App nicht lesen. Es gehen Fotos, PDF, Word (.docx) und Text.' : '';
  if (S.view === 'neu') renderNeu();
}
/* neue Zeilen an die Liste hängen, Doppelte weglassen */
function dazu(rows) {
  const D = draft();
  D.rows = D.rows.filter(r => clean(r));
  const neu = ohneDoppelte(rows, D.rows);
  D.rows = D.rows.concat(neu);
  return neu.length;
}
async function erkennen() {
  const D = draft(), offen = D.fotos.filter(f => !f.gelesen);
  if (!offen.length || D.phase === 'lesen') return;
  const ctrl = new AbortController();
  const weg = () => S.draft !== D || ctrl.signal.aborted;
  Object.assign(D, { phase: 'lesen', msg: '', info: '', weg: [], ctrl });
  renderNeu();
  let gefunden = 0, doppelt = 0, i = 0, leser = null;
  const leer = [], von = offen.length > 1 ? () => ` (${i} von ${offen.length})` : () => '';
  const melde = t => { const st = $('#lese-status'); if (st && !weg()) st.textContent = t + von(); };
  const heisst = f => f.url ? `Foto ${D.fotos.indexOf(f) + 1}` : `„${f.name}“`;
  try {
    const { oeffneLeser } = await import('./einlesen.js');
    leser = oeffneLeser({ sprache: D.sprache, melde });
    ctrl.signal.addEventListener('abort', () => leser.zu());
    for (const f of offen) {
      if (weg()) return;
      i++;
      const { rows, ignoriert } = await leser.lies(f.datei, f.name);
      if (weg()) return;
      D.weg.push(...ignoriert);
      if (!rows.length) { leer.push(heisst(f)); continue; }
      f.gelesen = true;
      const n = dazu(rows);
      gefunden += n; doppelt += rows.length - n;
    }
    if (leer.length) D.msg = `In ${leer.join(', ')} wurde keine Vokabelliste erkannt. Fotografier sie gerade von oben, hell und scharf.`;
  } catch (e) {
    if (weg()) return;
    console.error(e);
    D.msg = navigator.onLine === false ? 'Für die Texterkennung brauchst du beim ersten Mal Internet. Danach geht sie auch ohne.'
      : `${i ? heisst(offen[i - 1]) : 'Das'} konnte nicht gelesen werden. Versuch es nochmal oder nimm ein anderes Foto.`;
  } finally {
    leser?.zu();
    if (!weg()) {
      if (gefunden || doppelt) D.info = `${plural(gefunden, 'Vokabel', 'Vokabeln')} erkannt.${doppelt ? ` ${doppelt} doppelte weggelassen.` : ''} Vergleich sie kurz mit dem Original, dann speichern.`;
      D.phase = 'fotos'; D.ctrl = null;
      if (S.view === 'neu') { renderNeu(); if (D.rows.length && matchMedia('(max-width: 900px)').matches) $('#pruefen')?.scrollIntoView({ block: 'start' }); }
    }
  }
}
function saveDraft() {
  const D = draft();
  if (D.phase === 'lesen') return;
  let rows = D.rows.map(clean).filter(Boolean);
  if (!rows.length) { D.msg = 'Es gibt noch keine Vokabel zum Speichern.'; return renderNeu(); }
  let l = D.lid !== 'neu' ? S.lessons.get(D.lid) : null;
  const gesamt = rows.length, vorhanden = l ? cardsOf(l.id) : [];
  rows = ohneDoppelte(rows, vorhanden);
  if (!rows.length) { D.msg = 'Diese Vokabeln stehen alle schon in der Lektion.'; return renderNeu(); }
  if (!l) {
    const name = D.name.trim();
    if (!name) { D.msg = 'Gib der Lektion noch einen Namen, zum Beispiel „Lektion 12“.'; renderNeu(); $('#n-name')?.focus(); return; }
    l = { id: newId('l'), name, sprache: D.sprache, erstellt: Date.now() };
    put('lektionen', l);
    navigator.storage?.persist?.().catch(() => {}); // Browser bitten, die Karten nicht von selbst wegzuräumen
  }
  const start = Math.max(-1, ...vorhanden.map(c => c.pos ?? 0)) + 1;
  rows.forEach((r, i) => put('karten', newCard(l, r, start + i)));
  D.fotos.forEach(f => f.url && URL.revokeObjectURL(f.url));
  S.draft = null; S.filter = l.sprache; store.set('filter', l.sprache);
  toast(`${plural(rows.length, 'Karte', 'Karten')} in „${l.name}“ gespeichert${gesamt > rows.length ? `, ${gesamt - rows.length} doppelte weggelassen` : ''}`);
  go('kartei');
}

/* ---------- Ereignisse ---------- */
document.addEventListener('click', e => {
  const t = e.target;
  const f = t.closest('[data-filter]');
  if (f) { S.filter = f.dataset.filter; store.set('filter', S.filter); return renderKartei(); }
  const del = t.closest('[data-del]');
  if (del) {
    const inEd = !!del.closest('#editor'), ctx = inEd ? S.edit : S.draft;
    if (!ctx) return;
    const [r] = ctx.rows.splice(+del.dataset.del, 1);
    if (inEd) { if (r?.id) ctx.removed.push(r.id); $('#editor')?.remove(); renderKartei(); } else renderNeu();
    return;
  }
  const fw = t.closest('[data-foto-weg]');
  if (fw) { const D = draft(); const [x] = D.fotos.splice(+fw.dataset.fotoWeg, 1); if (x?.url) URL.revokeObjectURL(x.url); return renderNeu(); }
  const img = t.closest('.foto img');
  if (img) { img.parentElement.classList.toggle('foto-gross'); return; }
  if (t.closest('#karte')) return flip();
  const rf = t.closest('[data-ok]');
  if (rf) { const id = rf.closest('[data-id]').dataset.id, ok = rf.dataset.ok === '1'; if (S.talk.res[id] === ok) delete S.talk.res[id]; else S.talk.res[id] = ok; const y = scrollY; renderAbfrage(); return window.scrollTo(0, y); }
  const a = t.closest('[data-act]');
  if (!a) return;
  const lid = a.closest('[data-lid]')?.dataset.lid;
  const D = S.draft;
  switch (a.dataset.act) {
    case 'lerne-faellig': return startLearn(cardsSp(S.filter).filter(isDue), S.sel.dir);
    case 'abfrage-start': if (S.filter !== 'alle') { S.sel.sprache = S.filter; S.sel.lessons = []; } if (S.talk?.phase === 'fertig') S.talk = null; return go('abfrage');
    case 'beispiel': return loadBeispiel();
    case 'l-lernen': case 'l-abfrage': {
      const l = S.lessons.get(lid); if (!l) return;
      S.sel.sprache = l.sprache; S.sel.lessons = [lid];
      if (a.dataset.act === 'l-lernen') { S.learn = null; return go('lernen'); }
      S.talk = null; return go('abfrage');
    }
    case 'l-doppelt': if (armed(a)) entferneDoppelte(lid); return;
    case 'l-edit': if (S.edit?.lid === lid) return closeEdit(); return openEdit(lid);
    case 'e-zeile': S.edit.rows.push(emptyRow()); $('#editor')?.remove(); renderKartei(); return focusLast('#editor');
    case 'e-speichern': return saveEdit();
    case 'e-abbrechen': return closeEdit();
    case 'e-reset': if (armed(a)) resetLesson(S.edit.lid); return;
    case 'e-loeschen': if (armed(a)) deleteLesson(S.edit.lid); return;
    case 'flip': return flip();
    case 'gewusst': return rate(true);
    case 'nicht': return rate(false);
    case 'undo': return undo();
    case 'lern-ende': { const L = S.learn; if (!L) return; if (L.gewusst.length || Object.keys(L.verpasst).length) L.ende = true; else S.learn = null; return renderLernen(); }
    case 'lern-nochmal': { const L = S.learn, wrong = Object.keys(L.verpasst).filter(id => S.cards.has(id)); S.learn = neueRunde(shuffle(wrong), L.dirs, true); return renderLernen(); }
    case 'lern-neu': S.learn = null; return renderLernen();
    case 'zur-kartei': S.learn = null; if (S.talk?.phase === 'fertig') S.talk = null; return go('kartei');
    case 'g-kopieren': kopiere(S.talk.text); return toast('Anweisung kopiert. Füg sie in ChatGPT ein.'); // der Link öffnet ChatGPT
    case 'g-ergebnis': return oeffneEinfuegen('ergebnis');
    case 'g-selbst': S.talk.phase = 'pruefen'; return renderAbfrage();
    case 'g-zurueck': S.talk.phase = 'los'; return renderAbfrage();
    case 'g-uebernehmen': return talkUebernehmen();
    case 'g-ende': if (S.talk?.phase === 'fertig' || armed(a)) { S.talk = null; renderAbfrage(); } return;
    case 'g-lernen': { const wrong = talkKarten().filter(c => S.talk.res[c.id] === false); S.talk = null; return startLearn(wrong, S.sel.dir); }
    case 'l-teilen': return teileLektion(lid);
    case 's-speichern': herunterladen(`vokabelkartei-${today()}.json`, sicherung([...S.lessons.values()], [...S.cards.values()])); return toast('Sicherung gespeichert');
    case 's-laden': return $('#s-datei').click();
    case 'einfuegen': return oeffneEinfuegen('lektion');
    case 'liste-einfuegen': return oeffneEinfuegen('liste');
    case 'ki-kopieren': { D.rows = D.rows.filter(clean); D.rows.forEach((r, i) => { r.nr = i + 1; }); kopiere(ergaenzenPrompt(D.rows, D.sprache)); toast('Kopiert. Füg es in ChatGPT ein.'); return; }
    case 'ki-antwort': return oeffneEinfuegen('ki');
    case 'ki-foto': kopiere(fotoPrompt(draft().sprache)); return toast('Kopiert. Füg es in ChatGPT ein und häng deine Fotos an.');
    case 'einf-zu': return $('#einfuegen').close();
    case 'einf-lesen': navigator.clipboard.readText().then(t => { $('#einf-text').value = t; return einfuegen(); }).catch(() => toast('Füg den Text von Hand ein: lange ins Feld tippen.')); return;
    case 'installieren': S.install?.prompt(); S.install = null; return renderKartei();
    case 'install-weg': store.set('install-weg', '1'); return renderKartei();
    case 'foto-waehlen': return $('#n-datei')?.click();
    case 'erkennen': return erkennen();
    case 'lesen-stop': if (D) { D.ctrl?.abort(); D.phase = 'fotos'; D.ctrl = null; renderNeu(); } return;
    case 'n-zeile': draft().rows.push(emptyRow()); renderNeu(); return focusLast('#neu');
    case 'n-speichern': return saveDraft();
    case 'n-verwerfen': if (armed(a) && D) { D.ctrl?.abort(); D.fotos.forEach(x => x.url && URL.revokeObjectURL(x.url)); S.draft = null; renderNeu(); } return;
  }
});

document.addEventListener('input', e => {
  const t = e.target;
  if (t.matches('[data-tabelle] input')) {
    const rows = t.closest('#editor') ? S.edit?.rows : S.draft?.rows;
    const i = +t.closest('.t-zeile').dataset.i;
    if (rows && rows[i]) rows[i][t.dataset.f] = t.value;
    if (!t.closest('#editor')) { const b = $('[data-act="n-speichern"]'); if (b) { const n = S.draft.rows.map(clean).filter(Boolean).length; b.textContent = `${plural(n, 'Karte', 'Karten')} speichern`; b.disabled = !n || S.draft.phase === 'lesen'; } }
  } else if (t.id === 'e-name' && S.edit) S.edit.name = t.value;
  else if (t.id === 'n-name' && S.draft) S.draft.name = t.value;
});

document.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'n-datei') { addDateien([...t.files]); t.value = ''; return; }
  if (t.id === 's-datei') { const x = t.files[0]; t.value = ''; x?.text().then(txt => { const d = sicherungLesen(txt); if (d) ladeSicherung(d); else toast('Das ist keine Sicherung der Vokabelkartei.'); }); return; }
  if (t.name === 'n-sprache') { const D = draft(); D.sprache = t.value; D.lid = 'neu'; return renderNeu(); }
  if (t.id === 'n-lek') { const D = draft(); D.lid = t.value; const l = S.lessons.get(t.value); if (l) D.sprache = l.sprache; return renderNeu(); }
  const form = t.closest('#lern-form, #abfrage-form');
  if (!form) return;
  const kind = form.id === 'lern-form' ? 'lernen' : 'abfrage';
  if (t.name === 'sprache') { S.sel.sprache = t.value; S.sel.lessons = []; store.set('sprache', t.value); return kind === 'lernen' ? renderLernen() : renderAbfrage(); }
  if (t.name === 'lek') S.sel.lessons = [...form.querySelectorAll('input[name=lek]:checked')].map(x => x.value);
  if (t.name === 'dir') S.sel.dir = t.value;
  if (t.name === 'nur') S.sel.nur = t.value;
  if (t.name === 'anzahl') S.sel.anzahl = +t.value;
  updateStart(kind);
});

document.addEventListener('submit', e => {
  e.preventDefault();
  const id = e.target.id;
  if (id === 'lern-form') startLearn(pool('lernen'), S.sel.dir);
  else if (id === 'abfrage-form') startTalk(pool('abfrage'));
  else if (id === 'einf-form') einfuegen();
});

document.addEventListener('keydown', e => {
  if (S.view !== 'lernen' || !lernKarte()) return;
  if (e.target.closest?.('input, textarea, select')) return;
  if (e.repeat && (e.key === ' ' || e.key === 'Enter')) return e.preventDefault(); // gedrückt gehaltene Taste
  if ((e.key === ' ' || e.key === 'Enter') && e.target.closest?.('button')) return; // Knopf macht das selbst
  if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); flip(); }
  else if (e.key === 'ArrowRight' && S.learn.flip) { e.preventDefault(); rate(true); }
  else if (e.key === 'ArrowLeft' && S.learn.flip) { e.preventDefault(); rate(false); }
  else if (e.key === 'Backspace' && S.learn.hist.length) { e.preventDefault(); undo(); }
});

const mitDatei = e => [...(e.dataTransfer?.types || [])].includes('Files');
document.addEventListener('dragover', e => {
  if (mitDatei(e) || !e.target.closest?.('input, textarea')) e.preventDefault(); // sonst öffnet der Browser das Foto statt der App
  e.target.closest?.('#ablage')?.classList.add('drueber');
});
document.addEventListener('dragleave', e => { e.target.closest?.('#ablage')?.classList.remove('drueber'); });
document.addEventListener('drop', e => {
  if (!mitDatei(e) && e.target.closest?.('input, textarea')) return;
  e.preventDefault();
  $('#ablage')?.classList.remove('drueber');
  if (S.view === 'neu' && e.dataTransfer?.files.length) addDateien([...e.dataTransfer.files]);
});
document.addEventListener('paste', e => {
  if (S.view !== 'neu' || e.target.closest?.('input, textarea')) return;
  const files = [...(e.clipboardData?.files || [])];
  if (files.length) { e.preventDefault(); addDateien(files); }
});
window.addEventListener('hashchange', () => { if (!pruefeLink()) show(fromHash()); });
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); S.install = e; if (S.view === 'kartei') renderKartei(true); });

/* ---------- Start ---------- */
/* Was gerade läuft, wird festgehalten: Beim Wechsel zu ChatGPT wirft das Handy die App manchmal aus dem Speicher. */
function merken() {
  const D = S.draft;
  store.set('stand', JSON.stringify({
    sel: S.sel, learn: S.learn, edit: S.edit, talk: S.talk,
    draft: D && { ...neuerEntwurf(D.sprache), lid: D.lid, name: D.name, rows: D.rows, info: D.info }
  }));
}
function erinnern() {
  let d = {};
  try { d = JSON.parse(store.get('stand') || '{}') || {}; } catch { /* egal */ }
  if (d.sel) Object.assign(S.sel, d.sel);
  if (d.learn?.v === 2) S.learn = d.learn;
  if (d.talk?.v === 1) S.talk = d.talk;
  if (d.edit) S.edit = d.edit;
  if (d.draft) S.draft = d.draft;
}
let merkT;
for (const ev of ['click', 'input', 'change', 'submit']) document.addEventListener(ev, () => { clearTimeout(merkT); merkT = setTimeout(merken, 300); });
window.addEventListener('pagehide', merken);
document.addEventListener('visibilitychange', () => { if (document.hidden) merken(); });

status();
await initDb(); // erst die Karten, dann der gemerkte Stand: sonst gelten alle Karten der Lernrunde als gelöscht
erinnern();
if (!pruefeLink()) show(fromHash());
if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});
