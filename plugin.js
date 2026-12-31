const inFlight = new Set();
let ready = false, active = false, bridge;
const t = (zh, en) => String(Zotero.locale).toLowerCase().startsWith('zh') ? zh : en;
const title = () => t('文本框转换', 'FreeText Bridge');

function layout(reader) {
  const win = reader._internalReader?._primaryView?._iframeWindow;
  const doc = win?.document;
  if (!doc?.body) return {};
  const field = doc.createElement('textarea');
  field.className = 'textAnnotation';
  field.tabIndex = -1;
  field.setAttribute('aria-hidden', 'true');
  field.style.cssText = 'position:fixed;visibility:hidden;left:0;top:0;height:0;min-height:0;padding:0;border:0;overflow:hidden';
  field.style.fontFamily = reader._iframeWindow?.computedFontFamily || 'sans-serif';
  doc.body.appendChild(field);
  return {
    labels: win.PDFViewerApplication?.pdfViewer?._pageLabels,
    measure(text, size, width) {
      field.style.fontSize = (size * 4) + 'px';
      field.style.width = (width * 4) + 'px';
      field.value = text;
      return (field.scrollHeight + 1) / 4;
    },
    close() { field.remove(); }
  };
}

function copyTitle(item) {
  const name = item.getField('title') || 'PDF';
  return name + t('（可编辑文本框）', ' (editable text boxes)');
}

function ask(win, item, plan, path) {
  const ps = Services.prompt;
  const n = plan.notes.length, s = plan.skipped;
  const name = item.getField('title') || item.attachmentFilename;
  const info = t(
    '“' + name + '”\n可转换 ' + n + ' 个文本框，跳过 ' + s + ' 个。\n\n' +
    '生成副本：保留原文件，在新附件里编辑。\n直接修改原文件：在当前附件里编辑，不生成副本。\n\n' +
    '字体和换行可能略有变化。转换结果遵循 Zotero 的同步设置。',
    '“' + name + '”\n' + n + ' convertible text boxes, ' + s + ' skipped.\n\n' +
    'Create a copy to keep the original, or modify this PDF without adding another attachment.\n\n' +
    'Fonts and wrapping may change. Zotero sync settings apply.'
  );
  const buttons = ps.BUTTON_POS_0 * ps.BUTTON_TITLE_IS_STRING + ps.BUTTON_POS_1 * ps.BUTTON_TITLE_CANCEL;
  const choice = ps.confirmEx(win, title(), info, buttons + ps.BUTTON_POS_2 * ps.BUTTON_TITLE_IS_STRING,
    t('生成副本', 'Create copy'), null, t('直接修改原文件', 'Modify original'), null, {});
  if (choice === 0) return 'copy';
  if (choice !== 2) return 'cancel';
  const target = item.isStoredFileAttachment() ? item.attachmentFilename : path;
  const warning = t(
    '确认修改“' + name + '”吗？\n' + target + '\n\n' +
    '这 ' + n + ' 个文本框会从 PDF 移到 Zotero 批注库，不保留原件副本。已有批注仍保留。\n\n' +
    '用其他软件直接打开此文件将看不到转换后的文字。分享时请从 Zotero 导出带批注的 PDF。',
    'Modify “' + name + '”?\n' + target + '\n\n' +
    'Move ' + n + ' text boxes from the PDF into Zotero’s database without keeping a backup. Existing annotations stay in place.\n\n' +
    'Other PDF viewers will no longer show the converted text. To share it, export the PDF with annotations from Zotero.'
  );
  return ps.confirmEx(win, title(), warning, buttons + ps.BUTTON_POS_1_DEFAULT,
    t('确认修改', 'Modify PDF'), null, null, null, {}) === 0 ? 'inPlace' : 'cancel';
}

