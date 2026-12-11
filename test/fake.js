// Fake Claude runtime for local tests
(function(){
  const q = new URLSearchParams(location.search);
  if (q.get('theme')) document.documentElement.dataset.theme = q.get('theme');
  const errs = [];
  const show = m => { errs.push(m); let d = document.getElementById('__err'); if (!d) { d = document.createElement('pre'); d.id='__err'; d.style.cssText='position:fixed;top:0;left:0;right:0;z-index:99;background:#c00;color:#fff;font:12px monospace;margin:0;padding:6px;white-space:pre-wrap'; document.documentElement.appendChild(d);} d.textContent = errs.join('\n'); };
  window.addEventListener('error', e => show('ERR ' + e.message + ' @' + e.lineno));
  window.addEventListener('unhandledrejection', e => show('REJ ' + (e.reason && (e.reason.stack || e.reason.message || e.reason))));
  if (q.get('noclaude')) return;
  const store = window.__store = { lektionen: new Map(), karten: new Map() }, subs = { lektionen: [], karten: [] };
  const emit = n => { const docs = [...store[n].values()].map(o => ({ id: o.id, data: () => Object.freeze({ ...o }) })); subs[n].forEach(f => f({ docs, metadata: { fromCache: false } })); };
  const ready = (q.get('seed') === '0' ? Promise.resolve() : fetch('beispiel.json').then(r => r.json()).then(d => {
    const t = new Date(); const ds = n => { const x = new Date(); x.setDate(x.getDate()+n); return `${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,'0')}-${String(x.getDate()).padStart(2,'0')}`; };
    d.lektionen.forEach(l => store.lektionen.set(l.id, { ...l }));
    d.karten.forEach(c => store.karten.set(c.id, { ...c, faellig: ds(Math.max(0, c.fach - 2)), richtig: 0, falsch: c.fach === 1 ? 2 : 0 }));
    if (q.get('dup')) [...store.karten.values()].forEach(c => ['x','y'].forEach(k => store.karten.set(c.id + k, { ...c, id: c.id + k, wort: k === 'y' ? c.wort.toUpperCase() : c.wort, pos: c.pos + 100 })));
  }));
  const db = {
    collection(n) { return { onSnapshot(next) { subs[n].push(next); ready.then(() => setTimeout(() => emit(n), 30)); return () => {}; } }; },
    doc(p) { const [n, id] = p.split('/'); return {
      set: async o => { const st = window.__w = window.__w || { now: 0, max: 0, same: 0, open: {} }; if (st.open[p]) st.same++; st.open[p] = 1; st.now++; st.max = Math.max(st.max, st.now); await new Promise(r => setTimeout(r, 40)); st.now--; delete st.open[p]; if (q.get('badwrite') && Math.random() < 2) throw { code: 'denied' }; store[n].set(id, { ...o }); setTimeout(() => emit(n), 5); },
      update: async f => { store[n].set(id, { ...store[n].get(id), ...f }); setTimeout(() => emit(n), 5); },
      delete: async () => { store[n].delete(id); setTimeout(() => emit(n), 5); } }; }
  };
  const sample = async (input, opts = {}) => {
    await new Promise(r => setTimeout(r, +(q.get('slow') || 200)));
    if (opts.images) {
      const imgs = Array.isArray(opts.images) ? opts.images : [opts.images];
      window.__imgCalls = (window.__imgCalls || []).concat(imgs.length);
      if (imgs.length > 4) throw { code: 'image_rejected', message: 'too many images (max 4)' };
      const n = window.__imgCalls.length;
      const t = JSON.stringify(imgs.map((_, k) => ({ wort: q.get('same') ? 'wort_' + (k + 1) : 'wort' + n + '_' + (k + 1), formen: '-i m.', bedeutung: 'Bedeutung', notiz: '' })));
      opts.onText && opts.onText({ text: t.slice(0, 40) });
      return { text: t, truncated: false };
    }
    if (q.get('fail1') && !window.__f1) { window.__f1 = 1; throw { code: 'upstream_error' }; }
    window.__lastInput = input;
    const prompt = input[0].content, ids = [...prompt.matchAll(/id=([^;]+);/g)].map(m => m[1]);
    const last = input[input.length - 1].content;
    if (input.length === 1) { const t = 'Hallo! Los geht es. Was heißt **amicus**? Nenne auch Genitiv und Geschlecht.'; opts.onText && opts.onText({ text: t }); return { text: t }; }
    const tool = opts.tools[0];
    const answered = input.filter(m => m.role === 'user').length - 1;
    const r = tool.execute({ id: ids[answered - 1], richtig: !/weiß nicht/.test(last) });
    const t = (/weiß nicht/.test(last) ? 'Leider falsch. Richtig ist **amicus, amici m.** – der Freund. Denk an *amigo*.' : 'Richtig! **amicus, -i m.**: der Freund.') + '\n\nNächste Frage: Was heißt **laudare**? Mit Stammformen.' + (r.nochOffen === 0 ? '\n\nZusammenfassung: gut gemacht.\n[ENDE]' : '');
    opts.onText && opts.onText({ text: t });
    return { text: t };
  };
  sample.limits = async () => ({ maxPromptBytes: 262144, images: { maxCount: +(new URLSearchParams(location.search).get('max') || 4), maxInputBytes: 20000000, mediaTypes: ['image/jpeg','image/png','image/webp','image/gif'] } });
  const dict = { start: async () => {}, stop: async () => {}, onPartial() {}, onFinal() {}, onState() {} };
  const tts = { speak: async () => {}, stop() {}, onState() {} };
  const caps = { db, sample, dictation: dict, tts };
  window.claude = { use: n => new Promise(r => setTimeout(() => r(caps[n] ?? null), 20)) };
})();
