# Contributing & Integration Guide · 插件接入与贡献规范

> **🚀 一句话让你的 AI / Agent 完成插件接入**：
> `请阅读 https://raw.githubusercontent.com/fuxiaoai/dirdeck-plugins/main/docs/AGENT_INTEGRATION_SPEC.md 和 https://raw.githubusercontent.com/fuxiaoai/dirdeck-plugins/main/docs/dirdeck-plugin.d.ts ，严格按 DirDeck 2.5 插件开放能力规范帮我开发一个本地插件，实现「<替换为你的需求>」，输出完整的 manifest.json、main.js 和 locales，并通过 pack_plugin.py --validate 与 --test 离线验收。`
>
> - **AI / Agent Master Spec**: [docs/AGENT_INTEGRATION_SPEC.md](docs/AGENT_INTEGRATION_SPEC.md) · **TypeScript Types**: [docs/dirdeck-plugin.d.ts](docs/dirdeck-plugin.d.ts)
> - **Full Human Guides**: [中文开发接入指南](docs/PLUGIN_DEVELOPER_GUIDE_ZH.md) · [English Developer Guide](docs/PLUGIN_DEVELOPER_GUIDE.md)
> - **Web Gallery**: https://dirdeck.com/plugins/#contribute
>
> **Private / Local Plugins（本地私有插件）**：For personal or internal team use, you do **not** need a fork or PR. Just keep `manifest.json` + `main.js` (no `preview.png` needed, any folder name works) and load a local folder, `.ddplugin`, or `.zip` via **Settings → Advanced Features → Custom Plugins → Install Local…** (or drag and drop).

---

## 1. Prerequisites · 环境准备

- **Python 3.10+**（`scripts/pack_plugin.py` 仅依赖标准库，零外部依赖）
- **Node.js 22+**（用于 `node --check` 语法检查、`scripts/check-load.cjs` 无宿主加载校验与单测）
- **DirDeck 2.5 官网版（Website Edition）**（用于真机加载、Undo 撤销与交互验收）

---

## 2. Standard Plugin Layout · 标准目录与文件白名单

Choose a unique reverse-domain plugin ID (e.g. `org.example.my-tool`). **For public marketplace PRs, the folder name under `plugins/` must exactly match `manifest.json`'s `id`.**

```text
plugins/<plugin-id>/
  manifest.json        # Required (schemaVersion: 1, <= 512 KiB)
  main.js              # Required (entry must be "main.js", <= 1 MiB)
  icon.png             # Recommended ("iconFile": "icon.png", 512x512 metadata-free PNG, <= 512 KiB)
  preview.png          # Recommended ("previewFile": "preview.png", 640x640 fictional PNG, <= 512 KiB)
  menu-icon.svg        # Optional ("menuIconFile": "menu-icon.svg", monochrome static SVG, <= 32 KiB)
  icons/*.svg          # Optional per-command monochrome SVGs (<= 32 KiB each)
  locales/*.json       # Optional flat localization maps (en.json, zh-Hans.json, ..., <= 256 KiB each)
  README.md            # Recommended short overview, permissions, and manual test steps (not packaged)
```

> **Strict File Allowlist（CI 强制校验）**：除了上述白名单文件（以及可选 `tests/` 目录与 `README.md`），任何未声明文件、隐藏文件、符号链接、原生 Mach-O / 二进制可执行文件都会被 `scripts/build_catalog.py` 直接拒绝。单个解包后总体积上限 `32 MiB`、最多 `500` 个条目。

---

## 3. Step-by-Step Workflow · 完整接入与提交流程

### Step 1 — Scaffold your plugin · 生成脚手架

```bash
python3 scripts/pack_plugin.py --init plugins/org.example.my-tool \
  --id org.example.my-tool \
  --name "My Tool" \
  --template studio
```

`--template` supports `studio` (live preview + inspector), `form` (parameter dialog), or `instant` (one-click action). You can also export a starter folder inside DirDeck via **Settings → Advanced Features → Custom Plugins → ⋯ → Export Starter Template…** (`设置 → 高级功能 → 自定义插件 → ⋯ → 导出插件模板…`).

### Step 2 — Implement within DirDeck 2.5 security boundaries · 编写逻辑并遵守安全红线

- Use `globalThis.dirdeck.*` 2.5 host APIs only (`docs/dirdeck-plugin.d.ts`); hooks must return **synchronously** inside Apple `JavaScriptCore`.
- **Strictly forbidden in `main.js`**: `eval(`, `Function(`, `require(`, `import(`, `fetch(`, `XMLHttpRequest(`, `WebSocket(`, `process.`, `Deno.`, `Bun.`, shell commands, tracking/telemetry, obfuscated code, embedded secrets, or personal data.
- Request **only essential permissions** from the **13-permission allowlist**:
  `files.read`, `files.write`, `files.organize`, `files.modify`, `workspace.pick`, `image.read`, `canvas.render`, `hash`, `clipboard.read`, `clipboard.write`, `storage`, `secrets`, `network`.
