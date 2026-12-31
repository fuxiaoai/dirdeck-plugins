# DirDeck Plugin Open Capability Spec (AI / Agent Master Reference)

> **Single-file machine-readable contract** for building, validating, and testing **DirDeck** (`schemaVersion: 1`) native macOS plugins.
> - **Official Website**: `https://dirdeck.com` · **Plugin Marketplace**: `https://dirdeck.com/plugins/`
> - **TypeScript Types (1:1 with Swift runtime)**: `https://raw.githubusercontent.com/fuxiaoai/dirdeck-plugins/main/docs/dirdeck-plugin.d.ts`
> - **Validator & Offline Test CLI**: `https://raw.githubusercontent.com/fuxiaoai/dirdeck-plugins/main/scripts/pack_plugin.py`
> - **Human Guides**: [English](PLUGIN_DEVELOPER_GUIDE.md) · [简体中文](PLUGIN_DEVELOPER_GUIDE_ZH.md)

---

## 0. One-Sentence Prompt for Coding Agents

```text
Read https://raw.githubusercontent.com/fuxiaoai/dirdeck-plugins/main/docs/AGENT_INTEGRATION_SPEC.md and https://raw.githubusercontent.com/fuxiaoai/dirdeck-plugins/main/docs/dirdeck-plugin.d.ts, build a DirDeck local plugin for "<describe your plugin workflow>", generate complete manifest.json, main.js, and locale files, and verify it offline with pack_plugin.py --validate and --test.
```

Sample workflow descriptions for `<describe your plugin workflow>`:
- Extract buyer, date, and amount from PDF/OFD/scanned invoices via layout + Vision OCR, review in `diffCard` table, and batch rename or move into monthly folders with Undo.
- Recursively extract a folder's hierarchy tree, path list, and CSV asset manifest with file sizes and SHA-256 digests.
- Merge, split, compress, or stamp vector text watermarks onto selected PDFs.
- Sample video frames into a selectable `gallery`, render a Canvas v2 contact sheet, or extract M4A audio.
- Compress images, strip GPS metadata, and pixelate OCR-detected sensitive regions in place with Undo backup.
- Call a user-configured local Ollama / LM Studio or HTTPS OpenAI-compatible endpoint to classify files and apply Finder tags, or register a stateless file previewer.

---

## 1. Architecture & Hard Runtime Invariants

| Invariant | Exact Rule |
| --- | --- |
| **Runtime** | Plain synchronous ES2020+ JavaScript executed inside an isolated sandboxed macOS `JavaScriptCore` helper subprocess (`DirDeckPluginRunner`, 384 MiB RSS cap). **Main `DirDeck.app` never links JSC**; when Custom Plugins is OFF, zero plugin processes/memory/startup overhead exist. |
| **Native UI** | Zero WebView/HTML/CSS/bundler. Plugins return declarative JSON rendered natively by SwiftUI, AppKit, CoreGraphics, CoreImage, CoreText, Vision, PDFKit, and AVFoundation. |
| **Synchronous Hooks** | Every exported hook (`prepare`, `renderPreview`, `handleAction`, `previewOpen`, `previewRender`) **MUST return synchronously** — returning a `Promise` or `async function` throws `Expected a synchronous result`. All host `dirdeck.*` calls are already synchronous blocking IPC calls from JS's perspective. |
| **No Shell / No Arbitrary FS** | No `require`, `import`, `fetch`, `XMLHttpRequest`, `WebSocket`, `eval`, `Function`, Node/Bun/Deno globals, or shell commands. Plugins can only read user-selected files/folders + user-picked paths (`dirdeck.workspace.pick*`) and write to an isolated staging directory. |
| **Atomic Reversible Mutations (`⌘Z`)** | Plugins never mutate user files directly. `handleAction()` returns declarative mutation proposals (`outputs`, `createFolders`, `renames`, `moves`, `replacements`, `tagUpdates`); DirDeck validates paths, detects collisions, commits atomically, and pushes one Undo record onto the native Undo stack. |
| **Single Mutation Per Action** | Return **at most ONE** mutation array (`outputs` OR `createFolders` OR `renames` OR `moves` OR `replacements` OR `tagUpdates`) per `handleAction()` call so `⌘Z` Undo stays atomic and unambiguous. |
| **Edition Boundary** | Custom Plugins run on **DirDeck Website Edition** (`dirdeck.com`). Local private plugins need **no PR or repo fork** — drop the folder (or `.ddplugin` / `.zip`) directly into **Settings → Advanced Features → Custom Plugins**. |