async function makeCopy(source, plan) {
  const bytes = await plan.serialize();
  const temp = PathUtils.join(PathUtils.tempDir, 'freetext-' + Zotero.Utilities.generateObjectKey() + '.pdf');
  const base = Zotero.File.getValidFileName(source.attachmentFilename.replace(/\.pdf$/i, '').slice(0, 90)) || 'PDF';
  let copy;
  await IOUtils.write(temp, bytes, { noOverwrite: true });
  try {
    copy = await Zotero.Attachments.importFromFile({
      file: temp, fileBaseName: base + '-editable', title: copyTitle(source), contentType: 'application/pdf',
      libraryID: source.libraryID, parentItemID: source.parentID || undefined,
      collections: source.parentID ? undefined : source.getCollections()
    });
  } finally {
    await IOUtils.remove(temp, { ignoreAbsent: true }).catch(e => Zotero.logError(e));
  }
  try {
    // Embedded highlights and other external comments are already in the PDF.
    // Import them read-only. Copy only annotations that live in Zotero's database.
    await Zotero.PDFWorker.import(copy.id, true);
    const internal = source.getAnnotations().filter(a => !a.annotationIsExternal)
      .map(a => Zotero.Annotations.toJSONSync(a));
    const queue = new Zotero.Notifier.Queue();
    try {
      for (const note of internal.concat(plan.notes)) {
        let key;
        do { key = Zotero.Utilities.generateObjectKey(); }
        while (Zotero.Items.getByLibraryAndKey(copy.libraryID, key));
        const saved = await Zotero.Annotations.saveFromJSON(copy, {
          ...note, key, isExternal: false
        }, { notifierQueue: queue });
        if (saved.parentID !== copy.id || saved.annotationIsExternal ||
            (note.type === 'text' && saved.annotationComment !== note.comment)) {
          throw new Error('Could not verify saved annotation');
        }
      }
    } finally {
      await Zotero.Notifier.commit(queue);
    }
    return copy;
  } catch (e) {
    // An incomplete new attachment must not replace or modify the source.
    if (copy.id && copy.id !== source.id) await copy.eraseTx();
    throw e;
  }
}

