# DirDeck Plugins · DirDeck 开源插件

Focused file-management plugins for DirDeck on macOS. Each plugin is a readable JavaScript file and a manifest, installed on demand with zero preinstalled bloat.

面向 DirDeck 2.5 官网版的精选文件管理插件合集。默认零预装，按需安装；每款插件围绕真实文件与文件夹场景打造，打开「设置 → 插件 → 发现」核对权限后即可启用。

## Try a plugin · 试用插件

1. Open **Settings → Plugins → Discover**, review permissions, and click **Install**.
2. Or download the repository ZIP and choose **Settings → Plugins → Install Plugin…** for any folder under [plugins](plugins).
3. Select matching files or folders in DirDeck and open **File Toolbox**.

打开「设置 → 插件 → 发现」，核对权限并安装；或下载本仓库 ZIP 后在「设置 → 插件 → 安装插件」导入 [plugins](plugins) 下的单个目录。安装后选中匹配的文件或文件夹，在「文件工具箱」中直接运行。

## Curated File-Management Plugins · 精选文件管理插件（7 款）

| Plugin · 插件 | Result · 用途 | Preview · 效果预览 |
| --- | --- | --- |
| <img src="plugins/com.dirdeck.community.folder-diff/icon.png" width="44" alt=""> [Folder Diff](plugins/com.dirdeck.community.folder-diff)<br>文件夹差异对比 | Compare two folders to spot missing, extra, or changed files without touching originals.<br>比对两个文件夹，秒查漏拷、多出与被改动的文件，安全只读不覆盖。 | [<img src="plugins/com.dirdeck.community.folder-diff/preview.png" width="108" alt="Folder Diff">](plugins/com.dirdeck.community.folder-diff/preview.png) |
| <img src="plugins/com.dirdeck.community.search-inside-files/icon.png" width="44" alt=""> [Search Inside Files](plugins/com.dirdeck.community.search-inside-files)<br>文件夹内全文搜字 | Search text inside PDFs, Word docs, notes, and code in a folder with context snippets.<br>右键文件夹直接搜 PDF、Word、笔记与文本正文，补齐只搜文件名的盲区。 | [<img src="plugins/com.dirdeck.community.search-inside-files/preview.png" width="108" alt="Search Inside Files">](plugins/com.dirdeck.community.search-inside-files/preview.png) |
| <img src="plugins/com.dirdeck.community.batch-folders/icon.png" width="44" alt=""> [Batch Folders](plugins/com.dirdeck.community.batch-folders)<br>批量建文件夹 | Create up to 500 folders from pasted lists, multi-column CSV/Excel, or saved templates.<br>粘贴名单、选多列 Excel/CSV 或套用个人模板，预览后一次建好上百个目录。 | [<img src="plugins/com.dirdeck.community.batch-folders/preview.png" width="108" alt="Batch Folders">](plugins/com.dirdeck.community.batch-folders/preview.png) |
| <img src="plugins/com.dirdeck.community.folder-tree/icon.png" width="44" alt=""> [Folder Tree & List](plugins/com.dirdeck.community.folder-tree)<br>目录结构与清单 | Export a folder tree, delivery manifest with sizes, or clean file paths for sharing and AI.<br>导出清晰的目录树与带体积汇总的交付清单，也能一键批量复制文件名与路径。 | [<img src="plugins/com.dirdeck.community.folder-tree/preview.png" width="108" alt="Folder Tree & List">](plugins/com.dirdeck.community.folder-tree/preview.png) |
| <img src="plugins/com.dirdeck.community.file-diff/icon.png" width="44" alt=""> [File Diff](plugins/com.dirdeck.community.file-diff)<br>文档与文本对比 | Compare two Word, PDF, Markdown, or config files locally to spot every changed line.<br>选中两份 Word、PDF、Markdown 或配置文件，本地秒看增删改了哪几行。 | [<img src="plugins/com.dirdeck.community.file-diff/preview.png" width="108" alt="File Diff">](plugins/com.dirdeck.community.file-diff/preview.png) |
| <img src="plugins/com.dirdeck.community.image-compare/icon.png" width="44" alt=""> [Image Compare](plugins/com.dirdeck.community.image-compare)<br>图片对比 | Compare two images with a wipe slider or blend view alongside resolution and size deltas.<br>卷帘或叠加对比两张图的清晰度与体积变化，压缩前后或相似照片一眼选留。 | [<img src="plugins/com.dirdeck.community.image-compare/preview.png" width="108" alt="Image Compare">](plugins/com.dirdeck.community.image-compare/preview.png) |
| <img src="plugins/com.dirdeck.community.hash-list/icon.png" width="44" alt=""> [Checksum Verify](plugins/com.dirdeck.community.hash-list)<br>文件校验与验真 | Verify downloads against an official SHA-256 checksum, or create and check backup lists.<br>粘贴官方 SHA-256 一键验安装包真伪，或给重要备份批量生成与核验校验清单。 | [<img src="plugins/com.dirdeck.community.hash-list/preview.png" width="108" alt="Checksum Verify">](plugins/com.dirdeck.community.hash-list/preview.png) |

## Contribute · 参与贡献

See [contribution steps](CONTRIBUTING.md) and the [developer guide](docs/PLUGIN_DEVELOPER_GUIDE.md). Submit a pull request or [suggest a tool](https://github.com/fuxiaoai/dirdeck-plugins/issues/new/choose). Never include personal files or credentials.

阅读[贡献说明](CONTRIBUTING.md)和[中文开发指南](docs/PLUGIN_DEVELOPER_GUIDE_ZH.md)，提交 PR，或[描述你的需求](https://github.com/fuxiaoai/dirdeck-plugins/issues/new/choose)。请使用虚构样例，勿上传隐私文件或凭据。

[MIT License](LICENSE)
