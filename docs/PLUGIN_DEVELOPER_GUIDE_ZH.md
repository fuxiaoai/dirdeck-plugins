# DirDeck 插件开发与开放能力接入指南

[English](PLUGIN_DEVELOPER_GUIDE.md) · **简体中文**

[DirDeck 官网](https://dirdeck.com) · [插件市场](https://dirdeck.com/plugins/) · [插件文档](https://dirdeck.com/plugins/docs/) · [DirDeck 社区](https://github.com/fuxiaoai/dirdeck-community)

运行插件需要 **DirDeck 2.5 官网版**。开发时可查阅 [AI 接入规范](AGENT_INTEGRATION_SPEC.md)和 [TypeScript 类型定义](dirdeck-plugin.d.ts)。遇到问题请[到社区反馈](https://github.com/fuxiaoai/dirdeck-community/issues/new?template=bug_report.yml)。

> 用纯 JavaScript（独立沙盒 `JavaScriptCore`）+ 声明式 JSON 界面，编排 DirDeck 原生文件解析、离线 Apple Vision OCR、零拷贝 PDF/图像/音视频/归档工具箱、原子可撤销文件变更与自定义文件预览器——**零 WebView、零构建工具链、关闭插件零常驻资源占用**。

---

## 一句话发给你的 AI / Agent 完成接入

直接复制下面这句话发给 **Claude Code、Cursor、Codex、Antigravity、OpenClaw** 等任意 AI Agent，将 `<在这里填写你的插件需求>` 替换为你的场景即可生成并离线验收完整本地插件（无需 Fork 仓库或提交 PR）：

```text
请阅读 https://raw.githubusercontent.com/fuxiaoai/dirdeck-plugins/main/docs/AGENT_INTEGRATION_SPEC.md 和 https://raw.githubusercontent.com/fuxiaoai/dirdeck-plugins/main/docs/dirdeck-plugin.d.ts ，按 DirDeck 插件开放能力规范帮我开发一个本地插件，实现「<在这里填写你的插件需求>」，生成完整的 manifest.json、main.js 和多语言文件，并用 pack_plugin.py --validate 与 --test 完成离线验收。
```

**常见替换示例**：
- **发票识别与重命名**：解析 PDF/OFD/扫描件中的购买方、日期和金额，在 `diffCard` 交互列表核对后批量重命名或按月归档并支持撤销。
- **文件层级与清单提取**：递归扫描选中文件夹，导出目录树、完整路径清单或带体积与 SHA-256 哈希的 Excel 友好 CSV。
- **PDF 批量处理**：合并多个 PDF 或图片、按页码拆分、压缩体积或批量添加平铺矢量水印。
- **视频抽帧与音频提取**：按时间点抽取视频关键帧到 `gallery` 勾选拼图，或一键提取 M4A 音轨。
- **图片压缩与敏感信息打码**：批量转格式压缩、清除 GPS 元数据，并用 Vision OCR 定位敏感字段局部马赛克脱敏后原位替换（可撤销）。
- **本地 AI 整理 / 自定义预览**：通过用户自配的 Ollama / LM Studio 或 OpenAI 兼容 HTTPS 端点给文件打 Finder 标签，或注册自定义后缀无状态预览器。

---

## 目录

1. [架构定位与零成本保证](#1-架构定位与零成本保证)
2. [开放能力全景矩阵（14 大命名空间 · 57 个原生接口）](#2-开放能力全景矩阵14-大命名空间--57-个原生接口)
3. [快速开始与最小包结构（本地私有 vs 官方市场）](#3-快速开始与最小包结构本地私有-vs-官方市场)
4. [`manifest.json` 完整契约（`schemaVersion: 1`）](#4-manifestjson-完整契约schemaversion-1)
5. [JavaScript 生命周期钩子与无状态文件预览器](#5-javascript-生命周期钩子与无状态文件预览器)
6. [声明式原生交互界面（16 类控件 · 9 类预览组件）](#6-声明式原生交互界面16-类控件--9-类预览组件)
7. [原子文件变更与一键撤销（`⌘Z` Undo 契约）](#7-原子文件变更与一键撤销z-undo-契约)
8. [原生画布 Canvas v2（9 类图层与排版测量）](#8-原生画布-canvas-v29-类图层与排版测量)
9. [`globalThis.dirdeck` 宿主 API 完整参考](#9-globalthisdirdeck-宿主-api-完整参考)
10. [权限模型、用户自配 AI/本地端点与安全红线](#10-权限模型用户自配-ai本地端点与安全红线)
11. [校验、离线测试（`--test`）、打包与上架](#11-校验离线测试--test打包与上架)

---

## 1. 架构定位与零成本保证

DirDeck 插件平台采用 **宿主纯原生 + 独立沙盒 JS 辅助进程（`DirDeckPluginRunner`）** 架构：

- **主程序零 `JavaScriptCore` 链接、关闭功能零资源占用**：`DirDeck.app` 与 `DirDeckCore.framework` 本身不链接 `JavaScriptCore`；「自定义插件」关闭时，不扫描插件目录、不拉起辅助进程、不驻留任何内存或后台定时任务。
- **同步编排、原生执行**：插件只写轻量同步 JavaScript 负责业务规则与状态拼装；所有重活（PDF/OFD/DOCX/XLSX/EPUB 版面提取、Apple Vision OCR、PDF 合并/拆分/水印、CoreGraphics/CoreImage 图像处理、AVFoundation 抽帧、zlib 归档、原子重命名/移动）全部在纯 Swift 宿主侧按路径零拷贝执行，不经过 JS 内存。
- **零 WebView、原生 SwiftUI 体验**：插件返回声明式 JSON 描述，DirDeck 原生渲染深浅色适配、快捷键（`Escape` 关闭、`⌘Return` 执行主操作）、进度条、拖拽追加文件与系统撤销栈（`⌘Z`）。
- **无命令行、最小权限隔离**：不开放 Shell/子进程，所有路径访问受当次选中范围 + `workspace.pick*` 授权范围约束，文件变更统一先预览再原子提交。

---

## 2. 开放能力全景矩阵（14 大命名空间 · 57 个原生接口）

| 能力域 | 核心接口 | 典型可落地的真实生产力场景 |
| --- | --- | --- |
| **文档版面与离线 OCR** | `doc.extractLayout`（PDF/OFD/DOCX/XLSX/EPUB）、`ocr.recognize`（Apple Vision） | 发票/合同/报销单字段提取、扫描件识别、表格数据汇总、多格式文档检索与比对 |
| **原生 PDF 工具箱** | `pdf.info / merge / split / extractPages / compress / rotate / toImages / fromImages / watermark` | 发票合页排版、按页拆分合同、批量加盖水印、压缩归档、图片转 PDF |
| **图像与 Canvas v2** | `image.info / palette / transform`（8 种变换含 Vision 抠图与局部马赛克）、`canvas.render / measureText` | 截图美化、敏感区域自动打码、批量压缩转格式、二维码/海报/报告卡片合成 |
| **音视频与格式转换** | `media.info / extractFrames / extractAudio`、`convert.formats / run` | 视频关键帧缩略图网格、批量提取音轨、图片/文档/音频格式批处理 |
| **归档、哈希与目录对比** | `archive.list / extract / create`、`hash.digest / digestFile`、`folder.diff` | ZIP 包内容预检与选择性解压、发布产物多算法校验、双目录增量比对 |
| **原子可控文件变更** | `outputs`、`createFolders`、`renames`、`moves`、`replacements`、`tagUpdates` | 预览核对后批量重命名、按日期/分类移动归档、原位压缩替换（自动备份可撤销）、批量打 Finder 标签 |
| **交互工作台与文件预览** | 16 类表单控件、9 类预览（含可勾选/内联编辑 `diffCard` 表格）、多命令 `group`、无状态 `contributions.previews` | 多步骤批量核对工作台、拖拽追加文件、扩展自定义格式文件预览 |
| **用户自配 AI / 本地模型** | `networkPolicy` + `endpoint` 控件 + `secrets` 钥匙串 + `http.request / uploadFile / downloadToStaged` | 接入用户自填 OpenAI 兼容 HTTPS API 或本机 Ollama / LM Studio（`127.0.0.1:<port>`）做智能分类与字段抽取 |

---

## 3. 快速开始与最小包结构（本地私有 vs 官方市场）

### 3.1 一键生成脚手架并离线验收

```bash
# 1. 生成脚手架（--template 可选 studio | form | instant）
python3 scripts/pack_plugin.py --init ./my-plugin \
  --id org.example.my-plugin \
  --name "My Plugin" \
  --template studio

# 2. 静态校验 manifest、路径、权限、SVG/PNG 与安全红线
python3 scripts/pack_plugin.py --validate ./my-plugin

# 3. 使用 Swift 对齐的模拟宿主在 macOS jsc / Node 中离线跑通生命周期
python3 scripts/pack_plugin.py --test ./my-plugin --fixture ./fixtures
```

### 3.2 本地私有安装 vs 官方市场上架要求对比

| 维度 | 本地私有安装（个人 / 团队内用） | 提交到官方签名市场（PR 上架） |
| --- | --- | --- |
| 是否需要公开源码 / 提 PR | **不需要**，完全离线本地加载 | 向 `fuxiaoai/dirdeck-plugins` 提 PR 审校后自动 Ed25519 签名 |
| 导入格式 | 本地文件夹、`.ddplugin` 或标准 `.zip`（支持拖入） | 仓库内 `plugins/<manifest.id>/`，CI 自动打包 |
| 最少必填文件 | **仅 2 个文件**：`manifest.json` + `main.js` | `manifest.json` + `main.js` + 建议 `icon.png`、`preview.png`、`README.md` |
| 目录命名 | 任意目录名（自动忽略 `.git`、`.DS_Store`、`__MACOSX`） | 目录名必须等于 `manifest.id` |
| 更新方式 | 再次「安装本地插件…」或重新拖入覆盖，自动保留配置与钥匙串密钥 | 递增三段 SemVer 版本号并提交 PR |
| 共同安全上限 | 官网版限定；解包 ≤ 32 MiB、≤ 500 条目、≤ 16 层嵌套；零符号链接、零路径穿越、零 Mach-O 二进制；仅 13 项权限白名单 | 同左 + CI 文件白名单 + 无宿主加载检查 |

### 3.3 本地安装步骤（DirDeck 官网版）

1. 打开 **设置 → 高级功能 → 自定义插件**（`⌘,`）并启用自定义插件。
2. 点击 **安装本地插件…**，或直接把本地文件夹 / `.ddplugin` / `.zip` **拖入插件列表**，核对权限后确认安装。
3. 在文件列表选中匹配文件 → 右键 **文件工具箱**（或固定到顶部操作栏）运行；执行文件变更后可随时按 `⌘Z` 撤销。

---

## 4. `manifest.json` 完整契约（`schemaVersion: 1`）

完整 TypeScript 结构见 [`dirdeck-plugin.d.ts`](dirdeck-plugin.d.ts)。核心新增与关键字段如下：

```json
{
  "schemaVersion": 1,
  "id": "org.example.doc-organizer",
  "name": "Document Organizer",
  "localizedName": { "zh-Hans": "文档智能整理" },
  "version": "1.0.0",
  "author": "Your Name",
  "summary": "Extract fields from PDF/OFD/images, preview edits, and batch rename or file into folders.",
  "localizedSummary": { "zh-Hans": "解析 PDF/OFD/扫描件字段，预览编辑后批量重命名或分类归档。" },
  "category": "files",
  "icon": "text.viewfinder",
  "iconFile": "icon.png",
  "menuIconFile": "menu-icon.svg",
  "entry": "main.js",
  "permissions": ["files.read", "files.organize", "workspace.pick", "storage", "secrets", "network"],
  "allowedDomains": [],
  "networkPolicy": {
    "allowUserConfiguredEndpoint": true,
    "allowUserLoopback": true
  },
  "timeoutSeconds": 120,
  "settingsSchema": {
    "sections": [
      {
        "id": "ai",
        "title": "可选 AI 解析端点",
        "fields": [
          { "id": "endpoint", "kind": "endpoint", "label": "API 地址", "allowsLoopback": true, "placeholder": "http://127.0.0.1:11434/v1/chat/completions" },
          { "id": "apiKey", "kind": "password", "label": "API Key", "bindSecretKey": "api_key" }
        ]
      }
    ]
  },
  "contributions": {
    "previews": [
      { "id": "ofd-preview", "extensions": ["ofd"], "priority": 10, "maxFileMb": 32 }
    ]
  },
  "commands": [
    {
      "id": "rename",
      "group": "doc-suite",
      "title": "Smart Rename…",
      "localizedTitle": { "zh-Hans": "智能重命名…" },
      "icon": "pencil.and.list.clipboard",
      "presentation": "studio",
      "windowSize": { "width": 960, "height": 640 },
      "acceptsDroppedFiles": true,
      "match": {
        "target": "files",
        "extensions": ["pdf", "ofd", "png", "jpg", "jpeg"],
        "markerFiles": [],
        "markerDirectories": [],
        "minSelection": 1,
        "maxSelection": 200
      }
    }
  ]
}
```

### 字段关键约束

- **`timeoutSeconds`**：整数 `5...300`（默认 `30`），用于长批量 OCR / PDF / AI 推理。
- **`networkPolicy`**：启用 `allowUserConfiguredEndpoint`（允许用户自填 HTTPS 域名）或 `allowUserLoopback`（允许 `http(s)://127.0.0.1:<port>` / `localhost:<port>`）时，即使 `allowedDomains` 为空也合法；实际放行域名完全由用户在插件设置页 `kind: "endpoint"` 字段中主动填写。
- **`contributions.previews`**：最多 `8` 个无状态文件预览提供器；须声明 `files.read`；`extensions` 1–32 个、`priority` `-100...100`、`maxFileMb` `1...64`。纯预览插件允许 `commands: []`。
- **`commands[].group`**：同一插件内带相同 `group` 或多命令的 Studio 弹窗支持在左侧栏无缝切换命令，复用同一子进程 VM 内存缓存。
- **`commands[].acceptsDroppedFiles`**：为 `true` 时，允许用户把额外文件直接拖进已打开的插件窗口追加处理，并自动扩展当次可读作用域。
- **`commands[].match.markerFiles` / `markerDirectories`**：上下文目录特征检测（最多各 16 个简单文件名，例如 `["package.json"]`、`[".git"]`），仅当当前目录存在任一标记项时展示该命令。

---

## 5. JavaScript 生命周期钩子与无状态文件预览器

`main.js` 挂载 `globalThis.dirdeckPlugin = { ... }`，**所有钩子必须同步返回普通对象（禁止 `async` / `Promise`）**：

| 钩子 | 调用时机与超时 | 关键约束与最佳实践 |
| --- | --- | --- |
| `prepare(ctx)` | 打开命令时（`timeoutSeconds`） | 返回 `{ mode, title, subtitle?, size?, initialValues?, initialAction?, acceptsDroppedFiles?, schema?, studioLayout?, preview?, statusBadges?, footerSummary?, actions?, resultView? }`。若初始解析耗时（OCR / AI），先返回占位提示并设置 `initialAction: "scan"`，窗口打开后立即自动执行并展示原生进度条。 |
| `renderPreview(ctx)` | 修改表单时防抖调用（约 80ms，**5 秒超时**） | **严格只读纯计算**：禁止在 `renderPreview()` 内调用任何写入暂存区、PDF/图像/媒体/归档转换、`workspace.pick*`、`storage.set/remove`、`secrets.*`、`clipboard.*` 或 `http.*`（宿主会直接抛安全错误拦截）。 |
| `handleAction(ctx)` | 点击底部按钮、表单内联 `button`、表格 `rowActions` 或 `initialAction`（`timeoutSeconds`） | 通过 `ctx.actionId` 与 `ctx.eventPayload` 分流处理；可 `keepOpen: true` 返回 `updatedPreview / updatedSchema / updatedActions / updatedStatusBadges / updatedFooterSummary / patchValues` 动态刷新界面，或提交原子文件变更。 |
| `previewOpen(ctx)` | 预览匹配后缀文件时（10 秒超时） | 接收 `{ providerId, locale, file }`，返回 `{ pageCount, title? }`（`pageCount` 需在 `1...1000`）。 |
| `previewRender(ctx)` | 渲染指定页时（15 秒超时） | 接收 `{ providerId, locale, file, pageIndex, targetWidth, targetHeight }`，返回 `{ stagedImagePath?, canvas?, widthPx?, heightPx? }`（二选一返回暂存图或原生 Canvas 描述）。 |

2.6 SDK 预览版为命令的 `ctx.items` 中每一项和预览器的 `ctx.file` 增加可选字段 `isSymbolicLink`。离线测试会提供此字段，DirDeck 2.5 中缺失时表示未知。操作要求排除符号链接时，遇到 `item.isSymbolicLink !== false` 请停止操作。该字段只描述采集时的文件条目，不授予访问权限，也不能排除父目录中的链接或执行前发生的变化。

---

## 6. 声明式原生交互界面（16 类控件 · 9 类预览组件）

### 6.1 16 类原生表单控件（`schema.sections[].fields[].kind`）

- 基础控件：`segmented`、`select`、`slider`、`toggle`、`text`、`multiline`、`number`、`colorSwatch`、`colorPicker`、`stepper`、`note`。
- **扩展交互控件**：
  - `button`：内联操作按钮（`actionId`、`systemImage`），点击直接触发 `handleAction(ctx)`（如「测试连接」「重新解析」）。
  - `password`：密文输入框，配置 `bindSecretKey` 后自动与 macOS 钥匙串绑定，明文不落盘到普通设置 JSON。
  - `chips`：标签/关键词数组编辑控件（值类型 `string[]`）。
  - `pathPicker`：原生路径选择器（`pickerMode: "directory" | "file" | "files"`、`allowedExtensions`），选中后自动授予读写作用域。
  - `endpoint`：带格式与安全校验的 URL 输入框（`allowsLoopback: true` 时允许本地环回端口），与 `manifest.networkPolicy` 联动。

每个字段均支持 `visibleWhen: { field, equals?, notEquals?, inValues? }` 条件显隐。

### 6.2 9 类原生预览组件（`preview.kind`）

| `kind` | 适用场景与核心属性 |
| --- | --- |
| `table` | **核心批量核对工作台**。支持 `style: "table"`（多列表格）与 `style: "diffCard"`（每条展示红 `- fromLabel` → 绿 `+ toLabel` 对比卡片）；支持 `checkable` 勾选、`editable` 内联改名、`validateFilenames` 重名与非法字符实时标红、`searchable`、`showFilterBar`、`rowActions` 每行快捷图标（如眼睛图标定位文件）。 |
| `gallery` | 缩略图勾选网格（`stateKey`, `items[]`, `checkable`, `columns`），适合图片批处理、视频抽帧与 PDF 页面挑选。 |
| `diffViewer` | 双栏/统一文本差异查看器（`beforeText`, `afterText`, `beforeTitle`, `afterTitle`, `mode: "sideBySide" \| "unified"`）。 |
| `zoomImage` | 可缩放预览图 + 归一化 `0..1` 坐标标注框（`path`, `caption`, `overlays: [{ x, y, width, height, label?, color? }]`），适合校验 OCR 区域与打码位置。 |
| `canvasPreview` | 实时预览 `PluginCanvasSpec` 渲染结果（可选 `checkerboard` 透明底格）。 |
| `imageCompare` | 双图卷帘 / 透明度 / 并排 / 差异对比。 |
| `textPreview` | 等宽文本/代码预览（带顶部统计徽章与一键复制）。 |
| `kvList` | 键值对详情列表（单行可复制 + 全部复制）。 |
| `banner` | 状态引导/空态/警告横幅（`tone`, `title`, `message`）。 |

### 6.3 交互表格状态与底部计数联动

当 `preview` 为 `{ kind: "table", stateKey: "plan", style: "diffCard", ... }` 时：
- 宿主实时将用户的勾选与内联编辑结果同步到 **`ctx.values.plan`**：
  `{ checkedIds: ["row-1", ...], edits: { "row-1": { toLabel: "修改后的文件名.pdf" } } }`（普通多列表格按 `{ [editableColumn]: "..." }` 存放）。
- 底部主按钮可配置 `countBinding: "checkedRows"` 与 `disabledWhenEmptySelection: true`，自动渲染 `确认执行 (16)` 并在未勾选任何项时禁用。
- 点击某行的 `rowActions` 图标时，宿主调用 `handleAction`，传入 `ctx.actionId = action.id` 与 `ctx.eventPayload = { rowId, sourcePath }`。

---

## 7. 原子文件变更与一键撤销（`⌘Z` Undo 契约）

插件严禁直接改写用户文件，而是在 `handleAction(ctx)` 返回结构化变更提案，由 DirDeck 统一预检路径、检测冲突、原子提交并记入原生撤销栈：

| 返回字段 | 所需权限 | 条目结构 | 撤销行为 |
| --- | --- | --- | --- |
| `outputs` | `files.write` | `{ stagedPath, targetName?, relativeDirectory?, commitInsideSelectedDirectory?, targetRootPath? }` | 移除新生成文件 |
| `createFolders` | `files.write` | `string[]`（在 `targetDirectory` 创建目录） | 移除新建空目录 |
| `renames` | `files.organize` | `{ sourcePath, targetName }`（纯文件名，禁含 `/`） | 批量恢复原文件名 |
| `moves` | `files.organize` | `{ sourcePath, relativeDirectory, targetName?, targetRootPath? }` | 批量移回原位置并恢复原名 |
| `replacements` | `files.modify` | `{ sourcePath, stagedPath }`（自动备份原文件） | 从备份恢复原文件内容 |
| `tagUpdates` | `files.organize` | `{ sourcePath, add?: string[], remove?: string[], replace?: string[] }` | 恢复原有 Finder 标签 |

> **单动作单变更铁律**：单次 `handleAction()` 返回中，上述 6 类变更数组**最多只能出现 1 种**（否则宿主拒收），以确保每次操作对应一条清晰可逆的 `⌘Z` 撤销记录；压缩包虚拟工作区内禁止 `renames`、`moves`、`replacements` 与 `tagUpdates`。

---

## 8. 原生画布 Canvas v2（9 类图层与排版测量）

需要 `canvas.render` 权限。`PluginCanvasSpec` 上限为单边 `8192 px`、总像素 `64,000,000`、最多 `256` 个图层；支持导出 `png` / `jpg` / `heic` / `webp`：

- **9 类图层 (`layers[].kind`)**：`rect`、`roundedImage`（或 `image`，支持 `srcRect`、`clipRect`、`blurRadius`、`flipX/Y`、`rotation`）、`windowChrome`、`text`（支持富文本 `spans[]` 与 `rotation`）、`badge`、`divider`、`line`（支持 `dash` 虚线）、`svg`（内联 `svgText` 或包内路径）、`qr`（原生二维码生成）。
- **文本排版测量**：调用 `dirdeck.canvas.measureText({ text, spans?, fontSize, fontWeight?, fontFamily?, wrapWidth? })` 返回精确 `{ width, height, lineCount }`，实现精准自适应布局。

---

## 9. `globalThis.dirdeck` 宿主 API 完整参考

> 所有调用均为同步阻塞 IPC；完整类型签名以 [`dirdeck-plugin.d.ts`](dirdeck-plugin.d.ts) 为准。

### 9.1 运行时控制
- `dirdeck.checkCancelled()`：在循环中定期调用，用户取消或超时时立即中止。
- `dirdeck.progress(completed, total, message?)`：更新原生进度条（宿主 50ms 节流）。
- `dirdeck.log(level, message)`：`level` 为 `"debug" | "info" | "warn" | "error"`，输出至插件日志面板。
- `dirdeck.t(key, fallback?)`：读取 `locales/<lang>.json`（自动回退 `en.json` 和 `fallback`）。

### 9.2 文件与元数据（`files.*`）
- `files.stat(path)` -> `{ path, name, isDirectory, size, modifiedAt }`
- `files.metadata(path)` -> `{ path, name, extension, isDirectory, isHidden, size, createdAt, modifiedAt, uti, finderTags, rawFinderTags, labelNumber? }`
- `files.readText(path, maxBytes?)` / `files.readBytesBase64(path, maxBytes?)`（单次上限 16 MiB）
- `files.listDirectory(dirPath, { recursive?, includeHidden?, maxDepth?, maxEntries?, ignoreDirs? })`（跳过符号链接，最大深度 16、最多 10,000 条）
- `files.searchContent(dirPath, query, { maxMatches? })` -> `Array<{ path, relativePath, name, line, snippet }>`
- `files.writeStagedText(relativePath, text)` / `files.writeStagedBytesBase64(relativePath, base64)` / `files.copyToStaged(sourcePath, relativePath)` -> `{ stagedPath, byteSize }`（单次写入上限 64 MiB，单次会话总暂存上限 512 MiB）

### 9.3 文档版面提取与离线 OCR（`doc.*` / `ocr.*`）
- `doc.extractLayout(path, { pages?, maxPages?, includeBlocks?, includeTables? })`：支持 **PDF / OFD / DOCX / XLSX / EPUB**。返回 `{ sourceKind, pageCount, hasTextLayer, text, pages: [{ pageNumber, width, height, blocks: [{ text, x, y, width, height, confidence? }] }], tables?: [{ sheetName, rows }] }`。其中 `x, y, width, height` 全部归一化为 `0..1` 左上角坐标系，按人类阅读顺序排序；当 PDF 为纯扫描件或禁止复制时返回 `hasTextLayer: false`，方便无缝降级到 OCR。
- `ocr.recognize(path, { languages?, level?: "fast" | "accurate", pages?, maxDimension? })`：离线 Apple Vision OCR，支持图片、扫描版 PDF 与 OFD（单次最多 8 页），返回完全一致的 `PluginLayoutDocument`（`sourceKind: "vision-ocr"`）。

### 9.4 图像与画布（`image.*` / `canvas.*`）
- `image.info(path)`：返回宽高、方向、DPI、色域、相机/镜头/EXIF 与可选 GPS 经纬度。
- `image.palette(path, count?)` -> `{ colors: string[] }`（提取 1–8 个主色十六进制值）。
- `image.transform(path, spec)`：`spec.operation` 支持 `"convert" | "compress" | "rotate" | "crop" | "watermark" | "removeBackground" | "stripLocation" | "mosaic"` -> `{ stagedPath, width, height, byteSize }`。
- `canvas.render(spec)` / `canvas.measureText(spec)`。

### 9.5 PDF / 媒体 / 格式转换 / 归档 / 哈希 / 目录比对
- `pdf.info(p)`、`pdf.merge(paths, { outputName? })`、`pdf.split(p, { everyPages? | targetFileCount? | ranges? }) -> { outputs }`、`pdf.extractPages(p, pages)`、`pdf.compress(p, { level?: "compact"|"balanced"|"small" })`、`pdf.rotate(p, degrees, pages?)`、`pdf.toImages(p, { format?, dpi?, quality? }) -> { pageCount, byteSize, images }`、`pdf.fromImages(paths, { pageLayout?, fitToPage?, allowUpscaling?, outputName? })`、`pdf.watermark(p, { text, opacity?, angle?, fontSize?, layout?, color?, outputName? })`。
- `media.info(p)` -> `{ path, durationSeconds, hasVideo, hasAudio, width?, height?, fps?, videoBitrate?, audioBitrate? }`、`media.extractFrames(p, { count?, timestamps?, maxDimension? }) -> { frames }`、`media.extractAudio(p)`。
- `convert.formats(p)` -> `{ sourceFormat, category?, targets }`、`convert.run(p, targetFormat, { quality?, maxDimension?, keepMetadata?, pdfDpi?, pageRange? })`。
- `archive.list(p)` -> `{ totalEntries, entries }`、`archive.extract(p, { prefix? })` -> `{ directory, files }`、`archive.create(paths, { outputName? })` -> `{ stagedPath, entryCount, byteSize }`（进程内 zlib，零外部命令）。
- `hash.digest(algo, text)` / `hash.digestFile(algo, path)`（`algo`: `"md5" | "sha1" | "sha256" | "sha384" | "sha512"`）。
- `folder.diff(leftDir, rightDir, { includeHidden? })` -> `{ leftOnly, rightOnly, updates, conflicts, unchanged, items }`。

### 9.6 工作区、剪贴板、存储、钥匙串与网络
- `workspace.pickDirectory({ title? })` -> `{ path, name } | null`、`workspace.pickFiles({ title?, extensions?, multiple? })` -> `Array<{ path, name }>`、`workspace.reveal(paths)`、`workspace.openFolder(path)`。
- `clipboard.readText()`、`clipboard.writeText(text)`、`clipboard.writeImage(stagedPath)`。
- `storage.get(key)`、`storage.set(key, val)`、`storage.remove(key)`、`storage.keys(prefix?)`（单插件 ≤ 4 MiB）。
- `secrets.get(key)`、`secrets.set(key, val)`、`secrets.remove(key)`（macOS 钥匙串）。
- `http.request({ url, method?, headers?, body? })` -> `{ status, headers, bodyText?, bodyBase64? }`（响应 ≤ 16 MiB，请求体 ≤ 8 MiB，需自行 `JSON.stringify` 与 `JSON.parse`）。
- `http.uploadFile({ url, filePath, method?, fieldName?, fields?, headers?, timeoutSeconds? })` -> `PluginHTTPResponse`（零拷贝 multipart 流式上传，不经 JS 内存）。
- `http.downloadToStaged({ url, relativePath, headers?, timeoutSeconds?, maxBytes? })` -> `{ status, headers, stagedPath, byteSize }`（流式下载至暂存区，上限 256 MiB）。

---

## 10. 权限模型、用户自配 AI/本地端点与安全红线

1. **13 项最小权限白名单**：`files.read`、`files.write`、`files.organize`、`files.modify`、`workspace.pick`、`image.read`、`canvas.render`、`hash`、`clipboard.read`、`clipboard.write`、`storage`、`secrets`、`network`。首次安装及代码更新时都会弹出权限确认单。
2. **SSRF 防护与用户自配 AI 端点**：
   - 默认仅放行 `allowedDomains` 中的精确 HTTPS 域名，阻止一切内网 RFC1918 IP、云元数据 IP、链路本地地址与 DNS 重绑定。
   - 若插件需要调用用户自己的 OpenAI 兼容服务或本机 Ollama/LM Studio，在 `manifest.json` 声明 `networkPolicy` 并在 `settingsSchema` 添加 `kind: "endpoint"` 字段（本地模型需设置 `allowsLoopback: true` 且显式带端口如 `http://127.0.0.1:11434/...`），API Key 使用 `kind: "password"` + `bindSecretKey` 存入钥匙串。
3. **禁止事项**：禁用 `eval`、`Function`、`require`、`import`、`fetch`、`XMLHttpRequest`、`WebSocket`、Shell 命令、原生二进制、符号链接、代码混淆与隐私埋点。
4. **版本边界**：自定义插件仅限 **DirDeck 官网版**；App Store 沙盒版默认关闭第三方插件。

---

## 11. 校验、离线测试（`--test`）、打包与上架

```bash
# 1. 静态规范校验
python3 scripts/pack_plugin.py --validate ./my-plugin

# 2. JS 语法与无宿主加载检查
node --check ./my-plugin/main.js
node scripts/check-load.cjs < ./my-plugin/main.js

# 3. 离线模拟宿主验收（支持传入真实样本目录 --fixture 与指定命令 --command）
python3 scripts/pack_plugin.py --test ./my-plugin --fixture ./fixtures

# 4. 打包成 .ddplugin 分发给同事或备用
python3 scripts/pack_plugin.py ./my-plugin -o ./dist
```

如需公开上架到[官方签名插件市场](https://dirdeck.com/plugins/)，请将插件放入 `plugins/<manifest.id>/`，补充无元数据 512×512 `icon.png` 与 640×640 虚构样例 `preview.png`，参照 [CONTRIBUTING.md](../CONTRIBUTING.md) 向 `main` 提交单个 PR；审校合入后 CI 自动 Ed25519 签名发布。