---

## 2. Package Layout & Limits

```text
my-plugin/                       # Local install: any folder name. Marketplace PR: plugins/<manifest.id>/
  manifest.json                  # Required, UTF-8 JSON, <= 512 KiB
  main.js                        # Required, UTF-8 JS, <= 1 MiB, assigns globalThis.dirdeckPlugin = { ... }
  locales/                       # Optional flat {"key":"value"} maps (<= 256 KiB each), read via dirdeck.t()
    en.json
    zh-Hans.json
  icon.png                       # Optional locally; recommended for marketplace (512x512 metadata-free PNG, <= 512 KiB)
  preview.png                    # Not needed locally; recommended for marketplace (640x640 fictional PNG, <= 512 KiB)
  menu-icon.svg                  # Optional monochrome static SVG for menu & Top Action Bar (<= 32 KiB)
```

- **Hard package limits**: `<= 32 MiB` extracted, `<= 500` entries, max depth `16`, **zero symlinks**, **zero path traversal**, **zero Mach-O binaries**.

---

## 3. `manifest.json` (`schemaVersion: 1`) Contract

### 3.1 Permissions Allowlist (13 Scoped Permissions — Request Minimum Necessary)

| Permission | Grants Access To |
| --- | --- |
| `files.read` | `files.stat`, `files.metadata`, `files.readText`, `files.readBytesBase64`, `files.listDirectory`, `files.searchContent`, `doc.extractLayout`, `ocr.recognize`, `pdf.info`, `media.info`, `convert.formats`, `archive.list`, `folder.diff`, and `contributions.previews` |
| `files.write` | Staging writes (`files.writeStaged*`, `files.copyToStaged`, native `pdf.*`/`image.transform`/`media.*`/`convert.run`/`archive.extract`/`archive.create`, `http.downloadToStaged`) + committing new `outputs` / `createFolders` |
| `files.organize` | Atomic reversible `renames`, `moves`, and Finder `tagUpdates` (blocked inside archive workspaces) |
| `files.modify` | Atomic in-place `replacements` with automatic backup for Undo (blocked inside archive workspaces) |
| `workspace.pick` | Native `NSOpenPanel` pickers (`workspace.pickDirectory`, `workspace.pickFiles`) that dynamically extend read/output scope |
| `image.read` | `image.info` (EXIF/DPI/color profile/GPS), `image.palette` |
| `canvas.render` | Native CoreGraphics `canvas.render` & `canvas.measureText` |
| `hash` | `hash.digest`, `hash.digestFile` (`md5`, `sha1`, `sha256`, `sha384`, `sha512`) |
| `clipboard.read` | `clipboard.readText` |
| `clipboard.write` | `clipboard.writeText`, `clipboard.writeImage`, plus `copiedText` / `copiedImageStagedPath` in `handleAction` |
| `storage` | Persistent per-plugin JSON KV store (`<= 4 MiB`): `storage.get/set/remove/keys` |
| `secrets` | Per-plugin macOS Keychain storage: `secrets.get/set/remove` + `password` field `bindSecretKey` |
| `network` | SSRF-hardened `http.request`, `http.uploadFile`, `http.downloadToStaged` (requires `allowedDomains` OR `networkPolicy`) |

### 3.2 Key Manifest Fields (Full Surface)

