# DirDeck Custom Plugins · DirDeck 2.5 插件开放平台与官方市场

Local-first open capability plugins for **DirDeck Website Edition** — zero-cost when disabled, isolated `JavaScriptCore` sandbox, native macOS SwiftUI/CoreGraphics UI, atomic `⌘Z` Undo, and Ed25519-signed marketplace distribution.

---

## 🚀 一句话让你的 AI / Agent 完成插件接入 · One-Sentence Prompt for Your AI Agent

直接复制下面这句话发给 **Claude Code / Cursor / Codex / Antigravity / OpenClaw** 等任意 AI Agent，即可按 DirDeck 2.5 最新规范一键生成、校验并测试可用的本地插件（无需 Fork 仓库或提交 PR）：

> **中文 Prompt（复制即用）**：
> `请阅读 https://raw.githubusercontent.com/fuxiaoai/dirdeck-plugins/main/docs/AGENT_INTEGRATION_SPEC.md 和 https://raw.githubusercontent.com/fuxiaoai/dirdeck-plugins/main/docs/dirdeck-plugin.d.ts ，严格按 DirDeck 2.5 插件开放能力规范帮我开发一个本地插件，实现「<在这里替换你的需求，例如：批量解析 PDF/OFD/扫描件发票字段，在交互列表里预览核对后按 购买方_日期_金额 重命名并支持一键撤销>」，输出完整的 manifest.json、main.js 和 locales，并通过 pack_plugin.py --validate 与 --test 离线验收。`

> **English Prompt (Copy & Paste)**:
> `Read https://raw.githubusercontent.com/fuxiaoai/dirdeck-plugins/main/docs/AGENT_INTEGRATION_SPEC.md and https://raw.githubusercontent.com/fuxiaoai/dirdeck-plugins/main/docs/dirdeck-plugin.d.ts, build a DirDeck 2.5 local plugin for "<describe your file workflow, e.g., extract fields from PDF/OFD/scanned invoices, preview edits in a diffCard table, and batch-rename with Undo>" with complete manifest.json, main.js, and locales, and verify it locally with pack_plugin.py --validate and --test.`

### Documentation & Machine-Readable Specs · 文档与机器规范索引

