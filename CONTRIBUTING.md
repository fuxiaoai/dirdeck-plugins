# Contributing & Integration Guide · 插件接入与贡献规范

> **Website Marketplace & Quick Guide / 官网插件市场与接入说明**：https://dirdeck.com/plugins/#contribute
> **Full API Reference / 完整开发文档**：[中文开发接入指南](docs/PLUGIN_DEVELOPER_GUIDE_ZH.md) · [English Developer Guide](docs/PLUGIN_DEVELOPER_GUIDE.md)
>
> **Private / Local Plugins（本地私有插件）**：If your plugin is for personal or internal team use only, you do **not** need to open a PR here. You only need `manifest.json` + `main.js` (no `preview.png` required, any folder name works) and can load a local folder, `.ddplugin`, or standard `.zip` directly via **Settings → Advanced Features → Custom Plugins → Install Local…** (or drag and drop). See the local vs. marketplace comparison table in the Developer Guide.

---

## 1. Prerequisites · 环境准备

- **Python 3.10+**（`scripts/pack_plugin.py` 仅使用 Python 标准库，零外部依赖）
- **Node.js 22+**（用于 `node --check` 语法检查、`scripts/check-load.cjs` 无宿主加载校验与单测）
- **DirDeck 官网版（Website Edition）**（用于真机加载与交互测试）

---

## 2. Standard Plugin Layout · 标准目录与文件白名单

Choose a unique reverse-domain plugin ID (e.g. `org.example.my-tool`). **The folder name under `plugins/` must exactly match `manifest.json`'s `id`.**