```json
{
  "schemaVersion": 1,
  "id": "org.example.smart-renamer",
  "name": "Smart Document Renamer",
  "localizedName": { "zh-Hans": "智能文档重命名" },
  "version": "1.0.0",
  "author": "Your Name",
  "summary": "Extract structured fields locally via layout/OCR or optional AI endpoint and batch rename with Undo.",
  "localizedSummary": { "zh-Hans": "本地解析版面与 OCR（可选用户自配 AI 端点），预览核对后批量重命名并支持撤销。" },
  "category": "files",
  "icon": "text.viewfinder",
  "entry": "main.js",
  "permissions": ["files.read", "files.organize", "storage", "secrets", "network"],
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
        "title": "Optional AI Fallback",
        "fields": [
          { "id": "endpoint", "kind": "endpoint", "label": "API Base URL", "allowsLoopback": true, "placeholder": "http://127.0.0.1:11434/v1/chat/completions" },
          { "id": "apiKey", "kind": "password", "label": "API Key", "bindSecretKey": "ai_api_key" },
          { "id": "model", "kind": "text", "label": "Model", "defaultValue": "qwen3:8b" }
        ]
      }
    ]
  },
  "contributions": {
    "previews": [
      { "id": "custom-ofd", "extensions": ["ofd"], "priority": 10, "maxFileMb": 32 }
    ]
  },
  "commands": [
    {
      "id": "rename",
      "group": "doc-suite",
      "title": "Batch Rename by Content…",
      "localizedTitle": { "zh-Hans": "按内容批量重命名…" },
      "icon": "pencil.and.list.clipboard",
      "presentation": "studio",
      "windowSize": { "width": 980, "height": 660 },
      "acceptsDroppedFiles": true,
      "match": {
        "target": "files",
        "extensions": ["pdf", "ofd", "png", "jpg", "jpeg", "docx"],
        "markerFiles": [],
        "markerDirectories": [],
        "minSelection": 1,
        "maxSelection": 200
      }
    }
  ]
}
```

- **`timeoutSeconds`**: integer `5..300` (default `30`).
- **`networkPolicy`**: lets users configure their own HTTPS AI/API URL (`allowUserConfiguredEndpoint: true`) or local model server like Ollama/LM Studio (`allowUserLoopback: true`, requires explicit `http(s)://127.0.0.1:<port>` or `localhost:<port>`) via a `settingsSchema` field of `kind: "endpoint"`. Private RFC1918 LAN IPs and cloud metadata IPs remain strictly blocked.
- **`contributions.previews`**: up to `8` stateless file preview providers (`extensions`: 1..32, `priority`: -100..100, `maxFileMb`: 1..64; requires `files.read`). A plugin may declare only `contributions.previews` with `commands: []`.
- **`commands[].group`**: sibling commands sharing the same plugin can be switched live inside the Studio sidebar while keeping the VM's in-memory parse cache warm.
- **`commands[].match.markerFiles` / `markerDirectories`**: contextual project detection (e.g. `["package.json"]`, `[".git"]`), max 16 names each, evaluated via non-following `fstatat`.

---

## 4. Lifecycle Hooks, Interactive UI & Atomic Undo Contract

### 4.1 Lifecycle Hooks (`globalThis.dirdeckPlugin`)

1. **`prepare(ctx) -> PluginPrepareResponse`**: returns `{ mode: "instant" | "form" | "studio", title, subtitle?, size?, initialValues?, initialAction?, acceptsDroppedFiles?, schema?, studioLayout?: "split"|"stack"|"tabs", preview?, statusBadges?, footerSummary?, actions?, resultView? }`.
   - Tip: for expensive initial scans (OCR/LLM), return fast initial UI (e.g. `banner` or skeleton `table`) and set `initialAction: "scan"` so DirDeck shows native progress immediately after opening the sheet!
2. **`renderPreview(ctx) -> { preview?, statusBadges?, footerSummary? }`**: debounced (~80ms) on form edits; **5s timeout; strictly pure/read-only** — calling staged writes, PDF/image/media/archive transforms, `workspace.pick*`, `storage.set/remove`, `secrets.*`, `clipboard.*`, or `http.*` inside `renderPreview()` throws a security violation.
3. **`handleAction(ctx) -> PluginActionResponse`**: triggered by footer buttons, inline `kind: "button"` fields, table `rowActions`, or `initialAction`. Receives `ctx.actionId`, `ctx.values`, `ctx.settings`, and optional `ctx.eventPayload`.
   - Can dynamically update the UI in place (`keepOpen: true` + `updatedPreview`, `updatedSchema`, `updatedActions`, `updatedStatusBadges`, `updatedFooterSummary`, `patchValues`) OR commit one atomic mutation (`outputs` / `createFolders` / `renames` / `moves` / `replacements` / `tagUpdates`).
