{
'use strict';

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
const use = name => {
  const c = window.claude;
  if (!c || typeof c.use !== 'function') return Promise.resolve(null);
  return Promise.resolve().then(() => c.use(name)).catch(() => null);
};

const SPRACHEN = { la: 'Latein', en: 'Englisch' };
const ADJ = { la: 'lateinische', en: 'englische' };
const FELDER = ['wort', 'formen', 'bedeutung', 'notiz'];
const PH = {
  la: { wort: 'Wort, z. B. amicus', formen: 'Formen, z. B. -i m.', bedeutung: 'Bedeutung, z. B. der Freund', notiz: 'Notiz (freiwillig)' },
  en: { wort: 'Wort, z. B. to go', formen: 'Formen, z. B. went, gone', bedeutung: 'Bedeutung, z. B. gehen', notiz: 'Notiz (freiwillig)' }
};
const FLABEL = { wort: 'Wort', formen: 'Formen', bedeutung: 'Bedeutung', notiz: 'Notiz' };
const MIC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>';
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
  edit: null, draft: null, learn: null, chat: null,
  pending: 0, capsReady: false, sample: null, imgOk: undefined, imgMax: 0, dict: null, tts: null, listening: false,
  vorlesen: store.get('vorlesen') === '1'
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
    toast('Speichern hat nicht geklappt. Prüf deine Verbindung und versuch es nochmal.');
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

async function initDb() {
  const db = await use('db');
  if (!db) { S.mode = 'lokal'; refresh(); return; }
  S.db = db;
  const got = {};
  const timer = setTimeout(() => { if (!got.lektionen || !got.karten) { S.mode = 'fehler'; refresh(); } }, 10000);
  for (const n of ['lektionen', 'karten']) {
    db.collection(n).onSnapshot(snap => {
      got[n] = true;
      const docs = snap.docs.map(d => ({ ...d.data(), id: d.id ?? d.data().id }));
      if (got.lektionen && got.karten) { clearTimeout(timer); S.mode = 'db'; }
      server[n] = docs;
      if (S.pending) waiting[n] = docs; else { delete waiting[n]; setMap(n, docs); }
      if (got.lektionen && got.karten) refresh();
    }, err => {
      console.error(err); clearTimeout(timer); S.mode = 'fehler'; refresh();
    });
  }
}

/* ---------- Daten abfragen ---------- */
const lessonsOf = sp => [...S.lessons.values()].filter(l => sp === 'alle' || l.sprache === sp).sort((a, b) => natural(a.name || '', b.name || ''));
const cardsOf = lid => [...S.cards.values()].filter(c => c.lektion === lid).sort((a, b) => (a.pos ?? 0) - (b.pos ?? 0));
const cardsSp = sp => [...S.cards.values()].filter(c => (sp === 'alle' || c.sprache === sp) && S.lessons.has(c.lektion));
const clean = r => { const o = {}; for (const k of FELDER) o[k] = String(r?.[k] ?? '').trim(); return (o.wort || o.bedeutung) ? o : null; };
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
  const t = S.mode === 'lokal' ? 'Speichern ist hier nicht verfügbar. Öffne die Kartei in Claude und melde dich an, sonst gehen Änderungen beim Schließen verloren.'
    : S.mode === 'fehler' ? 'Die Kartei konnte nicht geladen werden. Prüf deine Verbindung und lade die Seite neu.' : '';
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
  else if (S.view === 'abfrage' && !S.chat) renderAbfrage();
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
    : `<p>Der Kasten ist noch leer. Fotografier deine Vokabelliste, dann füllt er sich.</p><div class="knopfreihe"><a class="btn hell" href="#neu">Foto hinzufügen</a></div>`;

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
      <p>Fotografier eine Vokabelliste aus deinem Buch oder Heft. Claude liest die Wörter mit allen Formen ab, du prüfst sie und speicherst.</p>
      <div class="knopfreihe"><a class="btn" href="#neu">Foto hinzufügen</a>${S.lessons.size || !['db', 'lokal'].includes(S.mode) ? '' : '<button class="btn leer" data-act="beispiel">Beispiel-Lektionen laden</button>'}</div></div>`;
  } else {
    for (const sp of ['la', 'en']) {
      const g = ls.filter(l => l.sprache === sp);
      if (!g.length) continue;
      h += `<div class="gruppe"><h2><i style="background:var(--${sp})"></i>${SPRACHEN[sp]}</h2>${g.map(lessonRow).join('')}</div>`;
    }
  }
  el.innerHTML = h;
}

function lessonRow(l) {
  const cs = cardsOf(l.id), n = cs.length, due = einmalig(cs.filter(isDue)).length, dop = n - einmalig(cs).length;
  const seg = [1, 2, 3, 4, 5].map(k => { const m = cs.filter(c => (c.fach || 1) === k).length; return m ? `<span class="f${k}" style="width:${(100 * m / n).toFixed(2)}%" title="Fach ${k}: ${m}"></span>` : ''; }).join('');
  const open = S.edit?.lid === l.id;
  return `<div class="lektion" data-lid="${esc(l.id)}">
    <div class="l-zeile">
      <div><div class="l-name">${esc(l.name || 'Ohne Namen')}</div><div class="l-info">${plural(n, 'Karte', 'Karten')}, ${due} heute fällig</div></div>
      <div class="leiste" role="img" aria-label="Verteilung auf die Fächer 1 bis 5">${seg}</div>
      <div class="knopfreihe"><button class="btn klein" data-act="l-lernen" ${n ? '' : 'disabled'}>Lernen</button><button class="btn klein leer" data-act="l-abfrage" ${n ? '' : 'disabled'}>Abfragen</button><button class="btn klein leer" data-act="l-edit" aria-expanded="${open}">Bearbeiten</button></div>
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
    b.textContent = m ? `Abfrage mit ${plural(m, 'Wort', 'Wörtern')} starten` : 'Keine Karten ausgewählt';
    b.disabled = !m || !S.sample;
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

/* ---------- Live-Abfrage mit Claude ---------- */
function renderAbfrage() {
  const el = $('#abfrage');
  if (S.chat) return renderChat(el);
  el.innerHTML = `<h1>Live-Abfrage</h1>
    <p class="leise" style="margin:8px 0 22px">Claude fragt dich ab wie im Unterricht: eine Frage nach der anderen, mit Erklärung bei Fehlern. Du kannst tippen oder sprechen und zwischendurch selbst etwas fragen.</p>
    ${S.sample ? '' : `<p class="meldung" style="margin-bottom:16px">${S.capsReady ? 'Die Live-Abfrage braucht Claude. Öffne die Kartei in Claude, dann ist sie verfügbar.' : 'Claude wird verbunden …'}</p>`}
    <form class="panel stapel-form" id="abfrage-form">${setupHTML('abfrage')}
      ${S.tts ? `<label class="schalter"><input type="checkbox" id="vorlesen" ${S.vorlesen ? 'checked' : ''}>Claudes Antworten vorlesen</label>` : ''}
      <div class="knopfreihe"><button class="btn" type="submit" id="abfrage-start"></button></div>
    </form>`;
  updateStart('abfrage');
}
function pickCards(cards, n) {
  const scored = cards.map(c => ({ c, s: (isDue(c) ? 0 : 6) + (c.fach || 1) * 2 - Math.min(c.falsch || 0, 4) + Math.random() * 4 }));
  return shuffle(scored.sort((a, b) => a.s - b.s).slice(0, n).map(x => x.c));
}
function quizPrompt(cards, dirs) {
  const code = cards[0].sprache, sp = SPRACHEN[code];
  const zeilen = cards.map((c, i) => `${i + 1}. id=${c.id}; Richtung: ${dirs[c.id] === 'df' ? 'Deutsch → ' + sp : sp + ' → Deutsch'}; Wort: ${c.wort}; Formen: ${c.formen || '(keine)'}; Bedeutung: ${c.bedeutung}${c.notiz ? '; Notiz: ' + c.notiz : ''}; Fach ${c.fach || 1} im Karteikasten, bisher ${c.falsch || 0}× falsch`).join('\n');
  return `Du bist ein freundlicher, genauer Vokabeltrainer und fragst eine Schülerin oder einen Schüler ${sp}-Vokabeln ab. Du sprichst Deutsch und duzt.

So läuft die Abfrage:
- Stell immer genau eine Frage pro Nachricht. Frag die Vokabeln unten in dieser Reihenfolge ab, jede genau einmal.
- Richtung „${sp} → Deutsch“: Nenne nur das Wort, ohne seine Formen. ${code === 'la' ? 'Gefragt sind die deutsche Bedeutung und, falls die Vokabel Formen hat, auch die Lernformen: bei Nomen Genitiv und Geschlecht, bei Verben die Stammformen, bei Adjektiven die Endungen.' : 'Gefragt ist die deutsche Bedeutung, und falls die Vokabel Formen hat (z. B. unregelmäßige Verben), auch diese.'}
- Richtung „Deutsch → ${sp}“: Nenne die deutsche Bedeutung. Gefragt ist das ${ADJ[code]} Wort, und falls die Vokabel Formen hat, alle Formen.
- Bewerte fair: Fehlender Artikel, Groß- und Kleinschreibung${code === 'la' ? ', Längenzeichen (ā, ē …)' : ''} und eine von mehreren Bedeutungen oder ein passendes Synonym zählen als richtig. Ein kleiner Tippfehler im Deutschen ist ok. Im ${ADJ[code].replace(/e$/, 'en')} Wort und in den Formen muss alles stimmen.
- Fehlt nur ein Teil (z. B. Bedeutung richtig, aber Genitiv falsch), ist die Antwort falsch. Sag dann genau, was schon gestimmt hat.
- Sagt die Person „weiß nicht“ oder Ähnliches, ist das falsch.
- Nach der ersten Antwort zu einer Vokabel rufst du sofort das Werkzeug „ergebnis“ mit id und richtig auf. Erst danach schreibst du deine Rückmeldung.
- Rückmeldung kurz halten. Richtig: kurzes Lob und die vollständige Lösung. Falsch: die vollständige Lösung, eine kurze Erklärung und, wenn es passt, eine Eselsbrücke, zum Beispiel ein verwandtes deutsches, englisches oder französisches Wort. Dann gleich die nächste Frage.
- Stellt die Person selbst eine Frage, etwa zur Grammatik, beantworte sie kurz und wiederhole dann deine offene Frage. Das zählt nicht als Antwort.
- Etwa bei jeder vierten Vokabel darfst du die Frage abwandeln, solange es um dasselbe Wort geht: eine Form bilden lassen, einen kurzen Satz übersetzen lassen oder einen Lückensatz. Bewertet wird trotzdem, ob das Wort gekonnt wurde.
- Wenn alle Vokabeln dran waren: Frag die falsch beantworteten noch einmal kurz ab (ohne Werkzeug, das zählt nicht mehr). Gib danach eine kurze Zusammenfassung: was gut saß, was noch geübt werden sollte, und ein oder zwei konkrete Tipps. Schreib ganz am Ende in eine eigene Zeile: [ENDE]
- Will die Person aufhören, gib sofort die kurze Zusammenfassung und dann [ENDE].
- Schreib schlicht: keine Überschriften, keine Tabellen, keine Emojis. Fremdwörter und Lösungen darfst du **fett** schreiben.

Vokabeln:
${zeilen}

Beginne jetzt mit einem kurzen Satz zur Begrüßung und der ersten Frage.`;
}
function startChat(cards) {
  if (!cards.length || !S.sample) return;
  const s = S.sel, picked = pickCards(cards, s.anzahl), dirs = {};
  picked.forEach(c => { dirs[c.id] = s.dir === 'mix' ? (Math.random() < 0.5 ? 'fd' : 'df') : s.dir; });
  S.chat = { ids: picked.map(c => c.id), dirs, res: {}, msgs: [{ role: 'user', content: quizPrompt(picked, dirs) }], done: false, busy: false, err: '', live: '', input: '' };
  ask();
  if (S.view !== 'abfrage') go('abfrage');
}
const md = t => esc(String(t).replace(/\[ENDE\]/g, '').trim()).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\*([^*\n]+)\*/g, '<i>$1</i>').replace(/\n/g, '<br>');
const thinking = t => !t || /^Thinking(\.\.\.|…)?$/.test(String(t).trim());
function pushUser(t) { const C = S.chat, last = C.msgs[C.msgs.length - 1]; if (last.role === 'user') last.content += '\n\n' + t; else C.msgs.push({ role: 'user', content: t }); }
function ergebnisTool(C) {
  return {
    name: 'ergebnis',
    description: 'Speichert, ob die erste Antwort auf eine Vokabel richtig war. Genau einmal pro Vokabel aufrufen, direkt nach der Bewertung und vor der Rückmeldung.',
    inputSchema: { type: 'object', properties: { id: { type: 'string', description: 'die id der Vokabel aus der Liste' }, richtig: { type: 'boolean' } }, required: ['id', 'richtig'] },
    execute: ({ id, richtig } = {}) => {
      if (S.chat !== C) return { gespeichert: false };
      if (!C.ids.includes(id)) throw new Error('Unbekannte id: ' + id);
      if (!(id in C.res)) {
        C.res[id] = !!richtig;
        const c = S.cards.get(id);
        if (c) { const f = nextState(c, !!richtig); zwillinge(c).forEach(z => patch('karten', z.id, f)); }
        chatHead();
      }
      return { gespeichert: true, nochOffen: C.ids.filter(x => !(x in C.res)).length };
    }
  };
}
function ask() {
  const C = S.chat, s = S.sample;
  if (!C || C.busy) return;
  if (!s) { C.err = 'Claude ist hier nicht verfügbar.'; return renderChatIfShown(); }
  C.busy = true; C.err = ''; C.live = '';
  const ctrl = new AbortController(); C.ctrl = ctrl;
  let p;
  try {
    p = Promise.resolve(s(C.msgs.map(m => ({ role: m.role, content: m.content })), {
      cache: false, modelTier: 'default', signal: ctrl.signal, tools: [ergebnisTool(C)],
      onText: ({ text }) => { if (S.chat !== C) return; C.live = text || ''; updateLive(); }
    }));
  } catch (e) { p = Promise.reject(e); }
  renderChatIfShown();
  p.then(res => {
    if (S.chat !== C) return;
    const text = String(res?.text || '').trim();
    C.msgs.push({ role: 'assistant', content: text || '…' });
    if (/\[ENDE\]/.test(text)) C.done = true;
    speak(text);
  }).catch(e => {
    if (S.chat !== C) return;
    if (ctrl.signal.aborted) {
      const part = String(e?.text || (thinking(C.live) ? '' : C.live)).trim();
      if (part) C.msgs.push({ role: 'assistant', content: part });
      return;
    }
    if (e?.code === 'not_granted') { S.sample = null; C.err = 'Claude ist für diese Seite nicht freigegeben. Erlaube Claude in den Einstellungen der Seite und starte die Abfrage neu.'; }
    else if (e?.code === 'rate_limited') C.err = 'Claude braucht eine kurze Pause. Warte einen Moment und tipp dann auf „Nochmal senden“.';
    else C.err = 'Claude hat gerade nicht geantwortet. Tipp auf „Nochmal senden“.';
  }).finally(() => {
    if (S.chat !== C) return;
    C.busy = false; C.live = ''; C.ctrl = null;
    if (C.stopAfter) { C.stopAfter = false; pushUser('Ich möchte jetzt aufhören. Gib mir bitte die Zusammenfassung.'); return ask(); }
    renderChatIfShown();
  });
}
function renderChatIfShown() { if (S.view === 'abfrage' && S.chat) renderChat($('#abfrage')); }
function chatStand(C) {
  const n = C.ids.length, done = Object.keys(C.res).length, ok = Object.values(C.res).filter(Boolean).length;
  return `${done} von ${plural(n, 'Wort', 'Wörtern')} abgefragt, ${ok} richtig`;
}
const dots = C => C.ids.map(id => `<i class="${id in C.res ? (C.res[id] ? 'r' : 'f') : ''}"></i>`).join('');
function chatHead() {
  const C = S.chat; if (!C) return;
  const a = $('#chat-stand'); if (a) a.textContent = chatStand(C);
  const b = $('#punkte'); if (b) b.innerHTML = dots(C);
}
function updateLive() {
  const C = S.chat, el = $('#live'); if (!el || !C) return;
  el.classList.toggle('warte', thinking(C.live));
  el.innerHTML = thinking(C.live) ? 'Claude denkt nach …' : md(C.live);
  const v = $('#verlauf'); if (v) v.scrollTop = v.scrollHeight;
}
function renderChat(el) {
  const C = S.chat, last = C.msgs[C.msgs.length - 1];
  const canRetry = !C.busy && last.role === 'user' && !!S.sample;
  const wrong = C.ids.filter(id => C.res[id] === false).map(id => S.cards.get(id)).filter(Boolean);
  const okN = Object.values(C.res).filter(Boolean).length, doneN = Object.keys(C.res).length;
  el.innerHTML = `
    <div class="chat-kopf">
      <div><h1>Live-Abfrage</h1><p class="leise" id="chat-stand">${chatStand(C)}</p></div>
      <div class="knopfreihe">${S.tts ? `<label class="schalter"><input type="checkbox" id="vorlesen" ${S.vorlesen ? 'checked' : ''}>Vorlesen</label>` : ''}${C.done ? '<button class="btn leer klein" data-act="chat-neu">Neue Abfrage</button>' : '<button class="btn leer klein" data-act="aufhoeren">Aufhören</button>'}</div>
    </div>
    <div class="punkte" id="punkte" aria-hidden="true" style="margin-bottom:12px">${dots(C)}</div>
    <div class="verlauf" id="verlauf" aria-live="polite">
      ${C.msgs.slice(1).map(m => `<div class="msg ${m.role === 'user' ? 'ich' : 'claude'}">${m.role === 'user' ? esc(m.content).replace(/\n/g, '<br>') : md(m.content)}</div>`).join('')}
      ${C.busy ? `<div class="msg claude warte" id="live">Claude denkt nach …</div>` : ''}
      ${C.err || canRetry ? `<div class="msg fehler"><p>${esc(C.err || 'Die Antwort von Claude fehlt noch.')}</p>${canRetry ? '<p style="margin-top:8px"><button class="btn klein" data-act="retry">Nochmal senden</button></p>' : ''}</div>` : ''}
    </div>
    <form class="eingabe" id="chat-form" autocomplete="off">
      ${S.dict ? `<button type="button" class="mic" id="mic" data-act="mic" aria-pressed="${S.listening}" aria-label="Antwort sprechen">${MIC}</button>` : '<span></span>'}
      <input type="text" id="chat-in" value="${esc(C.input)}" placeholder="${S.dict ? 'Antwort tippen oder sprechen' : 'Antwort tippen'}" aria-label="Deine Antwort" enterkeyhint="send" autocapitalize="off" spellcheck="false">
      <button class="btn" type="submit" ${C.busy || !S.sample ? 'disabled' : ''}>Senden</button>
    </form>
    ${C.done ? `<div class="panel ergebnis" style="margin-top:18px">
      <h2>${okN} von ${doneN || C.ids.length} richtig</h2>
      ${wrong.length ? `<ul class="wortliste">${wrong.map(c => `<li><b>${esc(c.wort)}${c.formen ? ', ' + esc(c.formen) : ''}</b><span>${esc(c.bedeutung)}</span></li>`).join('')}</ul>` : '<p>Alles gewusst. Stark!</p>'}
      <div class="knopfreihe">${wrong.length ? '<button class="btn" data-act="chat-lernen">Falsche Wörter lernen</button>' : ''}<button class="btn leer" data-act="chat-neu">Neue Abfrage</button><button class="btn leer" data-act="zur-kartei">Zur Kartei</button></div>
    </div>` : ''}`;
  if (C.busy) updateLive();
  const v = $('#verlauf'); v.scrollTop = v.scrollHeight;
  if (!C.busy && matchMedia('(pointer: fine)').matches) $('#chat-in')?.focus({ preventScroll: true });
}
async function sendClick() {
  const C = S.chat; if (!C || C.busy) return;
  if (S.listening && S.dict) { try { await S.dict.stop(); } catch { /* egal */ } }
  const inp = $('#chat-in'), text = (inp ? inp.value : C.input || '').trim();
  if (!text || C !== S.chat) return;
  dictAn = false;
  if (C.msgs.length === 1) { C.input = text; return ask(); } // Claude hat noch nichts gefragt: Text behalten, neu versuchen
  try { S.tts?.stop(); } catch { /* egal */ }
  pushUser(text); C.input = ''; dictBase = '';
  ask();
}
function stopChat() {
  const C = S.chat; if (!C) return;
  if (C.msgs.length === 1) { C.ctrl?.abort(); S.chat = null; return renderAbfrage(); }
  if (C.busy) { C.stopAfter = true; C.ctrl?.abort(); }
  else { pushUser('Ich möchte jetzt aufhören. Gib mir bitte die Zusammenfassung.'); ask(); }
}
function speak(t) {
  if (!S.vorlesen || !S.tts) return;
  const plain = String(t).replace(/\[ENDE\]/g, '').replace(/\*\*/g, '').trim().slice(0, 2000);
  if (!plain) return;
  S.tts.speak(plain).catch(e => { if (e?.code === 'not_granted') { S.tts = null; S.vorlesen = false; renderChatIfShown(); } });
}
let dictBase = '', dictAn = false;
function micClick() {
  const d = S.dict; if (!d) return;
  if (S.listening) { d.stop().catch(() => {}); return; }
  const inp = $('#chat-in');
  dictBase = inp && inp.value.trim() ? inp.value.replace(/\s*$/, ' ') : '';
  try { S.tts?.stop(); } catch { /* egal */ }
  dictAn = true;
  d.start().catch(e => {
    if (e?.code === 'not_granted') { S.dict = null; renderChatIfShown(); toast('Das Mikrofon ist aus. Du kannst weiter tippen.'); }
  });
}
function setDictation(d) {
  const fill = v => { if (!dictAn) return; const inp = $('#chat-in'); if (inp) inp.value = v; if (S.chat) S.chat.input = v; };
  d.onPartial(({ text }) => fill(dictBase + (text || '')));
  d.onFinal(({ text }) => { if (text) dictBase += text.trim() + ' '; fill(dictBase); });
  d.onState(({ state }) => { S.listening = state === 'listening'; $('#mic')?.setAttribute('aria-pressed', S.listening); });
}