| Resource | Audience | Link |
| --- | --- | --- |
| **AI / Agent Master Spec** | AI Agents & quick-reference engineers | [docs/AGENT_INTEGRATION_SPEC.md](docs/AGENT_INTEGRATION_SPEC.md) ([Raw](https://raw.githubusercontent.com/fuxiaoai/dirdeck-plugins/main/docs/AGENT_INTEGRATION_SPEC.md)) |
| **TypeScript Definitions (`1:1` Swift Runtime)** | AI Agents & IDE autocomplete (`/// <reference />`) | [docs/dirdeck-plugin.d.ts](docs/dirdeck-plugin.d.ts) ([Raw](https://raw.githubusercontent.com/fuxiaoai/dirdeck-plugins/main/docs/dirdeck-plugin.d.ts)) |
| **完整接入指南（中文）** | 人类开发者详尽参考 | [docs/PLUGIN_DEVELOPER_GUIDE_ZH.md](docs/PLUGIN_DEVELOPER_GUIDE_ZH.md) |
| **Full Developer Guide (English)** | Complete human reference | [docs/PLUGIN_DEVELOPER_GUIDE.md](docs/PLUGIN_DEVELOPER_GUIDE.md) |
| **Marketplace Contribution Rules** | Public catalog PR submission | [CONTRIBUTING.md](CONTRIBUTING.md) |
| **Unlisted Web Gallery** | Browse verified catalog & copy Agent prompt | https://dirdeck.com/plugins/ |

---

## DirDeck 2.5 Open Capability Matrix · 2.5 开放能力全景

| Capability Domain | Open APIs & Native Mechanisms (14 Namespaces · 57 Bridge Calls) |
| --- | --- |
| **Document Layout & Offline OCR** | `dirdeck.doc.extractLayout` (PDF / OFD / DOCX / XLSX / EPUB normalized `0..1` top-left blocks + tables) + `dirdeck.ocr.recognize` (on-device Apple Vision OCR for scanned PDFs, OFD & images) |
| **Zero-Copy Native Toolboxes** | `pdf.*` (9 native PDF ops: info/merge/split/extractPages/compress/rotate/toImages/fromImages/watermark), `image.*` (EXIF/palette/8 native transforms incl. Vision cutout & region mosaic), `canvas.*` (Canvas v2 with 9 layers + `measureText`), `media.*` (AVFoundation info/frames/audio), `convert.*`, `archive.*` (in-process zlib), `hash.*` (MD5/SHA-1/256/384/512), `folder.diff` |
| **Atomic Reversible Mutations (`⌘Z`)** | `outputs`, `createFolders`, `renames`, `moves`, `replacements` (with auto-backup), `tagUpdates` (Finder tags) — scoped by `files.write` / `files.organize` / `files.modify`, validated before commit, one-click native Undo |
| **Native Interactive UI & Previews** | 16 native SwiftUI form fields (`endpoint`, `password` Keychain-bound, `pathPicker`, `chips`, `button`, …), 9 preview widgets (`table` & inline-editable `diffCard`, `gallery`, `diffViewer`, `zoomImage` + overlays, …), multi-command `group` sidebar, `acceptsDroppedFiles`, and stateless `contributions.previews` file preview providers |
| **User AI & Localhost Endpoints** | `networkPolicy` (`allowUserConfiguredEndpoint` / `allowUserLoopback`) + `endpoint` field + streaming `http.uploadFile` / `http.downloadToStaged` — supports OpenAI-compatible HTTPS APIs and local Ollama / LM Studio (`127.0.0.1:<port>`) while blocking private LAN & SSRF |
| **Zero-Cost OFF & Sandbox** | Main `DirDeck.app` never links `JavaScriptCore`; isolated sandboxed `DirDeckPluginRunner` helper (384 MiB RSS cap, zero shell/CLI, 13 scoped permissions, `timeoutSeconds` up to 300s) starts on demand only when enabled |

---

## Curated Plugins (8) · 官方精品插件

| Plugin | ID | Version | Summary |
| --- | --- | --- | --- |
| Folder Diff · 文件夹差异对比 | `com.dirdeck.community.folder-diff` | `1.2.0` | Compare two folders safely to spot missing, extra, or changed files |
| Search Inside Files · 文件夹内全文搜字 | `com.dirdeck.community.search-inside-files` | `1.2.0` | Search text inside PDF, Word, Markdown, notes, and config files in a folder |
| Batch Folders · 批量建文件夹 | `com.dirdeck.community.batch-folders` | `1.4.0` | Create hundreds of folders from pasted names, multi-column Excel/CSV, or personal presets |
| Image Specs Export · 图片规格批量导出 | `com.dirdeck.community.image-inventory` | `1.2.0` | Batch export image dimensions, DPI, color profile, EXIF, and file size to CSV |
| Folder Tree & List · 目录结构与清单 | `com.dirdeck.community.folder-tree` | `1.1.0` | Export clean directory trees, delivery manifests with sizes, or copy names/paths |
| File Diff · 文档与文本对比 | `com.dirdeck.community.file-diff` | `1.2.0` | Compare two Word, PDF, Markdown, or text/config files locally line by line |
| Image Compare · 图片对比 | `com.dirdeck.community.image-compare` | `1.3.0` | Compare two images with a wipe slider, dimension/size delta, and quick A/B swap |
| Checksum Verify · 文件校验与验真 | `com.dirdeck.community.hash-list` | `1.4.0` | Verify a download against an official SHA-256 or generate/verify batch `.sha256` lists |

---

## Local & Private Plugins · 本地私有插件直接安装（无需提 PR）

Building a personal or internal team workflow plugin? You **do not** need to fork this repository, publish source code, or open a PR.

- **Supported local formats**: unpacked local folder, `.ddplugin` package, or standard `.zip` archive (drag and drop supported).
- **Minimum required files**: `manifest.json` (`schemaVersion: 1`, `<= 512 KiB`) + `main.js` (`<= 1 MiB`). Local folder name can be anything (`.git`, `.DS_Store`, `__MACOSX` auto-skipped); `icon.png`, `menu-icon.svg`, and `locales/*.json` are optional, and `preview.png` is not needed for local use.
- **Hard local safety guardrails**:
  - **DirDeck Website Edition** only (App Store edition disables third-party plugins).
  - Extracted size `<= 32 MiB`, `<= 500` entries, max `16` directory levels; zero symlinks, path traversal, or Mach-O binaries.
  - Synchronous `JavaScriptCore` using `globalThis.dirdeck.*` only (zero `require`/`fetch`/`eval`/shell).
  - 13-permission allowlist; `network` requires exact HTTPS `allowedDomains` or explicit `networkPolicy` paired with a user-configured `endpoint` setting.
- **Install & update locally**:
  1. Open **Settings → Advanced Features → Custom Plugins** (`设置 → 高级功能 → 自定义插件`) and enable Custom Plugins.
  2. Click **Install Local…** (`安装本地插件…`) — or **drag and drop** your plugin folder / `.ddplugin` / `.zip` directly onto the list — and confirm permissions.
  3. After editing `manifest.json` or `main.js`, re-drop or reinstall the same folder to update and re-confirm consent; saved settings and Keychain secrets are preserved automatically.

---

## Quick CLI Workflow · 脚手架、离线测试与市场上架

```bash
# 1. Scaffold a new plugin (studio | form | instant)
python3 scripts/pack_plugin.py --init plugins/org.example.my-tool \
  --id org.example.my-tool --name "My Tool" --template studio

# 2. Validate manifest, paths, permissions, SVG/PNG & safety rules
python3 scripts/pack_plugin.py --validate plugins/org.example.my-tool
node --check plugins/org.example.my-tool/main.js
node scripts/check-load.cjs < plugins/org.example.my-tool/main.js

# 3. Smoke-test offline inside macOS jsc / Node with a Swift-faithful mock host
python3 scripts/pack_plugin.py --test plugins/org.example.my-tool --fixture ./fixtures

# 4. Pack a shareable .ddplugin archive (optional)
python3 scripts/pack_plugin.py plugins/org.example.my-tool -o ./dist
```

To publish publicly to the signed catalog, follow [CONTRIBUTING.md](CONTRIBUTING.md) and open one PR targeting `main` touching only `plugins/<manifest.id>/`. On merge, GitHub Actions packs, signs with Ed25519, and publishes automatically to https://dirdeck.com/plugins/.