4. **`previewOpen(ctx) -> { pageCount, title? }`** & **`previewRender(ctx) -> { stagedImagePath?, canvas?, widthPx?, heightPx? }`**: stateless hooks for `contributions.previews` (10s open / 15s render timeout; `previewRender` returns either a `stagedImagePath` or a `PluginCanvasSpec` under `canvas`).

The 2.6 SDK preview adds an optional `isSymbolicLink` flag to each command item in `ctx.items` and the preview provider’s `ctx.file`. The offline test harness includes it, but DirDeck 2.5 omits it. If an action requires a non-link, stop when `item.isSymbolicLink !== false`. The flag describes the selected entry at capture time only. It grants no access and cannot rule out links in parent directories or changes before execution.

### 4.2 All 16 Form Field Kinds & 9 Preview Kinds

- **16 Form Fields**: `segmented`, `select`, `slider`, `toggle`, `text`, `multiline`, `number`, `colorSwatch`, `colorPicker`, `stepper`, `note`, `button` (`actionId`, `systemImage`), `password` (`bindSecretKey` -> macOS Keychain), `chips` (`string[]` tag/token editor), `pathPicker` (`pickerMode: "directory"|"file"|"files"`, `allowedExtensions`), `endpoint` (`allowsLoopback`). Every field supports `visibleWhen: { field, equals?, notEquals?, inValues? }`.
- **9 Preview Kinds** (`preview.kind`):
  - `table` (`style: "table"` or `"diffCard"` — red `- fromLabel` / green `+ toLabel`, inline edit, checkable rows, filename collision check, search/filter bar, per-row `rowActions` eye/inspect buttons!)
  - `gallery` (selectable thumbnail grid for images / extracted video frames / PDF pages)
  - `diffViewer` (`mode: "sideBySide" | "unified"`, `beforeText`, `afterText`)
  - `zoomImage` (zoomable image with normalized `0..1` `overlays[]` bounding boxes)
  - `canvasPreview`, `imageCompare`, `textPreview`, `kvList`, `banner`.

### 4.3 Interactive Table & Row-Action State Contract

When `preview.kind === "table"` with `stateKey: "renamePlan"`:
- DirDeck writes live checkbox and inline-edit state into **`ctx.values.renamePlan`**:
  ```js
  // ctx.values.renamePlan shape:
  // {
  //   checkedIds: ["row-1", "row-2"],
  //   edits: {
  //     "row-1": { toLabel: "UserEdited_20261225_99.00.pdf" } // for style="diffCard"
  //     // or { [editableColumn]: "..." } for style="table"
  //   }
  // }
  ```
- Footer primary action can bind live selection count: `{ id: "apply", title: "Apply Rename", role: "primary", countBinding: "checkedRows", disabledWhenEmptySelection: true }`.
- Clicking a row's `rowActions` button (e.g. `{ id: "reveal", systemImage: "eye", tooltip: "Reveal" }`) calls `handleAction` with `ctx.actionId === "reveal"` and `ctx.eventPayload === { rowId, sourcePath }`.

### 4.4 Atomic File Mutation Shapes (`handleAction` Return)

| Field | Permission | Exact Item Shape |
| --- | --- | --- |
| `outputs` | `files.write` | `{ stagedPath, targetName?, relativeDirectory?, commitInsideSelectedDirectory?, targetRootPath? }` |
| `createFolders` | `files.write` | `string[]` (folder names in `targetDirectory`) |
| `renames` | `files.organize` | `{ sourcePath, targetName }` (`targetName` is basename only, no `/`) |
| `moves` | `files.organize` | `{ sourcePath, relativeDirectory, targetName?, targetRootPath? }` |
| `replacements` | `files.modify` | `{ sourcePath, stagedPath }` (original backed up for Undo) |
| `tagUpdates` | `files.organize` | `{ sourcePath, add?: string[], remove?: string[], replace?: string[] }` |

---

## 5. 14-Namespace / 57-Call Host API Quick Map (`globalThis.dirdeck`)

> Full parameter & return types live in [`dirdeck-plugin.d.ts`](dirdeck-plugin.d.ts). Every call below is **synchronous**.

