# DirDeck 插件开发接入指南

> 用纯 JavaScript（Apple `JavaScriptCore`）+ 声明式 JSON 界面，为 **DirDeck** 编写原生 macOS 文件工具和带实时预览的弹窗工作台——零 WebView、零前端构建工具链，5 分钟跑通第一个插件。

**English Version**: See [DirDeck Plugin Developer Guide (`PLUGIN_DEVELOPER_GUIDE.md`)](PLUGIN_DEVELOPER_GUIDE.md).

---

## 目录

1. [设计理念与架构特点](#1-设计理念与架构特点)
2. [5 分钟快速上手](#2-5-分钟快速上手)
3. [插件包结构（`.ddplugin`）与本地开发流](#3-插件包结构ddplugin与本地开发流)
4. [`manifest.json` 完整字段参考（`schemaVersion: 1`）](#4-manifestjson-完整字段参考schemaversion-1)
5. [文件与选区匹配规则（`match`）](#5-文件与选区匹配规则match)
6. [JavaScript 生命周期钩子（`main.js`）](#6-javascript-生命周期钩子mainjs)
7. [声明式原生弹窗 UI（`instant` / `form` / `studio` / `result`）](#7-声明式原生弹窗-uiinstant--form--studio--result)
8. [原生画布渲染规范（`PluginCanvasSpec`）](#8-原生画布渲染规范plugincanvasspec)
9. [`globalThis.dirdeck` 宿主 API 完整参考](#9-globalthisdirdeck-宿主-api-完整参考)
10. [权限模型、安全红线与官网版 / App Store 版边界](#10-权限模型安全红线与官网版--app-store-版边界)
11. [校验、调试与打包（`pack_plugin.py`）](#11-校验调试与打包pack_pluginpy)
12. [提交到官方自定义插件市场（PR 接入流程）](#12-提交到官方自定义插件市场pr-接入流程)

---

## 1. 设计理念与架构特点

DirDeck 插件在独立的沙盒进程中使用 **JavaScriptCore** 执行，所有弹窗控件、文本预览、图片对比与画布合成全部由宿主用 **SwiftUI / AppKit / CoreGraphics / CoreImage / CoreText** 原生渲染：

- **无 WebView / 无 HTML 打包负担**：插件只需要返回轻量的 JSON 界面描述，DirDeck 自动渲染符合 macOS 规范的深浅色外观、快捷键（`Escape` 关闭、`⌘Return` 执行主操作）以及 原生滚动和滑块交互。
- **开箱即写，零编译**：一个完整插件最少只需要 `manifest.json` 和 `main.js` 两个文件（外加可选的 `locales/*.json` 多语言包和 `icon.png` 图标）。
- **最小权限隔离**：插件只能读取用户当次选中的文件或目录，只能先写入临时暂存区（由宿主原子落盘、防覆盖并接入撤回栈），密钥走 macOS 钥匙串，网络请求仅限 `allowedDomains` 白名单内的 HTTPS 域名。

### 下载前预览

DirDeck 默认不预装插件。「发现」中把指针停在插件上，或点按图标，即可查看圆形效果图、简介和权限。这一步不运行插件。建议在 `manifest.json` 加入 `"iconFile": "icon.png"` 与 `"previewFile": "preview.png"`。图标使用 128 至 1024 像素，预览图使用 320 至 1024 像素。两张图都应是正方形静态 8 位 RGB 或 RGBA PNG，每张不超过 512 KiB，移除元数据和交错编码。请使用虚构文件展示实际效果，重要内容居中。安装包包含图标，预览图单独发布。

`renderPreview` 只能读取获准的文件和本地设置、计算结果或返回界面描述。写入、联网、剪贴板和凭据操作请放在用户触发的 `handleAction`。控件标识符必须唯一，表单最多 24 个分区、128 个字段，每个字段最多 256 个选项，底部最多 12 个操作。脚本变更后要重新安装并确认权限。

---

## 2. 5 分钟快速上手

### 第一步：一键生成脚手架

仓库内置了零外部依赖的 Python 3 工具 `scripts/pack_plugin.py`：

```bash
python3 scripts/pack_plugin.py --init ./hello-hasher \
  --id com.example.hello-hasher \
  --name "文件哈希助手" \
  --template studio
```

执行后会生成可直接运行的插件目录：

```text
hello-hasher/
  manifest.json
  main.js
  locales/
    en.json
    zh-Hans.json
```

`--template` 可选 `studio`（带实时预览的双栏工作台）、`form`（参数表单弹窗）或 `instant`（点击即执行的无弹窗命令）。

### 第二步：编写核心逻辑（最简示例）

如果只需要一个点击即把选中文件的 SHA-256 复制到剪贴板的命令，总共不到 40 行代码：

**`manifest.json`**
```json
{
  "schemaVersion": 1,
  "id": "com.example.copy-sha256",
  "name": "Copy SHA-256",
  "localizedName": { "zh-Hans": "复制 SHA-256" },
  "version": "1.0.0",
  "author": "Your Name",
  "summary": "Compute SHA-256 checksums for selected files and copy to clipboard.",
  "localizedSummary": { "zh-Hans": "计算所选文件的 SHA-256 校验值并复制到剪贴板。" },
  "category": "utility",
  "icon": "number.square",
  "entry": "main.js",
  "permissions": ["files.read", "hash", "clipboard.write"],
  "allowedDomains": [],
  "commands": [
    {
      "id": "copy-sha256",
      "title": "Copy SHA-256",
      "localizedTitle": { "zh-Hans": "复制 SHA-256 校验值" },
      "icon": "number.square",
      "presentation": "instant",
      "match": {
        "target": "files",
        "anyFile": true,
        "minSelection": 1,
        "maxSelection": 50
      }
    }
  ]
}
```

**`main.js`**
```js
"use strict";

globalThis.dirdeckPlugin = {
  prepare() {
    return { mode: "instant", title: "复制 SHA-256", initialValues: {}, actions: [] };
  },

  handleAction(ctx) {
    const lines = ctx.items.map((item, idx) => {
      dirdeck.checkCancelled();
      dirdeck.progress(idx, ctx.items.length, item.name);
      return `${dirdeck.hash.sha256File(item.path)}  ${item.name}`;
    });
    return {
      ok: true,
      message: `已复制 ${lines.length} 个文件的 SHA-256。`,
      copiedText: lines.join("\n"),
      keepOpen: false
    };
  }
};
```

### 第三步：校验、加载与打包

```bash
# 本地校验 manifest、路径与安全规则
python3 scripts/pack_plugin.py --validate ./hello-hasher

# 打包为可分发的 .ddplugin 压缩包（输出 com.example.hello-hasher-1.0.0.ddplugin）
python3 scripts/pack_plugin.py ./hello-hasher -o ./dist
```

在 **DirDeck 官网版 / 本地开发版** 中安装测试（私有插件无需提交到公开市场）：
1. 打开 **设置 → 高级功能 → 自定义插件**（快捷键 `⌘,`）并开启开关。
2. 点击 **安装本地插件…**（或直接把本地开发目录、`.ddplugin` 或标准 `.zip` 压缩包**拖入插件列表区域**）。
3. 在权限确认弹窗中核对插件声明的权限和域名，点击确认安装；安装完成后会自动切到「已安装」列表。
4. 在文件列表中选中匹配的文件 → 右键 **文件工具箱（File Toolbox）**（或固定到顶部操作栏） → 点击你的命令即可运行。
5. 修改本地代码后，再次点击 **安装本地插件…** 选择同一目录/包（或直接再次拖入）确认权限即可覆盖更新，已保存的插件配置和钥匙串密钥会自动保留。*(出于安全校验，DirDeck 会在安装时拷贝插件并写入批准摘要，直接修改安装目录内的文件会被拦截直至重新安装。)*

---

## 3. 插件包结构、本地私有安装要求与开发流

DirDeck 官网版原生支持 **本地私有插件直接安装**，无需上传代码或提交 PR。`.ddplugin` 本质上是标准 ZIP 归档（已声明 UTType `com.dirdeck.plugin`），DirDeck 进程内使用原生 `zlib` 解包校验，不调用外部 `unzip` 命令行；安装入口同时支持**未打包的本地文件夹、`.ddplugin` 与标准 `.zip` 压缩包**（支持根目录直放或单层文件夹包裹，并支持直接拖入「自定义插件」页面）。

### 本地私有安装 vs 官方市场上架要求对比

| 项目 | 本地私有安装（个人 / 团队内用） | 提交到官方自定义插件市场（PR 上架） |
| --- | --- | --- |
| 是否需要公开源码 / 提 PR | **不需要**，纯本地离线安装运行 | 需要向 `fuxiaoai/dirdeck-plugins` 提 PR 并通过审校 |
| 导入格式 | 本地文件夹、`.ddplugin` 或标准 `.zip`（支持点击「安装本地插件…」或拖入） | 仓库内 `plugins/<manifest.id>/`，CI 自动打包签名 |
| 最少必填文件 | 仅 2 个文件：`manifest.json` + `main.js`（`entry` 支持自定义包内 `.js` 相对路径） | `manifest.json` + `main.js`（固定 `main.js`）+ 建议 `icon.png`、`preview.png`、`README.md` |
| 本地目录名 | **任意目录名**（安装时自动按 `manifest.id` 归档，自动忽略 `.git`、`.DS_Store`、`__MACOSX`） | 必须与 `manifest.id` 完全一致 |
| 图标与预览图 | **全部可选**：可仅用 SF Symbol；`iconFile` 支持 PNG/JPEG/WebP（≤ 512 KiB，≤ 1024 px）；无需 `preview.png` | 建议 512×512 无元数据静态 PNG `icon.png` + 640×640 虚构样例 `preview.png` |
| 代码修改后更新方式 | 再次「安装本地插件…」或拖入覆盖安装并确认权限（保留已有设置与钥匙串密钥，版本号可不变） | 递增三段 SemVer 版本号并提交 PR |
| 共同安全硬红线 | 官网版限定；≤ 32 MiB / ≤ 500 条目 / ≤ 16 层嵌套；严禁符号链接、路径穿越、Mach-O 二进制；仅 `JavaScriptCore` + 10 项权限白名单；`network` 必须声明精确 HTTPS `allowedDomains` | 同左侧全部红线 + CI 文件白名单 + 无宿主加载校验 |

### 标准目录结构

```text
<plugin-root>/
  manifest.json        # 必填，UTF-8 JSON，<= 512 KiB
  main.js              # 必填（目录上架要求固定为 main.js），UTF-8 JS，<= 1 MiB
  icon.png             # 建议提供（manifest.iconFile），512×512 无元数据静态 PNG，<= 512 KiB
  preview.png          # 建议提供（manifest.previewFile），640×640 虚构样例 PNG（不打入 .ddplugin）
  menu-icon.svg        # 可选（manifest.menuIconFile），软件内右键与顶部操作栏单色静态 SVG，<= 32 KiB
  icons/*.svg          # 可选（command.iconFile），单命令专属单色静态 SVG，<= 32 KiB
  locales/             # 可选，供 dirdeck.t(key, fallback) 读取的多语言词条
    en.json            # 扁平 {"key": "value"} JSON，单文件 <= 256 KiB
    zh-Hans.json
```

### 强约束安全校验（安装器与 `pack_plugin.py` 完全一致）

无论通过 `.ddplugin` 还是本地文件夹导入，以下任何一条不满足都会直接拒绝安装：

| 校验项 | 规则与上限 |
| --- | --- |
| `manifest.json` 体积 | `<= 512 KiB`（`524,288` 字节） |
| 解包后总体积 | `<= 32 MiB`（`33,554,432` 字节） |
| 条目总数 | `<= 500` 个文件/目录 |
| 符号链接（Symlink） | **严禁包含**（本地目录用 `lstat` 检测，ZIP 检查 Unix `S_IFLNK` 位） |
| 路径穿越 | **严禁包含** `..`、`.` 路径段、开头 `/`、`\`、`:`、NUL 字节或越界解析 |
| 原生二进制 / Mach-O | **严禁包含**（逐文件检查前 4 字节，拦截全部 8 种 Mach-O / FAT 魔数：32 位、64 位及 32/64 位 FAT） |
| `manifest.entry` | 必须是包内安全的相对 `.js` 路径 |
| `manifest.iconFile` | 可选，`<= 512 KiB`，必须通过 PNG / JPEG / WebP 文件头魔数校验（官方市场上架要求无元数据静态正方形 PNG） |
| `manifest.menuIconFile` / `command.iconFile` | 可选，`<= 32 KiB`，仅允许静态单色几何 SVG（`svg/g/path/rect/circle/ellipse/line/polyline/polygon`，≤ 256 元素，禁止 `<script>`/`<foreignObject>`/`url()`/`on*`），原生渲染不经 WebKit |
| `locales/*.json` | 必须是合法的扁平字符串键值对象，单文件 `<= 256 KiB` |

---

## 4. `manifest.json` 完整字段参考（`schemaVersion: 1`）

### 顶层字段

| 字段 | 类型 | 必填 | 默认值 | 说明与限制 |
| --- | --- | --- | --- | --- |
| `schemaVersion` | `integer` | 是 | — | 固定为 `1`。 |
| `id` | `string` | 是 | — | 推荐反向域名（如 `com.yourname.tool`），需匹配 `^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$`。 |
| `name` | `string` | 是 | — | 非空，`<= 100` 字符，默认展示名。 |
| `localizedName` | `object` | 否 | `null` | 各语言展示名，如 `{"zh-Hans": "截图美化"}`。 |
| `version` | `string` | 是 | — | 严格三段式语义化版本 `major.minor.patch`（如 `"1.0.0"`）。 |
| `author` | `string` | 否 | `""` | 作者名称，`<= 100` 字符。 |
| `summary` | `string` | 是 | — | 非空，`<= 240` 字符，建议控制在设置页 2 行以内。 |
| `localizedSummary` | `object` | 否 | `null` | 各语言简介。 |
| `category` | `string` | 否 | `"utility"` | 枚举：`"media"`、`"text"`、`"files"`、`"dev"`、`"utility"`。 |
| `icon` | `string` | 否 | `"puzzlepiece.extension"` | macOS 15+ SF Symbol 名称。 |
| `iconFile` | `string \| null` | 否 | `null` | 可选市场/设置图标相对路径（推荐 `"icon.png"`，512×512 无元数据 PNG，`<= 512 KiB`）。 |
| `previewFile` | `string \| null` | 否 | `null` | 可选市场悬停预览图相对路径（推荐 `"preview.png"`，640×640 虚构样例 PNG，`<= 512 KiB`，不随包安装）。 |
| `menuIconFile` | `string \| null` | 否 | `null` | 可选软件内右键菜单与顶部操作栏单色静态 SVG 路径（推荐 `"menu-icon.svg"`，`<= 32 KiB`）。 |
| `entry` | `string` | 否 | `"main.js"` | JS 入口文件相对路径（提交到官方目录要求固定为 `"main.js"`）。 |
| `permissions` | `string[]` | 否 | `[]` | 声明所需权限，必须是 10 个白名单权限之一（见[第 10 节](#10-权限模型安全红线与官网版--app-store-版边界)）。 |
| `allowedDomains` | `string[]` | 条件必填 | `[]` | 只要申请了 `"network"` 权限就**必须非空**；仅允许纯 HTTPS 主机名或 `*.example.com`，禁止协议头、端口、路径、IP、`localhost`、`*.local` 或 `*`。 |
| `timeoutSeconds` | `integer \| null` | 否 | `30` | 超时秒数，范围 `5...120`（`renderPreview` 固定 5 秒超时）。 |
| `settingsSchema` | `PluginFormSchema \| null` | 否 | `null` | 可选的插件全局配置表单，在「设置 → 高级功能 → 自定义插件」点击配置按钮时渲染，保存后的值通过 `ctx.settings` 传入每次调用。 |
| `commands` | `Command[]` | 是 | — | `1...32` 个命令对象，每个命令 `id` 在插件内唯一。 |

### 命令对象（`commands[]`）

| 字段 | 类型 | 必填 | 默认值 | 说明 |
| --- | --- | --- | --- | --- |
| `id` | `string` | 是 | — | 匹配 `^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$`，同插件内不可重复。 |
| `title` | `string` | 是 | — | 菜单标题（`<= 100` 字符；会打开弹窗的命令建议以 `…` 结尾）。 |
| `localizedTitle` | `object` | 否 | `null` | 多语言菜单标题。 |
| `subtitle` | `string \| null` | 否 | `null` | 简短副标题（`<= 200` 字符）。 |
| `localizedSubtitle` | `object` | 否 | `null` | 多语言副标题。 |
| `icon` | `string` | 否 | `"puzzlepiece.extension"` | SF Symbol 图标名（未提供自定义 SVG 时的回退）。 |
| `iconFile` | `string \| null` | 否 | `null` | 可选单命令专属单色静态 SVG 路径（如 `"icons/diff.svg"`，`<= 32 KiB`），优先于 `menuIconFile`。 |
| `presentation` | `string` | 否 | `"form"` | 呈现模式：`"instant"` / `"form"` / `"studio"`。 |
| `windowSize` | `{ width, height } \| null` | 否 | `null` | 弹窗初始尺寸，宿主会自动钳制在 `420...1240` × `320...860`。 |
| `match` | `MatchSpec` | 否 | `{}` | 选区匹配条件（见下一节）。 |

### 多语言支持

DirDeck 支持 10 种界面语言：`en`、`zh-Hans`、`zh-Hant`、`fr`、`de`、`es`、`it`、`pt-BR`、`ja`、`ko`。
- 静态元信息（插件名、简介、命令标题）写在 `manifest.json` 的 `localized*` 字段里。
- 弹窗内的控件标签、按钮文字、提示文案放在 `locales/zh-Hans.json`、`locales/en.json` 中，在 JS 里用 `dirdeck.t("key", "默认文案")` 读取。

---

## 5. 文件与选区匹配规则（`match`）

```json
"match": {
  "target": "files",
  "anyFile": false,
  "extensions": ["png", "jpg", "jpeg", "webp", "heic", "tiff", "tif"],
  "fileNames": [],
  "minSelection": 1,
  "maxSelection": 20
}
```

| 字段 | 类型 | 默认值 | 含义 |
| --- | --- | --- | --- |
| `target` | `"files" \| "directories" \| "any"` | `"files"` | 限制所选条目全为文件、全为目录，或任意混合。 |
| `anyFile` | `boolean` | `false` | 设为 `true` 时忽略 `extensions` 和 `fileNames` 过滤。 |
| `extensions` | `string[]` | `[]` | 小写扩展名白名单（不含前导点，写了 `.` 也会自动标准化）。 |
| `fileNames` | `string[]` | `[]` | 不区分大小写的精确文件名白名单（如 `["Dockerfile", "Makefile"]`）。 |
| `minSelection` | `integer` (`0...1000`) | `1` | 最少选中数。**设为 `0` 可在目录空白处右键时出现！** |
| `maxSelection` | `integer` (`max(min,1)...1000`) | `max(min, 1)` | 最多选中数。 |

### 支持目录空白处触发（`minSelection: 0`）

当你写的是“在当前文件夹生成模板文件 / 统计当前目录信息”类插件时，将 `minSelection` 设为 `0`：
- 用户在文件夹空白区域右键即可在 **文件工具箱** 中看到你的命令。
- 此时 `ctx.items` 为 `[]`，`ctx.targetDirectory` 为当前文件夹的绝对路径。

### 自动接入 5 大文件工具箱入口

只要插件处于启用状态且 `match` 命中，你的命令会自动出现在 DirDeck 的 5 个交互入口中，无需额外注册：

1. **右键上下文菜单**（选中文件时的「文件工具箱」子菜单，以及 `minSelection == 0` 时的目录空白右键菜单）。
2. **主工具栏**（工具栏中的「文件工具箱」按钮会自动点亮并列出匹配命令）。
3. **右侧检查器（Inspector）**（检查器内的工具箱下拉菜单）。
4. **Quick Orbit 拖拽轨道**（图片类精选插件与轨道图片工具无缝联动）。
5. **压缩包工作区（Archive Workspace）**（在压缩包内右键条目时，宿主自动将选中条目解压到临时目录供插件处理，并将产物安全回写到压缩包中）。

---

## 6. JavaScript 生命周期钩子（`main.js`）

DirDeck 会在独立的后台 `JSContext` 中加载 `main.js`。将钩子对象挂到 `globalThis.dirdeckPlugin`（同时兼容 CommonJS `module.exports`）：

```js
"use strict";

globalThis.dirdeckPlugin = {
  /**
   * 必填。用户触发命令时调用一次。
   * 返回 PluginPrepareResponse 来描述弹窗界面；
   * 若 mode === "instant"，宿主会跳过弹窗并立刻调用 handleAction(ctx)（actionId 为 "run"）。
   */
  prepare(ctx) { ... },

  /**
   * 可选。在 "studio" 或 "form" 弹窗中修改控件时触发（宿主自动做 ~30 ms 防抖）。
   * 要求快速且无副作用（不要在此提交文件或写剪贴板）。
   * 返回 { preview, statusBadges?, footerSummary? }。
   */
  renderPreview(ctx) { ... },

  /**
   * 必填。用户点击弹窗底部操作按钮时调用（ctx.actionId 为按钮 id），
   * 或在 "instant" 模式下自动调用（ctx.actionId 为 "run"）。
   * 返回 PluginActionResponse。
   */
  handleAction(ctx) { ... }
};
```

> **性能优化建议**：弹窗打开期间，DirDeck 会复用同一个 `JSVirtualMachine` 与 `JSContext`（关闭弹窗时立即销毁）。在模块作用域里缓存 `dirdeck.image.info()` 或 `dirdeck.files.listDirectory()` 的结果，可以让拖动滑块时的 `renderPreview()` 在 **5 ms 内**完成。

### 上下文对象 `ctx`

```json
{
  "invocationId": "550E8400-E29B-41D4-A716-446655440000",
  "pluginId": "com.dirdeck.community.folder-diff",
  "commandId": "compare",
  "locale": "zh-Hans",
  "appearance": "dark",
  "targetDirectory": "/example",
  "items": [
    {
      "path": "/example/shot.png",
      "name": "shot.png",
      "stem": "shot",
      "extension": "png",
      "isDirectory": false,
      "size": 182400
    }
  ],
  "settings": {},
  "values": {
    "backgroundPreset": "sunset",
    "padding": 64
  },
  "actionId": "export"
}
```

---

## 7. 声明式原生弹窗 UI（`instant` / `form` / `studio` / `result`）

### 4 种弹窗呈现形态

- **`instant`**：无需弹窗，适合一键复制、一键哈希、一键批量整理。`prepare()` 返回 `{ mode: "instant", title, initialValues: {}, actions: [] }`。
- **`form`**：纯参数配置弹窗（无实时预览区），适合命名规则、API 转换参数等表单类工具。
- **`studio`**：专业实时预览工作台，支持 `studioLayout: "split"`（左右分栏）、`"stack"`（上下布局）或 `"tabs"`（标签页），左侧/主区实时渲染 `preview`，右侧展示参数面板。
- **`result`**：结果卡片视图。可以在 `prepare()` 或 `handleAction()` 返回 `resultView`（键值对表格 + 一键复制全部），适合文件分析、元信息汇总、校验报告。

### 全部 11 种原生表单控件（`PluginFieldKind`）

放在 `schema.sections[].fields[]` 中：

| `kind` | 原生控件 | 常用专属属性 | 值类型 |
| --- | --- | --- | --- |
| `"segmented"` | 分段选择器 | `options: [{ value, label }]` | `string` |
| `"select"` | 下拉菜单选择器 | `options: [{ value, label }]` | `string` |
| `"slider"` | 滑块 + 实时数值 | `min`, `max`, `step`, `unit` | `number` |
| `"toggle"` | 原生开关 | `help`（辅助说明，建议 `<= 2` 行） | `boolean` |
| `"text"` | 单行输入框 | `placeholder`, `required` | `string` |
| `"multiline"` | 多行文本编辑器 | `placeholder`, `required` | `string` |
| `"number"` | 数字输入框 | `min`, `max`, `step`, `unit` | `number` |
| `"colorSwatch"` | 渐变 / 纯色预设色块 | `options: [{ value, label, swatchColors: ["#HEX", ...] }]` | `string` |
| `"colorPicker"` | 系统取色器 | — | `string`（`#RRGGBB`） |
| `"stepper"` | 步进器 | `min`, `max`, `step`, `unit` | `number` |
| `"note"` | 只读提示说明 | `label`, `help` | *(仅展示)* |

### 条件显隐（`visibleWhen`）

根据其它控件的值动态显示或隐藏字段，无需 JS 往返：

```json
{
  "id": "windowStyle",
  "kind": "segmented",
  "label": "标题栏外观",
  "options": [
    { "value": "dark", "label": "深色" },
    { "value": "light", "label": "浅色" }
  ],
  "defaultValue": "dark",
  "visibleWhen": { "field": "windowChrome", "equals": true }
}
```

支持 `equals`、`notEquals`、`inValues`（数组匹配）。

### 5 种实时预览视图（`PluginPreviewSpec`）

通过 `"kind"` 字段区分：

1. **`canvasPreview`** — 内存内实时 CoreGraphics 渲染（拖动参数不写磁盘）：
   ```json
   {
     "kind": "canvasPreview",
     "canvas": { "...": "PluginCanvasSpec" },
     "caption": "shot.png · 1568 × 1066 px",
     "checkerboard": false
   }
   ```
2. **`imageCompare`** — 原生 图像前后对比（支持 `"curtain"` 卷帘、`"opacity"` 透明度叠加、`"sideBySide"` 并排、`"difference"` 差异图，拖拽过程零 JS 通信）：
   ```json
   {
     "kind": "imageCompare",
     "beforePath": "/path/to/before.png",
     "afterPath": "/path/to/after.png",
     "beforeLabel": "原图",
     "afterLabel": "处理后",
     "initialMode": "curtain"
   }
   ```
3. **`textPreview`** — 原生 AppKit `NSTextView`（等宽字体、大文本流畅滚动、顶部统计徽章、一键复制）：
   ```json
   {
     "kind": "textPreview",
     "text": "## Directory Tree\n...",
     "language": "markdown",
     "stats": [
       { "label": "文件数", "value": "8", "tone": "info" },
       { "label": "约 Token", "value": "4,120", "tone": "success" }
     ],
     "copyable": true
   }
   ```
4. **`kvList`** — 键值列表（每行可选独立复制按钮 + 全部复制）：
   ```json
   {
     "kind": "kvList",
     "rows": [{ "key": "SHA-256", "value": "e3b0c442...", "copyable": true }],
     "copyAllText": "SHA-256: e3b0c442..."
   }
   ```
5. **`banner`** — 状态横幅 / 空状态提示（`tone`: `"neutral" | "info" | "success" | "warning" | "error"`）：
   ```json
   {
     "kind": "banner",
     "tone": "warning",
     "title": "当前筛选条件下没有可读的文本文件。",
     "message": "请调整扩展名筛选或调高单文件体积上限。"
   }
   ```

### 底部按钮与 `handleAction` 返回值

在 `prepare().actions` 中声明按钮：

```json
{
  "id": "export",
  "title": "导出图片",
  "systemImage": "square.and.arrow.down",
  "role": "primary",
  "closesOnSuccess": true
}
```

- `role`: `"primary"`（绑定 `⌘Return`）、`"secondary"` 或 `"destructive"`。
- `handleAction(ctx)` 返回结构：

```json
{
  "ok": true,
  "message": "已导出 shot-beautified.png。",
  "outputs": [
    {
      "stagedPath": "/staging/shot-beautified.png",
      "targetName": "shot-beautified.png",
      "relativeDirectory": null,
      "commitInsideSelectedDirectory": false
    }
  ],
  "copiedText": null,
  "copiedImageStagedPath": null,
  "resultView": null,
  "keepOpen": false,
  "patchValues": null,
  "updatedPreview": null
}
```

- **`outputs`**：由 `dirdeck.files.writeStaged*` 或 `dirdeck.canvas.render` 产生的暂存文件路径列表。宿主负责原子移动到目标目录、自动去重防覆盖、登记「撤回（⌘Z）」并在面板中选中新生成的文件。
- **`copiedText` / `copiedImageStagedPath`**：将文本或暂存图片写入系统剪贴板（需声明 `clipboard.write`）。
- **`keepOpen: true`**：执行成功后保持弹窗打开，并在左下角展示 `message` 状态提示（非常适合「复制」类次按钮）。

---

## 8. 原生画布渲染规范（`PluginCanvasSpec`）

同一套 JSON 画布描述既可用于 `canvasPreview` 实时预览，也可传给 `dirdeck.canvas.render(spec)` 导出全分辨率 PNG / JPEG / HEIC。

- **导出格式（`outputFormat`）**：支持 `"png"`、`"jpg"`（兼容 `"jpeg"`）、`"heic"`（兼容 `"heif"`）。注：`"webp"` 在 macOS ImageIO（`CGImageDestination`）下仅支持作为输入图片读取，不可用于画布导出。

- **坐标系**：左上角 `(0, 0)` 为原点，`x` 向右、`y` 向下，单位为画布逻辑像素。
- **渲染上限**：最大 `8192 × 8192` 像素、总像素 `<= 64 MP`、图层数 `<= 256`。
- **颜色格式**：支持 `#RGB`、`#RGBA`、`#RRGGBB`、`#RRGGBBAA`，以及 `"transparent"`、`"clear"`、`"white"`、`"black"`。

### 画布背景（`background`）

- 纯色：`{ "kind": "solid", "color": "#4F46E5" }`
- 线性渐变（支持多色标）：`{ "kind": "linearGradient", "colors": ["#FF6B6B", "#F97316", "#A855F7"], "angle": 135 }`
- 径向渐变：`{ "kind": "radialGradient", "colors": ["#0EA5E9", "#1E293B"] }`
- 透明：`{ "kind": "transparent" }`

### 6 种原生图层（`layers[]`）

| `kind` | 常用属性 |
| --- | --- |
| `"rect"` | `x`, `y`, `width`, `height`, `cornerRadius`, `fill`, `background`, `stroke: { color, width }`, `shadow: { color, radius, dx, dy }`, `opacity` |
| `"roundedImage"` | `path` *(必须在当次选中路径范围内)*, `x`, `y`, `width`, `height`, `cornerRadius`, `topCornerRadius`, `bottomCornerRadius`, `contentMode`（`"fit" \| "fill" \| "stretch"`）, `shadow`, `stroke`, `opacity` |
| `"windowChrome"` | `x`, `y`, `width`, `height`, `titlebarHeight`, `cornerRadius`, `style`（`"dark" \| "light"`）, `title`, `showTrafficLights`, `backgroundColor`, `shadow`, `stroke`, `opacity` |
| `"text"` | `text`, `x`, `y`, `width`, `height`, `fontSize`, `fontWeight`（`"ultraLight"`..`"black"`）, `fontFamily`（`"system"` / `"monospace"` / `"serif"` / `"rounded"` / 字体名）, `color`, `alignment`（`"left" \| "center" \| "right"`）, `maxLines`, `opacity`, `rotation` |
| `"badge"` | `text`, `x`, `y`, `width?`, `height?`, `fontSize`, `fontWeight`, `textColor`, `backgroundColor`, `cornerRadius`, `paddingX`, `paddingY`, `stroke`, `opacity` |
| `"divider"` | `x`, `y`, `width`, `height`, `color`, `opacity` |

---

## 9. `globalThis.dirdeck` 宿主 API 完整参考

所有 `dirdeck.*` 接口在后台 JS 线程内均为**同步调用**（不会卡住主界面），调用入口自动校验权限、路径范围、取消状态与超时，违规时直接抛出 JS `Error`。

### 基础控制、日志与多语言（无需额外权限）

- `dirdeck.checkCancelled()`：若用户取消或任务超时则立刻抛出异常。批量循环中请务必调用。
- `dirdeck.progress(completed, total, message?)`：向宿主上报当前批处理进度；当前在每次调用时执行取消与超时检查点，弹窗底部在执行期间展示「正在运行… / Running…」。
- `dirdeck.log(level, message)`：写入日志缓冲区（可在「设置 → 高级功能 → 自定义插件 → 插件日志」查看），`level` 为 `"debug" | "info" | "warn" | "error"`。
- `dirdeck.t(key, fallback?)`：从 `locales/<locale>.json` 查找翻译，依次回退 `en.json` → `fallback` → `key`。

### 文件读写（`files.read` / `files.write`）

- `dirdeck.files.stat(path)` → `{ path, name, isDirectory, size, modifiedAt }`
- `dirdeck.files.readText(path, maxBytes?)` → UTF-8 字符串（`maxBytes` 上限 `16 MiB`；非 UTF-8 字节按有损解码替换为 `U+FFFD`，仅路径越界或 IO 错误时抛异常）
- `dirdeck.files.readBytesBase64(path, maxBytes?)` → Base64 字符串（上限 `16 MiB`）
- `dirdeck.files.listDirectory(path, options?)` → `[{ path, relativePath, name, extension, isDirectory, size }]`
  - `options`: `{ recursive, includeHidden, maxDepth (<= 16), maxEntries (<= 10000), ignoreDirs }`
- `dirdeck.files.documentText(path)` → 读取所选 PDF 可选文字、DOCX 段落/标题或 XLSX 首张表文本内容（需 `files.read`）。
- `dirdeck.files.writeStagedText(relativePath, text)` → `{ stagedPath, byteSize }`
- `dirdeck.files.writeStagedBytesBase64(relativePath, base64)` → `{ stagedPath, byteSize }`
- 批量建目录：在 `handleAction` 返回 `{ ok: true, createFolders: ["01_资料", "02_交付"] }`（需 `files.write`，单次最多 500 个目录，已存在自动跳过）。

### 图片、画布、哈希与剪贴板

- `dirdeck.image.info(path)`（需 `image.read`）→ `{ width, height, format, hasAlpha, byteSize, dpiWidth?, dpiHeight?, colorProfile?, cameraMake?, cameraModel?, lensModel?, dateTimeOriginal?, focalLength?, focalLength35mm?, fNumber?, exposureTime?, iso? }`（已自动按 EXIF 方向矫正）
- `dirdeck.canvas.render(spec)`（需 `canvas.render`）→ `{ stagedPath, width, height, byteSize, format }`
- `dirdeck.hash.sha256Text(text)` / `dirdeck.hash.sha256File(path)`（需 `hash`）→ 小写十六进制 SHA-256 字符串
- `dirdeck.clipboard.readText()`（需 `clipboard.read`）→ `string | null`
- `dirdeck.clipboard.writeText(text)` / `dirdeck.clipboard.writeImage(stagedPath)`（需 `clipboard.write`）→ `boolean`

### 持久化存储、密钥与网络请求

- `dirdeck.storage.get(key)` / `set(key, value)` / `remove(key)`（需 `storage`）：按插件 ID 隔离的 JSON KV 存储（上限 `4 MiB`），适合记住用户上次使用的预设参数。
- `dirdeck.secrets.get(key)` / `set(key, value)` / `remove(key)`（需 `secrets`）：按插件 ID 隔离存入 macOS 钥匙串，绝不写入明文 JSON 或设置备份，适合存放 API Token。
- `dirdeck.http.request({ url, method?, headers?, body? })`（需 `network` + `allowedDomains`）：
  - 返回 `{ status, headers, bodyText?, bodyBase64? }`（响应体上限 `16 MiB`）。
  - 仅允许 HTTPS 且主机名匹配 `allowedDomains`；连接前和**每次重定向**都会拦截回环地址、内网地址（RFC1918）和链路本地地址，防止 SSRF。

---

## 10. 权限模型、安全红线与官网版 / App Store 版边界

### 10 项最小权限说明

| 权限标识 | 能力 | 核心安全护栏 |
| --- | --- | --- |
| `files.read` | 读取和列举所选文件/目录 | `PluginPathScope`（`realpath` + `O_NOFOLLOW`）封堵符号链接逃逸；单次读取 `<= 16 MiB`。 |
| `files.write` | 写入暂存文件并由宿主提交 | 禁止直接写用户目录；宿主原子落盘、自动重命名防覆盖、检查卷挂载租约并记录撤回。 |
| `image.read` | 读取图片宽高/格式 | 受 `PluginPathScope` 严格限制。 |
| `canvas.render` | 原生画布渲染导出 | 上限 `8192×8192` / `64 MP` / `256` 图层；图片图层路径受 `PluginPathScope` 校验。 |
| `hash` | CryptoKit SHA-256 | 文件路径受 `PluginPathScope` 校验。 |
| `clipboard.read` | 读取剪贴板文本 | 安装时在权限确认页明确提示用户。 |
| `clipboard.write` | 写入剪贴板文本或图片 | 图片仅允许来自当次暂存目录。 |
| `storage` | 插件持久化配置 | 按插件 ID 隔离，上限 `4 MiB`，卸载时可一键清理。 |
| `secrets` | macOS 钥匙串密钥 | 按插件 ID 隔离，不进明文备份，卸载时可一键清理。 |
| `network` | 发起 HTTPS 请求 | 必须声明非空 `allowedDomains`，强制 HTTPS + 全链路反 SSRF 校验。 |

### 官网版（Direct）与 Mac App Store 版差异

| 能力 | DirDeck 官网版 / 本地构建 | DirDeck（Mac App Store 版） |
| --- | --- | --- |
| 安装第三方 `.ddplugin` 或本地开发目录 | 完整支持（带权限确认弹窗） | 受 Apple 2.5.2 审核条款与沙盒限制，在编译期与运行期关闭 |
| 重载与卸载第三方插件 | 完整支持 | 不适用（设置页提供查看官网版说明入口） |

---

## 11. 校验、调试与打包（`pack_plugin.py`）

### 常用命令

```bash
# 1. 创建新插件脚手架（支持 studio / form / instant）
python3 scripts/pack_plugin.py --init ./my-plugin \
  --id com.example.my-plugin \
  --name "我的效率插件" \
  --template studio

# 2. 校验目录或 .ddplugin 包
python3 scripts/pack_plugin.py --validate ./my-plugin
python3 scripts/pack_plugin.py --validate ./dist/com.example.my-plugin-1.0.0.ddplugin

# 3. 打包为可分发归档（自动生成 <id>-<version>.ddplugin 并自检）
python3 scripts/pack_plugin.py ./my-plugin -o ./dist
```

### 快速检查 JS 语法（无需启动 App）

```bash
# 使用 Node 检查语法
node --check ./my-plugin/main.js

# 或直接用 macOS 原生 JavaScriptCore 命令行加载验证
/System/Library/Frameworks/JavaScriptCore.framework/Versions/A/Helpers/jsc -e \
  "load('./my-plugin/main.js'); print(typeof globalThis.dirdeckPlugin.prepare);"
```

### 常见排坑清单

1. **误用 Node / 浏览器 API**：`JavaScriptCore` 中没有 `require("fs")`、`fetch`、`Buffer`、`window`、`document`，统一使用 `globalThis.dirdeck.*`。
2. **在钩子里写 `async function` 返回 Promise**：宿主期望同步返回纯 JSON 对象，所有 `dirdeck.*` 调用本身已是同步接口，无需 `await`。
3. **批处理循环漏写 `dirdeck.checkCancelled()`**：如果用户中途关闭弹窗或点击取消，加上 `checkCancelled()` 可以让后台线程第一时间退出。
4. **越界访问未选中的文件**：只能读取 `ctx.items` 中的文件或所选目录内部的合法子文件，试图拼接 `../` 读取外部文件会立刻抛出 `pathOutOfScope`。
5. **查看运行日志**：打开 **设置 → 高级功能 → 自定义插件 → 插件日志**，可查看每次 `dirdeck.log(...)` 输出、耗时和 JS 异常栈。

---

## 12. 提交到官方自定义插件市场（PR 接入流程）

完成本地调试后，只需 4 步即可把你的插件提交到 DirDeck 官方签名目录（https://dirdeck.com/plugins/ ）：

1. **按唯一反向域名放置目录**：Fork `fuxiaoai/dirdeck-plugins`，将插件放在 `plugins/<your-plugin-id>/`（目录名与 `manifest.json` 的 `id` 完全一致），并补齐 `icon.png`、`preview.png`、可选 `menu-icon.svg` 与简短 `README.md`。
2. **执行完整本地检查**：
   ```bash
   python3 scripts/pack_plugin.py --validate plugins/<your-plugin-id>
   node --check plugins/<your-plugin-id>/main.js
   node scripts/check-load.cjs < plugins/<your-plugin-id>/main.js
   ```
3. **提交单个干净的 PR 到 `main`**：PR 仅修改 `plugins/<your-plugin-id>/`（若更新已有插件包内容，必须递增三段版本号 `major.minor.patch`），按 PR 模板填写用途、最小权限、精确域名与验证步骤。
4. **自动校验与签名上线**：PR 触发 `Validate contribution` 自动校验，维护者完成源码与权限审校合并到 `main` 后，CI 自动使用 Ed25519 私钥签名并发布至官网目录（https://dirdeck.com/plugins/ ），所有官网版用户即可在「设置 → 高级功能 → 自定义插件 → 发现」看到并一键安装。详细规范与示例见 [CONTRIBUTING.md](../CONTRIBUTING.md) 与 [官方插件目录](../plugins)。
