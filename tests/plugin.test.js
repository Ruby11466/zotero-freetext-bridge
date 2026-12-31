const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

const code = fs.readFileSync(path.join(__dirname, '..', 'plugin.js'), 'utf8');
const source = 'paper.pdf';
const original = Uint8Array.of(1, 2, 3);
const edited = Uint8Array.of(4, 5, 6);
const other = Uint8Array.of(7, 8, 9);

function setup() {
  const files = new Map([[source, original]]);
  const notes = new Map([[10, 'existing']]);
  const item = {
    id: 1, libraryID: 2, library: { filesEditable: true }, attachmentFilename: source,
    isEditable: () => true, getField: () => 'Paper', isStoredFileAttachment: () => true,
    getFilePathAsync: async () => source, attachmentModificationTime: 1000,
    async saveTx() {}
  };
  const plan = { notes: [{ comment: '中文' }, { comment: 'English' }], skipped: 0, serialize: async () => edited };
  const prompt = {
    BUTTON_POS_0: 1, BUTTON_POS_1: 256, BUTTON_POS_2: 65536,
    BUTTON_TITLE_CANCEL: 2, BUTTON_TITLE_IS_STRING: 127, BUTTON_POS_1_DEFAULT: 16777216
  };
  const reader = { itemID: 1, reloads: 0, async reload() { this.reloads++; } };
  const io = {
    async write(p, data) { files.set(p, data); },
    async read(p) { return files.get(p); },
    async remove(p) { files.delete(p); },
    async move(p, to) {
      assert.equal(notes.size, 3);
      files.set(to, files.get(p));
      files.delete(p);
    }
  };
  const Zotero = {
    locale: 'zh-CN', logError() {}, Sync: { Runner: {}, Storage: { Local: {
      SYNC_STATE_IN_CONFLICT: 5, SYNC_STATE_FORCE_DOWNLOAD: 4, SYNC_STATE_TO_DOWNLOAD: 1
    } } },
    File: { pathToFile: p => ({
      path: p, isFile: () => true, isWritable: () => true, isSymlink: () => false, createUnique() {}
    }) },
    Reader: { _readers: [reader] },
    Items: { get: () => item, async erase(ids) { for (const id of ids) notes.delete(id); } },
    Item: class {
      async save() { this.id = notes.size + 20; notes.set(this.id, this.annotationComment); }
    },
    DB: { executeTransaction: fn => fn() },
    Notifier: { Queue: class {}, async commit() {} }
  };
  const env = vm.createContext({ Zotero, IOUtils: io, Services: { prompt },
    PathUtils: { parent: () => '.', join: path.join }, Components: { interfaces: { nsIFile: {} } } });
  vm.runInContext(code + '\nactive = true;', env);
  const convert = () => env.modifyOriginal(item, source, original, plan);
  return { files, notes, item, reader, io, convert, prompt, ask: () => env.ask(null, item, plan, source) };
}

test('only an explicit second confirmation modifies the original', () => {
  for (const [answers, result] of [[[0], 'copy'], [[1], 'cancel'], [[-1], 'cancel'],
    [[2, 0], 'inPlace'], [[2, 1], 'cancel'], [[2, -1], 'cancel']]) {
    const { ask, prompt } = setup();
    let calls = 0;
    prompt.confirmEx = (win, title, info, flags) => {
      assert.equal(Boolean(flags & prompt.BUTTON_POS_1_DEFAULT), ++calls === 2);
      return answers.shift();
    };
    assert.equal(ask(), result);
    assert.equal(answers.length, 0);
  }
});

test('in-place conversion keeps the attachment and existing notes, then reloads it', async () => {
  const { convert, item, files, notes, reader } = setup();
  assert.equal(await convert(), item);
  assert.deepEqual([...files], [[source, edited]]);
  assert.deepEqual([...notes.values()], ['existing', '中文', 'English']);
  assert.equal(reader.reloads, 1);
  assert.equal(item.attachmentSyncState, 'to_upload');
});

test('a locked file rolls back just the newly created notes', async () => {
  const { convert, files, notes, io } = setup();
  io.move = async () => { throw Error('locked'); };
  await assert.rejects(convert(), /locked/);
  assert.deepEqual([...files], [[source, original]]);
  assert.deepEqual([...notes], [[10, 'existing']]);
});

test('do not overwrite a concurrent edit even after staging the document', async () => {
  const { convert, files, notes, io } = setup();
  const write = io.write;
  io.write = async (...args) => { await write(...args); files.set(source, other); };
  await assert.rejects(convert(), /附件已变化/);
  assert.deepEqual([...files], [[source, other]]);
  assert.deepEqual([...notes], [[10, 'existing']]);
});

test('do not change an attachment with a pending sync conflict', async () => {
  const { convert, files, notes, item } = setup();
  item.attachmentSyncState = 5;
  await assert.rejects(convert(), /同步/);
  assert.deepEqual([...files], [[source, original]]);
  assert.equal(notes.size, 1);
});

test('a failed refresh keeps the already saved text and PDF', async () => {
  const { convert, files, notes, reader } = setup();
  reader.reload = async () => { throw Error('closed'); };
  await assert.rejects(convert(), /转换已保存/);
  assert.deepEqual([...files], [[source, edited]]);
  assert.equal(notes.size, 3);
});
