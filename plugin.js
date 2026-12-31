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

function ask(win, item, plan) {
  const n = plan.notes.length, s = plan.skipped;
  const info = t(
    '可转换 ' + n + ' 个文本框，跳过 ' + s + ' 个。\n\n将在“' + item.library.name +
    '”中新建附件“' + copyTitle(item) + '”。\n原文件和原批注保留。字体和换行可能略有变化。副本会遵循 Zotero 的同步设置。\n\n创建并打开副本吗？',
    'Found ' + n + ' convertible text boxes. Skipped ' + s + '.\n\nCreate “' + copyTitle(item) +
    '” in “' + item.library.name + '”? The original PDF and annotations will stay intact. Fonts and wrapping may change. Zotero sync settings apply to the copy.'
  );
  return Services.prompt.confirm(win, title(), info);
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

async function convert(reader, confirmCopy = ask) {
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
    let plan;
    const view = layout(reader);
    try {
      plan = await bridge.scan(new Uint8Array(await IOUtils.read(path)), view);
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
    if (!confirmCopy(win, item, plan) || !active) return;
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
    alert(t('无法完成转换。原文件未改动。请检查文件权限，并确认 PDF 未加密、签名或损坏。',
      'Conversion failed. The original is unchanged. Check permissions and make sure the PDF is not encrypted, signed or damaged.'));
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
