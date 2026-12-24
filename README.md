# DirDeck Custom Plugins · DirDeck 自定义插件仓库

Curated local-first file-management plugins for **DirDeck Website Edition** — signed with Ed25519 and published automatically to the unlisted plugin marketplace.

- **Plugin Marketplace & Inline Guide / 官网自定义插件市场与接入说明**：https://dirdeck.com/plugins/ （接入步骤直达：https://dirdeck.com/plugins/#contribute ）
- **Developer Guide (中文)**：[DirDeck 插件开发接入指南](docs/PLUGIN_DEVELOPER_GUIDE_ZH.md)
- **Developer Guide (English)**：[DirDeck Plugin Developer Guide](docs/PLUGIN_DEVELOPER_GUIDE.md)
- **Contribution Rules / 贡献规范**：[CONTRIBUTING.md](CONTRIBUTING.md)

---

## Curated Plugins (8) · 官方精品插件

| Plugin | ID | Version | Summary |
| --- | --- | --- | --- |
| Folder Diff · 文件夹差异对比 | `com.dirdeck.community.folder-diff` | `1.1.0` | Compare two folders safely to spot missing, extra, or changed files |
| Search Inside Files · 文件夹内全文搜字 | `com.dirdeck.community.search-inside-files` | `1.1.0` | Search text inside PDF, Word, Markdown, notes, and config files in a folder |
| Batch Folders · 批量建文件夹 | `com.dirdeck.community.batch-folders` | `1.3.0` | Create hundreds of folders from pasted names, multi-column Excel/CSV, or personal presets |
| Image Specs Export · 图片规格批量导出 | `com.dirdeck.community.image-inventory` | `1.2.0` | Batch export image dimensions, DPI, color profile, EXIF, and file size to CSV |
| Folder Tree & List · 目录结构与清单 | `com.dirdeck.community.folder-tree` | `1.1.0` | Export clean directory trees, delivery manifests with sizes, or copy names/paths |
| File Diff · 文档与文本对比 | `com.dirdeck.community.file-diff` | `1.1.0` | Compare two Word, PDF, Markdown, or text/config files locally line by line |
| Image Compare · 图片对比 | `com.dirdeck.community.image-compare` | `1.3.0` | Compare two images with a wipe slider, dimension/size delta, and quick A/B swap |
| Checksum Verify · 文件校验与验真 | `com.dirdeck.community.hash-list` | `1.3.0` | Verify a download against an official SHA-256 or generate/verify batch `.sha256` lists |

---

## Local & Private Plugins · 本地私有插件直接安装（无需贡献到市场）

Building an internal tool or personal workflow plugin? You **do not** need to fork this repository, publish source code, or open a PR.

- **Supported local formats**: an unpacked local folder, a `.ddplugin` package, or a standard `.zip` archive (either files at archive root or inside one top-level folder).
- **Minimum required files**: only **`manifest.json`** (`schemaVersion: 1`, `<= 512 KiB`) and **`main.js`** (UTF-8 `JavaScriptCore` script, `<= 1 MiB`). Local folder name can be anything (`.git`, `.DS_Store`, and `__MACOSX` are skipped automatically); `icon.png`, `menu-icon.svg`, and `locales/*.json` are optional, and `preview.png` is **not** needed for local use.
- **Hard local safety requirements** (enforced by DirDeck on import):
  - Requires **DirDeck Website Edition** (App Store edition disables third-party plugins).
  - Extracted size `<= 32 MiB`, `<= 500` entries, max `16` directory levels.
  - Strictly **no symlinks**, **no path traversal**, and **no native Mach-O binaries**.
  - Plain `JavaScriptCore` using `globalThis.dirdeck.*` only (no `require`/`fetch`/`eval`/shell).
  - Permissions must come from the 10-permission allowlist; requesting `network` requires exact HTTPS hostnames in `allowedDomains` (no IPs, `localhost`, or `*`).
- **How to install & update locally**:
  1. Open **Settings → Advanced Features → Custom Plugins** (`设置 → 高级功能 → 自定义插件`) and turn on Custom Plugins.
  2. Click **Install Local…** (`安装本地插件…`) — or **drag and drop** your plugin folder / `.ddplugin` / `.zip` directly onto the list — then confirm permissions.
  3. After editing `manifest.json` or `main.js`, click **Install Local…** again (or drop the folder again) to update and re-confirm permissions; saved plugin settings and Keychain secrets are preserved automatically. *(Direct edits inside `Application Support/DirDeck/Plugins/` are blocked by consent integrity verification until reinstalled.)*