| Namespace | Methods (Exact Names) | Key Return Shapes / Notes |
| --- | --- | --- |
| **Core** | `checkCancelled()`, `log(level, msg)`, `progress(done, total, msg?)`, `t(key, fallback?)` | Call `checkCancelled()` inside loops! |
| **files** | `stat(p)`, `metadata(p)`, `readText(p, maxBytes?)`, `readBytesBase64(p, maxBytes?)`, `listDirectory(dir, opts?)`, `writeStagedText(rel, text)`, `writeStagedBytesBase64(rel, b64)`, `copyToStaged(src, rel)`, `searchContent(dir, query, { maxMatches? })` | `metadata()` returns `{ ..., finderTags, rawFinderTags, uti }`; `searchContent()` returns `Array<{ path, relativePath, name, line, snippet }>`; `copyToStaged` requires both `src` and `rel` |
| **doc** | `extractLayout(path, { pages?, maxPages?, includeBlocks?, includeTables? })` | Supports **PDF, OFD, DOCX, XLSX, EPUB**. Returns `{ sourceKind, pageCount, hasTextLayer, text, pages: [{ pageNumber, width, height, blocks: [{ text, x, y, width, height }] }], tables?: [{ sheetName, rows }] }` (`x,y,width,height` normalized `0..1` top-left!) |
| **ocr** | `recognize(path, { languages?, level?: "fast"\|"accurate", pages?, maxDimension? })` | Offline Apple Vision OCR on **images, scanned PDFs, OFD** (max 8 pages/call). Returns same `PluginLayoutDocument` (`sourceKind: "vision-ocr"`) |
| **image** | `info(p)`, `palette(p, count?)`, `transform(p, spec)` | `palette()` returns **`{ colors: string[] }`**; `transform()` requires `spec.operation`: `"convert"\|"compress"\|"rotate"\|"crop"\|"watermark"\|"removeBackground"\|"stripLocation"\|"mosaic"` -> `{ stagedPath, width, height, byteSize }` |
| **canvas** | `render(spec)`, `measureText(spec)` | CoreGraphics Canvas v2: 9 layer kinds (`rect`, `roundedImage`/`image`, `windowChrome`, `text`+`spans`, `badge`, `divider`, `line`, `svg`, `qr`); `measureText` uses `wrapWidth` |
| **pdf** | `info(p)`, `merge(paths, opts?)`, `split(p, opts?)`, `extractPages(p, pages, opts?)`, `compress(p, { level? })`, `rotate(p, deg, pages?, opts?)`, `toImages(p, opts?)`, `fromImages(paths, opts?)`, `watermark(p, spec)` | Zero-copy native PDFKit/CoreGraphics. Note object wrappers: `split` -> `{ outputs }`, `toImages` -> `{ pageCount, byteSize, images }` |
| **media** | `info(p)`, `extractFrames(p, { count?, timestamps?, maxDimension? })`, `extractAudio(p)` | AVFoundation. `info` returns `{ durationSeconds, hasVideo, hasAudio, width?, height?, fps? }`; `extractFrames` -> `{ frames }` |
| **convert** | `formats(p)`, `run(p, targetFormat, opts?)` | `formats` -> `{ sourceFormat, category?, targets: string[] }`; `run` -> `{ stagedPath, name, byteSize }` (`quality`: 1..100) |
| **archive** | `list(p)`, `extract(p, { prefix? })`, `create(paths, { outputName? })` | In-process zlib (zero shell). `list` -> `{ totalEntries, entries }`, `extract` -> `{ directory, files }`, `create` -> `{ stagedPath, entryCount, byteSize }` |
| **hash** | `digest(algo, text)`, `digestFile(algo, path)` | `algo`: `"md5" \| "sha1" \| "sha256" \| "sha384" \| "sha512"` |
| **folder** | `diff(leftDir, rightDir, { includeHidden? })` | Returns `{ leftOnly, rightOnly, updates, conflicts, unchanged, items }` |
| **workspace** | `pickDirectory({ title? })`, `pickFiles({ title?, extensions?, multiple? })`, `reveal(paths)`, `openFolder(path)` | `pick*` dynamically grants scope for user-chosen destination/source paths |
| **clipboard** | `readText()`, `writeText(text)`, `writeImage(stagedPath)` | Staged image path must come from current invocation's staging directory |
| **storage** | `get(k)`, `set(k, v)`, `remove(k)`, `keys(prefix?)` | Persistent per-plugin JSON KV store (`<= 4 MiB`) |
| **secrets** | `get(k)`, `set(k, v)`, `remove(k)` | Per-plugin macOS Keychain |
| **http** | `request({ url, method?, headers?, body? })`, `uploadFile({ url, filePath, method?, fieldName?, fields?, headers?, timeoutSeconds? })`, `downloadToStaged({ url, relativePath, headers?, timeoutSeconds?, maxBytes? })` | `request`/`uploadFile` return `{ status, headers, bodyText?, bodyBase64? }` (pass JSON as `body: JSON.stringify(obj)` + `Content-Type: application/json`, check `res.status >= 200 && res.status < 300`); `downloadToStaged` -> `{ status, headers, stagedPath, byteSize }` |