function sameBytes(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

class ConversionError extends Error {}

async function checkSource(item, path, original) {
  const storage = Zotero.Sync.Storage.Local;
  if (Zotero.Sync.Runner.syncInProgress || (item.isStoredFileAttachment() &&
      [storage.SYNC_STATE_TO_DOWNLOAD, storage.SYNC_STATE_FORCE_DOWNLOAD,
        storage.SYNC_STATE_IN_CONFLICT].includes(item.attachmentSyncState))) {
    throw new ConversionError(t('请先完成 Zotero 同步并解决文件冲突，再重试。',
      'Finish syncing and resolve any file conflicts before retrying.'));
  }
  const file = Zotero.File.pathToFile(path);
  if (file.isSymlink() || !file.isFile() || !file.isWritable()) {
    throw new ConversionError(t('原文件为只读、符号链接或不可用。请检查文件，或选择“生成副本”。',
      'The original is read-only, a symbolic link or unavailable. Check the file or choose Create copy.'));
  }
  if (!active || item.deleted || !item.isEditable() || !item.library.filesEditable ||
      Zotero.Items.get(item.id) !== item || await item.getFilePathAsync() !== path ||
      !sameBytes(original, await IOUtils.read(path))) {
    throw new ConversionError(t('附件已变化，已停止转换。请重新打开 PDF 再试。',
      'The attachment changed. Reopen the PDF before retrying.'));
  }
}

// Commit the text before removing it from the PDF. Keep existing annotation IDs,
// including embedded highlights, completely out of this batch.
async function addTextBoxes(item, notes, queue) {
  const added = [];
  await Zotero.DB.executeTransaction(async () => {
    for (const note of notes) {
      const box = new Zotero.Item('annotation');
      box.libraryID = item.libraryID;
      box.parentID = item.id;
      box.annotationType = 'text';
      box.annotationIsExternal = false;
      box.annotationComment = note.comment;
      box.annotationColor = note.color;
      box.annotationPageLabel = note.pageLabel;
      box.annotationSortIndex = note.sortIndex;
      box.annotationPosition = JSON.stringify(note.position);
      await box.save({ notifierQueue: queue, skipSelect: true });
      if (!box.id || box.parentID !== item.id || box.annotationIsExternal ||
          box.annotationComment !== note.comment) throw new Error('Could not save text box');
      added.push(box.id);
    }
  });
  return added;
}

async function modifyOriginal(item, path, original, plan) {
  const bytes = await plan.serialize();
  await checkSource(item, path, original);
  const stage = Zotero.File.pathToFile(PathUtils.join(PathUtils.parent(path), '.ftb.tmp'));
  stage.createUnique(Components.interfaces.nsIFile.NORMAL_FILE_TYPE, 0o600);
  const temp = stage.path;
  const queue = new Zotero.Notifier.Queue();
  let added, staged = true, replacing = false;
  try {
    // Stage and verify in the same directory so replacement is a single rename.
    await IOUtils.write(temp, bytes, { flush: true });
    if (!sameBytes(bytes, await IOUtils.read(temp))) throw new Error('Staging failed');
    added = await addTextBoxes(item, plan.notes, queue);
    await checkSource(item, path, original);
    replacing = true;
    await IOUtils.move(temp, path);
    staged = false;
  } catch (e) {
    if (added) {
      try {
        // Never discard the saved text if a failed replacement left the file uncertain.
        if (replacing && !sameBytes(original, await IOUtils.read(path))) throw e;
        await Zotero.Items.erase(added, { notifierQueue: queue });
      } catch (rollbackError) {
        Zotero.logError(rollbackError);
        await Zotero.Notifier.commit(queue).catch(err => Zotero.logError(err));
        throw new ConversionError(t('无法确认文件状态。请先检查当前 PDF 和已保存的批注，不要重复转换。',
          'Could not verify the file. Inspect the PDF and saved annotations before retrying.'));
      }
    }
    throw e;
  } finally {
    if (staged) await IOUtils.remove(temp, { ignoreAbsent: true }).catch(e => Zotero.logError(e));
  }

  // The PDF and the text are now saved. A refresh failure must not undo either.
  let warning = false;
  const report = e => { warning = true; Zotero.logError(e); };
  try {
    item.attachmentLastProcessedModificationTime = Math.floor((await item.attachmentModificationTime) / 1000);
    if (item.isStoredFileAttachment()) item.attachmentSyncState = 'to_upload';
    await item.saveTx({ skipAll: true });
  } catch (e) { report(e); }
  try { await Zotero.Notifier.commit(queue); } catch (e) { report(e); }
  for (const reader of Zotero.Reader._readers.slice()) {
    if (reader.itemID !== item.id) continue;
    try { await reader.reload(); } catch (e) { report(e); }
  }
  if (warning) throw new ConversionError(t(
    '转换已保存，但未能完成刷新或同步标记。请重新打开 PDF 并检查同步状态，无需再次转换。',
    'Conversion saved. Reopen the PDF and check sync status. No need to convert again.'));
  return item;
}

async function convert(reader, choose = ask) {
  const win = reader._window || Zotero.getMainWindow();
  const itemID = reader.itemID;
  if (inFlight.has(itemID)) return;
  inFlight.add(itemID);
  const alert = msg => Services.prompt.alert(win, title(), msg);
  try {
    const item = itemID && Zotero.Items.get(itemID);
    if (!item || !item.isPDFAttachment() || item.deleted || !item.library.editable || !item.library.filesEditable) {
      return alert(t('请打开可写文献库中已保存的 PDF。', 'Open a saved PDF in a library with file editing permission.'));
    }
    const path = await item.getFilePathAsync();
    if (!path) return alert(t('请先下载 PDF 附件。', 'Download the PDF attachment first.'));
    if (!bridge) bridge = createBridge(loadPDFLibrary());
    const original = new Uint8Array(await IOUtils.read(path));
    let plan;
    const view = layout(reader);
    try {
      plan = await bridge.scan(original, view);
    } finally {
      view.close?.();
    }
    if (!active) return;
    if (!plan.notes.length) {
      return alert(t(
        '没有可转换的外部文本框。跳过 ' + plan.skipped + ' 个。请确认打开的是带批注的 PDF。页面正文、图片和已压平的文字无法转换。',
        'No eligible external text boxes. Skipped ' + plan.skipped + '. Check that you opened the annotated PDF. Page text, images and flattened text cannot be converted.'
      ));
    }
    const choice = choose(win, item, plan, path);
    if (!active) return;
    if (choice === 'inPlace') return await modifyOriginal(item, path, original, plan);
    if (choice !== 'copy') return;
    const copy = await makeCopy(item, plan);
    try {
      await Zotero.Reader.open(copy.id, { pageIndex: plan.notes[0].position.pageIndex });
    } catch (e) {
      Zotero.logError(e);
      alert(t('副本已保存，请在文献库中手动打开。', 'Copy saved. Open it from your library.'));
    }
    return copy;
  } catch (e) {
    Zotero.logError(e);
    alert(e instanceof ConversionError ? e.message : t(
      '无法完成转换。请检查文件权限，关闭占用文件的其他软件，并确认 PDF 未加密、签名或损坏。',
      'Conversion failed. Check file permissions, close other PDF viewers and use an unsigned, unencrypted, valid PDF.'));
  } finally {
    inFlight.delete(itemID);
  }
}

function contextMenu({ reader, append }) {
  if (reader.type !== 'pdf') return;
  append({
    label: t('转换外部文本框…', 'Convert external text boxes…'),
    onCommand() { return convert(reader); }
  });
}

function startup({ id }) {
  active = true;
  Zotero.uiReadyPromise.then(() => {
    if (active && !ready) {
      Zotero.Reader.registerEventListener('createViewContextMenu', contextMenu, id);
      ready = true;
    }
  }).catch(e => Zotero.logError(e));
}
function shutdown() {
  active = false;
  if (ready) Zotero.Reader.unregisterEventListener('createViewContextMenu', contextMenu);
  ready = false;
  bridge = null;
}
function install() {}
function uninstall() {}
function onMainWindowLoad() {}
function onMainWindowUnload() {}