```text
plugins/<plugin-id>/
  manifest.json        # Required (schemaVersion: 1, <= 512 KiB)
  main.js              # Required (entry must be "main.js", <= 1 MiB)
  icon.png             # Recommended (declared as "iconFile": "icon.png", <= 512 KiB)
  preview.png          # Recommended (declared as "previewFile": "preview.png", <= 512 KiB)
  menu-icon.svg        # Optional (declared as "menuIconFile": "menu-icon.svg", <= 32 KiB)
  icons/*.svg          # Optional per-command monochrome SVGs (<= 32 KiB each)
  locales/*.json       # Optional localization maps (en.json, zh-Hans.json, ..., <= 256 KiB each)
  README.md            # Recommended short overview, permissions, and test steps (not packaged)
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

`--template` supports `studio` (live preview + inspector), `form` (parameter dialog), or `instant` (one-click action). You can also generate a starter folder from inside DirDeck via **Settings → Advanced Features → Custom Plugins → ⋯ → Export Starter Template…** (`设置 → 高级功能 → 自定义插件 → ⋯ → 导出插件模板…`).

### Step 2 — Implement & follow security boundaries · 编写逻辑并遵守安全红线

- Use `globalThis.dirdeck.*` host APIs only; `main.js` runs in Apple `JavaScriptCore` (no Node/browser globals).
- **Strictly forbidden in `main.js`**: `eval(`, `Function(`, `require(`, `import(`, `fetch(`, `XMLHttpRequest(`, `WebSocket(`, `process.`, `Deno.`, `Bun.`, shell commands, tracking/telemetry, obfuscated code, secrets, or personal data.
- Request **only essential permissions** from the 10-permission allowlist (`files.read`, `files.write`, `image.read`, `canvas.render`, `hash`, `clipboard.read`, `clipboard.write`, `storage`, `secrets`, `network`). If requesting `network`, declare exact HTTPS hostnames in `allowedDomains`.
- Always call `dirdeck.checkCancelled()` inside loops so users can cancel cleanly.

### Step 3 — Prepare artwork & monochrome SVG · 准备图标与预览图

1. **`icon.png`** (`"iconFile": "icon.png"`):
   - Square static 8-bit RGB/RGBA PNG, **128–1024 px** (recommend **512×512**), `<= 512 KiB`, non-interlaced, **zero metadata chunks** (only `IHDR`, optional `sRGB`, `IDAT`, `IEND`).
   - Prefer bright, clean macOS app-icon aesthetics legible at 48 pt; avoid overly dark/muddy backgrounds. Shipped inside `.ddplugin`.
2. **`preview.png`** (`"previewFile": "preview.png"`):
   - Distinct from `icon.png`, square static 8-bit RGB/RGBA PNG, **320–1024 px** (recommend **640×640**), `<= 512 KiB`, zero metadata.
   - Show realistic usage with **100% invented/fictional file names and data** (no personal paths, real accounts, or copyrighted art). Published separately alongside the catalog for pre-install preview.
3. **`menu-icon.svg`** (`"menuIconFile": "menu-icon.svg"`, optional per-command `"iconFile": "icons/..."`):
   - Monochrome static vector SVG, UTF-8, `<= 32 KiB`, valid 4-number `viewBox` (e.g. `0 0 24 24`).
   - Allowed tags only: `svg`, `g`, `path`, `rect`, `circle`, `ellipse`, `line`, `polyline`, `polygon` (max 256 elements, nesting depth ≤ 16).
   - No `<!DOCTYPE`, `<!ENTITY`, `<script>`, `<foreignObject>`, `<iframe>`, `url(`, `xlink:href`, `javascript:`, or `on*` event attributes.

### Step 4 — Validate locally & test in DirDeck · 本地校验与真机试跑

```bash
# 1. Manifest, file layout, Mach-O, symlink, PNG & SVG checks
python3 scripts/pack_plugin.py --validate plugins/org.example.my-tool

# 2. JS syntax check & isolated no-host load check
node --check plugins/org.example.my-tool/main.js
node scripts/check-load.cjs < plugins/org.example.my-tool/main.js

# 3. Optional: pack a standalone .ddplugin archive
python3 scripts/pack_plugin.py plugins/org.example.my-tool -o dist
```

Then verify in **DirDeck Website Edition**:
1. Open **Settings → Advanced Features → Custom Plugins** (`设置 → 高级功能 → 自定义插件`) and turn on **Custom Plugins**.
2. Click **Install Local…** (`安装本地插件…`) — or drag and drop `plugins/org.example.my-tool` (or the packed `.ddplugin` / `.zip`) onto the list.
3. Confirm the permission consent sheet, test normal & error/empty-input paths from **File Toolbox** (`文件工具箱`) and **Top Action Bar** (`顶部操作栏`), and inspect **Plugin Logs** for errors.
4. After editing `manifest.json` or `main.js`, reinstall via **Install Local…** (or drop the folder again) to update and re-confirm permissions while keeping saved plugin data.

### Step 5 — Run full catalog verification (optional) · 全量目录构建自检

```bash
python3 -m venv .venv
.venv/bin/python -m pip install cryptography
.venv/bin/python -m unittest discover -s scripts/tests
.venv/bin/python scripts/build_catalog.py
```

For trusted code, you can also run `node --test scripts/tests/plugins.test.cjs` to exercise example plugin test suites. Tests generate disposable signing keys in memory and need no publication credentials.

### Step 6 — Submit one clean Pull Request · 提交单个干净 PR

- Target **`main`** and touch **only** files inside `plugins/<your-plugin-id>/` (PR CI rejects edits outside your plugin folder).
- **Version bump rule**: whenever any packaged file inside your plugin changes, increment the 3-part SemVer `version` in `manifest.json` (`major.minor.patch`).
- Fill in the PR template completely: purpose, permissions & exact HTTPS domains, test steps, limits, and failure handling.
- Code owners review source code and permissions asynchronously (no guaranteed turnaround). Once merged to `main`, GitHub Actions automatically builds, signs (`Ed25519`), and publishes your plugin to https://dirdeck.com/plugins/.

---

## Security Disclosure · 安全问题报告

Report sensitive security issues privately through the repository's GitHub **Security** tab instead of opening a public issue.
敏感安全问题请通过 GitHub 仓库的 **Security** 页面私下报告，切勿直接发公开 Issue。
