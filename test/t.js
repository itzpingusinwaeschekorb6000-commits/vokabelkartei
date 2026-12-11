(function(){
  const q = new URLSearchParams(location.search), s = q.get('t'); if (!s) return;
  const wait = ms => new Promise(r => setTimeout(r, ms)), $ = x => document.querySelector(x);
  const ok = (n, c, info='') => console.log((c ? 'PASS ' : 'FAIL ') + n + (info !== '' ? ' [' + info + ']' : ''));
  const ds = n => { const x = new Date(); x.setDate(x.getDate()+n); return `${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,'0')}-${String(x.getDate()).padStart(2,'0')}`; };
  const type = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
  const act = a => { const b = $(`section:not([hidden]) [data-act="${a}"]`) || $(`[data-act="${a}"]`); if (b) b.click(); return !!b; };
  const K = id => window.__store.karten.get(id);
  const wort = () => $('#karte .vorn .k-wort')?.textContent.toLowerCase();
  const los = async () => { location.hash = 'lernen'; await wait(150); $('input[name=dir][value=fd]').click(); $('#lern-form button[type=submit]').click(); await wait(80); };
  const bew = async a => { $('#karte').click(); await wait(10); act(a); await wait(25); };
  const drop = async n => { const dt = new DataTransfer(); for (let k=0;k<n;k++){ const c=document.createElement('canvas'); c.width=60;c.height=40; dt.items.add(new File([await new Promise(r=>c.toBlob(r,'image/png'))],'f'+k+'.png',{type:'image/png'})); } const b4=document.querySelectorAll('.foto').length; $('#ablage').dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:dt})); for(let k=0;k<80&&document.querySelectorAll('.foto').length<b4+n;k++) await wait(40); };
  const T = {
    async nicht() {
      const vor = new Map([...window.__store.karten].map(([k,v])=>[k,{...v}]));
      await los(); const w = wort(), id = [...vor.values()].find(c => c.wort.toLowerCase() === w && c.sprache==='la').id;
      const t0 = $('.fortschritt').textContent, b0 = $('.fbalken span').style.width; await bew('nicht');
      ok('Nicht gewusst: Balken bleibt stehen', $('.fbalken span').style.width === b0, b0 + ' -> ' + $('.fbalken span').style.width);
      ok('Nicht gewusst: Karte bleibt heute fällig, Fach 1', K(id).fach===1 && K(id).faellig===ds(0), K(id).fach+' '+K(id).faellig);
      ok('Nicht gewusst: richtig zählt nicht hoch', K(id).richtig === vor.get(id).richtig);
      let wieder = 0, seen = {}, n=0; while ($('#karte') && n++ < 60) { const x = wort(); seen[x]=(seen[x]||0)+1; if (x===w) wieder++; await bew('gewusst'); }
      ok('Nicht gewusste Karte kommt in der Runde wieder', wieder === 1, wieder);
      ok('Gewusste Karten kommen nicht wieder', Object.values(seen).every(v=>v===1));
      ok('Vorher nicht gewusst, dann gewusst: bleibt Fach 1, morgen', K(id).fach===1 && K(id).faellig===ds(1), K(id).fach+' '+K(id).faellig);
      const g = [...vor.values()].filter(c=>c.sprache==='la'&&c.id!==id&&c.faellig<=ds(0)); ok('Gewusst: ein Fach weiter', g.every(c=>K(c.id).fach===Math.min(5,c.fach+1)&&K(c.id).faellig>ds(0)));
      ok('Ende zeigt die nicht gewusste Karte', ($('.wortliste')?.textContent||'').toLowerCase().includes(w));
    },
    async undo() { const vor = new Map([...window.__store.karten].map(([k,v])=>[k,{...v}])); await los(); const t=$('.fortschritt').textContent; await bew('nicht'); await bew('gewusst'); await bew('nicht'); act('undo'); await wait(20); act('undo'); await wait(20); act('undo'); await wait(80);
      ok('Zurücknehmen stellt alles wieder her', [...vor].every(([k,v])=>['fach','faellig','richtig','falsch'].every(f=>K(k)[f]===v[f]))); ok('Zurücknehmen: Anzeige', $('.fortschritt').textContent===t); },
    async beenden() { await los(); await bew('nicht'); await bew('gewusst'); act('lern-ende'); await wait(50); ok('Beenden: 1 von 2', /1 von 2/.test($('.ergebnis .gross').textContent), $('.ergebnis .gross').textContent); act('lern-nochmal'); await wait(30); ok('Falsche nochmal üben startet', !!$('#karte')); },
    async dup() {
      await los(); const seen = {}; let n=0; while ($('#karte') && n++ < 80) { const x = wort(); seen[x]=(seen[x]||0)+1; await bew('gewusst'); }
      ok('Doppelte: jedes Wort nur einmal pro Runde', Object.values(seen).every(v=>v===1), JSON.stringify(seen));
      act('lern-neu'); await wait(80); ok('Doppelte: danach nichts mehr fällig', $('#lern-start').disabled, $('#lern-start').textContent);
      location.hash='abfrage'; await wait(80); $('#abfrage-form button[type=submit]').click(); await wait(600);
      const ids=[...window.__lastInput[0].content.matchAll(/Wort: ([^;]+);/g)].map(m=>m[1].toLowerCase()); ok('Abfrage: kein Wort doppelt', new Set(ids).size===ids.length, ids.length+'/'+new Set(ids).size);
    },
    async merge() { location.hash='kartei'; await wait(100); const n=window.__store.karten.size; const b=$('[data-act="l-doppelt"]'); ok('Knopf für doppelte Karten da', !!b, b?.textContent); if(!b) return; const lid=b.closest('[data-lid]').dataset.lid; b.click(); await wait(20); ok('Erst nach Bestätigung', window.__store.karten.size===n); $(`[data-lid="${lid}"] [data-act="l-doppelt"]`).click(); await wait(1500); const c=[...window.__store.karten.values()].filter(x=>x.lektion===lid); const u=new Set(c.map(x=>x.wort.toLowerCase()+x.bedeutung)); ok('Doppelte entfernt', c.length===u.size&&n>window.__store.karten.size, n+' -> '+window.__store.karten.size); ok('Knopf weg', !$(`[data-lid="${lid}"] [data-act="l-doppelt"]`)); },
    async editor() { location.hash='kartei'; await wait(50); act('l-edit'); await wait(50); type($('#e-name'),'Umbenannt'); location.hash='neu'; await wait(50); act('n-zeile'); await wait(50); type($('#neu .t-zeile input'),'templum'); type($('#n-name'),'Zzz'); act('n-speichern'); await wait(500); location.hash='kartei'; await wait(150); ok('Neue Lektion sichtbar trotz offenem Editor', /Zzz/.test($('#lektionen').textContent)); ok('Editor-Eingabe bleibt', $('#e-name')?.value==='Umbenannt'); },
    async drop() { location.hash='neu'; await wait(80); const f=k=>{const e=new DragEvent(k,{bubbles:true,cancelable:true,dataTransfer:new DataTransfer()}); document.body.dispatchEvent(e); return e.defaultPrevented;}; ok('Datei neben der Ablage öffnet nicht die Seite', f('dragover')&&f('drop')); },
    async chat() { location.hash='abfrage'; await wait(80); $('#abfrage-form button[type=submit]').click(); await wait(600); const i=$('#chat-in'); type(i,'meine antwort'); $('#chat-form').requestSubmit(); await wait(700); ok('Getippter Text verschwindet nicht nach Fehler', $('#chat-in').value==='meine antwort'||/meine antwort/.test($('#verlauf').textContent)); ok('Prompt nicht verändert', !/meine antwort/.test(window.__lastInput[0].content)); },
    async chatneu() { location.hash='abfrage'; await wait(80); $('input[name=anzahl][value="10"]').click(); $('#abfrage-form button[type=submit]').click(); await wait(500); for(let k=0;k<12;k++){ type($('#chat-in'),'x'); $('#chat-form').requestSubmit(); await wait(300);} ok('Abfrage fertig', !!$('.ergebnis')); location.hash='kartei'; await wait(80); act('abfrage-start'); await wait(100); ok('Live-Abfrage aus der Kartei startet neu', !!$('#abfrage-form')); },
    async foto() { location.hash='neu'; await wait(80); await drop(2); act('erkennen'); await wait(700); const a=document.querySelectorAll('#neu .t-zeile').length; await drop(2); act('erkennen'); await wait(700); const b=document.querySelectorAll('#neu .t-zeile').length; ok('Gleiche Fotos nochmal: keine doppelten Zeilen', a===2&&b===2, a+' -> '+b); type($('#n-name'),'L'); act('n-speichern'); await wait(400); location.hash='neu'; await wait(60); const sel=$('#n-lek'); ok('x',true); const o=[...$('#n-lek').options].find(x=>x.text==='L'); $('#n-lek').value=o.value; $('#n-lek').dispatchEvent(new Event('change',{bubbles:true})); await wait(40); await drop(2); act('erkennen'); await wait(700); act('n-speichern'); await wait(500); const c=[...window.__store.karten.values()].filter(x=>x.lektion===o.value); ok('In gleiche Lektion: keine doppelten Karten', c.length===2, c.length); },
    async lesen() { location.hash='neu'; await wait(80); act('n-zeile'); await wait(30); type($('#neu .t-zeile input'),'abc'); await drop(1); act('erkennen'); await wait(150); ok('Speichern gesperrt während Claude liest', $('[data-act="n-speichern"]').disabled); type($('#neu .t-zeile input'),'abcd'); ok('… auch nach Tippen', $('[data-act="n-speichern"]').disabled); },
    async tempo() { location.hash='neu'; await wait(80); for(let k=0;k<40;k++) act('n-zeile'); await wait(50); document.querySelectorAll('#neu .t-zeile').forEach((z,k)=>type(z.querySelector('input'),'w'+k)); type($('#n-name'),'Viele'); const t=performance.now(); act('n-speichern'); for(let k=0;k<200&&[...window.__store.karten.values()].filter(c=>/^w\d/.test(c.wort)).length<40;k++) await wait(20); const ms=Math.round(performance.now()-t); ok('40 Karten speichern schneller als nacheinander (1600 ms)', ms<900, ms+' ms, max '+window.__w.max+' gleichzeitig'); ok('nie zwei Schreibvorgänge pro Karte', window.__w.same===0); },
    async karte() { await los(); $('#karte').click(); await wait(800); const w=$('.hinten .k-wort').getBoundingClientRect(), f=$('.hinten .k-formen')?.getBoundingClientRect(), b=$('.hinten .k-bed').getBoundingClientRect(); ok('Formen stehen unter dem Wort', f && f.top>=w.bottom-1, f&&(Math.round(w.bottom)+' / '+Math.round(f.top))); ok('Bedeutung steht unter den Formen', f && b.top>=f.bottom-1); },
    async speicherfehler() { location.hash='neu'; await wait(80); act('n-zeile'); await wait(30); type($('#neu .t-zeile input'),'geist'); type($('#n-name'),'Geist'); act('n-speichern'); await wait(900); location.hash='kartei'; await wait(200); ok('Nicht gespeicherte Lektion wird nicht als gespeichert gezeigt', !/Geist/.test($('#lektionen').textContent)); },
  };
  addEventListener('load', async () => { await wait(500); try { await T[s](); } catch (e) { console.log('FAIL ' + s + ' Ausnahme ' + (e.stack||e)); } console.log('ENDE'); });
})();