- When requesting `network`, either declare exact HTTPS hostnames in `allowedDomains`, or declare `networkPolicy` (`allowUserConfiguredEndpoint` / `allowUserLoopback`) paired with a `settingsSchema` field of `kind: "endpoint"`.
- Return **at most one** atomic mutation array (`outputs`, `createFolders`, `renames`, `moves`, `replacements`, `tagUpdates`) per `handleAction()` call so `⌘Z` Undo remains unambiguous.
- Call `dirdeck.checkCancelled()` inside loops and keep `renderPreview()` strictly pure/read-only.

### Step 3 — Prepare artwork & monochrome SVG · 准备图标与预览图

1. **`icon.png`** (`"iconFile": "icon.png"`):
   - Square static 8-bit RGB/RGBA PNG, **128–1024 px** (recommend **512×512**), `<= 512 KiB`, non-interlaced, **zero metadata chunks** (only `IHDR`, optional `sRGB`, `IDAT`, `IEND`). Shipped inside `.ddplugin`.
2. **`preview.png`** (`"previewFile": "preview.png"`):
   - Distinct from `icon.png`, square static 8-bit RGB/RGBA PNG, **320–1024 px** (recommend **640×640**), `<= 512 KiB`, zero metadata.
   - Show realistic usage with **100% invented/fictional file names and data** (no personal paths, real accounts, or copyrighted art). Published separately alongside the catalog for pre-install preview.
3. **`menu-icon.svg`** (`"menuIconFile": "menu-icon.svg"`, optional per-command `"iconFile": "icons/..."`):
   - Monochrome static vector SVG, UTF-8, `<= 32 KiB`, valid 4-number `viewBox` (e.g. `0 0 24 24`).
   - Allowed tags only: `svg`, `g`, `path`, `rect`, `circle`, `ellipse`, `line`, `polyline`, `polygon` (max 256 elements, nesting depth ≤ 16).
   - No `<!DOCTYPE`, `<!ENTITY`, `<script>`, `<foreignObject>`, `<iframe>`, `url(`, `xlink:href`, `javascript:`, or `on*` attributes.

### Step 4 — Validate, offline-test & verify in DirDeck · 本地校验、离线单测与真机试跑

```bash
# 1. Manifest, permissions, file layout, Mach-O, symlink, PNG & SVG checks
python3 scripts/pack_plugin.py --validate plugins/org.example.my-tool

# 2. JS syntax check & isolated no-host load check
node --check plugins/org.example.my-tool/main.js
node scripts/check-load.cjs < plugins/org.example.my-tool/main.js

# 3. Offline mock-host smoke test in macOS jsc / Node
python3 scripts/pack_plugin.py --test plugins/org.example.my-tool --fixture ./fixtures

# 4. Optional: pack a standalone .ddplugin archive
python3 scripts/pack_plugin.py plugins/org.example.my-tool -o dist
```

Then verify in **DirDeck Website Edition**:
1. Open **Settings → Advanced Features → Custom Plugins** (`设置 → 高级功能 → 自定义插件`) and turn on **Custom Plugins**.
2. Click **Install Local…** (`安装本地插件…`) — or drag and drop `plugins/org.example.my-tool` (or `.ddplugin` / `.zip`) onto the list.
3. Confirm permissions, test normal, cancellation, Undo (`⌘Z`), and empty/error paths from **File Toolbox** (`文件工具箱`) and **Top Action Bar** (`顶部操作栏`), and inspect **Plugin Logs** for errors.

### Step 5 — Run full catalog verification (optional) · 全量目录构建自检

```bash
python3 -m venv .venv
.venv/bin/python -m pip install cryptography
.venv/bin/python -m unittest discover -s scripts/tests
.venv/bin/python scripts/build_catalog.py
node --test scripts/tests/plugins.test.cjs
```

Tests generate disposable signing keys in memory and require no publication credentials.

### Step 6 — Submit one clean Pull Request · 提交单个干净 PR

- Target **`main`** and touch **only** files inside `plugins/<your-plugin-id>/` (PR CI rejects edits outside your plugin folder).
- **Version bump rule**: whenever any packaged file inside your plugin changes, increment the 3-part SemVer `version` in `manifest.json` (`major.minor.patch`).
- Fill out the PR template completely: purpose, minimal permissions, `allowedDomains` / `networkPolicy`, test steps, limits, and failure handling.
- Once reviewed and merged to `main`, GitHub Actions automatically builds, signs (`Ed25519`), and publishes your plugin to https://dirdeck.com/plugins/.

---

## Security Disclosure · 安全问题报告

Report sensitive security issues privately through the repository's GitHub **Security** tab instead of opening a public issue.
敏感安全问题请通过 GitHub 仓库的 **Security** 页面私下报告，切勿直接发公开 Issue。