---

## 6. Reference Pattern: Layout + OCR Fallback + `diffCard` + Atomic Rename

```js
"use strict";

var cache = Object.create(null);

function extractText(item) {
  if (cache[item.path]) return cache[item.path];
  var ext = String(item.extension || "").toLowerCase();
  var doc = (ext === "pdf" || ext === "ofd" || ext === "docx")
    ? dirdeck.doc.extractLayout(item.path, { maxPages: 2 })
    : { hasTextLayer: false, text: "" };
  if (!doc.hasTextLayer) {
    doc = dirdeck.ocr.recognize(item.path, { languages: ["zh-Hans", "en-US"], level: "accurate", pages: [1] });
  }
  cache[item.path] = doc.text || "";
  return cache[item.path];
}

function buildRows(items, prefix) {
  return items.map(function (item, idx) {
    dirdeck.checkCancelled();
    dirdeck.progress(idx + 1, items.length, item.name);
    var firstLine = (extractText(item).split("\n")[0] || item.stem).replace(/[/:\\*?"<>|]/g, "_").slice(0, 48);
    var ext = item.extension ? "." + item.extension : "";
    return {
      id: item.path,
      sourcePath: item.path,
      fromLabel: item.name,
      toLabel: (prefix ? prefix + "_" : "") + firstLine + ext,
      checked: true,
      editable: true,
      rowActions: [{ id: "reveal", systemImage: "eye", tooltip: "Reveal in DirDeck" }]
    };
  });
}

globalThis.dirdeckPlugin = {
  prepare: function (ctx) {
    return {
      mode: "studio",
      title: "Smart Renamer",
      size: { width: 920, height: 620 },
      initialValues: { prefix: "" },
      initialAction: "scan",
      schema: {
        sections: [{ id: "rule", title: "Rule", fields: [{ id: "prefix", kind: "text", label: "Prefix", defaultValue: "" }] }]
      },
      preview: { kind: "banner", tone: "info", title: "Scanning documents…", message: "Extracting layout and OCR." },
      actions: [
        { id: "scan", title: "Rescan", systemImage: "arrow.clockwise", role: "secondary", closesOnSuccess: false },
        { id: "apply", title: "Apply Rename", systemImage: "checkmark", role: "primary", closesOnSuccess: true, countBinding: "checkedRows", disabledWhenEmptySelection: true }
      ]
    };
  },

  handleAction: function (ctx) {
    if (ctx.actionId === "reveal" && ctx.eventPayload && ctx.eventPayload.sourcePath) {
      dirdeck.workspace.reveal([ctx.eventPayload.sourcePath]);
      return { ok: true, keepOpen: true };
    }
    if (ctx.actionId === "scan") {
      var rows = buildRows(ctx.items || [], String((ctx.values && ctx.values.prefix) || "").trim());
      return {
        ok: true,
        keepOpen: true,
        updatedPreview: {
          kind: "table", stateKey: "plan", style: "diffCard",
          rows: rows, checkable: true, validateFilenames: true, searchable: true
        },
        updatedFooterSummary: rows.length + " file(s) ready"
      };
    }
    if (ctx.actionId === "apply") {
      var plan = (ctx.values && ctx.values.plan) || { checkedIds: [], edits: {} };
      var checked = Object.create(null);
      (plan.checkedIds || []).forEach(function (id) { checked[id] = true; });
      var rowsNow = buildRows(ctx.items || [], String((ctx.values && ctx.values.prefix) || "").trim());
      var renames = [];
      rowsNow.forEach(function (row) {
        if (!checked[row.id]) return;
        var edited = plan.edits && plan.edits[row.id] && plan.edits[row.id].toLabel;
        var targetName = String(edited || row.toLabel || "").trim();
        if (targetName && targetName !== row.fromLabel) {
          renames.push({ sourcePath: row.sourcePath, targetName: targetName });
        }
      });
      return { ok: true, renames: renames, message: "Renamed " + renames.length + " file(s)." };
    }
    return { ok: false, message: "Unknown action: " + ctx.actionId };
  }
};
```