---

## Build & Contribute to the Public Marketplace · 4 步开发并贡献到官方市场

DirDeck plugins run in an isolated **JavaScriptCore** sandbox with **declarative native macOS JSON UI** — zero WebView, zero bundler, zero external build dependencies.

### 1. Scaffold a plugin · 生成标准脚手架

Fork and clone this repository, then scaffold a plugin under `plugins/<your-reverse-dns-id>/` (for public marketplace PRs, the folder name **must** equal `manifest.id`):

```bash
python3 scripts/pack_plugin.py --init plugins/org.example.my-tool \
  --id org.example.my-tool \
  --name "My Tool" \
  --template studio
```

*(You can also export a starter folder directly from DirDeck: **Settings → Advanced Features → Custom Plugins → ⋯ → Export Starter Template…** / **设置 → 高级功能 → 自定义插件 → ⋯ → 导出插件模板…**.)*

### 2. Follow the package & artwork layout · 按规范组织目录与图标

```text
plugins/org.example.my-tool/
  manifest.json      # schemaVersion: 1, unique id, SemVer, minimal permissions
  main.js            # plain JS for JavaScriptCore (no require/fetch/eval/binaries)
  icon.png           # 512×512 recommended (128–1024 px), square metadata-free PNG, <= 512 KiB
  preview.png        # 640×640 recommended (320–1024 px), distinct fictional-data PNG, <= 512 KiB
  menu-icon.svg      # optional monochrome static SVG (<= 32 KiB) for context menu & Top Action Bar
  locales/           # optional en.json, zh-Hans.json, ...
  README.md          # short description, permissions, and manual test steps
```

### 3. Validate & test locally in DirDeck · 本地校验与真机试跑

```bash
python3 scripts/pack_plugin.py --validate plugins/org.example.my-tool
node --check plugins/org.example.my-tool/main.js
node scripts/check-load.cjs < plugins/org.example.my-tool/main.js
```

Then in **DirDeck Website Edition**:
1. Open **Settings → Advanced Features → Custom Plugins** (`设置 → 高级功能 → 自定义插件`) and enable Custom Plugins.
2. Click **Install Local…** (`安装本地插件…`) — or drag and drop your `plugins/org.example.my-tool` folder onto the list — and approve permissions.
3. Run your command from **File Toolbox** (`文件工具箱`) or pin it to the **Top Action Bar** (`顶部操作栏`).
4. Whenever you edit `manifest.json` or `main.js`, reinstall via **Install Local…** (or drag and drop again) to refresh the local approval receipt and test your changes.

### 4. Open a Pull Request · 提交 PR 自动签名发布

Open one PR targeting `main` that modifies **only** `plugins/<your-id>/`, and fill out the PR checklist (purpose, minimal permissions, exact HTTPS domains if `network` is requested, and test steps).
- Automated CI (`Validate contribution`) verifies your manifest, artwork, SVG safety, package structure, and isolated script load.
- Maintainers review source code and permissions before merging.
- On merge to `main`, GitHub Actions automatically packs, signs the catalog with Ed25519, and publishes to https://dirdeck.com/plugins/.

---

## Icons & In-App Monochrome SVG Icons

Each plugin provides:
- `icon.png` (`"iconFile": "icon.png"`): bright, clean native-macOS-style 512×512 metadata-free PNG (`128–1024 px`, `<= 512 KiB`) for the Marketplace, Settings, and Consent Sheet.
- `preview.png` (`"previewFile": "preview.png"`): distinct 640×640 metadata-free PNG (`320–1024 px`, `<= 512 KiB`) showing realistic fictional usage in the preview card (published alongside the catalog, not bundled inside `.ddplugin`).
- `menu-icon.svg` (`"menuIconFile": "menu-icon.svg"`, or per-command `"iconFile"`): safe-subset monochrome SVG (`<= 32 KiB`, static geometric shapes only, rendered natively without WebKit) for DirDeck's right-click menu and Top Action Bar.
