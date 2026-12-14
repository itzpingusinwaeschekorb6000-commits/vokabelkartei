export default async ({ js, bild, notiz }) => {
  notiz('Feature: lernen.md, Einstieg: Reiter „Lernen“ + Startknopf');
  const vorher = await js(async () => {
    await los();
    const w = wort(), k = (await alle('karten')).find(c => c.wort.toLowerCase() === w);
    return { w, id: k.id, fach: k.fach };
  });
  notiz(`Erste Karte: ${vorher.w} (${vorher.id}), Fach ${vorher.fach}`);
  await bild('1-karte-vorn');
  await js(async () => { $('#karte').click(); await wait(500); });
  await bild('2-karte-umgedreht');
  const nachher = await js(async id => { act('gewusst'); await wait(300); return { k: await K(id), heute: ds(0) }; }, vorher.id);
  notiz(`Nach „Gewusst“: Fach ${nachher.k.fach}, fällig ${nachher.k.faellig} (heute ${nachher.heute})`);
  if (nachher.k.fach !== Math.min(5, vorher.fach + 1) || !(nachher.k.faellig > nachher.heute)) throw new Error('Gewusst: Fach oder Datum falsch');
  const zweite = await js(async () => { const w = wort(); const k = (await alle('karten')).find(c => c.wort.toLowerCase() === w); $('#karte').click(); await wait(20); act('nicht'); await wait(300); return { w, k: await K(k.id), heute: ds(0) }; });
  notiz(`Nach „Nicht gewusst“ (${zweite.w}): Fach ${zweite.k.fach}, fällig ${zweite.k.faellig}`);
  if (zweite.k.fach !== 1 || zweite.k.faellig !== zweite.heute) throw new Error('Nicht gewusst: Fach oder Datum falsch');
  await bild('3-nach-bewertung');
};