---

## 7. Anti-Hallucination Checklist (Common Agent Pitfalls — DO NOT DO THESE)

1. **DO NOT use removed legacy APIs**: `dirdeck.files.documentText`, `dirdeck.hash.sha256File`, `dirdeck.hash.sha256Text` do **not** exist. Use `dirdeck.doc.extractLayout(path).text` and `dirdeck.hash.digestFile("sha256", path)` / `dirdeck.hash.digest("sha256", text)`.
2. **DO NOT use `async` / `await` or return Promises** from hooks, and do **not** call `fetch()`, `require()`, `import()`, `eval()`, `setTimeout()`, or shell commands.
3. **DO NOT trigger side effects inside `renderPreview()`**: never call `http.*`, `storage.set`, `secrets.*`, `clipboard.*`, `workspace.pick*`, `canvas.render`, `pdf.merge`, `image.transform`, or `writeStaged*` in `renderPreview()`. Use `handleAction()` (or `initialAction` from `prepare()`).
4. **DO NOT mix multiple mutation types in one `handleAction()` return**: return only one of `outputs`, `createFolders`, `renames`, `moves`, `replacements`, `tagUpdates` per action.
5. **DO NOT confuse exact field names**:
   - `doc.extractLayout` / `ocr.recognize`: `sourceKind` (not `format`), `pages[].pageNumber` 1-based (not `pageIndex`), `tables[].sheetName` (not `name`).
   - `http.request`: send `body: JSON.stringify(...)` (not `json: ...`); check `res.status >= 200 && res.status < 300` (there is no `res.ok` or `res.bodyJson` — use `JSON.parse(res.bodyText || "{}")`).
   - `http.uploadFile`: extra form fields key is `fields` (not `formFields`).
   - `outputs[]`: directory key is `relativeDirectory` (not `relativeSubdirectory`).
   - `image.palette`: returns `{ colors: string[] }` (not a bare array).
   - `pdf.split` / `pdf.toImages` / `media.extractFrames` / `archive.list` / `archive.extract` / `convert.formats`: return objects (`{ outputs }`, `{ images }`, `{ frames }`, `{ totalEntries, entries }`, `{ directory, files }`, `{ sourceFormat, targets }`), not bare arrays.
   - `previewRender`: returns `{ stagedImagePath?, canvas?, widthPx?, heightPx? }` (not `{ kind, stagedPath }`).

---

## 8. Mandatory Verification & Local Installation

```bash
# 1. Validate manifest, permissions, paths, Mach-O, symlinks, SVG/PNG
python3 scripts/pack_plugin.py --validate ./my-plugin

# 2. Check JS syntax & isolated no-host load
node --check ./my-plugin/main.js
node scripts/check-load.cjs < ./my-plugin/main.js

# 3. Run offline mock-host smoke test in macOS jsc / Node (with optional real fixture directory)
python3 scripts/pack_plugin.py --test ./my-plugin --fixture ./fixtures

# 4. Optional: pack a shareable .ddplugin archive
python3 scripts/pack_plugin.py ./my-plugin -o ./dist
```

**Install in DirDeck Website Edition**: Open **Settings → Advanced Features → Custom Plugins**, enable Custom Plugins, and click **Install Local…** (or drag and drop `./my-plugin` / `.ddplugin` / `.zip` onto the list). Re-drop after code edits to refresh consent while keeping saved settings & Keychain secrets.
