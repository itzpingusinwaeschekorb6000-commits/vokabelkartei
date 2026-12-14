import fs from 'node:fs';

const f= (lauf, opt) => ({ lauf, opt });

export const faelle = {
  leer: f(async ({ js }, ok) => {
    ok('leerer Kasten lädt zum Hinzufügen ein', await js(() => /Noch keine Lektion/.test($('#lektionen').textContent)));
    ok('nichts von Claude mehr im Text', await js(() => !/Claude/.test(document.documentElement.outerHTML)));
    for (const v of ['lernen', 'abfrage', 'neu']) ok('Bereich ' + v + ' ohne Claude', await js(async v => { await gehe(v); return !/Claude/.test(document.body.textContent) && !$('#v-' + v).hidden; }, v));
  }, { seed: false }),

  nicht: f(async ({ js }, ok) => {
    const r = await js(async () => {
      const r = [], vor = new Map((await alle('karten')).map(c => [c.id, c]));
      await los(); const w = wort(), id = [...vor.values()].find(c => c.wort.toLowerCase() === w && c.sprache === 'la').id;
      const b0 = $('.fbalken span').style.width; await bew('nicht'); await wait(150);
      r.push(['Nicht gewusst: Balken bleibt stehen', $('.fbalken span').style.width === b0]);
      let k = await K(id);
      r.push(['Nicht gewusst: bleibt heute fällig, Fach 1', k.fach === 1 && k.faellig === ds(0), k.fach + ' ' + k.faellig]);
      r.push(['Nicht gewusst: richtig zählt nicht hoch', k.richtig === vor.get(id).richtig]);
      let wieder = 0, n = 0; const seen = {};
      while ($('#karte') && n++ < 60) { const x = wort(); seen[x] = (seen[x] || 0) + 1; if (x === w) wieder++; await bew('gewusst'); }
      await wait(200);
      r.push(['Nicht gewusste Karte kommt wieder', wieder === 1, wieder]);
      r.push(['Gewusste Karten kommen nicht wieder', Object.values(seen).every(v => v === 1)]);
      k = await K(id);
      r.push(['erst nicht, dann gewusst: Fach 1, morgen', k.fach === 1 && k.faellig === ds(1), k.fach + ' ' + k.faellig]);
      const jetzt = new Map((await alle('karten')).map(c => [c.id, c]));
      r.push(['Gewusst: ein Fach weiter', [...vor.values()].filter(c => c.sprache === 'la' && c.id !== id && c.faellig <= ds(0)).every(c => jetzt.get(c.id).fach === Math.min(5, c.fach + 1) && jetzt.get(c.id).faellig > ds(0))]);
      r.push(['Ende zeigt die nicht gewusste Karte', ($('.wortliste')?.textContent || '').toLowerCase().includes(w)]);
      return r;
    });
    r.forEach(x => ok(...x));
  }),

  undo: f(async ({ js }, ok) => {
    const r = await js(async () => {
      const vor = await alle('karten'); await los(); const t = $('.fortschritt').textContent;
      await bew('nicht'); await bew('gewusst'); await bew('nicht');
      for (let i = 0; i < 3; i++) { act('undo'); await wait(20); }
      await wait(250); const jetzt = new Map((await alle('karten')).map(c => [c.id, c]));
      return [vor.every(v => ['fach', 'faellig', 'richtig', 'falsch'].every(k => jetzt.get(v.id)[k] === v[k])), $('.fortschritt').textContent === t];
    });
    ok('Zurücknehmen stellt alles wieder her', r[0]); ok('Zurücknehmen: Anzeige', r[1]);
  }),

  beenden: f(async ({ js }, ok) => {
    const r = await js(async () => { await los(); await bew('nicht'); await bew('gewusst'); act('lern-ende'); await wait(50); const t = $('.ergebnis .gross').textContent; act('lern-nochmal'); await wait(30); return [t, !!$('#karte')]; });
    ok('Beenden: 1 von 2', /1 von 2/.test(r[0]), r[0]); ok('Falsche nochmal üben startet', r[1]);
  }),

  dup: f(async ({ js }, ok) => {
    const z = await js(async () => { await gehe('kartei'); return [+$('#heute .gross').textContent, $$('#kasten .zahlen small').reduce((s, x) => s + parseInt(x.textContent), 0)]; });
    ok('Kasten und „heute fällig“ zählen Doppelte gleich', z[0] === z[1], z.join(' vs '));
    const r = await js(async () => {
      await los(); const seen = {}; let n = 0; while ($('#karte') && n++ < 80) { const x = wort(); seen[x] = (seen[x] || 0) + 1; await bew('gewusst'); }
      act('lern-neu'); await wait(600);
      const dis = $('#lern-start').disabled;
      await gehe('abfrage'); $('#abfrage-form button[type=submit]').click(); await wait(80);
      const w = [...$('#g-text').value.matchAll(/^\d+\. Frage: ([^|]+) \|/gm)].map(m => m[1].toLowerCase());
      return [Object.values(seen).every(v => v === 1), dis, w.length, new Set(w).size];
    });
    ok('jedes Wort nur einmal pro Runde', r[0]); ok('danach nichts mehr fällig', r[1]); ok('Gespräch: kein Wort doppelt', r[2] > 0 && r[2] === r[3], r[2] + '/' + r[3]);
  }, { dup: true }),

  merge: f(async ({ js }, ok) => {
    const r = await js(async () => {
      await gehe('kartei'); const n = (await alle('karten')).length, b = $('[data-act="l-doppelt"]'), lid = b.closest('[data-lid]').dataset.lid;
      b.click(); await wait(100); const n2 = (await alle('karten')).length;
      $(`[data-lid="${lid}"] [data-act="l-doppelt"]`).click(); await wait(1000);
      const c = (await alle('karten')).filter(x => x.lektion === lid), u = new Set(c.map(x => x.wort.toLowerCase() + x.bedeutung));
      return [n === n2, c.length === u.size && n > (await alle('karten')).length, !$(`[data-lid="${lid}"] [data-act="l-doppelt"]`)];
    });
    ok('erst nach Bestätigung', r[0]); ok('Doppelte entfernt', r[1]); ok('Knopf weg', r[2]);
  }, { dup: true }),

  editor: f(async ({ js }, ok) => {
    const r = await js(async () => { await gehe('kartei'); act('l-edit'); await wait(50); type($('#e-name'), 'Umbenannt'); await gehe('neu'); act('n-zeile'); await wait(50); type($('#neu .t-zeile input'), 'templum'); type($('#n-name'), 'Zzz'); act('n-speichern'); await wait(600); await gehe('kartei'); await wait(150); return [/Zzz/.test($('#lektionen').textContent), $('#e-name')?.value]; });
    ok('neue Lektion sichtbar trotz offenem Editor', r[0]); ok('Editor-Eingabe bleibt', r[1] === 'Umbenannt', r[1]);
  }),

  drop: f(async ({ js }, ok) => {
    ok('Datei neben der Ablage öffnet nicht die Seite', await js(async () => { await gehe('neu'); const g = k => { const e = new DragEvent(k, { bubbles: true, cancelable: true, dataTransfer: new DataTransfer() }); document.body.dispatchEvent(e); return e.defaultPrevented; }; return g('dragover') && g('drop'); }));
  }),

  tempo: f(async ({ js }, ok) => {
    const ms = await js(async () => { await gehe('neu'); for (let k = 0; k < 40; k++) act('n-zeile'); $$('#neu .t-zeile').forEach((z, k) => type(z.querySelector('input'), 'w' + k)); type($('#n-name'), 'Viele'); const t = performance.now(); act('n-speichern'); await bis(async () => (await alle('karten')).filter(c => /^w\d/.test(c.wort)).length === 40); return Math.round(performance.now() - t); });
    ok('40 Karten in unter 1 Sekunde gespeichert', ms < 1000, ms + ' ms');
  }),

  karte: f(async ({ js }, ok) => {
    const r = await js(async () => { await los(); $('#karte').click(); await wait(800); const q = x => $('.hinten ' + x).getBoundingClientRect(); return [q('.k-formen').top >= q('.k-wort').bottom - 1, q('.k-bed').top >= q('.k-formen').bottom - 1]; });
    ok('Formen stehen unter dem Wort', r[0]); ok('Bedeutung steht unter den Formen', r[1]);
  }),

  speicherfehler: f(async ({ js }, ok) => {
    const r = await js(async () => { IDBObjectStore.prototype.put = () => { throw new DOMException('voll', 'QuotaExceededError'); }; await gehe('neu'); act('n-zeile'); await wait(30); type($('#neu .t-zeile input'), 'geist'); type($('#n-name'), 'Geist'); act('n-speichern'); await wait(300); const t = $('#toast').textContent; await wait(600); await gehe('kartei'); await wait(200); return [!/Geist/.test($('#lektionen').textContent), t]; });
    ok('nicht Gespeichertes wird nicht als gespeichert gezeigt', r[0]); ok('Meldung kommt', /nicht geklappt/.test(r[1]), r[1]);
  }, { erlaubt: /voll|QuotaExceeded/ }),

  keindb: f(async ({ js, send, oeffne }, ok) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: 'IDBFactory.prototype.open = () => { throw new DOMException("nein", "SecurityError"); };' });
    await oeffne('?x');
    ok('ohne Speicher: Hinweis statt leerer Seite', await js(async () => { await wait(200); return !$('#speicherhinweis').hidden && /Lektion/.test($('#lektionen').textContent); }));
  }, { erlaubt: /nein|SecurityError/ }),

  bleibt: f(async ({ js, neuLaden }, ok) => {
    await js(async () => { await gehe('neu'); act('n-zeile'); await wait(30); type($('#neu .t-zeile input'), 'templum'); type($('#n-name'), 'Neu hier'); act('n-speichern'); await wait(500); });
    await neuLaden();
    ok('gespeicherte Lektion ist nach dem Neuladen da', await js(() => /Neu hier/.test($('#lektionen').textContent)));
    await js(async () => { await los(); await bew('gewusst'); await wait(500); });
    const a = await js(() => wort() + $('.fortschritt').textContent);
    await neuLaden();
    ok('Lernrunde geht nach dem Neuladen weiter', await js(() => wort() + $('.fortschritt').textContent) === a, a);
    await js(async () => { await gehe('neu'); act('n-zeile'); await wait(30); type($('#neu .t-zeile input'), 'halbfertig'); await wait(500); });
    await neuLaden();
    ok('halbfertige Eingabe ist noch da', await js(() => $('#neu .t-zeile input')?.value) === 'halbfertig');
  }),

  gespraech: f(async ({ js, neuLaden }, ok) => {
    const vor = await js(async () => {
      window.open = () => null; document.addEventListener('click', e => { const a = e.target.closest('a[target=_blank]'); if (a) { window.__auf = a.href; e.preventDefault(); } });
      document.addEventListener('copy', () => { const t = document.activeElement; window.__kopiert = t.value; });
      const k = await alle('karten');
      await gehe('abfrage'); $('input[name=anzahl][value="10"]').click(); $('input[name=dir][value=fd]').click(); $('#abfrage-form button[type=submit]').click(); await wait(80);
      act('g-kopieren'); await wait(60);
      return { k, text: $('#g-text').value, kopiert: window.__kopiert, auf: window.__auf };
    });
    const w = [...vor.text.matchAll(/^\d+\. Frage: ([^|]+) \|/gm)].map(m => m[1].trim());
    ok('Anweisung wird kopiert', vor.kopiert === vor.text && vor.text.length > 500, (vor.kopiert || '').length);
    ok('ChatGPT wird geöffnet', /^https:\/\/chatgpt\.com\//.test(vor.auf), vor.auf);
    await js(() => wait(500)); await neuLaden();
    ok('nach dem Zurückkommen wartet das Gespräch noch', await js(() => !!$('[data-act="g-ergebnis"]')));
    const r = await js(async () => {
      act('g-ergebnis'); await wait(50);
      type($('#einf-text'), 'Weiß nicht'); $('#einf-form').requestSubmit(); await wait(50);
      const fehler = !$('#einf-fehler').hidden;
      type($('#einf-text'), '1=r 2=f'); $('#einf-form').requestSubmit(); await wait(80);
      const zu = !$('#einfuegen').open, vorher = await alle('karten');
      act('g-uebernehmen'); await wait(400);
      return { fehler, zu, vorher, nachher: await alle('karten'), ende: $('#abfrage .ergebnis')?.textContent || '' };
    });
    const id = wo => vor.k.find(c => c.wort === w[wo] && c.sprache === 'la').id, aus = (l, i) => l.find(c => c.id === i);
    ok('Unsinn wird erkannt und gemeldet', r.fehler); ok('Fenster geht danach zu', r.zu);
    ok('vor dem Bestätigen ändert sich nichts', JSON.stringify(r.vorher) === JSON.stringify(vor.k));
    ok('richtig: ein Fach weiter', aus(r.nachher, id(0)).fach === Math.min(5, aus(vor.k, id(0)).fach + 1));
    ok('falsch: zurück in Fach 1', aus(r.nachher, id(1)).fach === 1 && aus(r.nachher, id(1)).falsch === aus(vor.k, id(1)).falsch + 1);
    ok('nicht abgefragt: bleibt, wo es ist', w.slice(2).every((_, i) => JSON.stringify(aus(r.nachher, id(i + 2))) === JSON.stringify(aus(vor.k, id(i + 2)))));
    ok('Ende: 1 von 2', /1 von 2/.test(r.ende), r.ende);
    ok('nochmal Neues starten', await js(async () => { await gehe('kartei'); act('abfrage-start'); await wait(100); return !!$('#abfrage-form'); }));
  }),

  selbst: f(async ({ js }, ok) => {
    const r = await js(async () => { await gehe('abfrage'); $('#abfrage-form button[type=submit]').click(); await wait(50); act('g-selbst'); await wait(50); const aus0 = $('[data-act="g-uebernehmen"]').disabled; $('.abhaken [data-ok="1"]').click(); await wait(30); const an = $('.abhaken [data-ok="1"]').getAttribute('aria-pressed'); $('.abhaken [data-ok="1"]').click(); await wait(30); return [aus0, an, $('.abhaken [data-ok="1"]').getAttribute('aria-pressed')]; });
    ok('ohne Haken kann man nichts übernehmen', r[0] === true); ok('abhaken', r[1] === 'true'); ok('nochmal tippen nimmt es zurück', r[2] === 'false');
  }),

  teilen: f(async ({ js, oeffne }, ok) => {
    const link = await js(async () => { navigator.share = undefined; document.addEventListener('copy', () => { window.__kopiert = document.activeElement.value; }); await gehe('kartei'); act('l-teilen'); return bis(() => window.__kopiert); });
    ok('Link wird kopiert', /^http.*#teilen=[\w-]+$/.test(link), link);
    const n = await js(async () => { const l = (await alle('lektionen')); return l.length; });
    await oeffne('?neu' + link.slice(link.indexOf('#')));
    const r = await js(async () => { await bis(() => $('#neu .t-zeile')); const a = { rows: $$('#neu .t-zeile').length, name: $('#n-name')?.value, hash: location.hash, lek: $('#n-lek').value }; return a; });
    ok('eigene Lektion wird wiedererkannt statt doppelt angelegt', r.lek !== 'neu', r.lek);
    ok('Adresse ist wieder kurz', r.hash === '#neu', r.hash);
    await js(async () => { act('n-verwerfen'); await wait(20); act('n-verwerfen'); await wait(20); await gehe('kartei'); act('l-edit'); await wait(40); type($('#e-name'), 'Anders'); act('e-speichern'); await wait(300); });
    await js(async link => { await gehe('kartei'); act('einfuegen'); await wait(40); type($('#einf-text'), 'Hier: ' + link + ' Gruß'); $('#einf-form').requestSubmit(); await bis(() => $('#neu .t-zeile')); type($('#n-name'), $('#n-name').value); act('n-speichern'); await wait(400); }, link);
    const z = await js(async () => [(await alle('lektionen')).length, (await alle('karten')).filter(c => c.fach === 1).length]);
    ok('eingefügter Link wird zur neuen Lektion', z[0] === n + 1, z[0]);
    await js(async () => { location.hash = '#teilen=kaputt'; await wait(200); });
    ok('kaputter Link: Meldung', await js(() => !$('#toast').hidden && /Link/.test($('#toast').textContent)));
  }),

  sicherung: f(async ({ js }, ok) => {
    const r = await js(async () => {
      const k = (await alle('karten'))[0];
      const datei = new File([JSON.stringify({ app: 'vokabelkartei', v: 1, lektionen: [{ id: 'lneu', name: 'Alt', sprache: 'la' }], karten: [{ id: 'kneu', lektion: 'lneu', wort: 'sol', bedeutung: 'Sonne', fach: 4, faellig: ds(3), zuletzt: 9 }] })], 's.json', { type: 'application/json' });
      await gehe('kartei'); const dt = new DataTransfer(); dt.items.add(datei); const i = $('#s-datei'); i.files = dt.files; i.dispatchEvent(new Event('change', { bubbles: true })); await wait(500);
      const gel = await K('kneu'), da = await K(k.id);
      window.__blob = null; URL.createObjectURL = b => { window.__blob = b; return 'blob:x'; }; HTMLAnchorElement.prototype.click = () => {};
      act('s-speichern'); await wait(100);
      const t = window.__blob && JSON.parse(await window.__blob.text());
      return { fach: gel?.fach, noch: JSON.stringify(da) === JSON.stringify(k), n: t?.karten.length, alle: (await alle('karten')).length, sicht: /Alt/.test($('#lektionen').textContent) };
    });
    ok('geladene Karte ist da, mit Lernstand', r.fach === 4 && r.sicht); ok('vorhandene Karten bleiben', r.noch); ok('Sicherung enthält alle Karten', r.n === r.alle && r.n > 1, r.n);
  }),

  ki: f(async ({ js }, ok) => {
    const r = await js(async () => {
      document.addEventListener('copy', () => { window.__kopiert = document.activeElement.value; }); document.addEventListener('click', e => { if (e.target.closest('a[target=_blank]')) e.preventDefault(); });
      await gehe('neu'); act('liste-einfuegen'); await wait(40); type($('#einf-text'), 'sed\taber\nMercurius\t→ EV\naceipere, accipio\terhalten'); $('#einf-form').requestSubmit(); await wait(60);
      const n = $$('#neu .t-zeile').length;
      act('ki-kopieren'); await wait(40); const text = window.__kopiert;
      $('#neu [data-del="0"]').click(); await wait(30);
      act('ki-antwort'); await wait(40); type($('#einf-text'), '```json\n[{"nr":1,"wort":"sed","formen":"","bedeutung":"aber","notiz":""},{"nr":2,"wort":"Mercurius","formen":"","bedeutung":"Merkur","notiz":""},{"nr":3,"wort":"accipere","formen":"accipio, accepi, acceptum","bedeutung":"erhalten","notiz":""}]\n```'); $('#einf-form').requestSubmit(); await wait(60);
      return { n, text, zeilen: $$('#neu .t-zeile').map(z => [...z.querySelectorAll('input')].map(i => i.value).slice(0, 3).join('|')) };
    });
    ok('eingefügter Text wird zur Liste', r.n === 3, r.n); ok('Anweisung kopiert', /Mercurius/.test(r.text));
    ok('Antwort landet in den richtigen Zeilen, auch wenn eine gelöscht wurde', JSON.stringify(r.zeilen) === JSON.stringify(['Mercurius||Merkur', 'accipere|accipio, accepi, acceptum|erhalten']), JSON.stringify(r.zeilen));
  }),

  textdatei: f(async ({ js }, ok) => {
    const r = await js(async () => { await gehe('neu'); ablegen([new File(['amicus, -i m.\tder Freund\nsed\taber\n'], 'l.txt', { type: 'text/plain' })]); await bis(() => $('.foto')); act('erkennen'); await bis(() => $('#neu .t-zeile')); return $$('#neu .t-zeile').map(z => [...z.querySelectorAll('input')].map(i => i.value).join('|')); });
    ok('Textdatei wird gelesen', JSON.stringify(r) === JSON.stringify(['amicus|-i m.|der Freund|', 'sed||aber|']), JSON.stringify(r));
  }),

  word: f(async ({ js }, ok) => {
    const r = await js(async () => {
      const { zipSync, strToU8 } = await import('./vendor/fflate.js');
      const p = t => '<w:p>' + t.split('\t').map(x => '<w:r><w:t xml:space="preserve">' + x + '</w:t></w:r>').join('<w:r><w:tab/></w:r>') + '</w:p>', z = (...c) => '<w:tr>' + c.map(x => '<w:tc>' + p(x) + '</w:tc>').join('') + '</w:tr>';
      const xml = '<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' + p('Lektion 12') + '<w:tbl>' + z('amicus, -i m.', 'der Freund') + z('sed', 'aber') + '</w:tbl>' + p('et\tund') + '</w:body></w:document>';
      await gehe('neu'); ablegen([new File([zipSync({ 'word/document.xml': strToU8(xml) })], 'liste.docx')]); await bis(() => $('.foto')); act('erkennen'); await bis(() => $('#neu .t-zeile'));
      return $$('#neu .t-zeile').map(z => [...z.querySelectorAll('input')].map(i => i.value).join('|'));
    });
    ok('Word-Tabelle und Absätze werden gelesen', JSON.stringify(r) === JSON.stringify(['amicus|-i m.|der Freund|', 'sed||aber|', 'et||und|']), JSON.stringify(r));
  }),

  pdf: f(async ({ js, send, oeffne }, ok) => {
    await oeffne('beispiel.json');
    await js(() => { document.body.innerHTML = '<h1>Lektion 12</h1><table style="font:14px serif;border-spacing:30px 4px"><tr><td><b>amīcus, -i</b> m.<td>der Freund<tr><td><b>sed</b><td>aber, sondern<tr><td><b>mōlēs, is</b> f.<td>die Masse</table>'; });
    const { data } = await send('Page.printToPDF');
    await oeffne('');
    const r = await js(async data => { await gehe('neu'); ablegen([new File([Uint8Array.from(atob(data), c => c.charCodeAt(0))], 'liste.pdf', { type: 'application/pdf' })]); await bis(() => $('.foto')); act('erkennen'); await bis(() => $('#neu .t-zeile') || $('#neu .meldung:not(.gut)'), 15000); return $$('#neu .t-zeile').map(z => [...z.querySelectorAll('input')].map(i => i.value).join('|')); }, data);
    ok('PDF mit Text wird gelesen', JSON.stringify(r) === JSON.stringify(['amīcus|-i m.|der Freund|', 'sed||aber, sondern|', 'mōlēs|is f.|die Masse|']), JSON.stringify(r));
  }),

  foto: f(async ({ js }, ok) => {
    const r = await js(async () => {
      const cv = document.createElement('canvas'); cv.width = 1100; cv.height = 420; const g = cv.getContext('2d');
      g.fillStyle = '#fff'; g.fillRect(0, 0, 1100, 420); g.fillStyle = '#111'; g.fillRect(40, 10, 200, 26); g.fillStyle = '#000'; g.font = '26px "Liberation Serif", serif';
      [['templum, templī n.', 'der Tempel'], ['ambulāre, ambulō', 'spazieren gehen'], ['puella, puellae f.', 'das Mädchen'], ['sed', 'aber, sondern'], ['nihil', 'nichts']].forEach(([a, b], i) => { g.fillText(a, 60, 90 + i * 60); g.fillText(b, 480, 90 + i * 60); });
      const datei = new File([await new Promise(r => cv.toBlob(r, 'image/png'))], 'f.png', { type: 'image/png' });
      await gehe('neu'); $('input[name=n-sprache][value=la]').click(); await wait(50);
      ablegen([datei]); await bis(() => $('.foto')); act('erkennen'); await wait(200);
      const mitten = { lesen: !!$('.spinner'), tab: 0 }; act('n-zeile'); await wait(20); type($('#neu .t-zeile input'), 'abc'); mitten.gesperrt = $('[data-act="n-speichern"]').disabled; $('#neu [data-del="0"]').click();
      await bis(() => !$('.spinner'), 60000); await wait(100);
      return { mitten, gelesen: !!$('.gelesen'), z: $$('#neu .t-zeile').map(z => [...z.querySelectorAll('input')].map(i => i.value).join('|')) };
    });
    ok('während des Lesens ist Speichern gesperrt', r.mitten.lesen && r.mitten.gesperrt);
    ok('Foto ist als gelesen markiert', r.gelesen);
    ok('alle fünf Vokabeln stehen in der Tabelle', JSON.stringify(r.z.map(x => x.split('|')[2])) === JSON.stringify(['der Tempel', 'spazieren gehen', 'das Mädchen', 'aber, sondern', 'nichts']), JSON.stringify(r.z));
    ok('Formen und Geschlecht getrennt', r.z[0] === 'templum|templī n.|der Tempel|', r.z[0]);
    const r2 = await js(async () => { act('foto-waehlen'); $('#neu [data-foto-weg="0"]').click(); await wait(50); const cv = document.createElement('canvas'); cv.width = 400; cv.height = 300; const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 400, 300); ablegen([new File([await new Promise(r => cv.toBlob(r))], 'leer.png', { type: 'image/png' })]); await bis(() => $('.foto')); act('erkennen'); await bis(() => !$('.spinner'), 60000); return $('#neu .meldung:not(.gut)')?.textContent; });
    ok('leeres Foto: verständliche Meldung', /keine Vokabelliste/.test(r2 || ''), r2);
  }, { seed: false, zeit: 120000 }),

  abbrechen: f(async ({ js }, ok) => {
    const r = await js(async () => {
      const cv = document.createElement('canvas'); cv.width = 1200; cv.height = 1600; const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 1200, 1600); g.fillStyle = '#000'; g.font = '24px serif'; for (let i = 0; i < 40; i++) { g.fillText('wort' + i, 60, 50 + i * 38); g.fillText('Bedeutung ' + i, 500, 50 + i * 38); }
      await gehe('neu'); ablegen([new File([await new Promise(r => cv.toBlob(r))], 'f.png', { type: 'image/png' })]); await bis(() => $('.foto')); act('erkennen'); await wait(700); act('lesen-stop'); await wait(100);
      const weg = !$('.spinner'); await wait(3000); return [weg, $$('#neu .t-zeile').length, !$('[data-act="erkennen"]').disabled];
    });
    ok('Abbrechen hört sofort auf', r[0]); ok('danach kommt nichts mehr nach', r[1] === 0, r[1]); ok('man kann es nochmal versuchen', r[2]);
  }),

  kaputt: f(async ({ js }, ok) => {
    const t = await js(async () => { await gehe('neu'); ablegen([new File(['kein pdf'], 'x.pdf'), new File(['x'], 'x.zip')]); await bis(() => $('.foto')); const fremd = $('#neu .meldung')?.textContent; act('erkennen'); await bis(() => !$('.spinner') && $('#neu .meldung'), 15000); return [fremd, $('#neu .meldung').textContent]; });
    ok('fremde Datei: Meldung', /nicht lesen/.test(t[0] || ''), t[0]); ok('kaputte Datei: Meldung', /konnte nicht gelesen/.test(t[1]), t[1]);
  }, { erlaubt: /PDF|Invalid|console\.error/i }),

  bilder: f(async ({ js, bild, send }, ok) => {
    for (const [w, h, n] of [[1280, 900, 'laptop'], [390, 844, 'handy']]) {
      await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 500 });
      await js(async () => { await gehe('kartei'); await wait(400); }); await bild('kartei-' + n);
      await js(() => scrollTo(0, 9999)); await js(() => wait(100)); await bild('kartei-unten-' + n);
      await js(async () => { await gehe('abfrage'); if ($('#abfrage-form')) { $('input[name=dir][value=fd]').click(); $('#abfrage-form button[type=submit]').click(); } else if ($('[data-act="g-zurueck"]')) act('g-zurueck'); await wait(200); }); await bild('gespraech-' + n);
      await js(async () => { act('g-ergebnis'); await wait(200); }); await bild('einfuegen-' + n);
      await js(async () => { type($('#einf-text'), '1=r 2=f 3=r'); $('#einf-form').requestSubmit(); await wait(200); }); await bild('abhaken-' + n);
      await js(async () => { await gehe('neu'); if (!$('#neu .t-zeile')) { act('liste-einfuegen'); type($('#einf-text'), 'sed\taber\nMercurius\t→ EV\naccipere, accipio\terhalten'); $('#einf-form').requestSubmit(); } await wait(200); scrollTo(0, 0); await wait(100); }); await bild('neu-' + n);
      await js(() => scrollTo(0, 9999)); await js(() => wait(100)); await bild('neu-unten-' + n);
      ok('kein Querscrollen ' + n, await js(() => document.documentElement.scrollWidth <= innerWidth), await js(() => document.documentElement.scrollWidth));
    }
  }, { nurWennGenannt: true }),

  echt: f(async ({ js }, ok) => {
    const ordner = process.env.HOME + '/Work/school/Latein/Voc/', loesung = new URL('./privat/gold.txt', import.meta.url);
    if (!fs.existsSync(ordner) || !fs.existsSync(loesung)) return ok('echte Seiten fehlen hier, übersprungen', true);
    const gold = fs.readFileSync(loesung, 'utf8').trim().split('\n').map(l => l.split('|'));
    const glatt = t => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\.\.\./g, '…').replace(/[^\p{L}→…]+/gu, ' ').trim();
    const nurBuchstaben = t => t.normalize('NFC').replace(/[^\p{L}]/gu, '');
    const n = { seiten: 0, erwartet: 0, gelesen: 0, getrennt: 0, bedeutung: 0, lateinOhneLaengen: 0, latein: 0 };
    for (const datei of fs.readdirSync(ordner).filter(d => /\.jpe?g$/i.test(d))) {
      const nr = datei.match(/\((\d)\)/)?.[1] || '0', soll = gold.filter(g => g[0] === nr);
      const ist = await js(async b64 => {
        await gehe('neu');
        if ($('[data-act="n-verwerfen"]')) { act('n-verwerfen'); await wait(20); act('n-verwerfen'); await wait(50); }
        ablegen([new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], 'f.jpeg', { type: 'image/jpeg' })]);
        await bis(() => $('.foto')); act('erkennen'); await wait(100); await bis(() => !$('.spinner'), 90000);
        return $$('#neu .t-zeile').map(z => [...z.querySelectorAll('input')].map(i => i.value));
      }, fs.readFileSync(ordner + datei).toString('base64'));
      n.seiten++; n.erwartet += soll.length; n.gelesen += ist.length;
      let p = 0;
      for (const [, wort, formen, bed] of soll) {
        let k = ist.slice(p, p + 3).findIndex(r => glatt(r[0]) === glatt(wort) || (bed && glatt(r[2]) === glatt(bed)));
        if (k < 0) k = 0;
        const r = ist[p + k]; if (!r) continue;
        p += k + 1;
        n.getrennt += !!r[2] === !!bed && glatt(r[2]).split(' ').length === glatt(bed).split(' ').length;
        n.bedeutung += glatt(r[2]) === glatt(bed);
        n.lateinOhneLaengen += glatt(r[0] + ' ' + r[1]) === glatt(wort + ' ' + formen);
        n.latein += nurBuchstaben(r[0] + r[1]) === nurBuchstaben(wort + formen);
      }
    }
    console.log(n);
    ok('mindestens 95 % der Zeilen richtig getrennt', n.getrennt / n.erwartet >= 0.95, n.getrennt + '/' + n.erwartet);
  }, { seed: false, nurWennGenannt: true, zeit: 180000 }),

  offline: f(async ({ js, neuLaden }, ok, { serverAus }) => {
    ok('App ist installierbar beschrieben', await js(async () => { const m = await (await fetch('manifest.webmanifest')).json(); const g = await Promise.all(m.icons.map(async i => (await fetch(i.src)).ok)); return m.display === 'standalone' && m.icons.length >= 2 && g.every(Boolean); }));
    await js(async () => { await navigator.serviceWorker.ready; await bis(() => navigator.serviceWorker.controller, 10000); await wait(800); });
    await js(async () => { await gehe('neu'); ablegen([new File(['sed\taber'], 'l.txt')]); await bis(() => $('.foto')); act('erkennen'); await bis(() => $('#neu .t-zeile')); await wait(500); });
    await serverAus();
    await neuLaden();
    ok('App geht ohne Internet auf', await js(() => /Lektion/.test(document.body.textContent) && !!$('.kopf') && getComputedStyle($('.kopf')).display === 'flex'));
    ok('Karten sind da', await js(async () => { await gehe('kartei'); return $$('.lektion').length > 0; }));
    ok('Schrift ist da', await js(async () => { await document.fonts.load('17px "Atkinson Hyperlegible"'); return document.fonts.check('17px "Atkinson Hyperlegible"'); }));
    ok('Lernen geht', await js(async () => { await los(); return !!$('#karte'); }));
  }, { erlaubt: /Failed to load resource|ERR_|FetchEvent/ })
};
