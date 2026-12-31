// PDF operations are independent of the reader and only modify an in-memory copy.
function createBridge(pdf) {
  const { PDFDocument, PDFName, PDFDict, PDFArray, PDFNumber, PDFString, PDFHexString } = pdf;
  const key = PDFName.of;
  const get = (dict, name) => dict.lookup(key(name));
  const string = obj => obj instanceof PDFString || obj instanceof PDFHexString ? obj.decodeText() : '';
  const number = obj => obj instanceof PDFNumber ? obj.asNumber() : undefined;
  const subtype = obj => String(get(obj, 'Subtype'));
  const digits = (n, width) => String(Math.max(0, Math.min(10 ** width - 1, Math.round(n)))).padStart(width, '0');

  function style(dict) {
    const da = string(get(dict, 'DA'));
    const ds = string(get(dict, 'DS'));
    const sizes = [number(get(dict, 'FontSize')), da.match(/([\d.]+)\s+Tf\b/)?.[1],
      ds.match(/([\d.]+)\s*pt\b/i)?.[1]].map(Number);
    const fontSize = sizes.find(n => n >= 1 && n <= 512) || 12;
    let color = ds.match(/(?:^|;)\s*color:\s*(#[a-f\d]{6})\b/i)?.[1] || '#000000';
    const rgb = da.match(/([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+rg\b/);
    const gray = da.match(/([\d.]+)\s+g\b/);
    const channels = rgb ? rgb.slice(1) : gray ? Array(3).fill(gray[1]) : [];
    if (channels.length && channels.every(c => +c >= 0 && +c <= 1)) {
      color = '#' + channels.map(c => Math.round(+c * 255).toString(16).padStart(2, '0')).join('');
    }
    return { fontSize, color: color.toLowerCase() };
  }

  function readBox(dict, pageIndex, page, options) {
    const flags = number(get(dict, 'F')) ?? 0;
    const intent = get(dict, 'IT');
    if (dict.has(key('Zotero:Key')) || string(get(dict, 'NM')).startsWith('Zotero-') ||
        flags & (1 | 2 | 32 | 64 | 128 | 512) || dict.has(key('IRT')) || dict.has(key('CL')) ||
        (intent && String(intent) !== '/FreeText') || (number(get(dict, 'Rotate')) || 0) % 360) return;
    const comment = string(get(dict, 'Contents')).replace(/\r\n?/g, '\n');
    if (!comment.trim() || /[\0\ufffd]/.test(comment)) return;
    const box = get(dict, 'Rect');
    if (!(box instanceof PDFArray) || box.size() !== 4) return;
    const values = [0, 1, 2, 3].map(i => number(box.lookup(i)));
    if (!values.every(Number.isFinite)) return;
    const [a, b, c, d] = values;
    const x = Math.min(a, c), top = Math.max(b, d), right = Math.max(a, c);
    let bottom = Math.min(b, d);
    const crop = page.getCropBox();
    if (right <= x || top <= bottom || x >= crop.x + crop.width || right <= crop.x ||
        top <= crop.y || bottom >= crop.y + crop.height) return;
    const { color, fontSize } = style(dict);
    // Keep the top edge anchored. Allow extra height for Zotero's font and wrapping.
    if (options.measure) {
      const height = options.measure(comment, fontSize, right - x);
      if (Number.isFinite(height)) bottom = Math.min(bottom, Math.max(crop.y, top - height));
    }
    return {
      type: 'text', comment, color, isExternal: false,
      pageLabel: options.labels?.[pageIndex] || String(pageIndex + 1),
      sortIndex: [digits(pageIndex, 5), '000000', digits(crop.y + crop.height - top, 5)].join('|'),
      position: { pageIndex, rects: [[x, bottom, right, top]], fontSize, rotation: 0 }
    };
  }

  async function scan(bytes, options = {}) {
    const doc = await PDFDocument.load(bytes, { updateMetadata: false, throwOnInvalidObject: true });
    for (const [, obj] of doc.context.enumerateIndirectObjects()) {
      if (obj instanceof PDFDict && (obj.has(key('ByteRange')) || String(get(obj, 'Type')) === '/Sig')) {
        throw new Error('Signed PDF');
      }
    }
    const pages = doc.getPages();
    const entries = [];
    const replies = new Set();
    const arrays = new Set();
    for (const [index, page] of pages.entries()) {
      const array = page.node.Annots();
      if (!array) continue;
      if (arrays.has(array)) throw new Error('Shared annotation array');
      arrays.add(array);
      for (let i = 0; i < array.size(); ++i) {
        const obj = array.lookup(i);
        if (!(obj instanceof PDFDict)) continue;
        if (obj.has(key('IRT'))) replies.add(get(obj, 'IRT'));
        entries.push({ obj, array, i, page, index });
      }
    }
    const notes = [], remove = new Set(), popups = new Set();
    let skipped = 0;
    for (const { obj, index, page } of entries) {
      if (subtype(obj) !== '/FreeText') continue;
      const note = !replies.has(obj) && readBox(obj, index, page, options);
      if (!note) { skipped++; continue; }
      notes.push(note);
      remove.add(obj);
      if (obj.has(key('Popup'))) popups.add(get(obj, 'Popup'));
    }
    // Remove only the selected references. Never delete shared objects or resources.
    // A detached object may remain in the serialized PDF. This is not redaction.
    async function serialize() {
      const counts = pages.map(page => page.node.Annots()?.size() || 0);
      for (const { obj, array, i, index } of entries.slice().reverse()) {
        if (remove.has(obj) || (subtype(obj) === '/Popup' &&
            (remove.has(get(obj, 'Parent')) || (popups.has(obj) && !obj.has(key('Parent')))))) {
          array.remove(i);
          counts[index]--;
        }
      }
      const output = await doc.save({ useObjectStreams: false, updateFieldAppearances: false, addDefaultPage: false });
      const check = await PDFDocument.load(output, { updateMetadata: false, throwOnInvalidObject: true });
      if (check.getPageCount() !== pages.length ||
          check.getPages().some((page, i) => (page.node.Annots()?.size() || 0) !== counts[i])) {
        throw new Error('PDF verification failed');
      }
      return output;
    }
    return { notes, skipped, serialize };
  }

  return { scan };
}

if (typeof module !== 'undefined') module.exports = createBridge;
