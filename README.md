<div align="center">

# DirDeck Plugins

**简体中文** · [English](README.en.md)

[DirDeck 官网](https://dirdeck.com) · [产品对比](https://dirdeck.com/compare/) · [官网版下载](https://dirdeck.com/direct/) · [插件市场](https://dirdeck.com/plugins/) · [插件文档](https://dirdeck.com/plugins/docs/) · [DirDeck 社区](https://github.com/fuxiaoai/dirdeck-community)

</div>

把照片备份到硬盘后，用「文件夹差异对比」看看有没有漏拷。把 Excel 里的名单粘贴到「批量建文件夹」，就能为每个人建一个文件夹。这里收录了 [8 款 DirDeck 插件的源码](#官方精品插件8)，也提供了自己写插件需要的工具。

> [!NOTE]
> **DirDeck 2.5 官网版现已发布**（[下载与激活指南](https://dirdeck.com/direct/)），App Store 版 2.5 审核中。自定义插件仅限 **2.5 官网版**；DirDeck 2.4 与 Mac App Store 版均不支持安装插件。

- **使用插件**　先到[插件市场](https://dirdeck.com/plugins/)看看。升级到 2.5 官网版后，打开「设置 → 高级功能 → 自定义插件」，开启后在「发现」里挑选插件，查看所需权限再安装。
- **开发插件**　从[中文开发指南](docs/PLUGIN_DEVELOPER_GUIDE_ZH.md)、[类型定义](docs/dirdeck-plugin.d.ts)或 [AI 接入规范](docs/AGENT_INTEGRATION_SPEC.md)开始。写好的插件可以留作自用，也可以按[贡献指南](CONTRIBUTING.md)申请上架。
- **反馈与建议**　请到社区[反馈问题](https://github.com/fuxiaoai/dirdeck-community/issues/new?template=bug_report.yml)或[提出功能建议](https://github.com/fuxiaoai/dirdeck-community/issues/new?template=feature_request.yml)。反馈时请附上插件名称和版本，截图中记得遮住私人文件名、路径和账号。想要一款新插件，也可以[在本仓库提交插件想法](https://github.com/fuxiaoai/dirdeck-plugins/issues/new?template=submit-plugin.yml)。

---

## 目录

- [一句话发给你的 AI / Agent 完成插件开发](#一句话发给你的-ai--agent-完成插件开发)
- [架构设计与零常驻成本保证](#架构设计与零常驻成本保证)
- [完整开放能力全景（14 大命名空间 · 57 个原生接口）](#完整开放能力全景14-大命名空间--57-个原生接口)
- [声明式原生界面、Canvas v2 与无状态文件预览器](#声明式原生界面canvas-v2-与无状态文件预览器)
- [原子可撤销文件变更（`⌘Z` Undo 契约）](#原子可撤销文件变更z-undo-契约)
- [安全模型与 13 项最小权限](#安全模型与-13-项最小权限)
- [官方精品插件（8）](#官方精品插件8)
- [快速上手：本地私有安装与官方市场上架](#快速上手本地私有安装与官方市场上架)
- [文档索引](#文档索引)

---

## 一句话发给你的 AI / Agent 完成插件开发

直接复制下面这句话发给 **Claude Code、Cursor、Codex、Antigravity、OpenClaw** 等任意编程 Agent，将尖括号里的占位符替换为你自己的场景，即可自动生成并离线验收可直接拖入 DirDeck 运行的本地插件（个人或团队自用无需 Fork 仓库，也无需提交 PR）：

```text
请阅读 https://raw.githubusercontent.com/fuxiaoai/dirdeck-plugins/main/docs/AGENT_INTEGRATION_SPEC.md 和 https://raw.githubusercontent.com/fuxiaoai/dirdeck-plugins/main/docs/dirdeck-plugin.d.ts ，按 DirDeck 插件开放能力规范帮我开发一个本地插件，实现「<在这里填写你的插件需求>」，生成完整的 manifest.json、main.js 和多语言文件，并用 pack_plugin.py --validate 与 --test 完成离线验收。
```

### 占位符替换示例（可直接套用或组合）

| 常见场景 | 可直接填入 `<在这里填写你的插件需求>` 的描述 | 调用的核心开放能力 |
| --- | --- | --- |
| **发票/单据识别与批量归档** | 解析 PDF、OFD 与扫描件中的购买方、日期和金额，在 `diffCard` 交互列表中核对微调后批量重命名，或按月份移动归档并支持撤销 | `doc.extractLayout`、`ocr.recognize`、`table`（`diffCard`）、`renames` / `moves` |
| **目录层级与文件清单提取** | 递归扫描选中文件夹并忽略构建目录，提取目录树、层级路径清单或带体积与 SHA-256 校验值的 Excel 友好 CSV | `files.listDirectory`、`hash.digestFile`、`files.writeStagedText`、`outputs` |
| **PDF 合页、拆分与批量水印** | 将选中 PDF 或图片合并为单份文档、按页码范围拆分、压缩体积，或批量添加居中/平铺矢量文字水印 | `pdf.info`、`pdf.merge`、`pdf.split`、`pdf.compress`、`pdf.watermark`、`outputs` |
| **视频关键帧预览墙与提音频** | 按指定数量或时间点抽取视频帧并在 `gallery` 勾选，用 Canvas v2 拼成带时间戳的缩略图墙，或一键提取 M4A 音轨 | `media.info`、`media.extractFrames`、`media.extractAudio`、`canvas.render`、`gallery` |
| **图片批处理与敏感信息打码** | 批量压缩转格式、清除 GPS 定位元数据，结合离线 Vision OCR 定位敏感字段并局部马赛克脱敏，支持原位替换与一键撤销 | `image.info`、`ocr.recognize`、`image.transform`（`mosaic`、`stripLocation`）、`replacements` |
| **本地 AI 整理 / 自定义格式预览** | 连接本机 Ollama / LM Studio 或自填 OpenAI 兼容 HTTPS 端点分析文档内容并批量打 Finder 标签，或为自定义后缀注册无状态预览器 | `networkPolicy`、`endpoint`、`secrets`、`http.request`、`tagUpdates`、`contributions.previews` |

> [!TIP]
> **面向 AI Agent 与 IDE 的机器可读入口**
> - 单文件 Agent 主规范：[`docs/AGENT_INTEGRATION_SPEC.md`](docs/AGENT_INTEGRATION_SPEC.md)（[Raw](https://raw.githubusercontent.com/fuxiaoai/dirdeck-plugins/main/docs/AGENT_INTEGRATION_SPEC.md)）
> - 与 Swift 运行时 1:1 对齐的 TypeScript 类型：[`docs/dirdeck-plugin.d.ts`](docs/dirdeck-plugin.d.ts)（[Raw](https://raw.githubusercontent.com/fuxiaoai/dirdeck-plugins/main/docs/dirdeck-plugin.d.ts)）
> - 零依赖校验与离线测试工具：[`scripts/pack_plugin.py`](scripts/pack_plugin.py)（[Raw](https://raw.githubusercontent.com/fuxiaoai/dirdeck-plugins/main/scripts/pack_plugin.py)）

---

## 架构设计与零常驻成本保证

DirDeck 将“业务逻辑编排”与“系统能力执行”彻底解耦，让插件同时具备高生产力、强安全隔离与极低开销：

```mermaid
flowchart LR
    A["DirDeck 纯原生宿主<br/>(SwiftUI / AppKit · 零 JSC 链接)"] <-- "受控管道 IPC<br/>(57 个白名单接口)" --> B["独立沙盒辅助进程<br/>(DirDeckPluginRunner · JSC · 384 MiB 上限)"]
    A --> C["零拷贝原生服务层<br/>(PDFKit · Vision OCR · CoreImage · AVFoundation · zlib)"]
    A --> D["原子变更提交器<br/>(路径作用域 · 冲突预检 · 原生 ⌘Z 撤销栈)"]
```

- **关闭插件零资源占用**：`DirDeck.app` 与 `DirDeckCore.framework` 主程序不链接 `JavaScriptCore`。当用户未开启「自定义插件」时，不扫描插件目录、不启动辅助进程、不增加任何启动耗时或常驻内存。
- **零 WebView、零打包、零二进制**：本地私有插件最少只需 2 个 UTF-8 文件（`manifest.json` + `main.js`）。所有表单、分栏工作台、可编辑对比表格、差异查看器与 2D 画布均由 SwiftUI 与 CoreGraphics 原生渲染，自动适配深浅色模式及 macOS 快捷键（`Escape` 关闭、`⌘Return` 执行）。
- **大文件零拷贝原生执行**：JS 只负责规则编排与状态拼装；PDF/OFD/DOCX/XLSX/EPUB 版面提取、Apple Vision OCR、PDF 合并拆分、图像抠图与打码、视频抽帧与 ZIP 归档均在 Swift 宿主侧按授权路径直接执行，大文件不经过 JS 内存。
- **先预览再落盘、操作皆可撤回**：插件无法直接改写用户文件，所有变更通过声明式提案交由宿主做路径作用域校验与重名检查后原子提交，并自动记入系统 `⌘Z` 撤销栈。

---

## 完整开放能力全景（14 大命名空间 · 57 个原生接口）

所有宿主能力挂载在 `globalThis.dirdeck` 上，在 JavaScript 中均为**同步调用**。完整参数与返回值类型以 [`docs/dirdeck-plugin.d.ts`](docs/dirdeck-plugin.d.ts) 为准。

### 1. 文档结构化版面提取与离线 Vision OCR

| 接口 | 核心参数 | 所需权限 | 说明 |
| --- | --- | --- | --- |
| `doc.extractLayout(path, opts?)` | `pages?`、`maxPages?`、`includeBlocks?`、`includeTables?` | `files.read` | 原生解析 **PDF、OFD、DOCX、XLSX、EPUB**，输出阅读顺序全文、归一化 `0..1` 左上角坐标文本块（`pages[].blocks[]`）与多表结构（`tables[].rows`）；扫描件自动标记 `hasTextLayer: false`。 |
| `ocr.recognize(path, opts?)` | `languages?`、`level?: "fast"\|"accurate"`、`pages?`、`maxDimension?` | `files.read` | 本机离线 **Apple Vision OCR**，支持图片、扫描版 PDF 与 OFD（单次最多 8 页），返回与 `extractLayout` 完全一致的 `PluginLayoutDocument`（`sourceKind: "vision-ocr"`）。 |

### 2. 文件读取、元数据、暂存区与内容搜索

| 接口 | 核心参数 | 所需权限 | 说明 |
| --- | --- | --- | --- |
| `files.stat(path)` | `path` | `files.read` | 查询基础状态 `{ path, name, isDirectory, size, modifiedAt }`（自动拦截符号链接与越界路径）。 |
| `files.metadata(path)` | `path` | `files.read` | 读取扩展属性：`extension`、`isHidden`、`createdAt`、`modifiedAt`、`uti`、`finderTags`、`rawFinderTags` 与 `labelNumber`。 |
| `files.readText(path, maxBytes?)` | `path`、`maxBytes?`（≤ 16 MiB） | `files.read` | 安全读取 UTF-8 文本，自动裁齐截断处的半个多字节字符。 |
| `files.readBytesBase64(path, maxBytes?)` | `path`、`maxBytes?`（≤ 16 MiB） | `files.read` | 受限读取文件二进制内容并编码为 Base64。 |
| `files.listDirectory(dirPath, opts?)` | `recursive?`、`includeHidden?`、`maxDepth?`（≤ 16）、`maxEntries?`（≤ 10,000）、`ignoreDirs?` | `files.read` | 基于 `openat`/`fstatat` 不跟随符号链接安全遍历目录树。 |
| `files.searchContent(dirPath, query, opts?)` | `dirPath`、`query`、`{ maxMatches? }`（≤ 2,000） | `files.read` | 原生全文检索目录内文本文件，返回 `Array<{ path, relativePath, name, line, snippet }>`。 |
| `files.writeStagedText(relativePath, text)` | `relativePath`、`text`（≤ 64 MiB） | `files.write` | 原子写入 UTF-8 文本到当前会话私有暂存区。 |
| `files.writeStagedBytesBase64(relativePath, b64)` | `relativePath`、`base64`（≤ 64 MiB） | `files.write` | 原子写入二进制文件到暂存区（单次会话总暂存上限 512 MiB）。 |
| `files.copyToStaged(sourcePath, relativePath)` | `sourcePath`、`relativePath` | `files.read`、`files.write` | 使用 APFS `copyfile` 零拷贝克隆常规文件到暂存区。 |

### 3. 零拷贝原生 PDF 工具箱

| 接口 | 核心参数 | 所需权限 | 说明 |
| --- | --- | --- | --- |
| `pdf.info(path)` | `path` | `files.read` | 查询页数、加密/锁定/复制/打印权限、标题、作者及每页尺寸 `pageSizes`。 |
| `pdf.merge(paths, opts?)` | `paths[]`（1–256）、`{ outputName? }` | `files.read`、`files.write` | 流式合并多个 PDF 至暂存区。 |
| `pdf.split(path, opts?)` | `{ everyPages? \| targetFileCount? \| ranges? }` | `files.read`、`files.write` | 按固定页数、目标份数或页码区间拆分 PDF，返回 `{ outputs }`。 |
| `pdf.extractPages(path, pages, opts?)` | `pages[]`（从 1 开始） | `files.read`、`files.write` | 提取指定页码组成新的暂存 PDF。 |
| `pdf.compress(path, opts?)` | `{ level?: "compact"\|"balanced"\|"small" }` | `files.read`、`files.write` | 原生压缩 PDF 并返回压缩前后体积与 `didReduceSize`。 |
| `pdf.rotate(path, degrees, pages?, opts?)` | `degrees`（`90\|-90\|180\|270`）、`pages?` | `files.read`、`files.write` | 旋转全部或指定页面并输出暂存 PDF。 |
| `pdf.toImages(path, opts?)` | `{ format?: "png"\|"jpg", dpi?: 72\|150\|300, quality? }` | `files.read`、`files.write` | 渲染 PDF 各页为暂存图片，返回 `{ pageCount, byteSize, images }`。 |
| `pdf.fromImages(paths, opts?)` | `paths[]`（1–256）、`{ pageLayout?, fitToPage?, allowUpscaling?, outputName? }` | `files.read`、`files.write` | 将多张图片合成为单个 PDF（支持 `fit-image`、`a4`、`a4-landscape`、`letter`）。 |
| `pdf.watermark(path, spec)` | `{ text, opacity?, angle?, fontSize?, layout?: "tiled"\|"centered", color?, outputName? }` | `files.read`、`files.write` | 基于 CoreGraphics/CoreText 的矢量文字水印（支持最高 500 页）。 |

### 4. 图像处理与原生 Canvas v2

| 接口 | 核心参数 | 所需权限 | 说明 |
| --- | --- | --- | --- |
| `image.info(path)` | `path` | `image.read` | 读取像素宽高、EXIF 方向、格式、透明通道、帧数、DPI、色深、色域、相机/镜头/曝光 EXIF 与可选 GPS 经纬度。 |
| `image.palette(path, count?)` | `path`、`count`（1–8） | `image.read` | 量化提取高辨识主色（`{ colors: ["#RRGGBB", ...] }`），自动过滤极白/极黑中性底色。 |
| `image.transform(path, spec)` | `operation`：`convert\|compress\|rotate\|crop\|watermark\|removeBackground\|stripLocation\|mosaic` | `files.read`、`files.write` | 零拷贝原生图像处理管线，内置 Apple Vision 智能抠图（`removeBackground`）、清除 GPS 元数据与 CoreImage 区域马赛克（`mosaic`）。 |
| `canvas.render(spec)` | `width`、`height`（≤ 8192 px，≤ 64 MP）、`outputFormat`（`png\|jpg\|heic\|webp`）、`background`、`layers[]`（≤ 256） | `canvas.render` | 原生 CoreGraphics/CoreText 2D 合成器，支持 **9 类图层**：`rect`、`roundedImage`/`image`、`windowChrome`、`text`（支持富文本 `spans[]`）、`badge`、`divider`、`line`（支持虚线）、`svg` 与 `qr` 二维码。 |
| `canvas.measureText(spec)` | `text?`、`spans?`、`fontSize`、`fontWeight?`、`fontFamily?`、`wrapWidth?` | `canvas.render` | 精确测量 CoreText 排版尺寸，返回 `{ width, height, lineCount }`。 |

### 5. 音视频媒体、格式转换、归档、哈希与目录比对

| 接口 | 核心参数 | 所需权限 | 说明 |
| --- | --- | --- | --- |
| `media.info(path)` | `path` | `files.read` | 基于 AVFoundation 读取时长、视音频轨道状态、分辨率、帧率 `fps` 与码率。 |
| `media.extractFrames(path, opts?)` | `{ count? (≤ 36) \| timestamps?, maxDimension? }` | `files.read`、`files.write` | 抽取已校正方向的视频帧至暂存区，返回 `{ frames }`。 |
| `media.extractAudio(path)` | `path` | `files.read`、`files.write` | 提取视频音轨并输出暂存 `.m4a` 文件。 |
| `convert.formats(path)` | `path` | `files.read` | 查询 DirDeck 统一格式转换注册表，返回 `{ sourceFormat, category?, targets }`。 |
| `convert.run(path, targetFormat, opts?)` | `targetFormat`、`{ quality? (1..100), maxDimension?, keepMetadata?, pdfDpi?, pageRange? }` | `files.read`、`files.write` | 调用 DirDeck 原生多品类文件转换器并输出至暂存区。 |
| `archive.list(path)` | `path` | `files.read` | 进程内安全读取 ZIP 中央目录，返回 `{ totalEntries, entries }`。 |
| `archive.extract(path, opts?)` | `{ prefix? }` | `files.read`、`files.write` | 进程内 `zlib` 解压（≤ 128 MiB，跳过符号链接与路径穿越），返回 `{ directory, files }`。 |
| `archive.create(paths, opts?)` | `paths[]`（1–500）、`{ outputName? }` | `files.read`、`files.write` | 进程内构建 UTF-8 ZIP 归档（零命令行调用，输入上限 256 MiB）。 |
| `hash.digest(algo, text)` / `hash.digestFile(algo, path)` | `algo`：`md5\|sha1\|sha256\|sha384\|sha512` | `hash` | 原生 CryptoKit 流式计算文本或文件摘要。 |
| `folder.diff(leftDir, rightDir, opts?)` | `{ includeHidden? }` | `files.read` | 复用 DirDeck 文件夹同步分析器，返回 `{ leftOnly, rightOnly, updates, conflicts, unchanged, items }`。 |

### 6. 工作区选择、剪贴板、存储、钥匙串、流式网络与运行时控制

| 接口 | 核心参数 | 所需权限 | 说明 |
| --- | --- | --- | --- |
| `workspace.pickDirectory(opts?)` / `pickFiles(opts?)` | `{ title?, extensions?, multiple? }` | `workspace.pick` | 调起原生 `NSOpenPanel`，并动态将用户主动选择的目录或文件纳入当次授权读写作用域。 |
| `workspace.reveal(paths)` / `openFolder(path)` | `paths[]` / `path` | *(作用域内)* | 在 DirDeck 中定位高亮文件或打开已授权目录。 |
| `clipboard.readText()` / `writeText(text)` / `writeImage(stagedPath)` | 文本或暂存图片路径 | `clipboard.read` / `clipboard.write` | 原生 macOS 剪贴板读写。 |
| `storage.get/set/remove/keys` | `key`、`value`、`prefix?` | `storage` | 单插件独立持久化原子 JSON 键值存储（≤ 4 MiB）。 |
| `secrets.get/set/remove` | `key`、`value` | `secrets` | 单插件独立 macOS 钥匙串存储（明文永不落盘普通 JSON）。 |
| `http.request(req)` | `{ url, method?, headers?, body? }` | `network` | 防 SSRF 网络请求（请求体 ≤ 8 MiB、响应 ≤ 16 MiB，返回 `{ status, headers, bodyText?, bodyBase64? }`）。 |
| `http.uploadFile(req)` | `{ url, filePath, method?, fieldName?, fields?, headers?, timeoutSeconds? }` | `network`、`files.read` | 零拷贝 multipart 磁盘流式上传。 |
| `http.downloadToStaged(req)` | `{ url, relativePath, headers?, timeoutSeconds?, maxBytes? }` | `network`、`files.write` | 流式下载至暂存区（≤ 256 MiB），返回 `{ status, headers, stagedPath, byteSize }`。 |
| `checkCancelled()` / `progress(done, total, msg?)` / `log(level, msg)` / `t(key, fallback?)` | — | *(默认可用)* | 协作式取消检查、节流原生进度条、环形日志缓冲与 `locales/*.json` 多语言查找。 |

---

## 声明式原生界面、Canvas v2 与无状态文件预览器

### 16 类原生表单控件（`schema.sections[].fields[].kind`）

| 分类 | 控件类型 | 核心能力 |
| --- | --- | --- |
| **选择与开关** | `segmented`、`select`、`toggle`、`chips` | 分段控制、下拉选项、开关与可增删 `string[]` 标签条 |
| **文本与数值** | `text`、`multiline`、`number`、`slider`、`stepper`、`note` | 范围约束、单位提示与只读说明条 |
| **视觉选色** | `colorSwatch`、`colorPicker` | 原生色板与系统取色器 |
| **交互与凭据** | `button`、`password`、`pathPicker`、`endpoint` | 表单内联触发 `handleAction`、钥匙串自动绑定（`bindSecretKey`）、原生目录/文件选择器及带安全校验的 HTTPS/本机端点输入框（`allowsLoopback`） |

所有字段均支持 `visibleWhen: { field, equals?, notEquals?, inValues? }` 条件显隐。命令还支持 `group`（同一 Studio 弹窗内切换同插件多命令并复用内存缓存）、`acceptsDroppedFiles: true`（直接拖入更多文件追加处理）及 `match.markerFiles` / `markerDirectories`（如基于 `package.json` 或 `.git` 自动识别项目上下文）。

### 9 类原生预览组件（`preview.kind`）

| 组件 `kind` | 适用场景 |
| --- | --- |
| `table`（`style: "table"` 或 `"diffCard"`） | 批量核对工作台：支持逐行勾选、内联改名/编辑、实时文件名合法性与重名碰撞校验、搜索/筛选栏、每行图标操作按钮（`rowActions`），以及底部主按钮动态计数（`countBinding: "checkedRows"`）。 |
| `gallery` | 可勾选缩略图网格，适合图片批处理、视频抽帧挑选与 PDF 导图预览。 |
| `diffViewer` | 双栏或统一文本差异视图（`beforeText` / `afterText`）。 |
| `zoomImage` | 可缩放预览图 + 归一化 `0..1` 区域标注框（`overlays[]`），适合核对 OCR 坐标或马赛克区域。 |
| `canvasPreview` | 实时渲染 `PluginCanvasSpec` 画布（可选透明棋盘底格）。 |
| `imageCompare` | 卷帘、透明度、并排与像素差异双图对比。 |
| `textPreview` | 等宽文本/代码预览，自带统计徽章与复制按钮。 |
| `kvList` | 键值对详情列表，支持单行复制与全部复制。 |
| `banner` | 加载占位、空态引导、提醒或警告横幅。 |

### 无状态文件预览提供器（`contributions.previews`）

拥有 `files.read` 权限的插件可注册最多 **8** 个无状态文件预览提供器（每个声明 1–32 个后缀、`priority` `-100..100`、`maxFileMb` `1..64`），实现 `previewOpen(ctx) -> { pageCount, title? }` 与 `previewRender(ctx) -> { stagedImagePath?, canvas?, widthPx?, heightPx? }`。纯预览插件允许 `commands: []`。

---

## 原子可撤销文件变更（`⌘Z` Undo 契约）

每次 `handleAction(ctx)` 返回中**最多提交 1 类**变更提案，确保用户每一次确认都对应一条清晰、原子、可一键撤销的记录：

| 返回字段 | 所需权限 | 条目格式 | `⌘Z` 撤销效果 |
| --- | --- | --- | --- |
| `outputs` | `files.write` | `{ stagedPath, targetName?, relativeDirectory?, commitInsideSelectedDirectory?, targetRootPath? }` | 删除本次生成的新文件 |
| `createFolders` | `files.write` | `string[]` | 删除本次新建的空目录 |
| `renames` | `files.organize` | `{ sourcePath, targetName }`（纯文件名，禁含 `/`） | 批量恢复原文件名 |
| `moves` | `files.organize` | `{ sourcePath, relativeDirectory, targetName?, targetRootPath? }` | 批量移回原目录并恢复原名 |
| `replacements` | `files.modify` | `{ sourcePath, stagedPath }`（宿主自动备份原文件） | 从备份恢复原文件内容 |
| `tagUpdates` | `files.organize` | `{ sourcePath, add?, remove?, replace? }` | 恢复原有 Finder 标签 |

---

## 安全模型与 13 项最小权限

自定义插件运行于 **DirDeck 官网版**，采用纵深防御机制：

- **13 项细粒度权限白名单**：`files.read`、`files.write`、`files.organize`、`files.modify`、`workspace.pick`、`image.read`、`canvas.render`、`hash`、`clipboard.read`、`clipboard.write`、`storage`、`secrets`、`network`。首次安装及代码更新后均需用户逐项确认。
- **用户自配 AI / 本地模型端点**：通过 `networkPolicy`（`allowUserConfiguredEndpoint` / `allowUserLoopback`）配合 `endpoint` 设置项和钥匙串 `password` 字段，支持用户接入自己的 OpenAI 兼容 HTTPS 服务或本机 Ollama / LM Studio（须显式带端口如 `127.0.0.1:11434`），同时严防内网 RFC1918 IP、云元数据地址与 DNS 重绑定攻击。
- **硬性安全红线**：解包后 ≤ 32 MiB、≤ 500 条目、最大深度 16；`timeoutSeconds` 5–300 秒；严禁符号链接、路径穿越、Mach-O 二进制、Shell 命令与 `eval`/`Function`/`require`/`import`/`fetch`/`XMLHttpRequest`/`WebSocket`；`renderPreview()` 强制只读且限时 5 秒。
- **签名目录完整性**：官方市场目录采用 Ed25519 签名，每个 `.ddplugin` 包与 PNG 图标均在加载前进行 SHA-256 校验。

---

## 官方精品插件（8）

| 插件 | ID | 版本 | 权限 | 简介 |
| --- | --- | --- | --- | --- |
| [文件夹差异对比](plugins/com.dirdeck.community.folder-diff) | `com.dirdeck.community.folder-diff` | `1.2.0` | `files.read`, `files.write`, `hash`, `clipboard.write` | 比对两个文件夹，秒查漏拷、多出与被改动的文件 |
| [文件夹内全文搜字](plugins/com.dirdeck.community.search-inside-files) | `com.dirdeck.community.search-inside-files` | `1.2.0` | `files.read`, `files.write`, `clipboard.write` | 右键文件夹直接检索 PDF、Word、Markdown、笔记与配置文件正文 |
| [批量建文件夹](plugins/com.dirdeck.community.batch-folders) | `com.dirdeck.community.batch-folders` | `1.4.0` | `files.read`, `files.write`, `storage` | 从粘贴名单、多列 Excel/CSV 或个人模板一次创建上百个目录 |
| [图片规格批量导出](plugins/com.dirdeck.community.image-inventory) | `com.dirdeck.community.image-inventory` | `1.2.0` | `files.read`, `files.write`, `image.read`, `clipboard.write` | 批量导出图片尺寸、DPI、色彩配置、EXIF 与体积至 CSV |
| [目录结构与清单](plugins/com.dirdeck.community.folder-tree) | `com.dirdeck.community.folder-tree` | `1.1.0` | `files.read`, `files.write`, `clipboard.write` | 导出目录树、带体积汇总的交付清单，或一键复制文件名与路径 |
| [文档与文本对比](plugins/com.dirdeck.community.file-diff) | `com.dirdeck.community.file-diff` | `1.2.0` | `files.read`, `files.write`, `clipboard.write` | 本地逐行对比两份 Word、PDF、Markdown 或文本/配置文件 |
| [图片对比](plugins/com.dirdeck.community.image-compare) | `com.dirdeck.community.image-compare` | `1.3.0` | `image.read`, `clipboard.write` | 卷帘、叠加或差异模式对比两张图片的清晰度与体积变化 |
| [文件校验与验真](plugins/com.dirdeck.community.hash-list) | `com.dirdeck.community.hash-list` | `1.4.0` | `hash`, `files.read`, `files.write`, `clipboard.write` | 粘贴官方 SHA-256 一键验真安装包，或批量生成/校验 `.sha256` 清单 |

---

## 快速上手：本地私有安装与官方市场上架

个人或团队内部私有插件**无需 Fork、无需上传、无需提 PR**，任意目录下放入 `manifest.json` 与 `main.js` 即可开发和加载：

```bash
# 1. 一键生成脚手架（studio | form | instant）
python3 scripts/pack_plugin.py --init ./my-plugin \
  --id org.example.my-plugin --name "我的插件" --template studio

# 2. 静态校验 manifest、权限、路径、Mach-O、符号链接与 SVG/PNG 规范
python3 scripts/pack_plugin.py --validate ./my-plugin
node --check ./my-plugin/main.js
node scripts/check-load.cjs < ./my-plugin/main.js

# 3. 使用与 Swift 运行时对齐的模拟宿主在 macOS jsc / Node 中离线验收
python3 scripts/pack_plugin.py --test ./my-plugin --fixture ./fixtures

# 4. 可选：打包为 .ddplugin 分享给同事
python3 scripts/pack_plugin.py ./my-plugin -o ./dist
```

在 **DirDeck 2.5 官网版**中打开 **设置 → 高级功能 → 自定义插件**，启用后点击 **安装本地插件…**（或直接把本地文件夹、`.ddplugin`、`.zip` 拖入列表）并确认权限。修改代码后重新拖入即可安全更新，原有设置与钥匙串密钥自动保留。

如需将插件公开发布到官方签名市场，请参考 [CONTRIBUTING.md](CONTRIBUTING.md) 向 `main` 提交单个 PR。

---

## 文档索引

| 文档 | 用途 |
| --- | --- |
| [README.en.md](README.en.md) | 英文仓库首页 |
| [docs/AGENT_INTEGRATION_SPEC.md](docs/AGENT_INTEGRATION_SPEC.md) | 面向 AI Agent 的单文件机器规范 |
| [docs/dirdeck-plugin.d.ts](docs/dirdeck-plugin.d.ts) | 与 Swift 运行时 1:1 对齐的 TypeScript 类型定义 |
| [docs/PLUGIN_DEVELOPER_GUIDE_ZH.md](docs/PLUGIN_DEVELOPER_GUIDE_ZH.md) | 完整中文插件开发指南 |
| [docs/PLUGIN_DEVELOPER_GUIDE.md](docs/PLUGIN_DEVELOPER_GUIDE.md) | 完整英文插件开发指南 |
| [CONTRIBUTING.md](CONTRIBUTING.md) · [CONTRIBUTING.en.md](CONTRIBUTING.en.md) | 官方市场图标规范、校验流程与 PR 贡献指南 |
