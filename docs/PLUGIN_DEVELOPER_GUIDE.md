# DirDeck Plugin Open Capability & Developer Guide

**English** · [简体中文](PLUGIN_DEVELOPER_GUIDE_ZH.md)

[DirDeck for Mac](https://dirdeck.com/en/) · [Plugin Marketplace](https://dirdeck.com/en/plugins/) · [Plugin Docs](https://dirdeck.com/en/plugins/docs/) · [DirDeck Community](https://github.com/fuxiaoai/dirdeck-community)

To run a plugin, use **DirDeck 2.5 Website Edition**. See the [AI agent specification](AGENT_INTEGRATION_SPEC.md) and [TypeScript definitions](dirdeck-plugin.d.ts) for the API. [Report issues in the community](https://github.com/fuxiaoai/dirdeck-community/issues/new?template=bug_report.yml).

> Build native macOS file workflows, batch review studios, document/OCR pipelines, and stateless file previewers for **DirDeck** using plain JavaScript (isolated sandboxed `JavaScriptCore`) + declarative JSON UI — **zero WebView, zero bundler, zero runtime overhead when disabled**.

---

## One-Sentence Prompt for Your AI / Agent

Paste this single sentence into **Claude Code, Cursor, Codex, Antigravity, OpenClaw**, or any coding Agent and replace `<describe your plugin workflow>` with your task (no repo fork or PR required):

```text
Read https://raw.githubusercontent.com/fuxiaoai/dirdeck-plugins/main/docs/AGENT_INTEGRATION_SPEC.md and https://raw.githubusercontent.com/fuxiaoai/dirdeck-plugins/main/docs/dirdeck-plugin.d.ts, build a DirDeck local plugin for "<describe your plugin workflow>", generate complete manifest.json, main.js, and locale files, and verify it offline with pack_plugin.py --validate and --test.
```

**Sample placeholder ideas**:
- **Invoice extraction & filing**: extract buyer, date, and total from PDF/OFD/scanned images via layout + Vision OCR, review in `diffCard`, and batch rename or move into monthly folders with Undo.
- **Folder hierarchy & manifest export**: recursively walk a folder to generate an ASCII tree, clean path list, or CSV asset manifest with file sizes and SHA-256 digests.
- **PDF batch toolkit**: merge PDFs or images, split by page ranges, compress, or stamp tiled vector text watermarks.
- **Video contact sheet & audio**: sample keyframes into a `gallery`, compose a Canvas v2 contact sheet, or extract M4A audio.
- **Image compression & PII mosaic**: batch convert/compress, strip GPS EXIF, and pixelate Vision-OCR-detected sensitive regions in place with Undo backup.
- **Local AI organizer / custom previewer**: call a user-configured Ollama / LM Studio or OpenAI-compatible HTTPS endpoint to tag documents, or render a stateless file previewer for a custom extension.

---

## Table of Contents

1. [Architecture & Zero-Cost Guarantee](#1-architecture--zero-cost-guarantee)
2. [Open Capability Matrix (14 Namespaces · 57 Native Calls)](#2-open-capability-matrix-14-namespaces--57-native-calls)
3. [Quick Start & Package Layout (Local Private vs. Marketplace)](#3-quick-start--package-layout-local-private-vs-marketplace)
4. [`manifest.json` Contract (`schemaVersion: 1`)](#4-manifestjson-contract-schemaversion-1)
5. [Lifecycle Hooks & Stateless Preview Providers](#5-lifecycle-hooks--stateless-preview-providers)
6. [Declarative Native UI (16 Field Kinds · 9 Preview Widgets)](#6-declarative-native-ui-16-field-kinds--9-preview-widgets)
7. [Atomic Reversible File Mutations (`⌘Z` Undo Contract)](#7-atomic-reversible-file-mutations-z-undo-contract)
8. [Native CoreGraphics Canvas v2 (9 Layers & Layout Measurement)](#8-native-coregraphics-canvas-v2-9-layers--layout-measurement)
9. [Complete `globalThis.dirdeck` Host API Reference](#9-complete-globalthisdirdeck-host-api-reference)
10. [Permissions, User AI / Localhost Endpoints & Security Redlines](#10-permissions-user-ai--localhost-endpoints--security-redlines)
11. [Validation, Offline Test Harness (`--test`), Packaging & Marketplace PR](#11-validation-offline-test-harness---test-packaging--marketplace-pr)

---

## 1. Architecture & Zero-Cost Guarantee

DirDeck splits plugin execution into a **pure-Swift native host** and an **on-demand isolated sandboxed `JavaScriptCore` helper (`DirDeckPluginRunner`)**:

- **Zero `JavaScriptCore` in main app & zero cost when OFF**: Neither `DirDeck.app` nor `DirDeckCore.framework` links `JavaScriptCore`. When Custom Plugins is OFF, DirDeck skips plugin discovery, spawns zero helpers, and adds zero memory or launch latency.
- **Synchronous JS orchestration, zero-copy native execution**: Plugin scripts remain small, deterministic, synchronous JavaScript. Heavy work (PDF/OFD/DOCX/XLSX/EPUB layout extraction, on-device Apple Vision OCR, PDF manipulation, CoreGraphics/CoreImage transforms, AVFoundation frame/audio extraction, in-process zlib archives, atomic renames/moves) runs natively on disk paths inside the host without copying binary payloads through JS memory.
- **Zero WebView**: Plugins return declarative JSON rendered natively by SwiftUI/AppKit with macOS Light/Dark appearance, keyboard shortcuts (`Escape` to close, `⌘Return` primary action), live progress, drag-and-drop file additions, and native `⌘Z` Undo.
- **No shell-out, least-privilege scope**: File reads are strictly bounded to user-selected items plus `workspace.pick*` grants; writes happen inside a private staging directory and commit atomically through host validation.

---

## 2. Open Capability Matrix (14 Namespaces · 57 Native Calls)

| Domain | Native APIs | High-Value Workflows Enabled |
| --- | --- | --- |
| **Document Layout & Offline OCR** | `doc.extractLayout` (PDF/OFD/DOCX/XLSX/EPUB), `ocr.recognize` (Apple Vision) | Invoice/contract field extraction, scanned PDF recognition, spreadsheet ingestion, cross-format search & diff |
| **Zero-Copy PDF Toolbox** | `pdf.info / merge / split / extractPages / compress / rotate / toImages / fromImages / watermark` | Multi-invoice print sheets, chapter splitting, watermarking, compression, image-to-PDF binders |
| **Image & Canvas v2** | `image.info / palette / transform` (8 ops incl. Vision cutout & region mosaic), `canvas.render / measureText` | Screenshot beautifiers, automated PII redaction/mosaic, batch resize/format conversion, QR & card posters |
| **Media & Conversion** | `media.info / extractFrames / extractAudio`, `convert.formats / run` | Video contact sheets, audio track extraction, batch image/document/audio conversion |
| **Archive, Hash & Diff** | `archive.list / extract / create`, `hash.digest / digestFile`, `folder.diff` | Safe ZIP inspection/selective extraction, multi-algo release verification (MD5/SHA-1/256/384/512), folder sync preview |
| **Atomic File Mutations (`⌘Z`)** | `outputs`, `createFolders`, `renames`, `moves`, `replacements`, `tagUpdates` | Previewed batch rename, date/category folder filing, in-place optimization with backup Undo, Finder tagging |
| **Interactive Studio & Previews** | 16 form fields, 9 preview widgets (`table`/`diffCard`, `gallery`, `diffViewer`, `zoomImage`), command `group`, `contributions.previews` | Interactive batch review workbenches, drag-to-append files, custom stateless format previewers |
| **User AI & Local Models** | `networkPolicy` + `endpoint` field + `secrets` Keychain + streaming `http.request / uploadFile / downloadToStaged` | Bring-your-own OpenAI-compatible HTTPS API or local Ollama / LM Studio (`127.0.0.1:<port>`) with SSRF protection |

---

## 3. Quick Start & Package Layout (Local Private vs. Marketplace)

### 3.1 Scaffold, Validate & Offline Test

```bash
# 1. Scaffold a starter plugin (--template: studio | form | instant)
python3 scripts/pack_plugin.py --init ./my-plugin \
  --id org.example.my-plugin \
  --name "My Plugin" \
  --template studio

# 2. Validate manifest, paths, permissions, Mach-O, symlinks, PNG/SVG
python3 scripts/pack_plugin.py --validate ./my-plugin

# 3. Smoke-test offline in macOS jsc / Node with a Swift-faithful mock host
python3 scripts/pack_plugin.py --test ./my-plugin --fixture ./fixtures
```

### 3.2 Local Private Plugins vs. Public Marketplace PRs

| Requirement | Local Private Install (Personal / Team) | Official Signed Marketplace PR |
| --- | --- | --- |
| Fork / PR required | **No** — installs completely offline | Open one PR to `fuxiaoai/dirdeck-plugins` (`main`) |
| Import formats | Unpacked folder, `.ddplugin`, or `.zip` (drag & drop supported) | `plugins/<manifest.id>/` packed & Ed25519-signed by CI |
| Minimum files | **2 files**: `manifest.json` + `main.js` | `manifest.json` + `main.js` + recommended `icon.png`, `preview.png`, `README.md` |
| Folder name | Any name (`.git`, `.DS_Store`, `__MACOSX` auto-ignored) | Must equal `manifest.id` |
| Updating code | Re-click **Install Local…** or re-drop folder (keeps settings & Keychain secrets) | Increment 3-part SemVer in `manifest.json` and open PR |
| Shared hard guardrails | Website Edition only; `<= 32 MiB`, `<= 500` entries, depth `<= 16`; zero symlinks, path traversal, or Mach-O binaries; 13-permission allowlist | Same + CI file allowlist + no-host load test |

### 3.3 Installing Locally in DirDeck Website Edition

1. Open **Settings → Advanced Features → Custom Plugins** (`⌘,`) and enable Custom Plugins.
2. Click **Install Local…** (or drag and drop your folder / `.ddplugin` / `.zip` onto the list) and approve permissions.
3. Select matching files → right-click **File Toolbox** (or pin to the Top Action Bar). File mutations can be reverted anytime with `⌘Z`.

---

## 4. `manifest.json` Contract (`schemaVersion: 1`)

See [`dirdeck-plugin.d.ts`](dirdeck-plugin.d.ts) for every field type. Key manifest capabilities:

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
        "title": "Optional AI Endpoint",
        "fields": [
          { "id": "endpoint", "kind": "endpoint", "label": "API URL", "allowsLoopback": true, "placeholder": "http://127.0.0.1:11434/v1/chat/completions" },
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

- **`timeoutSeconds`**: integer `5...300` (default `30`).
- **`networkPolicy`**: enables user-entered HTTPS domains (`allowUserConfiguredEndpoint`) or explicit-port loopback (`allowUserLoopback`, e.g., Ollama/LM Studio on `127.0.0.1:<port>` / `localhost:<port>`) via a `settingsSchema` field of `kind: "endpoint"`. Private RFC1918 LAN IPs and cloud metadata endpoints remain blocked.
- **`contributions.previews`**: up to `8` stateless file preview providers (`extensions`: 1–32, `priority`: `-100...100`, `maxFileMb`: `1...64`; requires `files.read`). Preview-only plugins may set `commands: []`.
- **`commands[].group`**: lets users switch between sibling commands inside the Studio sidebar while keeping the VM's in-memory cache warm.
- **`commands[].acceptsDroppedFiles`**: lets users drag additional files into an open plugin window, dynamically extending its read scope.
- **`commands[].match.markerFiles` / `markerDirectories`**: context-aware project detection (up to 16 names each, e.g., `["package.json"]`, `[".git"]`).

---

## 5. Lifecycle Hooks & Stateless Preview Providers

Assign `globalThis.dirdeckPlugin = { ... }`. **Every hook must return synchronously (no `async` / `Promise`)**:

| Hook | Trigger & Timeout | Rules & Best Practices |
| --- | --- | --- |
| `prepare(ctx)` | Command launch (`timeoutSeconds`) | Returns `{ mode, title, subtitle?, size?, initialValues?, initialAction?, acceptsDroppedFiles?, schema?, studioLayout?, preview?, statusBadges?, footerSummary?, actions?, resultView? }`. For expensive initial scans (OCR/AI), return a fast placeholder + `initialAction: "scan"` so native progress shows right after the sheet opens. |
| `renderPreview(ctx)` | Debounced (~80 ms) on form changes (**5 s timeout**) | **Strictly read-only**: staged writes, PDF/image/media/archive transforms, `workspace.pick*`, `storage.set/remove`, `secrets.*`, `clipboard.*`, and `http.*` throw a security violation here. |
| `handleAction(ctx)` | Footer button, inline `button`, table `rowActions`, or `initialAction` (`timeoutSeconds`) | Dispatches on `ctx.actionId` + `ctx.eventPayload`. May update UI in place (`keepOpen: true` + `updatedPreview` / `updatedSchema` / `updatedActions` / `updatedStatusBadges` / `updatedFooterSummary` / `patchValues`) or commit one atomic mutation. |
| `previewOpen(ctx)` | Quick preview open (10 s) | Receives `{ providerId, locale, file }`, returns `{ pageCount, title? }` (`1...1000`). |
| `previewRender(ctx)` | Page render (15 s) | Receives `{ providerId, locale, file, pageIndex, targetWidth, targetHeight }`, returns `{ stagedImagePath?, canvas?, widthPx?, heightPx? }`. |

The 2.6 SDK preview adds an optional `isSymbolicLink` flag to each command item in `ctx.items` and the preview provider’s `ctx.file`. The offline test harness includes it, but DirDeck 2.5 omits it. If an action requires a non-link, stop when `item.isSymbolicLink !== false`. The flag describes the selected entry at capture time only. It grants no access and cannot rule out links in parent directories or changes before execution.

---

## 6. Declarative Native UI (16 Field Kinds · 9 Preview Widgets)

### 6.1 16 Native Form Field Kinds
- Classic fields: `segmented`, `select`, `slider`, `toggle`, `text`, `multiline`, `number`, `colorSwatch`, `colorPicker`, `stepper`, `note`.
- **Interactive & credential fields**:
  - `button`: inline trigger (`actionId`, `systemImage`) invoking `handleAction(ctx)`.
  - `password`: secure input bound to macOS Keychain via `bindSecretKey`.
  - `chips`: editable `string[]` token/tag list.
  - `pathPicker`: native directory/file picker (`pickerMode: "directory" | "file" | "files"`, `allowedExtensions`).
  - `endpoint`: validated URL field (`allowsLoopback`) wired to `manifest.networkPolicy`.

All fields support conditional visibility via `visibleWhen: { field, equals?, notEquals?, inValues? }`.

### 6.2 9 Native Preview Widgets (`preview.kind`)
- **`table`**: `style: "table"` or `"diffCard"` (red `- fromLabel` → green `+ toLabel`), checkable rows, inline cell/label editing, live filename collision validation (`validateFilenames`), search/filter bar, and per-row icon `rowActions`.
- **`gallery`**: selectable thumbnail grid (`stateKey`, `items[]`, `checkable`, `columns`).
- **`diffViewer`**: `sideBySide` or `unified` text diff (`beforeText`, `afterText`, `beforeTitle`, `afterTitle`).
- **`zoomImage`**: zoomable image with normalized `0..1` `overlays[]` bounding boxes.
- **`canvasPreview`**, **`imageCompare`**, **`textPreview`**, **`kvList`**, **`banner`**.

### 6.3 Interactive Table State & Live Count Binding
When `preview` uses `kind: "table"` and `stateKey: "plan"`, DirDeck keeps live selection and edits in **`ctx.values.plan`**:
`{ checkedIds: ["row-1", ...], edits: { "row-1": { toLabel: "Edited_Name.pdf" } } }`.
Attach `countBinding: "checkedRows"` and `disabledWhenEmptySelection: true` to your primary footer action for live button counts (e.g., `Apply (16)`). Row button clicks trigger `handleAction` with `ctx.eventPayload = { rowId, sourcePath }`.

---

## 7. Atomic Reversible File Mutations (`⌘Z` Undo Contract)

Plugins never mutate user files directly. `handleAction()` proposes one atomic mutation array, validated and committed by DirDeck onto the native Undo stack:

| Field | Permission | Item Shape | Undo Effect |
| --- | --- | --- | --- |
| `outputs` | `files.write` | `{ stagedPath, targetName?, relativeDirectory?, commitInsideSelectedDirectory?, targetRootPath? }` | Removes created files |
| `createFolders` | `files.write` | `string[]` | Removes created folders |
| `renames` | `files.organize` | `{ sourcePath, targetName }` (basename only, no `/`) | Restores original filenames |
| `moves` | `files.organize` | `{ sourcePath, relativeDirectory, targetName?, targetRootPath? }` | Moves files back with original names |
| `replacements` | `files.modify` | `{ sourcePath, stagedPath }` (original backed up automatically) | Restores backed-up original files |
| `tagUpdates` | `files.organize` | `{ sourcePath, add?: string[], remove?: string[], replace?: string[] }` | Restores previous Finder tags |

> **Single-mutation rule**: return **at most one** of these 6 mutation arrays per `handleAction()` call so `⌘Z` Undo remains atomic and unambiguous. Archive workspaces reject `renames`, `moves`, `replacements`, and `tagUpdates`.

---

## 8. Native CoreGraphics Canvas v2 (9 Layers & Layout Measurement)

Requires `canvas.render`. Limits: max `8192 px` per edge, `64,000,000` total pixels, `256` layers; outputs `png`, `jpg`, `heic`, or `webp`.
- **9 layer kinds**: `rect`, `roundedImage`/`image` (`srcRect`, `clipRect`, `blurRadius`, `flipX/Y`, `rotation`), `windowChrome`, `text` (with rich `spans[]` & `rotation`), `badge`, `divider`, `line` (with `dash`), `svg`, `qr`.
- **`dirdeck.canvas.measureText({ text, spans?, fontSize, fontWeight?, fontFamily?, wrapWidth? })`** returns exact `{ width, height, lineCount }`.

---

## 9. Complete `globalThis.dirdeck` Host API Reference

> Every call is synchronous. See [`dirdeck-plugin.d.ts`](dirdeck-plugin.d.ts) for exact parameter & return types.

- **Core**: `checkCancelled()`, `progress(completed, total, message?)`, `log(level, message)`, `t(key, fallback?)`.
- **`files`**: `stat(p)`, `metadata(p)` (`finderTags`, `rawFinderTags`, `uti`), `readText(p, maxBytes?)`, `readBytesBase64(p, maxBytes?)`, `listDirectory(dir, opts?)`, `searchContent(dir, query, { maxMatches? })`, `writeStagedText(rel, text)`, `writeStagedBytesBase64(rel, b64)`, `copyToStaged(src, rel)`.
- **`doc`**: `extractLayout(path, { pages?, maxPages?, includeBlocks?, includeTables? })` — PDF, OFD, DOCX, XLSX, EPUB normalized `0..1` top-left layout (`sourceKind`, `pageCount`, `hasTextLayer`, `text`, `pages[].pageNumber`, `tables[].sheetName`).
- **`ocr`**: `recognize(path, { languages?, level?: "fast" | "accurate", pages?, maxDimension? })` — offline Apple Vision OCR on images, scanned PDFs, and OFD (max 8 pages/call; returns identical `PluginLayoutDocument` with `sourceKind: "vision-ocr"`).
- **`image`**: `info(p)`, `palette(p, count?) -> { colors }`, `transform(p, { operation: "convert"|"compress"|"rotate"|"crop"|"watermark"|"removeBackground"|"stripLocation"|"mosaic", ... })`.
- **`canvas`**: `render(spec)`, `measureText(spec)`.
- **`pdf`**: `info(p)`, `merge(paths, opts?)`, `split(p, opts?) -> { outputs }`, `extractPages(p, pages)`, `compress(p, { level? })`, `rotate(p, deg, pages?)`, `toImages(p, opts?) -> { pageCount, byteSize, images }`, `fromImages(paths, opts?)`, `watermark(p, spec)`.
- **`media`**: `info(p)`, `extractFrames(p, opts?) -> { frames }`, `extractAudio(p)`.
- **`convert`**: `formats(p) -> { sourceFormat, category?, targets }`, `run(p, targetFormat, opts?)`.
- **`archive`**: `list(p) -> { totalEntries, entries }`, `extract(p, { prefix? }) -> { directory, files }`, `create(paths, { outputName? })`.
- **`hash`**: `digest(algo, text)`, `digestFile(algo, path)` (`md5`, `sha1`, `sha256`, `sha384`, `sha512`).
- **`folder`**: `diff(leftDir, rightDir, { includeHidden? }) -> { leftOnly, rightOnly, updates, conflicts, unchanged, items }`.
- **`workspace`**: `pickDirectory({ title? })`, `pickFiles({ title?, extensions?, multiple? })`, `reveal(paths)`, `openFolder(path)`.
- **`clipboard`**: `readText()`, `writeText(text)`, `writeImage(stagedPath)`.
- **`storage`**: `get(k)`, `set(k, v)`, `remove(k)`, `keys(prefix?)` (`<= 4 MiB`).
- **`secrets`**: `get(k)`, `set(k, v)`, `remove(k)` (macOS Keychain).
- **`http`**: `request({ url, method?, headers?, body? }) -> { status, headers, bodyText?, bodyBase64? }`, `uploadFile({ url, filePath, method?, fieldName?, fields?, headers?, timeoutSeconds? })`, `downloadToStaged({ url, relativePath, headers?, timeoutSeconds?, maxBytes? }) -> { status, headers, stagedPath, byteSize }`.

---

## 10. Permissions, User AI / Localhost Endpoints & Security Redlines

1. **13 Scoped Permissions**: `files.read`, `files.write`, `files.organize`, `files.modify`, `workspace.pick`, `image.read`, `canvas.render`, `hash`, `clipboard.read`, `clipboard.write`, `storage`, `secrets`, `network`.
2. **User-Configured AI & Localhost Models**: Pair `manifest.networkPolicy` (`allowUserConfiguredEndpoint` / `allowUserLoopback`) with a `settingsSchema` field of `kind: "endpoint"` and store API keys via `kind: "password"` + `bindSecretKey`. Private RFC1918 LAN ranges, link-local, metadata IPs, and DNS rebinding remain strictly blocked.
3. **Hard Prohibitions**: No `eval`, `Function`, `require`, `import`, `fetch`, `XMLHttpRequest`, `WebSocket`, shell commands, native Mach-O binaries, symlinks, obfuscation, or telemetry.
4. **Edition Boundary**: Custom Plugins run on **DirDeck Website Edition**; the App Store sandboxed edition disables third-party plugins.

---

## 11. Validation, Offline Test Harness (`--test`), Packaging & Marketplace PR

```bash
# 1. Validate manifest, permissions, layout, Mach-O, symlinks, PNG & SVG
python3 scripts/pack_plugin.py --validate ./my-plugin

# 2. Check syntax & isolated no-host load
node --check ./my-plugin/main.js
node scripts/check-load.cjs < ./my-plugin/main.js

# 3. Run offline mock-host test in macOS jsc / Node
python3 scripts/pack_plugin.py --test ./my-plugin --fixture ./fixtures

# 4. Pack a shareable .ddplugin archive
python3 scripts/pack_plugin.py ./my-plugin -o ./dist
```

To publish to the [official signed marketplace](https://dirdeck.com/en/plugins/), place your plugin under `plugins/<manifest.id>/` with 512×512 `icon.png` and 640×640 fictional `preview.png`, and follow [CONTRIBUTING.en.md](../CONTRIBUTING.en.md) to open one PR targeting `main`.
