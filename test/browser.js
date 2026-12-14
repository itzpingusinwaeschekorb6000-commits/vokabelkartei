import { faelle } from './faelle.js';
import { sleep, starte } from './harness.js';

const { seite, serverAus, zu } = await starte();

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
  await zu();
}
console.log(`\nBrowser: ${gut} gut, ${schlecht} schlecht`);
process.exit(schlecht ? 1 : 0);
