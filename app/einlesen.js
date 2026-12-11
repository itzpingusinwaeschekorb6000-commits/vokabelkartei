/* Liest Fotos, PDF-, Word- und Textdateien auf dem Gerät. Nichts wird hochgeladen.
   Die großen Programmteile dafür (vendor/) lädt der Browser erst beim ersten Einlesen. */
import { balkenWeg, pdfZeilen, textZeilen, vokabeln, zeilenBilden } from './vokabeln.js';

const ort = p => new URL('vendor/' + p, import.meta.url).href;
/* Latein: Deutsch liest die Buchstaben, Maori kennt die Längenzeichen (siehe laengen() in vokabeln.js). */
const MODELLE = { la: ['deu', 'mri'], en: ['eng+deu'] };
const SEITEN = 40; // mehr Seiten einer PDF liest die App nicht

export function oeffneLeser({ sprache, melde = () => {} }) {
  const arbeiter = [], anteil = {};
  let geschlossen = false, bereit = null;

  async function starte() {
    melde('Texterkennung wird geladen …');
    const { default: T } = await import(ort('tesseract/tesseract.esm.min.js'));
    return Promise.all(MODELLE[sprache].map(async m => {
      const w = await T.createWorker(m.split('+'), 1, {
        workerPath: ort('tesseract/worker.min.js'), workerBlobURL: false, corePath: ort('tesseract'), langPath: ort('tesseract'), cacheMethod: 'none',
        errorHandler: () => {}, // der Fehler kommt schon über das Versprechen an
        logger: l => {
          if (l.status !== 'recognizing text') return;
          anteil[m] = l.progress;
          melde(`Liest … ${Math.round(100 * Math.min(...MODELLE[sprache].map(x => anteil[x] || 0)))} %`);
        }
      });
      arbeiter.push(w);
      if (geschlossen) { w.terminate(); throw new Error('abgebrochen'); } // beendeter Arbeiter nimmt nichts mehr an
      await w.setParameters({ tessedit_pageseg_mode: '4' }); // eine Spalte, Zeilen bleiben ganz
      return w;
    }));
  }
  async function lesen(canvas) {
    const ctx = canvas.getContext('2d'), bild = ctx.getImageData(0, 0, canvas.width, canvas.height);
    balkenWeg(bild.data, canvas.width, canvas.height);
    ctx.putImageData(bild, 0, 0);
    const ws = await (bereit ??= starte());
    for (const m in anteil) anteil[m] = 0;
    const [a, b] = await Promise.all(ws.map(async w => {
      const { data } = await w.recognize(canvas, {}, { text: false, blocks: true });
      return (data.blocks || []).flatMap(x => x.paragraphs).flatMap(x => x.lines)
        .map(z => ({ y0: z.bbox.y0, y1: z.bbox.y1, w: z.words.map(v => ({ t: v.text, x0: v.bbox.x0, x1: v.bbox.x1 })) }));
    }));
    return zeilenBilden(a, b);
  }
  async function foto(blob) {
    const bmp = await createImageBitmap(blob), canvas = document.createElement('canvas');
    canvas.width = bmp.width; canvas.height = bmp.height;
    canvas.getContext('2d', { willReadFrequently: true }).drawImage(bmp, 0, 0);
    bmp.close?.();
    return lesen(canvas);
  }
  async function pdf(blob) {
    melde('PDF wird gelesen …');
    const lib = await import(ort('pdf/pdf.min.mjs'));
    lib.GlobalWorkerOptions.workerSrc = ort('pdf/pdf.worker.min.mjs');
    const doc = await lib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), wasmUrl: ort('pdf/wasm/'), isEvalSupported: false, verbosity: 0 }).promise;
    const zeilen = [];
    for (let n = 1; n <= Math.min(doc.numPages, SEITEN) && !geschlossen; n++) {
      const seite = await doc.getPage(n), { items } = await seite.getTextContent();
      if (items.map(i => i.str || '').join('').trim().length > 20) { zeilen.push(...zeilenBilden(pdfZeilen(items))); continue; }
      const eins = seite.getViewport({ scale: 1 }), viewport = seite.getViewport({ scale: Math.min(4, 2000 / Math.max(eins.width, eins.height)) }); // eingescannte Seite
      const canvas = document.createElement('canvas');
      canvas.width = viewport.width; canvas.height = viewport.height;
      await seite.render({ canvas, viewport }).promise;
      zeilen.push(...await lesen(canvas));
    }
    doc.destroy?.();
    return zeilen;
  }
  async function word(blob) {
    const { unzipSync, strFromU8 } = await import(ort('fflate.js'));
    const teil = 'word/document.xml', zip = unzipSync(new Uint8Array(await blob.arrayBuffer()), { filter: f => f.name === teil && f.originalSize < 3e7 });
    const xml = new DOMParser().parseFromString(strFromU8(zip[teil]), 'application/xml');
    const text = el => [...el.childNodes].map(k => k.localName === 't' ? k.textContent : k.localName === 'tab' ? '\t' : k.localName === 'br' ? ' ' : text(k)).join('');
    const zeilen = [];
    (function geh(el) {
      for (const k of el.children) {
        if (k.localName === 'tr') zeilen.push([...k.children].filter(c => c.localName === 'tc').map(c => [...c.children].filter(x => x.localName === 'p').map(text).join(' ').trim()).join('\t'));
        else if (k.localName === 'p') zeilen.push(text(k));
        else geh(k);
      }
    })(xml.documentElement);
    return textZeilen(zeilen.join('\n'));
  }
  return {
    async lies(blob, name = '') {
      const art = name.split('.').pop().toLowerCase();
      const zeilen = art === 'pdf' ? await pdf(blob) : art === 'docx' ? await word(blob)
        : ['txt', 'csv', 'tsv', 'md'].includes(art) ? textZeilen(await blob.text()) : await foto(blob);
      return vokabeln(zeilen, sprache);
    },
    zu() { geschlossen = true; arbeiter.splice(0).forEach(w => w.terminate()); }
  };
}
