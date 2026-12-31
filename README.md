# FreeText Bridge · 文本框转换

Turn PDF text boxes into editable Zotero annotations in a separate copy. Drag a margin note to a new spot, change its text or delete it, all in Zotero 11.

把 PDF 里的外部文本框转成 Zotero 原生文字批注。在副本中，页边笔记可以直接拖动、改字或删除，原件保留。

**[Download · 下载安装包](https://github.com/Ruby11466/zotero-freetext-bridge/releases/download/v1.0.0/zotero-freetext-bridge-1.0.0.xpi)**　·　[English](#english)　·　[中文说明](#中文说明)　·　[Issues · 反馈](https://github.com/Ruby11466/zotero-freetext-bridge/issues)

![Right-click the annotated PDF, confirm the number of boxes, then move a note in the copy. 右键选择转换外部文本框，确认数量，在副本里拖动文字。](docs/usage.svg)

## English

### Install and use

1. Download the `.xpi` from the [latest release](https://github.com/Ruby11466/zotero-freetext-bridge/releases/latest). Leave it zipped. In Zotero 11 for desktop, open **Tools → Plugins**, click the gear and choose **Install Plugin From File…**.
2. Open the **annotated PDF**. Right-click a blank area of the page and choose **Convert external text boxes…**.
3. Review the number of eligible and skipped boxes. Select **OK** to open a new attachment with **(editable text boxes)** in its title. Cancel leaves the library unchanged.
4. In the new tab, press and drag a box to move it. Click the text to edit. If a caret is already visible, press **Esc** before dragging. To remove a box, use the annotation’s context menu.

The copy appears under the same paper. A standalone PDF gets a standalone copy in the same collections. Existing Zotero annotations are copied with new IDs. Embedded highlights and underlines stay in the PDF. Repeating the command on the original creates another copy.

### Which boxes work?

The plugin reads ordinary PDF `/FreeText` annotations with plain text. It uses their coordinates, font size and color when available. Zotero chooses the font, so line breaks and box heights can change. Rich formatting, borders and background colors may be lost.

Locked, hidden, rotated or empty boxes, callouts, reply threads and boxes marked as Zotero annotations are skipped. Page text, flattened notes and images cannot be converted. Use an unsigned, unencrypted PDF and a library where you can add files.

### Storage and sharing

Conversion runs locally. The plugin sends no documents to a server. Zotero’s sync and group sharing settings apply to the new attachment and its annotations. Each copy uses additional storage.

Zotero stores the editable text in its database. To share a PDF with the new notes visible, export the annotated PDF from Zotero. Simply copying the stored file can leave out the notes. Conversion does not securely erase the old text from the PDF.

## 中文说明

### 安装与使用

1. 在[最新版本](https://github.com/Ruby11466/zotero-freetext-bridge/releases/latest)下载 `.xpi` 文件，无需解压。打开 Zotero 11 桌面版，进入 **工具 → 插件**，点齿轮，再选 **Install Plugin From File…**，选中安装包。
2. 打开**带批注的 PDF 附件**。在页面空白处右键，选择 **转换外部文本框…**。
3. 核对可转换和跳过的数量。点 **OK** 后，会自动打开名称带 **（可编辑文本框）** 的新附件。点取消不会生成副本。
4. 在新标签页里，按住文字直接拖动就能换位置。单击文字可以编辑。若框内已有输入光标，先按 **Esc** 退出编辑再拖动。要删除整个文本框，可从批注的右键菜单里选择删除。

副本与原附件放在同一篇论文下。独立 PDF 的副本仍放在原来的分类中。已有的 Zotero 批注会复制到新附件，原 PDF 内嵌的高亮、下划线仍保留。每次对原件确认转换都会生成新的副本。

### 哪些文字能转换？

插件读取 PDF 中带纯文本内容的普通 `/FreeText` 批注，尽量沿用原位置、字号和文字颜色。Zotero 使用自己的字体，换行和文本框高度可能略有变化。富文本样式、边框和底色可能丢失。

锁定、隐藏、旋转、空白的文本框，带引线或回复的批注，以及带 Zotero 标识的文本框都会跳过。正文、扫描图片和已压平到页面的文字无法转换。请使用未加密、未签名的 PDF，并确认文献库允许添加附件。

### 保存与分享

转换在本机完成，插件不会上传论文。副本会占用额外存储空间，并遵循所在文献库的同步和群组共享设置。

可编辑文字保存在 Zotero 数据库里。要把带新批注的 PDF 发给别人，请从 Zotero 导出带批注的 PDF。直接复制存储目录里的文件可能看不到新批注。转换后文件内部仍可能留有原文字数据，请勿用此功能遮盖敏感信息。

这个插件的灵感来自把小绿鲸里的页边笔记带到 Zotero 继续编辑的需求。

## Build · 构建

Run `python build.py` with Python 3.9+ to create the XPI and update manifest in `dist/`. Run `node --test tests/bridge.test.js` with Node.js 20+ for the PDF tests. The build uses a pinned copy of [pdf-lib 1.17.1](https://github.com/Hopding/pdf-lib/tree/v1.17.1). See [third-party notices](vendor/NOTICES.txt).

使用 Python 3.9 或更高版本运行 `python build.py`，即可在 `dist/` 目录下生成 XPI 安装包和更新清单。使用 Node.js 20 或更高版本运行 `node --test tests/bridge.test.js`，可测试 PDF 文本框的转换功能。构建时使用的 PDF 处理库固定为 [pdf-lib 1.17.1](https://github.com/Hopding/pdf-lib/tree/v1.17.1)。相关许可信息见[第三方声明](vendor/NOTICES.txt)。

<details>
<summary>Acknowledgments · 致谢</summary>

ChatGPT

</details>
