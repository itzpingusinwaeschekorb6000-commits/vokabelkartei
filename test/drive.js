// Scenario driver
(function(){
  const s = new URLSearchParams(location.search).get('s') || '';
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const $ = q => document.querySelector(q);
  const run = async () => {
    await wait(600);
    if (s === 'lernen') { $('#lern-form button[type=submit]').click(); await wait(300); if (new URLSearchParams(location.search).get('flip')) { $('#karte').click(); await wait(700); } }
    if (s === 'lernend') { $('#lern-form button[type=submit]').click(); await wait(200); for (let i=0;i<40 && $('#karte');i++){ $('#karte').click(); await wait(20); const b = document.querySelector(i%3? '[data-act=gewusst]':'[data-act=nicht]'); b && b.click(); await wait(20);} await wait(300); }
    if (s === 'abfrage') { $('#abfrage-form button[type=submit]').click(); await wait(800); const i = $('#chat-in'); i.value = 'amicus, amici, m. – der Freund'; i.dispatchEvent(new Event('input',{bubbles:true})); $('#chat-form').requestSubmit(); await wait(800); const j = $('#chat-in'); j.value = 'weiß nicht'; j.dispatchEvent(new Event('input',{bubbles:true})); $('#chat-form').requestSubmit(); await wait(800); }
    if (s === 'neu') {
      const cv = document.createElement('canvas'); cv.width = 400; cv.height = 300; const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0,0,400,300); g.fillStyle='#000'; g.font='20px serif'; g.fillText('templum, -i n.   der Tempel', 20, 60); g.fillText('ambulare, ambulo ...  spazieren', 20, 100);
      const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
      const dt = new DataTransfer(); dt.items.add(new File([blob], 'liste.png', { type: 'image/png' }));
      console.log('ABL', !!$('#ablage'), dt.files.length); $('#ablage').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt })); await wait(1500); console.log('FOTOS', document.querySelectorAll('.foto').length);
      await wait(500);
      const n = $('#n-name'); n.value = 'Lektion 2'; n.dispatchEvent(new Event('input',{bubbles:true}));
      $('[data-act=erkennen]').click(); await wait(900);
    }
    const dropN = async (n, total = n) => {
      const dt = new DataTransfer();
      for (let k = 0; k < n; k++) { const cv = document.createElement('canvas'); cv.width = 300; cv.height = 200; const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0,0,300,200); g.fillStyle = '#000'; g.font = '20px serif'; g.fillText('Seite ' + (k+1), 20, 60); dt.items.add(new File([await new Promise(r => cv.toBlob(r, 'image/png'))], 'f' + k + '.png', { type: 'image/png' })); }
      $('#ablage').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
      for (let k = 0; k < 100 && document.querySelectorAll('.foto').length < total; k++) await wait(50);
    };
    const report = tag => console.log(tag, 'calls=' + JSON.stringify(window.__imgCalls || []), 'rows=' + document.querySelectorAll('#neu .t-zeile').length, 'msg=' + (document.querySelector('#neu .meldung:not(.gut)')?.textContent || '-'));
    const waitIdle = async () => { for (let k = 0; k < 200 && document.querySelector('.spinner'); k++) await wait(50); await wait(200); };
    if (s === 'neu5') { await dropN(5); $('[data-act=erkennen]').click(); await wait(300); await waitIdle(); report('NEU5'); }
    if (s === 'neu4plus1') { await dropN(4); $('[data-act=erkennen]').click(); await wait(300); await waitIdle(); report('NACH4'); await dropN(1, 5); $('[data-act=erkennen]').click(); await wait(300); await waitIdle(); report('NACH5'); }
    if (s === 'edit') { document.querySelector('[data-act=l-edit]').click(); await wait(300); }
    if (s === 'save') { /* neu + speichern */
      location.hash = 'neu'; await wait(300); $('[data-act=n-zeile]').click(); await wait(50);
      const ins = document.querySelectorAll('#neu .t-zeile input'); const v = ['templum','-i n.','der Tempel','']; ins.forEach((x,k)=>{ x.value=v[k]; x.dispatchEvent(new Event('input',{bubbles:true})); });
      const n = $('#n-name'); n.value = 'Lektion 2'; n.dispatchEvent(new Event('input',{bubbles:true}));
      $('[data-act=n-speichern]').click(); await wait(800);
    }
    document.title = 'DONE';
  };
  if (document.readyState === 'complete') run(); else addEventListener('load', run);
})();
