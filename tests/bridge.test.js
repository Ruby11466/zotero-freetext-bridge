const { test } = require('node:test');
const assert = require('node:assert/strict');
const lib = require('../vendor/pdf-lib.min.js');
const { scan } = require('../bridge.js')(lib);
const { PDFDocument, PDFName, PDFHexString, PDFString } = lib;
const name = PDFName.of;

async function sample(signed = false) {
  const doc = await PDFDocument.create();
  const ctx = doc.context;
  const page = doc.addPage([440, 600]);
  function add(page, fields) {
    const dict = ctx.obj({ Type: 'Annot', Subtype: 'FreeText', F: 4, Rect: [12, 315, 80, 360],
      DA: PDFString.of('0 0.5 1 rg /F0 6.35 Tf'), Contents: PDFHexString.fromText('页边\r\nNotes'), ...fields });
    const ref = ctx.register(dict);
    page.node.addAnnot(ref);
    return ref;
  }
  const first = add(page, { NM: PDFString.of('other-app') });
  const popup = add(page, { Subtype: 'Popup', Parent: first });
  ctx.lookup(first).set(name('Popup'), popup);
  add(page, { Subtype: 'Highlight' });
  add(page, { Subtype: 'Link' });
  add(page, { NM: PDFString.of('Zotero-ABCDEFGH') });
  add(page, { 'Zotero:Key': PDFString.of('ABCDEFGH') });
  add(page, { F: 128 });
  add(page, { F: 2 });
  add(page, { Rotate: 90 });
  add(page, { IT: 'FreeTextCallout' });
  add(page, { Rect: [20, 0, 20, 5] });
  add(page, { Contents: PDFString.of('') });
  const thread = add(page, {});
  add(page, { Subtype: 'Text', IRT: thread });
  const second = doc.addPage([440, 600]);
  add(second, { Rect: [100, 50, 10, 20], DA: PDFString.of(''), DS: PDFString.of('font: Arial 8.5pt; color: #003C78') });
  if (signed) doc.catalog.set(name('Signature'), ctx.register(ctx.obj({ Type: 'Sig', ByteRange: [0, 10] })));
  return doc.save();
}

test('converts editable boxes, keeps other annotation types and skips protected or unsafe boxes', async () => {
  const input = await sample();
  const before = input.slice();
  const plan = await scan(input, { labels: ['i', 'ii'] });
  assert.equal(plan.notes.length, 2);
  assert.equal(plan.skipped, 9);
  const [first, second] = plan.notes;
  assert.equal(first.type, 'text');
  assert.equal(first.isExternal, false);
  assert.equal(first.comment, '页边\nNotes');
  assert.equal(first.color, '#0080ff');
  assert.equal(first.position.fontSize, 6.35);
  assert.equal(second.color, '#003c78');
  assert.equal(second.pageLabel, 'ii');
  assert.deepEqual(second.position, { pageIndex: 1, rects: [[10, 20, 100, 50]], rotation: 0, fontSize: 8.5 });
  const output = await plan.serialize();
  assert.deepEqual(input, before);
  const again = await scan(output);
  assert.equal(again.notes.length, 0);
  assert.equal(again.skipped, 9);
  const check = await PDFDocument.load(output);
  const types = check.getPage(0).node.Annots().asArray().map(r => String(check.context.lookup(r).get(name('Subtype'))));
  assert.deepEqual(types, ['/Highlight', '/Link', ...Array(9).fill('/FreeText'), '/Text']);
});

test('wrap height can expand downwards without moving the top left anchor', async () => {
  const plan = await scan(await sample(), { measure: () => 52 });
  assert.deepEqual(plan.notes[0].position.rects, [[12, 308, 80, 360]]);
  assert.deepEqual(plan.notes[1].position.rects, [[10, 0, 100, 50]]);
});

test('fails closed on signatures and invalid input', async () => {
  await assert.rejects(scan(await sample(true)), /Signed PDF/);
  await assert.rejects(scan(new Uint8Array([1, 2, 3])));
});
