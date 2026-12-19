# DirDeck Plugins · DirDeck 开源插件

Small file tools for DirDeck on macOS. Each plugin is a readable JavaScript file and a manifest. The catalog is under development for DirDeck 2.5 Website Edition. No plugin is installed by default.

DirDeck 的 macOS 文件工具合集，面向开发中的 2.5 官网版。插件按需安装，默认不预装。打开「设置 → 插件 → 发现」，选择插件，核对权限再安装。安装后，在文件工具箱里运行与当前选择匹配的工具。

## Try a plugin · 试用插件

1. In a compatible build, open **Settings → Plugins → Discover**. Choose **Install** and review permissions. The preview catalog may be restricted.
2. To try source locally, download the repository ZIP, extract it and choose **Settings → Plugins → Install Plugin…**. Select one folder inside [plugins](plugins) that contains a manifest.
3. Select a matching file in DirDeck and open **File Toolbox**. Disable or remove a tool in **Installed**.

预览市场暂未全面开放。也可以点 GitHub 的 **Code → Download ZIP**，解压后，在「设置 → 插件 → 安装插件」选择 [plugins](plugins) 下包含 manifest.json 的单个目录。确认后，选中对应文件，打开「文件工具箱」。在「已安装」里可停用或卸载。

## Gallery · 效果预览

Select an example to enlarge it. 点击示例图查看大图。

