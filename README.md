# FreeText Bridge · 文本框转换

Turn PDF text boxes into editable Zotero annotations. Choose a **new copy** or **modify the current PDF**. Drag, edit or delete margin notes in Zotero 11.

把 PDF 里的外部文本框转成 Zotero 原生文字批注，方便拖动、改字或删除。每次转换都可以选择**生成副本**或**直接修改原文件**。

**[Download · 下载安装包](https://github.com/Ruby11466/zotero-freetext-bridge/releases/download/v1.1.0/zotero-freetext-bridge-1.1.0.xpi)**　·　[English](#english)　·　[中文说明](#中文说明)　·　[Issues · 反馈](https://github.com/Ruby11466/zotero-freetext-bridge/issues)

![Right-click the annotated PDF, choose a copy or the original, then drag a note. 右键选择转换外部文本框，选择保存方式，再拖动文字。](https://raw.githubusercontent.com/Ruby11466/zotero-freetext-bridge/v1.1.0/docs/usage.svg)

## English

### Install and use

1. Download the `.xpi` from the [latest release](https://github.com/Ruby11466/zotero-freetext-bridge/releases/latest). Leave it zipped. In Zotero 11 for desktop, open **Tools → Plugins**, click the gear and choose **Install Plugin From File…**.
2. Open the **annotated PDF**. If a paper has several attachments, open the one containing the text boxes. Right-click a blank area of the page and choose **Convert external text boxes…**.
3. Review the number of eligible and skipped boxes. Choose one of the options below. Cancel at either prompt to leave the library unchanged.
4. Drag a box to move it. Click the text to edit. If a caret is visible, press **Esc** before dragging. To remove a box, use the annotation’s context menu.

| Option | What happens |
| --- | --- |
| **Create copy** (default) | Keeps the original. Opens a new attachment with **(editable text boxes)** in its title under the same paper or in the same collections. Existing Zotero annotations are copied with new IDs. |
| **Modify original** → **Modify PDF** | Updates only the open PDF and refreshes its tab. The attachment, path, Zotero links and existing annotation IDs stay the same. No extra PDF or backup is kept. For a linked PDF, check the path before confirming. |

Both options keep embedded highlights and underlines. To preserve an untouched PDF for other viewers, choose **Create copy**.

### Which boxes work?

The plugin reads ordinary PDF `/FreeText` annotations with plain text. It uses their coordinates, font size and color when available. Zotero chooses the font, so line breaks and box heights can change. Rich formatting, borders and background colors may be lost.

Locked, hidden, rotated or empty boxes, callouts, reply threads and boxes marked as Zotero annotations are skipped. Page text, flattened notes and images cannot be converted. Use an unsigned, unencrypted PDF and a library where you can add files.

### Storage and sharing

Conversion runs locally. The plugin sends no documents to a server. Zotero’s sync and group sharing settings apply to both options. Let sync finish and close other PDF editors before modifying a file.

**The converted text moves from the PDF to Zotero’s database.** If you modify the original, opening that file in a different PDF viewer will no longer show those boxes. To share them, export the PDF with annotations from Zotero. Conversion does not securely erase the old text from the PDF.

## 中文说明

### 安装与使用

1. 在[最新版本](https://github.com/Ruby11466/zotero-freetext-bridge/releases/latest)下载 `.xpi` 文件，无需解压。打开 Zotero 11 桌面版，进入 **工具 → 插件**，点齿轮，再选 **Install Plugin From File…**，选中安装包。
2. 打开**带批注的 PDF 附件**。如果一篇论文同时有原文和批注版，先展开条目，双击带文本框的那个附件。在页面空白处右键，选择 **转换外部文本框…**。
3. 核对可转换和跳过的数量，按下表选择保存方式。在任一确认窗口点取消都不会改动文件或批注。
4. 按住文字拖动就能换位置。单击文字可以编辑。若框内已有输入光标，先按 **Esc** 退出编辑再拖动。要删除整个文本框，可从批注的右键菜单里选择删除。

| 选项 | 转换结果 |
| --- | --- |
| **生成副本**（默认） | 保留原文件，在同一篇论文下新建并打开名称带 **（可编辑文本框）** 的附件。独立 PDF 的副本保留原分类。已有的 Zotero 批注会复制过去，使用新编号。 |
| **直接修改原文件** → **确认修改** | 只修改当前打开的 PDF，转换后原标签页自动刷新。附件、文件路径、Zotero 链接和已有批注的编号都不变，不另存 PDF 或备份。若用的是链接文件，确认前请核对文件路径。 |

两种方式都会保留 PDF 内嵌的高亮和下划线。如果还要在其他阅读器里看原来的文本框，建议选**生成副本**。

### 哪些文字能转换？

插件读取 PDF 中带纯文本内容的普通 `/FreeText` 批注，尽量沿用原位置、字号和文字颜色。Zotero 使用自己的字体，换行和文本框高度可能略有变化。富文本样式、边框和底色可能丢失。

锁定、隐藏、旋转、空白的文本框，带引线或回复的批注，以及带 Zotero 标识的文本框都会跳过。正文、扫描图片和已压平到页面的文字无法转换。请使用未加密、未签名的 PDF，并确认文献库允许添加附件。

### 保存与分享

转换在本机完成，插件不会上传论文。两种方式都遵循所在文献库的同步和群组共享设置。直接修改前，请先等待同步完成，并关闭其他正在编辑这份 PDF 的软件。

**转换后的文字会从 PDF 移到 Zotero 批注库里。** 如果选择直接修改原文件，用其他阅读器打开这份文件将看不到这些文本框。要发给别人，请从 Zotero 导出带批注的 PDF。转换后文件内部仍可能留有原文字数据，请勿用此功能遮盖敏感信息。

这个插件的灵感来自把小绿鲸里的页边笔记带到 Zotero 继续编辑的需求。

## Build · 构建

Run `python build.py` with Python 3.9+ to create the XPI and update manifest in `dist/`. Run `node --test tests/bridge.test.js tests/plugin.test.js` with Node.js 20+ to test conversion and file handling. The build uses a pinned copy of [pdf-lib 1.17.1](https://github.com/Hopding/pdf-lib/tree/v1.17.1). See [third-party notices](vendor/NOTICES.txt).

使用 Python 3.9 或更高版本运行 `python build.py`，即可在 `dist/` 目录下生成 XPI 安装包和更新清单。使用 Node.js 20 或更高版本运行 `node --test tests/bridge.test.js tests/plugin.test.js`，可测试文本框转换和文件保存功能。构建时使用的 PDF 处理库固定为 [pdf-lib 1.17.1](https://github.com/Hopding/pdf-lib/tree/v1.17.1)。相关许可信息见[第三方声明](vendor/NOTICES.txt)。

<details>
<summary>Acknowledgments · 致谢</summary>

ChatGPT

</details>
