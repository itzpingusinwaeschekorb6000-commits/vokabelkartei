// Browser-Tests: startet die App in einem unsichtbaren Chromium und bedient sie wie ein Mensch.
// Aufruf: node test/browser.js [Name …]      Bilder: node test/browser.js --bilder
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { faelle } from './faelle.js';

const APP = new URL('../app/', import.meta.url).pathname;
const TYP = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.gz': 'application/gzip', '.wasm': 'application/wasm' };
const sleep = ms => new Promise(r => setTimeout(r, ms));

const verbindungen = new Set();
const server = http.createServer((req, res) => {
  const p = path.normalize(path.join(APP, decodeURIComponent(new URL(req.url, 'http://x').pathname)));
  const f = p.endsWith('/') ? p + 'index.html' : p;
  if (!p.startsWith(APP) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': TYP[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' });
  fs.createReadStream(f).pipe(res);
});
server.on('connection', s => { verbindungen.add(s); s.on('close', () => verbindungen.delete(s)); });
await new Promise(r => server.listen(0, '127.0.0.1', r));
const B = process.env.VK_URL || `http://127.0.0.1:${server.address().port}/`; // VK_URL: gegen die veröffentlichte Seite testen

const profil = fs.mkdtempSync(path.join(os.tmpdir(), 'vk-test-'));
const chr = spawn('chromium', ['--headless=new', '--disable-gpu', '--no-first-run', '--hide-scrollbars', '--remote-debugging-port=0', '--user-data-dir=' + profil, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const wsUrl = await new Promise((ja, nein) => { let t = ''; chr.stderr.on('data', d => { t += d; const m = t.match(/ws:\/\/\S+/); if (m) ja(m[0]); }); chr.on('exit', () => nein(new Error('Chromium startet nicht: ' + t))); });
const ws = new WebSocket(wsUrl);
await new Promise(r => { ws.onopen = r; });
let nr = 0;
const offen = new Map(), hoerer = new Map();
ws.onmessage = ev => {
  const m = JSON.parse(ev.data);
  if (m.id) { const p = offen.get(m.id); offen.delete(m.id); if (m.error) p?.nein(new Error(m.error.message)); else p?.ja(m.result); } else hoerer.get(m.sessionId)?.(m);
};
const cdp = (method, params = {}, sessionId) => new Promise((ja, nein) => { const id = ++nr; offen.set(id, { ja, nein }); ws.send(JSON.stringify({ id, method, params, sessionId })); });

const HELFER = `
  window.wait = ms => new Promise(r => setTimeout(r, ms));
  window.$ = x => document.querySelector(x);
  window.$$ = x => [...document.querySelectorAll(x)];
  window.bis = async (f, ms = 5000) => { const t = Date.now(); for (;;) { const v = await f(); if (v) return v; if (Date.now() - t > ms) throw new Error('Zeit um: ' + f); await wait(25); } };
  window.type = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
  window.act = a => { const b = $('dialog[open] [data-act="' + a + '"]') || $('section:not([hidden]) [data-act="' + a + '"]') || $('[data-act="' + a + '"]'); if (!b) throw new Error('Knopf fehlt: ' + a); b.click(); };
  window.ds = n => { const x = new Date(); x.setDate(x.getDate() + n); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); };
  window.alle = n => new Promise((ja, nein) => { const r = indexedDB.open('vokabelkartei'); r.onerror = () => nein(r.error); r.onsuccess = () => { const q = r.result.transaction(n).objectStore(n).getAll(); q.onsuccess = () => { r.result.close(); ja(q.result); }; q.onerror = () => nein(q.error); }; });
  window.K = async id => (await alle('karten')).find(c => c.id === id);
  window.wort = () => $('#karte .vorn .k-wort')?.textContent.toLowerCase();
  window.gehe = async v => { location.hash = v; await wait(80); };
  window.los = async () => { await gehe('lernen'); $('input[name=dir][value=fd]').click(); $('#lern-form button[type=submit]').click(); await wait(60); };
  window.bew = async a => { $('#karte').click(); await wait(10); act(a); await wait(25); };
  window.ablegen = files => { const dt = new DataTransfer(); files.forEach(f => dt.items.add(f)); $('#ablage').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt })); };
`;
const SEED = `(async dup => {
  const db = await (await import('./speicher.js')).openDb();
  const d = await (await fetch('./beispiel.json')).json();
  const ds = n => { const x = new Date(); x.setDate(x.getDate() + n); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); };
  for (const l of d.lektionen) await db.doc('lektionen/' + l.id).set(l);
  for (const c of d.karten) {
    const k = { ...c, faellig: ds(Math.max(0, c.fach - 2)), richtig: 0, falsch: c.fach === 1 ? 2 : 0, zuletzt: null };
    await db.doc('karten/' + c.id).set(k);
    if (dup) for (const x of ['x', 'y']) await db.doc('karten/' + c.id + x).set({ ...k, id: c.id + x, wort: x === 'y' ? c.wort.toUpperCase() : c.wort, pos: c.pos + 100 });
  }
})`;

async function seite({ seed = true, dup = false, w = 1200, h = 900, ziel = '' } = {}) {
  const { browserContextId } = await cdp('Target.createBrowserContext');
  const { targetId } = await cdp('Target.createTarget', { url: 'about:blank', browserContextId });
  const { sessionId } = await cdp('Target.attachToTarget', { targetId, flatten: true });
  const fehler = [], send = (m, p) => cdp(m, p, sessionId);
  let geladen = () => {};
  hoerer.set(sessionId, m => {
    if (m.method === 'Page.loadEventFired') geladen();
    if (m.method === 'Runtime.exceptionThrown') fehler.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') fehler.push('console.error: ' + m.params.args.map(a => a.description || a.value).join(' '));
    if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') fehler.push('Log: ' + m.params.entry.text + ' ' + (m.params.entry.url || ''));
  });
  await send('Runtime.enable'); await send('Page.enable'); await send('Log.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 500 });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: HELFER });
  const js = async (f, ...args) => {
    const expression = typeof f === 'string' ? f : `(${f})(${args.map(a => JSON.stringify(a)).join(',')})`;
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  const warte = async tun => { const p = new Promise(r => { geladen = r; }); await tun(); await p; };
  const oeffne = async (pfad = '') => { await warte(() => send('Page.navigate', { url: B + pfad })); await sleep(250); };
  const neuLaden = async () => { await warte(() => send('Page.reload')); await sleep(250); };
  await oeffne('beispiel.json');
  if (seed) await js(`${SEED}(${dup})`);
  await oeffne(ziel);
  return { js, send, oeffne, neuLaden, fehler, B,
    bild: async name => { const r = await send('Page.captureScreenshot', { format: 'png' }); fs.mkdirSync(new URL('./shots/', import.meta.url), { recursive: true }); fs.writeFileSync(new URL(`./shots/${name}.png`, import.meta.url), Buffer.from(r.data, 'base64')); },
    zu: () => cdp('Target.disposeBrowserContext', { browserContextId }) };
}
const serverAus = () => new Promise(r => { server.close(r); for (const s of verbindungen) s.destroy(); });

let gut = 0, schlecht = 0;
const namen = process.argv.slice(2);
try {
  for (const [name, { opt, lauf }] of Object.entries(faelle)) {
    if (namen.length ? !namen.includes(name) : opt?.nurWennGenannt) continue;
    const pruefungen = [];
    let s;
    try {
      s = await seite(opt);
      await Promise.race([lauf(s, (text, ok, info) => pruefungen.push([text, !!ok, info]), { serverAus }), sleep(opt?.zeit || 60000).then(() => { throw new Error('dauert zu lange'); })]);
      const f = s.fehler.filter(x => !/favicon\.ico|Estimating resolution/.test(x) && !(opt?.erlaubt || /$^/).test(x));
      if (f.length) pruefungen.push(['keine Fehler in der Konsole', false, f.join(' | ')]);
    } catch (e) { pruefungen.push(['Ausnahme', false, e.stack || String(e)]); if (s?.fehler.length) pruefungen.push(['Konsole', false, s.fehler.join(' | ')]); }
    for (const [t, ok, info] of pruefungen) {
      if (ok) gut++; else schlecht++;
      console.log(`${ok ? '✔' : '✖'} ${name}: ${t}${!ok && info !== undefined ? '  [' + info + ']' : ''}`);
    }
    await s?.zu().catch(() => {});
  }
} finally {
  chr.kill(); server.close(); for (const s of verbindungen) s.destroy();
}
console.log(`\nBrowser: ${gut} gut, ${schlecht} schlecht`);
process.exit(schlecht ? 1 : 0);