/* ---------- Hinzufügen per Foto ---------- */
function draft() {
  return S.draft || (S.draft = { sprache: S.filter !== 'alle' ? S.filter : S.sel.sprache, lid: 'neu', name: '', rows: [], phase: 'fotos', fotos: [], msg: '', info: '' });
}
function renderNeu() {
  const D = draft(), el = $('#neu'), ls = lessonsOf(D.sprache), reading = D.phase === 'lesen';
  if (D.lid !== 'neu' && !S.lessons.has(D.lid)) D.lid = 'neu';
  const okRows = D.rows.map(clean).filter(Boolean).length;
  const offen = D.fotos.filter(f => !f.gelesen).length;
  el.innerHTML = `
    <h1>Vokabeln hinzufügen</h1>
    <p class="leise" style="margin:8px 0 24px">Fotografier die Vokabelliste möglichst gerade, hell und scharf. Claude liest die Wörter mit allen Formen ab, du prüfst sie und speicherst.</p>
    <div class="neu-raster">
      <div class="stapel-form">
        <fieldset ${reading ? 'disabled' : ''}><legend class="legende">Sprache</legend><div class="wahl">${Object.entries(SPRACHEN).map(([k, t]) => `<label><input type="radio" name="n-sprache" value="${k}" ${k === D.sprache ? 'checked' : ''}>${t}</label>`).join('')}</div></fieldset>
        <label class="feld"><span>Lektion</span><select id="n-lek" ${reading ? 'disabled' : ''}><option value="neu">Neue Lektion anlegen</option>${ls.map(l => `<option value="${esc(l.id)}" ${D.lid === l.id ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}</select></label>
        ${D.lid === 'neu' ? `<label class="feld"><span>Name der neuen Lektion</span><input type="text" id="n-name" value="${esc(D.name)}" placeholder="${D.sprache === 'la' ? 'z. B. Lektion 12' : 'z. B. Unit 3'}"></label>` : ''}
        <button type="button" class="ablage" id="ablage" data-act="foto-waehlen">${KAMERA}<span><b>Foto aufnehmen oder auswählen</b><br><span class="leise">Mehrere Fotos gehen auch, zum Beispiel eine Doppelseite. Hierher ziehen oder einfügen klappt auch.</span></span></button>
        <input type="file" id="n-datei" accept="image/*" multiple hidden>
        ${D.fotos.length ? `<div class="fotos">${D.fotos.map((f, i) => `<div class="foto"><img src="${f.url}" alt="Foto ${i + 1}, antippen zum Vergrößern">${f.gelesen ? '<span class="gelesen">gelesen</span>' : ''}<button type="button" ${reading ? 'disabled' : ''} data-foto-weg="${i}" aria-label="Foto ${i + 1} entfernen">×</button></div>`).join('')}</div>` : ''}
        <div class="knopfreihe"><button class="btn" data-act="erkennen" ${offen && S.sample && !reading ? '' : 'disabled'}>${offen && offen < D.fotos.length ? `${plural(offen, 'neues Foto', 'neue Fotos')} erkennen` : 'Vokabeln erkennen'}</button><button class="btn leer" data-act="n-zeile">Ohne Foto eintippen</button></div>
        ${S.capsReady && !S.sample ? '<p class="leise">Die Foto-Erkennung braucht Claude. Hier kannst du die Vokabeln nur eintippen.</p>' : ''}
      </div>
      <div class="stapel-form">
        ${reading ? '<div class="lesen"><span class="spinner"></span><span id="lese-status">Claude liest das Foto …</span><button class="btn klein leer" data-act="lesen-stop" style="margin-left:auto">Abbrechen</button></div>' : ''}
        ${D.msg ? `<p class="meldung">${esc(D.msg)}</p>` : ''}
        ${D.rows.length ? `
          <div class="lektionen-kopf" id="pruefen"><h2>${plural(D.rows.length, 'Vokabel', 'Vokabeln')} prüfen</h2><span class="leise">Korrigier, was falsch erkannt wurde.</span></div>
          ${D.info ? `<p class="meldung gut">${esc(D.info)}</p>` : ''}
          ${tableHTML(D.rows, D.sprache)}
          <div class="knopfreihe"><button class="btn leer klein" data-act="n-zeile">Zeile hinzufügen</button></div>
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
    return await new Promise(r => cv.toBlob(b => r(b), 'image/jpeg', 0.88));
  } catch {
    return /^image\/(jpeg|png|webp|gif)$/.test(file.type) ? file : null;
  }
}
async function addFotos(files) {
  const D = draft();
  const list = [...(files || [])].filter(f => f.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|heic|heif)$/i.test(f.name || ''));
  if (!list.length) return;
  let bad = 0;
  for (const f of list) {
    const blob = await shrink(f);
    if (S.draft !== D) return;
    if (blob) D.fotos.push({ blob, url: URL.createObjectURL(blob) }); else bad++;
  }
  D.msg = bad ? 'Ein Foto konnte nicht geöffnet werden. iPhone-Fotos im HEIC-Format gehen hier nicht: Stell in den Kamera-Einstellungen „Maximale Kompatibilität“ ein oder schick einen Screenshot vom Foto.' : '';
  if (S.view === 'neu') renderNeu();
}
function extractPrompt(sp) {
  const la = sp === 'la';
  return `Auf den Fotos ist eine ${la ? 'lateinische' : 'englische'} Vokabelliste aus einem Schulbuch oder Heft, mit deutschen Bedeutungen.
Lies ALLE Vokabeln ab, in der Reihenfolge der Liste, bei mehreren Fotos nacheinander.

Antworte nur mit JSON: einem Array von Objekten mit den Schlüsseln "wort", "formen", "bedeutung" und "notiz". Kein Text davor oder danach, keine Code-Blöcke.

- "wort": ${la ? 'die erste Form, so wie sie in der Liste steht (z. B. "amicus", "laudare", "magnus").' : 'das englische Wort oder der Ausdruck (z. B. "to go", "to be afraid of").'}
- "formen": ${la ? 'alle Lernformen ohne das erste Wort: bei Nomen Genitiv und Geschlecht (z. B. "-i m." oder "amici m."), bei Verben die Stammformen (z. B. "laudo, laudavi, laudatum"), bei Adjektiven die Endungen (z. B. "-a, -um"). Stehen sie in der Liste, übernimm sie genau so. Fehlen sie bei einem Verb, Nomen oder Adjektiv ganz oder teilweise, ergänze sie aus deinem Wissen. Leerer Text nur bei Wörtern ohne Lernformen (z. B. "et", "in", "non").' : 'unregelmäßige Formen (z. B. "went, gone" oder Plural "children"). Fehlen sie bei einem unregelmäßigen Verb oder Nomen, ergänze sie. Lautschrift weglassen. Leerer Text bei regelmäßigen Wörtern.'}
- "bedeutung": die deutsche Bedeutung oder die Bedeutungen wie angegeben, mehrere mit Komma getrennt. Steht dort nur ein Verweis wie "→ W" (selbst nachschlagen) oder "→ EV" (Eigennamen) oder gar nichts, schlag das Wort selbst nach: trag die Bedeutung ein, die zu den anderen Wörtern der Liste passt, bei Eigennamen eine kurze Erklärung wie "Merkur (Götterbote)".
- "notiz": kurze Zusatzinfos aus der Liste, z. B. ${la ? 'Konstruktion ("+ Akk."), Fremdwörter oder verwandte Wörter' : 'Beispielsatz, Gegenteil oder Hinweise'}. Hast du die Bedeutung selbst nachgeschlagen, schreib den Verweis und "(nachgeschlagen)" dazu, z. B. "→ W (nachgeschlagen)". Leerer Text, wenn nichts.

Übernimm die Schreibweise${la ? ' und Längenzeichen (ā, ē, ī, ō, ū)' : ''} genau wie im Bild. Nimm nur Wörter auf, die auf dem Foto stehen, jedes nur einmal. Ein Wort mit zwei getrennten Einträgen und verschiedenen Bedeutungen bleibt zweimal. Kannst du etwas nicht sicher lesen, schreib deine beste Lesung und häng " ?" an. Überschriften, Seitenzahlen, Übungen und Grammatik-Kästen lässt du weg.`;
}
function parseRows(t) {
  t = String(t || '').replace(/```(?:json)?/gi, '');
  const a = t.indexOf('[');
  if (a < 0) return [];
  let arr = null;
  try { arr = JSON.parse(t.slice(a, t.lastIndexOf(']') + 1)); }
  catch { try { arr = JSON.parse(t.slice(a, t.lastIndexOf('}') + 1) + ']'); } catch { return []; } }
  if (!Array.isArray(arr)) return [];
  return arr.map(o => clean(o && typeof o === 'object' ? o : {})).filter(Boolean);
}
function fotoFehler(e) {
  const code = e?.code || '';
  let t;
  if (code === 'not_granted') { S.sample = null; t = 'Claude ist für diese Seite nicht freigegeben. Du kannst die Vokabeln eintippen.'; }
  else if (code === 'images_unavailable') { S.imgOk = false; t = 'Claude kann hier gerade keine Bilder lesen. Tipp die Vokabeln ein oder versuch es später nochmal.'; }
  else if (code === 'rate_limited') t = 'Claude braucht eine kurze Pause. Versuch es in einer Minute nochmal.';
  else if (code === 'image_rejected') t = 'Ein Foto wurde nicht angenommen, weil es zu groß ist oder ein ungewohntes Format hat. Entfern es und versuch es mit einem Screenshot davon.';
  else if (code === 'session_expired') t = 'Du bist nicht mehr angemeldet. Lade die Seite neu und melde dich wieder an.';
  else if (code === 'refused') t = 'Claude wollte dieses Foto nicht lesen. Versuch es mit einem anderen Foto.';
  else t = 'Das Foto konnte nicht gelesen werden. Versuch es nochmal.';
  return code ? `${t} (Fehlercode: ${code})` : t;
}
/* Claude nimmt pro Anfrage nur limits().images.maxCount Bilder an.
   Mehr Fotos werden nacheinander in Portionen gelesen; gelesene Fotos werden nicht noch einmal geschickt. */
