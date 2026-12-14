#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { starte } from '../../../test/harness.js';

const HILFE = `Aufruf:
  node .claude/skills/verify-vokabelkartei/fahre.mjs doctor [--url URL]
  node .claude/skills/verify-vokabelkartei/fahre.mjs lauf <schritte.mjs> [--leer | --doppelt] [--breite N] [--hoehe N] [--ziel '#neu'] [--url URL]`;

const args = process.argv.slice(2);
const befehl = args[0];
const wert = name => { const i = args.indexOf(name); return i > 0 ? args[i + 1] : undefined; };
const datei = befehl === 'lauf' ? args[1] : null;
if (!['doctor', 'lauf'].includes(befehl) || (befehl === 'lauf' && !datei)) { console.error(HILFE); process.exit(2); }

const beweise = path.join(process.env.TMPDIR || os.tmpdir(), 'vk-verify', new Date().toISOString().replace(/[:.]/g, '-'));
fs.mkdirSync(beweise, { recursive: true });
const protokoll = [];
const notiz = t => { protokoll.push(String(t)); console.log(String(t)); };

const { seite, zu } = await starte({ url: wert('--url'), praefix: 'vk-verify-profil-' });
let gut = true, s;
try {
  s = await seite({ seed: !args.includes('--leer'), dup: args.includes('--doppelt'), w: +(wert('--breite') || 1200), h: +(wert('--hoehe') || 900), ziel: wert('--ziel') || '' });
  await s.js(() => bis(() => !$('#status').textContent && !/geladen/.test($('#lektionen').textContent)));
  notiz(`App: ${s.B}`);
  if (befehl === 'doctor') {
    const d = await s.js(async () => ({
      titel: document.title,
      caches: [...(await (await fetch('sw.js')).text()).matchAll(/(HUELLE|FEST) = '([^']+)'/g)].map(m => m[2]),
      lektionen: (await alle('lektionen')).length
    }));
    notiz(`Titel: ${d.titel} · Service-Worker-Caches: ${d.caches.join(', ')} · Lektionen: ${d.lektionen}`);
    if (d.titel !== 'Vokabelkartei' || !d.lektionen) gut = false;
  } else {
    const schritte = (await import(pathToFileURL(path.resolve(datei)).href)).default;
    const bild = async name => {
      const r = await s.send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(beweise, `${name}.png`), Buffer.from(r.data, 'base64'));
      notiz(`Bild: ${name}.png`);
    };
    await schritte({ js: s.js, bild, notiz, neuLaden: s.neuLaden, oeffne: s.oeffne });
  }
  for (const n of ['lektionen', 'karten']) fs.writeFileSync(path.join(beweise, `${n}.json`), JSON.stringify(await s.js(n => alle(n), n), null, 1));
} catch (e) {
  gut = false;
  notiz('Fehler: ' + (e.stack || e));
} finally {
  const konsole = (s?.fehler || []).filter(x => !/favicon\.ico/.test(x));
  if (konsole.length) { gut = false; notiz('Konsole: ' + konsole.join(' | ')); }
  await zu({ profilWeg: true });
  notiz(`${befehl}: ${gut ? 'gut' : 'schlecht'}`);
  fs.writeFileSync(path.join(beweise, 'protokoll.txt'), protokoll.join('\n') + '\n');
  console.log(`Beweise: ${beweise}`);
  process.exit(gut ? 0 : 1);
}