| Plugin · 插件 | Result · 用途 | Example · 示例 |
| --- | --- | --- |
| <img src="plugins/com.dirdeck.community.ai-context-pack/icon.png" width="44" alt=""> [AI Context Pack](plugins/com.dirdeck.community.ai-context-pack)<br>AI 上下文打包 | Pack files and folders into clean Markdown or XML with a directory tree and token counts.<br>将文件与文件夹打包为带目录树和 Token 估算的 Markdown 或 XML 上下文。 | [<img src="plugins/com.dirdeck.community.ai-context-pack/preview.png" width="108" alt="AI Context Pack">](plugins/com.dirdeck.community.ai-context-pack/preview.png) |
| <img src="plugins/com.dirdeck.community.batch-folders/icon.png" width="44" alt=""> [Create Folders from a List](plugins/com.dirdeck.community.batch-folders)<br>批量创建文件夹 | Paste one name per line or select a CSV or XLSX file. Preview up to 500 folders.<br>每行粘贴一个名称，或选中 CSV、Excel 表格，预览后一次创建最多 500 个文件夹。 | [<img src="plugins/com.dirdeck.community.batch-folders/preview.png" width="108" alt="Create Folders from a List">](plugins/com.dirdeck.community.batch-folders/preview.png) |
| <img src="plugins/com.dirdeck.community.csv-table/icon.png" width="44" alt=""> [CSV to Markdown](plugins/com.dirdeck.community.csv-table)<br>CSV 转表格 | Convert CSV headers and rows to a Markdown table. Quoted commas and line breaks are preserved.<br>把带表头的 CSV 转成 Markdown 表格，保留带引号的逗号和换行。 | [<img src="plugins/com.dirdeck.community.csv-table/preview.png" width="108" alt="CSV to Markdown">](plugins/com.dirdeck.community.csv-table/preview.png) |
| <img src="plugins/com.dirdeck.community.duplicate-finder/icon.png" width="44" alt=""> [Find Duplicate Files](plugins/com.dirdeck.community.duplicate-finder)<br>查找重复文件 | Compare 2–50 selected files by SHA-256. Save a report without moving or deleting anything.<br>对比 2 至 50 个文件的内容，列出重复文件，可保存报告，不删除原件。 | [<img src="plugins/com.dirdeck.community.duplicate-finder/preview.png" width="108" alt="Find Duplicate Files">](plugins/com.dirdeck.community.duplicate-finder/preview.png) |
| <img src="plugins/com.dirdeck.community.hash-list/icon.png" width="44" alt=""> [SHA-256 Checksums](plugins/com.dirdeck.community.hash-list)<br>文件校验清单 | Save a SHA-256 checksum list for up to 50 files.<br>为最多 50 个文件生成 SHA-256 清单，方便核对备份。 | [<img src="plugins/com.dirdeck.community.hash-list/preview.png" width="108" alt="SHA-256 Checksums">](plugins/com.dirdeck.community.hash-list/preview.png) |
| <img src="plugins/com.dirdeck.community.image-compare/icon.png" width="44" alt=""> [Compare Images](plugins/com.dirdeck.community.image-compare)<br>图片对比 | Compare two images with a wipe, blend or difference view.<br>选两张图片，拖动分界线，或切换到叠加和差异视图。 | [<img src="plugins/com.dirdeck.community.image-compare/preview.png" width="108" alt="Compare Images">](plugins/com.dirdeck.community.image-compare/preview.png) |
| <img src="plugins/com.dirdeck.community.image-contact-sheet/icon.png" width="44" alt=""> [Photo Contact Sheet](plugins/com.dirdeck.community.image-contact-sheet)<br>照片拼版 | Arrange 2–16 photos on one sheet, preview the layout and export a PNG.<br>选中 2 至 16 张照片，预览自动排版，导出一张 PNG 拼图。 | [<img src="plugins/com.dirdeck.community.image-contact-sheet/preview.png" width="108" alt="Photo Contact Sheet">](plugins/com.dirdeck.community.image-contact-sheet/preview.png) |
| <img src="plugins/com.dirdeck.community.image-inventory/icon.png" width="44" alt=""> [Image Inventory](plugins/com.dirdeck.community.image-inventory)<br>图片规格清单 | Export dimensions, format, transparency and bytes for up to 100 images as CSV.<br>将最多 100 张图片的尺寸、格式、透明通道和大小导出为 CSV。 | [<img src="plugins/com.dirdeck.community.image-inventory/preview.png" width="108" alt="Image Inventory">](plugins/com.dirdeck.community.image-inventory/preview.png) |
| <img src="plugins/com.dirdeck.community.json-format/icon.png" width="44" alt=""> [Format JSON](plugins/com.dirdeck.community.json-format)<br>JSON 格式化 | Indent a JSON file and save a separate, readable copy.<br>将 JSON 文件缩进排版，另存为便于阅读的副本。 | [<img src="plugins/com.dirdeck.community.json-format/preview.png" width="108" alt="Format JSON">](plugins/com.dirdeck.community.json-format/preview.png) |
| <img src="plugins/com.dirdeck.community.markdown-outline/icon.png" width="44" alt=""> [Markdown Contents](plugins/com.dirdeck.community.markdown-outline)<br>Markdown 目录 | Create a linked outline from Markdown headings outside code blocks.<br>从 Markdown 标题生成可点击的目录，忽略代码块。 | [<img src="plugins/com.dirdeck.community.markdown-outline/preview.png" width="108" alt="Markdown Contents">](plugins/com.dirdeck.community.markdown-outline/preview.png) |
| <img src="plugins/com.dirdeck.community.markdown-tasks/icon.png" width="44" alt=""> [Collect Open Tasks](plugins/com.dirdeck.community.markdown-tasks)<br>汇总未完成任务 | Collect unchecked tasks from up to 30 Markdown files, grouped by source note.<br>汇总最多 30 份 Markdown 笔记中的未完成任务，按原文件分组。 | [<img src="plugins/com.dirdeck.community.markdown-tasks/preview.png" width="108" alt="Collect Open Tasks">](plugins/com.dirdeck.community.markdown-tasks/preview.png) |
| <img src="plugins/com.dirdeck.community.pdf-text/icon.png" width="44" alt=""> [Extract PDF Text](plugins/com.dirdeck.community.pdf-text)<br>PDF 提取文字 | Preview and save selectable text from a PDF of up to 200 pages. No OCR.<br>提取 PDF 中可选中的文字，最多 200 页。扫描件需先做文字识别。 | [<img src="plugins/com.dirdeck.community.pdf-text/preview.png" width="108" alt="Extract PDF Text">](plugins/com.dirdeck.community.pdf-text/preview.png) |
| <img src="plugins/com.dirdeck.community.screenshot-beautifier/icon.png" width="44" alt=""> [Screenshot Beautifier](plugins/com.dirdeck.community.screenshot-beautifier)<br>截图美化 | Frame screenshots with gradients, rounded corners, shadows, and macOS window chrome.<br>为截图添加渐变背景、圆角、阴影与 macOS 窗口标题栏。 | [<img src="plugins/com.dirdeck.community.screenshot-beautifier/preview.png" width="108" alt="Screenshot Beautifier">](plugins/com.dirdeck.community.screenshot-beautifier/preview.png) |
| <img src="plugins/com.dirdeck.community.subtitle-text/icon.png" width="44" alt=""> [Subtitle Transcript](plugins/com.dirdeck.community.subtitle-text)<br>字幕转文稿 | Remove timecodes, cue numbers and duplicate lines from SRT or WebVTT subtitles.<br>从 SRT 或 VTT 字幕提取文稿，去掉时间码、序号和连续重复行。 | [<img src="plugins/com.dirdeck.community.subtitle-text/preview.png" width="108" alt="Subtitle Transcript">](plugins/com.dirdeck.community.subtitle-text/preview.png) |
| <img src="plugins/com.dirdeck.community.word-markdown/icon.png" width="44" alt=""> [Word to Markdown](plugins/com.dirdeck.community.word-markdown)<br>Word 转 Markdown | Convert DOCX paragraphs and standard heading styles to Markdown. Images are omitted.<br>将 DOCX 的正文和标准标题转成 Markdown，不导出图片。 | [<img src="plugins/com.dirdeck.community.word-markdown/preview.png" width="108" alt="Word to Markdown">](plugins/com.dirdeck.community.word-markdown/preview.png) |

## Contribute · 参与贡献

See [contribution steps](CONTRIBUTING.md) and the [developer guide](docs/PLUGIN_DEVELOPER_GUIDE.md). Submit a pull request or [suggest a tool](https://github.com/fuxiaoai/dirdeck-plugins/issues/new/choose). Never include personal files or credentials.

阅读[贡献说明](CONTRIBUTING.md)和[中文开发指南](docs/PLUGIN_DEVELOPER_GUIDE_ZH.md)，提交 PR，或[描述你的需求](https://github.com/fuxiaoai/dirdeck-plugins/issues/new/choose)。请使用虚构样例，勿上传隐私文件或凭据。

[MIT License](LICENSE)