function erkennen() {
  const D = draft(), s = S.sample;
  const offen = D.fotos.filter(f => !f.gelesen);
  if (!s || !offen.length || D.phase === 'lesen') return;
  if (S.imgOk === false) { D.msg = 'Claude kann hier gerade keine Bilder lesen. Tipp die Vokabeln ein oder versuch es später nochmal.'; return renderNeu(); }
  const max = Math.max(1, S.imgMax || 1);
  const portionen = [];
  for (let i = 0; i < offen.length; i += max) portionen.push(offen.slice(i, i + max));
  const ctrl = new AbortController();
  D.phase = 'lesen'; D.msg = ''; D.info = ''; D.ctrl = ctrl;
  const nr = f => D.fotos.indexOf(f) + 1;
  let gefunden = 0, doppelt = 0, unsicher = 0, gekuerzt = false;
  const leer = [];
  const zeige = (b, n) => {
    const st = $('#lese-status'); if (!st) return;
    const von = nr(b[0]), bis = nr(b[b.length - 1]);
    const was = D.fotos.length === 1 ? 'das Foto' : von === bis ? `Foto ${von} von ${D.fotos.length}` : `Foto ${von} bis ${bis} von ${D.fotos.length}`;
    st.textContent = `Claude liest ${was} …` + (gefunden + n ? ` ${plural(gefunden + n, 'Vokabel', 'Vokabeln')} gefunden` : '');
  };
  const lies = b => s(extractPrompt(D.sprache), {
    images: b.map(f => f.blob), modelTier: 'complex', signal: ctrl.signal,
    onText: ({ text }) => zeige(b, (String(text || '').match(/"wort"\s*:/g) || []).length)
  });
  // Der erste Aufruf passiert noch direkt im Klick (wegen der Zustimmung), die weiteren danach.
  const run = async () => {
    for (const b of portionen) {
      const anfrage = lies(b);
      zeige(b, 0);
      const res = await anfrage;
      if (S.draft !== D || ctrl.signal.aborted) return;
      const alle = parseRows(res?.text);
      if (!alle.length) { leer.push(...b.map(nr)); continue; }
      b.forEach(f => { f.gelesen = true; });
      D.rows = D.rows.filter(r => clean(r));
      const rows = ohneDoppelte(alle, D.rows);
      D.rows = D.rows.concat(rows);
      doppelt += alle.length - rows.length;
      gefunden += rows.length;
      unsicher += rows.filter(r => FELDER.some(f => /\?\s*$/.test(r[f]))).length;
      gekuerzt = gekuerzt || !!res?.truncated;
      if (S.view === 'neu' && b !== portionen[portionen.length - 1]) renderNeu();
    }
  };
  const p = run();
  renderNeu();
  zeige(portionen[0], 0);
  p.then(() => {
    if (S.draft !== D || ctrl.signal.aborted) return;
    if (leer.length) D.msg = `Auf ${leer.length === 1 ? 'Foto ' + leer[0] : 'den Fotos ' + leer.join(', ')} wurde keine Vokabelliste erkannt. Fotografier die Liste gerade von oben, hell und scharf, und versuch es nochmal.`;
    if (gefunden) D.info = gekuerzt ? 'Die Liste war sehr lang. Prüf am Ende, ob Wörter fehlen.'
      : unsicher ? `${plural(unsicher, 'Zeile war', 'Zeilen waren')} schwer zu lesen und ${unsicher === 1 ? 'ist' : 'sind'} mit „?“ markiert. Vergleich sie mit dem Foto.`
      : 'Erkannt. Vergleich die Zeilen kurz mit dem Foto, dann speichern.';
    if (doppelt) D.info = `${D.info} ${plural(doppelt, 'Vokabel war', 'Vokabeln waren')} doppelt und ${doppelt === 1 ? 'steht' : 'stehen'} nur einmal in der Liste.`.trim();
  }).catch(e => {
    if (S.draft !== D || ctrl.signal.aborted) return;
    D.msg = fotoFehler(e) + (gefunden ? ' Die Vokabeln von den Fotos davor stehen schon in der Liste.' : '');
  }).finally(() => {
    if (S.draft !== D) return;
    D.phase = 'fotos'; D.ctrl = null;
    if (S.view === 'neu') { renderNeu(); if (D.rows.length && matchMedia('(max-width: 900px)').matches) $('#pruefen')?.scrollIntoView({ block: 'start' }); }
  });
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
  }
  const start = Math.max(-1, ...vorhanden.map(c => c.pos ?? 0)) + 1;
  rows.forEach((r, i) => put('karten', newCard(l, r, start + i)));
  D.fotos.forEach(f => URL.revokeObjectURL(f.url));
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
  if (fw) { const D = draft(); const [x] = D.fotos.splice(+fw.dataset.fotoWeg, 1); if (x) URL.revokeObjectURL(x.url); return renderNeu(); }
  const img = t.closest('.foto img');
  if (img) { img.parentElement.classList.toggle('foto-gross'); return; }
  if (t.closest('#karte')) return flip();
  const a = t.closest('[data-act]');
  if (!a) return;
  const lid = a.closest('[data-lid]')?.dataset.lid;
  const D = S.draft;
  switch (a.dataset.act) {
    case 'lerne-faellig': return startLearn(cardsSp(S.filter).filter(isDue), S.sel.dir);
    case 'abfrage-start': if (S.filter !== 'alle') { S.sel.sprache = S.filter; S.sel.lessons = []; } if (S.chat?.done) S.chat = null; return go('abfrage');
    case 'beispiel': return loadBeispiel();
    case 'l-lernen': case 'l-abfrage': {
      const l = S.lessons.get(lid); if (!l) return;
      S.sel.sprache = l.sprache; S.sel.lessons = [lid];
      if (a.dataset.act === 'l-lernen') { S.learn = null; return go('lernen'); }
      S.chat?.ctrl?.abort(); S.chat = null; return go('abfrage');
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
    case 'zur-kartei': S.learn = null; if (S.chat?.done) S.chat = null; return go('kartei');
    case 'mic': return micClick();
    case 'retry': if (S.chat) { S.chat.err = ''; ask(); } return;
    case 'aufhoeren': return stopChat();
    case 'chat-neu': if (S.chat?.ctrl) S.chat.ctrl.abort(); S.chat = null; try { S.tts?.stop(); } catch { /* egal */ } return renderAbfrage();
    case 'chat-lernen': { const C = S.chat, wrong = C.ids.filter(id => C.res[id] === false).map(id => S.cards.get(id)).filter(Boolean); S.chat = null; return startLearn(wrong, S.sel.dir); }
    case 'foto-waehlen': return $('#n-datei')?.click();
    case 'erkennen': return erkennen();
    case 'lesen-stop': if (D) { D.ctrl?.abort(); D.phase = 'fotos'; D.ctrl = null; renderNeu(); } return;
    case 'n-zeile': draft().rows.push(emptyRow()); renderNeu(); return focusLast('#neu');
    case 'n-speichern': return saveDraft();
    case 'n-verwerfen': if (armed(a) && D) { D.ctrl?.abort(); D.fotos.forEach(x => URL.revokeObjectURL(x.url)); S.draft = null; renderNeu(); } return;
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
  else if (t.id === 'chat-in' && S.chat) S.chat.input = t.value;
});

