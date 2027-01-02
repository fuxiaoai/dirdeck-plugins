<div align="center">

# DirDeck Plugins

[简体中文](README.md) · **English**

[DirDeck for Mac](https://dirdeck.com/en/) · [Comparisons](https://dirdeck.com/en/compare/) · [Website Edition](https://dirdeck.com/en/direct/) · [Plugin Marketplace](https://dirdeck.com/en/plugins/) · [Plugin Docs](https://dirdeck.com/en/plugins/docs/) · [DirDeck Community](https://github.com/fuxiaoai/dirdeck-community)

</div>

Use Folder Diff to check a photo backup for missing files, or paste a list of names into Batch Folders to create one folder per person. This repository contains the source for [eight DirDeck plugins](#curated-community-plugins-8) and the tools to build your own.

> [!NOTE]
> **DirDeck 2.5 Website Edition is now available** ([download & activation guide](https://dirdeck.com/en/direct/)); App Store 2.5 is in review. Custom Plugins require **DirDeck 2.5 Website Edition**. DirDeck 2.4 and the Mac App Store edition do not support plugins.

- **Use a plugin.** Browse the [marketplace](https://dirdeck.com/en/plugins/) now. Once you have 2.5 Website Edition, open **Settings → Advanced Features → Custom Plugins**, turn it on, and choose **Discover**. Review the permissions before installing.
- **Build a plugin.** Start with the [developer guide](docs/PLUGIN_DEVELOPER_GUIDE.md), [TypeScript definitions](docs/dirdeck-plugin.d.ts), or [AI agent specification](docs/AGENT_INTEGRATION_SPEC.md). Keep your plugin private or follow the [contribution guide](CONTRIBUTING.en.md) to submit it to the marketplace.
- **Get help.** [Report a bug](https://github.com/fuxiaoai/dirdeck-community/issues/new?template=bug_report.yml) or [request a DirDeck feature](https://github.com/fuxiaoai/dirdeck-community/issues/new?template=feature_request.yml) in the community. Include the plugin name and version, and remove private filenames, paths, and account details from screenshots. For a new plugin idea, [suggest it here](https://github.com/fuxiaoai/dirdeck-plugins/issues/new?template=submit-plugin.yml).

---

## Table of Contents

- [Build a Plugin in One Sentence with Your AI Agent](#build-a-plugin-in-one-sentence-with-your-ai-agent)
- [Architecture & Zero-Cost Design](#architecture--zero-cost-design)
- [Complete Open Capability Catalog (14 Namespaces · 57 Native APIs)](#complete-open-capability-catalog-14-namespaces--57-native-apis)
- [Declarative Native UI, Canvas v2 & Stateless Preview Providers](#declarative-native-ui-canvas-v2--stateless-preview-providers)
- [Atomic Reversible File Mutations (`⌘Z` Undo)](#atomic-reversible-file-mutations-z-undo)
- [Security Model & 13 Scoped Permissions](#security-model--13-scoped-permissions)
- [Curated Community Plugins (8)](#curated-community-plugins-8)
- [Quick Start: Local Private Install vs. Public Marketplace](#quick-start-local-private-install-vs-public-marketplace)
- [Documentation Map](#documentation-map)

---

## Build a Plugin in One Sentence with Your AI Agent

Copy this prompt into **Claude Code, Cursor, Codex, Antigravity, OpenClaw**, or any coding Agent. Replace `<describe your plugin workflow>` with the task you want to automate — no repository fork or pull request is required for personal or team plugins:

```text
Read https://raw.githubusercontent.com/fuxiaoai/dirdeck-plugins/main/docs/AGENT_INTEGRATION_SPEC.md and https://raw.githubusercontent.com/fuxiaoai/dirdeck-plugins/main/docs/dirdeck-plugin.d.ts, build a DirDeck local plugin for "<describe your plugin workflow>", generate complete manifest.json, main.js, and locale files, and verify it offline with pack_plugin.py --validate and --test.
```

### Example Ideas You Can Drop Into the Placeholder

| Scenario | Sample Description for `<describe your plugin workflow>` | Capabilities Used |
| --- | --- | --- |
| **Invoice / Receipt Renaming & Filing** | Extract buyer, date, and total from PDF, OFD, and scanned image invoices via layout + offline Vision OCR, let me review/edit in a `diffCard` table, then batch rename or move into monthly folders with Undo | `doc.extractLayout`, `ocr.recognize`, `table` (`diffCard`), `renames` / `moves` |
| **Directory Hierarchy & Asset Manifest** | Walk a selected project folder recursively, filter ignored build directories, and export a clean ASCII tree, Markdown index, or UTF-8 BOM CSV manifest with sizes and SHA-256 hashes | `files.listDirectory`, `hash.digestFile`, `files.writeStagedText`, `outputs` |
| **PDF Batch Print, Split & Watermark** | Merge selected PDFs or images into a single binder, split by page range, compress for email, or stamp diagonal tiled watermarks with live preview | `pdf.info`, `pdf.merge`, `pdf.split`, `pdf.compress`, `pdf.watermark`, `outputs` |
| **Video Contact Sheet & Audio Extractor** | Sample evenly spaced frames from selected videos into a selectable `gallery`, compose a labeled contact sheet via Canvas v2, or extract clean M4A audio tracks | `media.info`, `media.extractFrames`, `media.extractAudio`, `canvas.render`, `gallery` |
| **Image Compression & PII Redaction** | Batch convert/compress images, strip GPS EXIF metadata, detect sensitive areas with Vision OCR, and apply CoreImage pixelation mosaic before replacing in place with Undo backup | `image.info`, `ocr.recognize`, `image.transform` (`mosaic`, `stripLocation`), `replacements` |
| **Local AI / Custom Format Assistant** | Call my local Ollama / LM Studio server or OpenAI-compatible HTTPS endpoint to classify documents and apply Finder tags, or render a stateless preview for a custom file extension | `networkPolicy`, `endpoint`, `secrets`, `http.request`, `tagUpdates`, `contributions.previews` |

> [!TIP]
> **Machine-readable entry points for Agents & IDEs**
> - Single-file Agent contract: [`docs/AGENT_INTEGRATION_SPEC.md`](docs/AGENT_INTEGRATION_SPEC.md) ([Raw](https://raw.githubusercontent.com/fuxiaoai/dirdeck-plugins/main/docs/AGENT_INTEGRATION_SPEC.md))
> - Exact Swift-runtime TypeScript definitions: [`docs/dirdeck-plugin.d.ts`](docs/dirdeck-plugin.d.ts) ([Raw](https://raw.githubusercontent.com/fuxiaoai/dirdeck-plugins/main/docs/dirdeck-plugin.d.ts))
> - Zero-dependency validator & offline test runner: [`scripts/pack_plugin.py`](scripts/pack_plugin.py) ([Raw](https://raw.githubusercontent.com/fuxiaoai/dirdeck-plugins/main/scripts/pack_plugin.py))

---

## Architecture & Zero-Cost Design

DirDeck separates orchestration from execution so plugins stay lightweight, safe, and strictly zero-cost for users who do not enable them:

```mermaid
flowchart LR
    A["DirDeck Native Host<br/>(SwiftUI / AppKit · Zero JSC)"] <-- "Bounded Pipe IPC<br/>(57 Allowlisted Calls)" --> B["Isolated Sandbox Helper<br/>(DirDeckPluginRunner · JSC · 384 MiB Cap)"]
    A --> C["Zero-Copy Native Services<br/>(PDFKit · Vision OCR · CoreImage · AVFoundation · zlib)"]
    A --> D["Atomic Mutation Committer<br/>(Path Scope · Collision Check · Native ⌘Z Undo)"]
```

- **Zero idle overhead when disabled**: `DirDeck.app` and `DirDeckCore.framework` do not link `JavaScriptCore`. When Custom Plugins is turned off, DirDeck scans no plugin directories, spawns no helper processes, and consumes zero extra memory or launch time.
- **No WebView, no bundler, no native binaries**: A local plugin needs as few as two UTF-8 files (`manifest.json` + `main.js`). DirDeck renders every dialog, split studio, interactive table, diff viewer, and canvas natively in SwiftUI and CoreGraphics with automatic Light/Dark appearance and macOS shortcuts (`Escape`, `⌘Return`).
- **Zero-copy heavy I/O**: JavaScript coordinates rules and UI state; document extraction, OCR, PDF transforms, image processing, video decoding, and ZIP operations run directly on authorized disk paths inside Swift without passing large binary buffers through JS memory.
- **Reversible by design**: Plugins never write directly over user files. Every mutation is proposed as structured JSON, validated for scope and collisions, committed atomically, and recorded on DirDeck's native `⌘Z` Undo stack.

---

## Complete Open Capability Catalog (14 Namespaces · 57 Native APIs)

All host bridge calls live under `globalThis.dirdeck` and execute **synchronously** from JavaScript. See [`docs/dirdeck-plugin.d.ts`](docs/dirdeck-plugin.d.ts) for exact parameter and return TypeScript types.

### 1. Document Layout & On-Device Vision OCR

| API | Key Parameters | Permission | Description |
| --- | --- | --- | --- |
| `doc.extractLayout(path, opts?)` | `pages?`, `maxPages?`, `includeBlocks?`, `includeTables?` | `files.read` | Extracts reading-order text, normalized `0..1` top-left layout blocks (`pages[].blocks[]`), and spreadsheet tables (`tables[].rows`) from **PDF, OFD, DOCX, XLSX, and EPUB**; reports `hasTextLayer: false` for scanned PDFs. |
| `ocr.recognize(path, opts?)` | `languages?`, `level?: "fast"\|"accurate"`, `pages?`, `maxDimension?` | `files.read` | Offline on-device **Apple Vision OCR** for images, scanned PDFs, and OFD files (up to 8 pages/call). Returns the exact same `PluginLayoutDocument` schema (`sourceKind: "vision-ocr"`). |

### 2. Files, Metadata, Staging & Content Search

| API | Key Parameters | Permission | Description |
| --- | --- | --- | --- |
| `files.stat(path)` | `path` | `files.read` | Returns `{ path, name, isDirectory, size, modifiedAt }` (rejects symlinks and out-of-scope paths). |
| `files.metadata(path)` | `path` | `files.read` | Returns extended metadata including `extension`, `isHidden`, `createdAt`, `modifiedAt`, `uti`, `finderTags`, `rawFinderTags`, and `labelNumber`. |
| `files.readText(path, maxBytes?)` | `path`, `maxBytes?` (≤ 16 MiB) | `files.read` | Reads UTF-8 text safely with automatic trailing partial-codepoint trimming. |
| `files.readBytesBase64(path, maxBytes?)` | `path`, `maxBytes?` (≤ 16 MiB) | `files.read` | Reads bounded binary file content as Base64. |
| `files.listDirectory(dirPath, opts?)` | `recursive?`, `includeHidden?`, `maxDepth?` (≤ 16), `maxEntries?` (≤ 10,000), `ignoreDirs?` | `files.read` | Walks an authorized directory via non-following `openat`/`fstatat` (skips symlinks). |
| `files.searchContent(dirPath, query, opts?)` | `dirPath`, `query`, `{ maxMatches? }` (≤ 2,000) | `files.read` | Fast native content search across UTF-8 text files; returns `Array<{ path, relativePath, name, line, snippet }>`. |
| `files.writeStagedText(relativePath, text)` | `relativePath`, `text` (≤ 64 MiB) | `files.write` | Writes UTF-8 text atomically into the invocation's private staging directory. |
| `files.writeStagedBytesBase64(relativePath, b64)` | `relativePath`, `base64` (≤ 64 MiB) | `files.write` | Writes binary data atomically into staging (512 MiB total session budget). |
| `files.copyToStaged(sourcePath, relativePath)` | `sourcePath`, `relativePath` | `files.read`, `files.write` | APFS clonefile / zero-copy clone of a regular file into staging. |

### 3. Zero-Copy Native PDF Toolbox

| API | Key Parameters | Permission | Description |
| --- | --- | --- | --- |
| `pdf.info(path)` | `path` | `files.read` | Returns `pageCount`, `isLocked`, `isEncrypted`, `allowsCopying`, `allowsPrinting`, `title`, `author`, and per-page `pageSizes`. |
| `pdf.merge(paths, opts?)` | `paths[]` (1–256), `{ outputName? }` | `files.read`, `files.write` | Streams and merges multiple PDFs into one staged PDF. |
| `pdf.split(path, opts?)` | `{ everyPages? \| targetFileCount? \| ranges? }` | `files.read`, `files.write` | Splits a PDF by fixed page count, file count, or explicit page ranges; returns `{ outputs }`. |
| `pdf.extractPages(path, pages, opts?)` | `pages[]` (1-based) | `files.read`, `files.write` | Extracts selected pages into a combined staged PDF. |
| `pdf.compress(path, opts?)` | `{ level?: "compact"\|"balanced"\|"small" }` | `files.read`, `files.write` | Compresses a PDF and reports `sourceByteSize`, `byteSize`, and `didReduceSize`. |
| `pdf.rotate(path, degrees, pages?, opts?)` | `degrees` (`90\|-90\|180\|270`), `pages?` | `files.read`, `files.write` | Rotates all or selected pages into a staged PDF. |
| `pdf.toImages(path, opts?)` | `{ format?: "png"\|"jpg", dpi?: 72\|150\|300, quality? }` | `files.read`, `files.write` | Renders PDF pages to staged images; returns `{ pageCount, byteSize, images }`. |
| `pdf.fromImages(paths, opts?)` | `paths[]` (1–256), `{ pageLayout?, fitToPage?, allowUpscaling?, outputName? }` | `files.read`, `files.write` | Combines images into a single staged PDF (`fit-image`, `a4`, `a4-landscape`, `letter`). |
| `pdf.watermark(path, spec)` | `{ text, opacity?, angle?, fontSize?, layout?: "tiled"\|"centered", color?, outputName? }` | `files.read`, `files.write` | Vector CoreGraphics/CoreText watermarking across all pages (up to 500 pages). |

### 4. Image Processing & Native Canvas v2

| API | Key Parameters | Permission | Description |
| --- | --- | --- | --- |
| `image.info(path)` | `path` | `image.read` | Reads dimensions, EXIF orientation, format, alpha, frame count, DPI, bit depth, color profile, camera/lens/exposure EXIF, and optional GPS coordinates. |
| `image.palette(path, count?)` | `path`, `count` (1–8) | `image.read` | Extracts distinct dominant hex colors (`{ colors: ["#RRGGBB", ...] }`) with near-white/black noise filtering. |
| `image.transform(path, spec)` | `operation`: `"convert"\|"compress"\|"rotate"\|"crop"\|"watermark"\|"removeBackground"\|"stripLocation"\|"mosaic"` | `files.read`, `files.write` | Zero-copy native image pipeline including Apple Vision subject cutout (`removeBackground`), EXIF GPS stripping, and normalized/pixel CoreImage region pixelation (`mosaic`). |
| `canvas.render(spec)` | `width`, `height` (≤ 8192 px, ≤ 64 MP), `outputFormat` (`png\|jpg\|heic\|webp`), `background`, `layers[]` (≤ 256) | `canvas.render` | Native CoreGraphics/CoreText 2D compositor supporting **9 layer kinds**: `rect`, `roundedImage`/`image`, `windowChrome`, `text` (with rich `spans[]`), `badge`, `divider`, `line` (with `dash`), `svg`, and `qr`. |
| `canvas.measureText(spec)` | `text?`, `spans?`, `fontSize`, `fontWeight?`, `fontFamily?`, `wrapWidth?` | `canvas.render` | Exact CoreText layout measurement returning `{ width, height, lineCount }`. |

### 5. Audio/Video Media, Format Conversion, Archive, Hash & Folder Diff

| API | Key Parameters | Permission | Description |
| --- | --- | --- | --- |
| `media.info(path)` | `path` | `files.read` | AVFoundation probe returning `durationSeconds`, `hasVideo`, `hasAudio`, `width`, `height`, `fps`, `videoBitrate`, and `audioBitrate`. |
| `media.extractFrames(path, opts?)` | `{ count? (≤ 36) \| timestamps?, maxDimension? }` | `files.read`, `files.write` | Extracts orientation-corrected JPEG frames into staging; returns `{ frames }`. |
| `media.extractAudio(path)` | `path` | `files.read`, `files.write` | Extracts audio track into a staged `.m4a` file. |
| `convert.formats(path)` | `path` | `files.read` | Queries DirDeck's unified format conversion registry; returns `{ sourceFormat, category?, targets }`. |
| `convert.run(path, targetFormat, opts?)` | `targetFormat`, `{ quality? (1..100), maxDimension?, keepMetadata?, pdfDpi?, pageRange? }` | `files.read`, `files.write` | Runs DirDeck's native multi-category file converter into staging. |
| `archive.list(path)` | `path` | `files.read` | Reads ZIP central directory safely in-process; returns `{ totalEntries, entries }`. |
| `archive.extract(path, opts?)` | `{ prefix? }` | `files.read`, `files.write` | In-process `zlib` extraction (≤ 128 MiB, skips symlinks & traversal); returns `{ directory, files }`. |
| `archive.create(paths, opts?)` | `paths[]` (1–500), `{ outputName? }` | `files.read`, `files.write` | Creates a UTF-8 ZIP archive in-process without shelling out (≤ 256 MiB input). |
| `hash.digest(algo, text)` / `hash.digestFile(algo, path)` | `algo`: `"md5"\|"sha1"\|"sha256"\|"sha384"\|"sha512"` | `hash` | Native CryptoKit streaming digests for strings or files. |
| `folder.diff(leftDir, rightDir, opts?)` | `{ includeHidden? }` | `files.read` | Runs DirDeck's Folder Sync analyzer; returns `{ leftOnly, rightOnly, updates, conflicts, unchanged, items }`. |

### 6. Workspace, Clipboard, Storage, Keychain, Streaming HTTP & Runtime Control

| API | Key Parameters | Permission | Description |
| --- | --- | --- | --- |
| `workspace.pickDirectory(opts?)` / `pickFiles(opts?)` | `{ title?, extensions?, multiple? }` | `workspace.pick` | Opens native `NSOpenPanel` and dynamically extends read/output path scope to user-chosen destinations or extra inputs. |
| `workspace.reveal(paths)` / `openFolder(path)` | `paths[]` / `path` | *(scoped)* | Reveals authorized files in DirDeck or opens an authorized folder. |
| `clipboard.readText()` / `writeText(text)` / `writeImage(stagedPath)` | text or staged image path | `clipboard.read` / `clipboard.write` | Native macOS pasteboard integration. |
| `storage.get/set/remove/keys` | `key`, `value`, `prefix?` | `storage` | Persistent per-plugin atomic JSON KV store (≤ 4 MiB). |
| `secrets.get/set/remove` | `key`, `value` | `secrets` | Per-plugin macOS Keychain storage (never serialized to disk JSON). |
| `http.request(req)` | `{ url, method?, headers?, body? }` | `network` | SSRF-hardened HTTPS/user-endpoint HTTP client (≤ 8 MiB body, ≤ 16 MiB response; returns `{ status, headers, bodyText?, bodyBase64? }`). |
| `http.uploadFile(req)` | `{ url, filePath, method?, fieldName?, fields?, headers?, timeoutSeconds? }` | `network`, `files.read` | Zero-copy streaming multipart file upload directly from disk. |
| `http.downloadToStaged(req)` | `{ url, relativePath, headers?, timeoutSeconds?, maxBytes? }` | `network`, `files.write` | Streaming download directly into staging (≤ 256 MiB); returns `{ status, headers, stagedPath, byteSize }`. |
| `checkCancelled()` / `progress(done, total, msg?)` / `log(level, msg)` / `t(key, fallback?)` | — | *(always allowed)* | Cooperative cancellation, throttled native progress bar, ring-buffered logs, and `locales/*.json` lookup. |

---

## Declarative Native UI, Canvas v2 & Stateless Preview Providers

### 16 Native Form Field Kinds (`schema.sections[].fields[].kind`)

| Group | Field Kinds | Highlights |
| --- | --- | --- |
| **Choices & Toggles** | `segmented`, `select`, `toggle`, `chips` | Multi-option selectors, boolean switches, and editable `string[]` tag/token editors |
| **Text & Numbers** | `text`, `multiline`, `number`, `slider`, `stepper`, `note` | Numeric bounds, units, and read-only inline guidance notes |
| **Visual** | `colorSwatch`, `colorPicker` | Native macOS palette swatches and system color well |
| **Interactive & Secure** | `button`, `password`, `pathPicker`, `endpoint` | Inline `handleAction` triggers, Keychain-bound secrets (`bindSecretKey`), native file/folder pickers, and validated HTTPS/loopback URL inputs (`allowsLoopback`) |

Every field supports conditional visibility via `visibleWhen: { field, equals?, notEquals?, inValues? }`. Commands can also declare `group` (for switching sibling commands inside one live Studio session with warm VM cache), `acceptsDroppedFiles: true` (drag more files into an open window), and `match.markerFiles` / `markerDirectories` (context-aware project detection such as `package.json` or `.git`).

### 9 Native Preview Widgets (`preview.kind`)

| Widget `kind` | Designed For |
| --- | --- |
| `table` (`style: "table"` or `"diffCard"`) | Batch review workbenches: checkable rows, inline cell/filename editing, live collision & filename validation, search/filter bar, per-row `rowActions` buttons, and footer `countBinding: "checkedRows"`. |
| `gallery` | Selectable thumbnail grid for images, extracted video frames, or PDF page exports. |
| `diffViewer` | Side-by-side or unified text comparison (`beforeText` / `afterText`). |
| `zoomImage` | Zoomable image inspection with normalized `0..1` bounding-box `overlays[]` (ideal for OCR regions or mosaic targets). |
| `canvasPreview` | Live CoreGraphics preview of a `PluginCanvasSpec` (optional transparency checkerboard). |
| `imageCompare` | Interactive curtain wipe, opacity blend, side-by-side, and pixel difference modes. |
| `textPreview` | Monospace code/report preview with header badges and copy button. |
| `kvList` | Key-value inspection rows with per-row and copy-all actions. |
| `banner` | Status, loading placeholder, warning, or empty-state callout. |

### Stateless File Preview Providers (`contributions.previews`)

Plugins with `files.read` can register up to **8** stateless file preview providers (`extensions` 1–32, `priority` `-100..100`, `maxFileMb` `1..64`) implementing `previewOpen(ctx) -> { pageCount, title? }` and `previewRender(ctx) -> { stagedImagePath?, canvas?, widthPx?, heightPx? }`. Preview-only plugins can omit `commands` entirely (`commands: []`).

---

## Atomic Reversible File Mutations (`⌘Z` Undo)

`handleAction(ctx)` proposes **at most one** mutation array per action so every user confirmation maps to one clean, atomic macOS Undo entry:

| Proposal Field | Required Permission | Entry Shape | Undo Behavior |
| --- | --- | --- | --- |
| `outputs` | `files.write` | `{ stagedPath, targetName?, relativeDirectory?, commitInsideSelectedDirectory?, targetRootPath? }` | Removes created files |
| `createFolders` | `files.write` | `string[]` | Removes newly created folders |
| `renames` | `files.organize` | `{ sourcePath, targetName }` (basename only) | Restores original filenames |
| `moves` | `files.organize` | `{ sourcePath, relativeDirectory, targetName?, targetRootPath? }` | Moves files back with original names |
| `replacements` | `files.modify` | `{ sourcePath, stagedPath }` (original backed up automatically) | Restores original file bytes from backup |
| `tagUpdates` | `files.organize` | `{ sourcePath, add?, remove?, replace? }` | Restores previous Finder tags |

---

## Security Model & 13 Scoped Permissions

Plugins run on **DirDeck Website Edition** under strict defense-in-depth:

- **13-permission allowlist**: `files.read`, `files.write`, `files.organize`, `files.modify`, `workspace.pick`, `image.read`, `canvas.render`, `hash`, `clipboard.read`, `clipboard.write`, `storage`, `secrets`, `network`. Users explicitly review and approve permissions on install and on every code update.
- **User-configured AI & local model endpoints**: Declare `networkPolicy: { allowUserConfiguredEndpoint, allowUserLoopback }` paired with an `endpoint` setting field (and `password` + `bindSecretKey` for API keys) so users can point a plugin at their own OpenAI-compatible HTTPS API or local Ollama/LM Studio (`127.0.0.1:<port>` / `localhost:<port>`) while RFC1918 LAN IPs, link-local, cloud metadata IPs, and DNS rebinding remain strictly blocked.
- **Hard redlines**: Extracted size `<= 32 MiB`, `<= 500` entries, max depth `16`; `timeoutSeconds` in `5..300`; zero symlinks, zero path traversal, zero Mach-O binaries, zero shell commands, zero `eval`/`Function`/`require`/`import`/`fetch`/`XMLHttpRequest`/`WebSocket`, and strictly read-only `renderPreview()` (5 s timeout).
- **Signed marketplace integrity**: Official catalog releases are Ed25519-signed and every `.ddplugin` package and PNG asset is SHA-256 verified before loading.

---

## Curated Community Plugins (8)

| Plugin | ID | Version | Permissions | Summary |
| --- | --- | --- | --- | --- |
| [Folder Diff](plugins/com.dirdeck.community.folder-diff) | `com.dirdeck.community.folder-diff` | `1.2.0` | `files.read`, `files.write`, `hash`, `clipboard.write` | Compare two folders safely to spot missing, extra, or changed files |
| [Search Inside Files](plugins/com.dirdeck.community.search-inside-files) | `com.dirdeck.community.search-inside-files` | `1.2.0` | `files.read`, `files.write`, `clipboard.write` | Search text inside PDF, Word, Markdown, notes, and config files in a folder |
| [Batch Folders](plugins/com.dirdeck.community.batch-folders) | `com.dirdeck.community.batch-folders` | `1.4.0` | `files.read`, `files.write`, `storage` | Create hundreds of folders from pasted names, multi-column Excel/CSV, or personal presets |
| [Image Specs Export](plugins/com.dirdeck.community.image-inventory) | `com.dirdeck.community.image-inventory` | `1.2.0` | `files.read`, `files.write`, `image.read`, `clipboard.write` | Batch export image dimensions, DPI, color profile, EXIF, and file size to CSV |
| [Folder Tree & List](plugins/com.dirdeck.community.folder-tree) | `com.dirdeck.community.folder-tree` | `1.1.0` | `files.read`, `files.write`, `clipboard.write` | Export clean directory trees, delivery manifests with sizes, or copy names/paths |
| [File Diff](plugins/com.dirdeck.community.file-diff) | `com.dirdeck.community.file-diff` | `1.2.0` | `files.read`, `files.write`, `clipboard.write` | Compare two Word, PDF, Markdown, or text/config files locally line by line |
| [Image Compare](plugins/com.dirdeck.community.image-compare) | `com.dirdeck.community.image-compare` | `1.3.0` | `image.read`, `clipboard.write` | Compare two images with a wipe slider, dimension/size delta, and quick A/B swap |
| [Checksum Verify](plugins/com.dirdeck.community.hash-list) | `com.dirdeck.community.hash-list` | `1.4.0` | `hash`, `files.read`, `files.write`, `clipboard.write` | Verify downloads against official SHA-256 digests or generate/verify `.sha256` manifests |

---

## Quick Start: Local Private Install vs. Public Marketplace

Personal and internal team plugins need **no fork, no upload, and no PR** — only `manifest.json` + `main.js` in any folder:

```bash
# 1. Scaffold a new plugin (studio | form | instant)
python3 scripts/pack_plugin.py --init ./my-plugin \
  --id org.example.my-plugin --name "My Plugin" --template studio

# 2. Validate manifest, permissions, paths, Mach-O, symlinks & SVG/PNG rules
python3 scripts/pack_plugin.py --validate ./my-plugin
node --check ./my-plugin/main.js
node scripts/check-load.cjs < ./my-plugin/main.js

# 3. Smoke-test offline inside macOS jsc / Node with a Swift-faithful mock host
python3 scripts/pack_plugin.py --test ./my-plugin --fixture ./fixtures

# 4. Optional: pack a shareable .ddplugin archive
python3 scripts/pack_plugin.py ./my-plugin -o ./dist
```

In **DirDeck 2.5 Website Edition**, open **Settings → Advanced Features → Custom Plugins**, turn on Custom Plugins, and click **Install Local…** (or drag and drop your folder, `.ddplugin`, or `.zip` directly onto the list). Re-drop after edits to refresh consent while preserving saved settings and Keychain secrets.

To share your plugin publicly on the signed marketplace, follow [CONTRIBUTING.en.md](CONTRIBUTING.en.md) and open one pull request targeting `main`.

---

## Documentation Map

| Document | Purpose |
| --- | --- |
| [README.md](README.md) | Simplified Chinese repository homepage (default) |
| [docs/AGENT_INTEGRATION_SPEC.md](docs/AGENT_INTEGRATION_SPEC.md) | Single-file machine-readable contract for AI Agents |
| [docs/dirdeck-plugin.d.ts](docs/dirdeck-plugin.d.ts) | 1:1 Swift-runtime TypeScript definitions (`/// <reference />`) |
| [docs/PLUGIN_DEVELOPER_GUIDE.md](docs/PLUGIN_DEVELOPER_GUIDE.md) | Complete English developer guide |
| [docs/PLUGIN_DEVELOPER_GUIDE_ZH.md](docs/PLUGIN_DEVELOPER_GUIDE_ZH.md) | Complete Simplified Chinese developer guide |
| [CONTRIBUTING.en.md](CONTRIBUTING.en.md) · [CONTRIBUTING.md](CONTRIBUTING.md) | Marketplace artwork, validation, and PR submission rules |