document.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'vorlesen') { S.vorlesen = t.checked; store.set('vorlesen', t.checked ? '1' : '0'); if (!t.checked) { try { S.tts?.stop(); } catch { /* egal */ } } return; }
  if (t.id === 'n-datei') { addFotos(t.files); t.value = ''; return; }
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
  else if (id === 'abfrage-form') startChat(pool('abfrage'));
  else if (id === 'chat-form') sendClick();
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
  if (S.view === 'neu' && e.dataTransfer?.files.length) addFotos(e.dataTransfer.files);
});
document.addEventListener('paste', e => {
  if (S.view !== 'neu') return;
  const files = [...(e.clipboardData?.files || [])].filter(f => f.type.startsWith('image/'));
  if (files.length) { e.preventDefault(); addFotos(files); }
});
window.addEventListener('hashchange', () => show(fromHash()));

/* ---------- Start ---------- */
function initCaps() {
  let left = 3;
  const done = () => { if (--left) return; S.capsReady = true; if (S.view === 'abfrage' && !S.chat) renderAbfrage(); if (S.view === 'neu' && S.draft?.phase !== 'lesen') renderNeu(); };
  use('sample').then(s => {
    S.sample = s;
    if (s && typeof s.limits === 'function') Promise.resolve(s.limits()).then(l => { S.imgOk = !!l?.images; S.imgMax = Number(l?.images?.maxCount) || 0; }).catch(() => {});
    if (S.view === 'abfrage') { if (S.chat) renderChatIfShown(); else renderAbfrage(); }
    if (S.view === 'neu' && S.draft?.phase !== 'lesen') renderNeu();
  }).finally(done);
  use('dictation').then(d => { S.dict = d; if (d) setDictation(d); renderChatIfShown(); }).finally(done);
  use('tts').then(t => { S.tts = t; if (S.view === 'abfrage') { if (S.chat) renderChatIfShown(); else renderAbfrage(); } }).finally(done);
}
function snapshot() {
  return {
    sel: S.sel, learn: S.learn, edit: S.edit,
    draft: S.draft && { sprache: S.draft.sprache, lid: S.draft.lid, name: S.draft.name, rows: S.draft.rows, phase: 'fotos', fotos: [], msg: '', info: S.draft.info },
    chat: S.chat && { ids: S.chat.ids, dirs: S.chat.dirs, res: S.chat.res, msgs: S.chat.msgs, done: S.chat.done, busy: false, err: '', live: '', input: S.chat.input }
  };
}
function start(data) {
  data = data || {};
  if (data.sel) Object.assign(S.sel, data.sel);
  if (data.learn?.v === 2) S.learn = data.learn;
  if (data.edit) S.edit = data.edit;
  if (data.draft) S.draft = data.draft;
  if (data.chat) S.chat = data.chat;
  try { window.claude?.hot?.snapshot?.(snapshot); } catch { /* egal */ }
  show(fromHash());
  initDb();
  initCaps();
}
const hot = window.claude?.hot;
if (hot?.ready) hot.ready(start); else start(hot?.data ?? {});
}
