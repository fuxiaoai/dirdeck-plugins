# DirDeck Plugin Developer Guide

> Build fast, native macOS file tools and interactive studio popups for **DirDeck** using plain JavaScript (`JavaScriptCore`) + declarative JSON UI — zero WebViews, zero build toolchains required.

**中文版文档**: See [DirDeck 插件开发接入指南 (`PLUGIN_DEVELOPER_GUIDE_ZH.md`)](PLUGIN_DEVELOPER_GUIDE_ZH.md).

---

## Table of Contents

1. [Why DirDeck Plugins Work This Way](#1-why-dirdeck-plugins-work-this-way)
2. [5-Minute Quickstart](#2-5-minute-quickstart)
3. [Package Structure (`.ddplugin`) & Dev Workflow](#3-package-structure-ddplugin--dev-workflow)
4. [`manifest.json` Complete Reference (`schemaVersion: 1`)](#4-manifestjson-complete-reference-schemaversion-1)
5. [File & Selection Matching Rules (`match`)](#5-file--selection-matching-rules-match)
6. [JavaScript Lifecycle Hooks (`main.js`)](#6-javascript-lifecycle-hooks-mainjs)
7. [Declarative Native Popup UI (`instant`, `form`, `studio`, `result`)](#7-declarative-native-popup-ui-instant-form-studio-result)
8. [Native Canvas Rendering (`PluginCanvasSpec`)](#8-native-canvas-rendering-plugincanvasspec)
9. [Complete `globalThis.dirdeck` Host API Reference](#9-complete-globalthisdirdeck-host-api-reference)
10. [Permissions, Security & Edition Boundaries](#10-permissions-security--edition-boundaries)
11. [Debugging, Validation & Packaging (`pack_plugin.py`)](#11-debugging-validation--packaging-pack_pluginpy)
12. [Submitting to the Official Marketplace (PR Workflow)](#12-submitting-to-the-official-marketplace-pr-workflow)

---

## 1. Why DirDeck Plugins Work This Way

DirDeck executes plugins with **JavaScriptCore** in a dedicated sandboxed process and renders all popups, controls, text previews, image comparisons, and graphic canvases using **native SwiftUI, AppKit, CoreGraphics, CoreImage, and CoreText**.

- **Zero HTML/CSS/WebView bloat**: Your plugin returns lightweight JSON schemas; DirDeck renders authentic macOS controls with Light/Dark mode, Dynamic Type, keyboard shortcuts (`Escape`, `⌘Return`), and native scrolling/scrubbing.
- **Zero bundler required**: A working plugin is just `manifest.json` + `main.js` (plus optional `locales/*.json` and `icon.png`).
- **Scoped by default**: Plugins only access files the user explicitly selected, write only to a per-invocation staging area (committed atomically with Undo support), store secrets in macOS Keychain, and can only contact declared HTTPS `allowedDomains`.

### Preview before installing

DirDeck starts with no plugins installed. Hover over a listing or click its icon to see a circular example, a summary and permissions. Viewing the listing does not run the plugin. We recommend declaring `"iconFile": "icon.png"` and `"previewFile": "preview.png"` in `manifest.json`. Use a 128–1024 px icon and a distinct 320–1024 px example. Both should be square, still, non-interlaced 8-bit RGB or RGBA PNGs without metadata, up to 512 KiB each. Center the example and use fictional files. Only the icon ships inside the package.

Use `renderPreview` for permitted reads and calculations. Reserve writes, networking, clipboard and credential operations for a user-triggered `handleAction`. Use unique control IDs. Each form may have up to 24 sections, 128 fields, 256 options per field and 12 footer actions. Reinstall and review permissions after changing the script.

---

## 2. 5-Minute Quickstart

### Step 1 — Scaffold a Starter Plugin

Use the stdlib-only Python helper included in the repository:

```bash
python3 scripts/pack_plugin.py --init ./hello-hasher \
  --id com.example.hello-hasher \
  --name "Hello Hasher" \
  --template studio
```

This creates a ready-to-run folder:

```text
hello-hasher/
  manifest.json
  main.js
  locales/
    en.json
    zh-Hans.json
```

(`--template` supports `studio`, `form`, or `instant`.)

### Step 2 — Inspect or Edit `manifest.json` and `main.js`

A minimal instant command needs less than 40 lines total:

**`manifest.json`**
```json
{
  "schemaVersion": 1,
  "id": "com.example.copy-sha256",
  "name": "Copy SHA-256",
  "version": "1.0.0",
  "author": "Jane Doe",
  "summary": "Compute SHA-256 checksums for selected files and copy them to the clipboard.",
  "category": "utility",
  "icon": "number.square",
  "entry": "main.js",
  "permissions": ["files.read", "hash", "clipboard.write"],
  "allowedDomains": [],
  "commands": [
    {
      "id": "copy-sha256",
      "title": "Copy SHA-256 Checksum",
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
    return { mode: "instant", title: "Copy SHA-256", initialValues: {}, actions: [] };
  },

  handleAction(ctx) {
    const lines = ctx.items.map((item, idx) => {
      dirdeck.checkCancelled();
      dirdeck.progress(idx, ctx.items.length, item.name);
      return `${dirdeck.hash.sha256File(item.path)}  ${item.name}`;
    });
    return {
      ok: true,
      message: `Copied ${lines.length} SHA-256 digest(s).`,
      copiedText: lines.join("\n"),
      keepOpen: false
    };
  }
};
```

### Step 3 — Validate, Load, or Pack to `.ddplugin`

```bash
# Validate directory before loading
python3 scripts/pack_plugin.py --validate ./hello-hasher

# Pack into a distributable archive: com.example.hello-hasher-1.0.0.ddplugin
python3 scripts/pack_plugin.py ./hello-hasher -o ./dist
```

In **DirDeck** (Direct / Website edition — private plugins need no upload or PR):
1. Open **Settings → Advanced Features → Custom Plugins** (`⌘,`) and turn on Custom Plugins.
2. Click **Install Local…** (or **drag and drop** your unpacked folder, `.ddplugin`, or standard `.zip` archive onto the plugins list).
3. Review the declared permissions in the consent sheet and click **Install**; DirDeck switches to the **Installed** tab automatically.
4. Right-click a matching file in DirDeck → **File Toolbox** (or pin to the Top Action Bar) → click your command!
5. After editing `manifest.json` or `main.js`, click **Install Local…** again (or drop the folder again) to replace the installed copy and re-confirm permissions — your saved settings and Keychain secrets are preserved. *(DirDeck copies the plugin on install and binds a SHA-256 consent receipt; directly mutating files inside `Application Support/DirDeck/Plugins/` is blocked until reinstalled.)*

---

## 3. Package Structure, Local Private Install & Dev Workflow

DirDeck Website Edition supports **direct local installation of private plugins** with no GitHub upload or marketplace submission required. A `.ddplugin` file is a standard ZIP archive registered with UTType `com.dirdeck.plugin`; DirDeck extracts archives in-process with native `zlib` (no external `unzip` subprocess) and accepts **unpacked local folders, `.ddplugin` packages, and standard `.zip` archives** (files at root or inside one wrapper folder, via **Install Local…** or drag and drop).

### Local Private Install vs. Official Marketplace Requirements

| Requirement | Local / Private Install (Personal or Internal Team) | Official Marketplace Submission (Public PR) |
| --- | --- | --- |
| Public source / PR needed? | **No** — installs and runs fully offline on your Mac | Yes — PR to `fuxiaoai/dirdeck-plugins` reviewed & Ed25519-signed |
| Accepted input formats | Local folder, `.ddplugin`, or standard `.zip` (via **Install Local…** or drag & drop) | Folder under `plugins/<manifest.id>/`, packed by CI |
| Minimum required files | Just 2 files: `manifest.json` + `main.js` (`entry` may be any safe relative `.js` path) | `manifest.json` + `main.js` (must be `main.js`) + recommended `icon.png`, `preview.png`, `README.md` |
| Local folder name | **Any folder name** (installed under `manifest.id`; `.git`, `.DS_Store`, `__MACOSX` auto-skipped) | Must exactly match `manifest.id` |
| Icons & preview image | **All optional**: SF Symbol alone works; `iconFile` accepts PNG/JPEG/WebP (`<= 512 KiB`, `<= 1024 px`); `preview.png` not required | Recommended 512×512 metadata-free PNG `icon.png` + 640×640 fictional `preview.png` |
| Updating after local edits | Reinstall via **Install Local…** or drag & drop to refresh consent receipt (keeps saved settings & Keychain secrets; same version allowed) | Bump 3-part SemVer `version` and submit PR |
| Shared hard security rules | Website Edition only; `<= 32 MiB`, `<= 500` entries, `<= 16` levels; zero symlinks, path traversal, or Mach-O binaries; `JavaScriptCore` + 10-permission allowlist; `network` requires exact HTTPS `allowedDomains` | Same hard guardrails + strict CI allowlist + isolated load check |

### Directory Layout

```text
<plugin-root>/
  manifest.json        # Required, UTF-8 JSON, <= 512 KiB
  main.js              # Required (catalog publishing requires "main.js"), UTF-8 JS, <= 1 MiB
  icon.png             # Recommended (manifest.iconFile), 512×512 metadata-free PNG, <= 512 KiB
  preview.png          # Recommended (manifest.previewFile), 640×640 fictional-data PNG (not bundled)
  menu-icon.svg        # Optional (manifest.menuIconFile), monochrome static SVG for menus/toolbar, <= 32 KiB
  icons/*.svg          # Optional (command.iconFile), per-command monochrome static SVG, <= 32 KiB
  locales/             # Optional localization overlays for dirdeck.t(key, fallback)
    en.json            # Flat {"key": "value"} UTF-8 JSON, <= 256 KiB each
    zh-Hans.json
```

### Hard Package Limits & Static Security Checks

Enforced identically by DirDeck's `PluginPackageInstaller` (for both `.ddplugin` archives and folder imports) and by `scripts/pack_plugin.py`:

| Check | Limit / Policy |
| --- | --- |
| `manifest.json` size | `<= 512 KiB` (`524,288` bytes) |
| Total extracted size | `<= 32 MiB` (`33,554,432` bytes) |
| Total file/directory entries | `<= 500` entries |
| Symlinks | **Strictly forbidden** (both `lstat` on folders and Unix `S_IFLNK` mode in ZIP entries) |
| Path traversal | **Strictly forbidden** (`..`, `.` segments, leading `/`, `\`, `:`, NUL bytes, or escaping root) |
| Native / Mach-O binaries | **Strictly forbidden** (first 4 bytes of every file checked against all 8 Mach-O/FAT magic headers: 32-bit, 64-bit, and 32/64-bit FAT) |
| `manifest.entry` | Must be a safe relative `.js` path inside the package root |
| `manifest.iconFile` | Optional; `<= 512 KiB` with verified PNG, JPEG, or WebP magic bytes (catalog publishing requires square metadata-free PNG) |
| `manifest.menuIconFile` / `command.iconFile` | Optional; `<= 32 KiB` strict monochrome static geometric SVG (`svg/g/path/rect/circle/ellipse/line/polyline/polygon`, ≤ 256 elements, no `<script>`/`<foreignObject>`/`url()`/`on*`), rendered natively without WebKit |
| `locales/*.json` | Valid flat `[String: String]` UTF-8 JSON objects, `<= 256 KiB` each |

---

## 4. `manifest.json` Complete Reference (`schemaVersion: 1`)

### Top-Level Fields

| Field | Type | Required | Default | Constraints & Notes |
| --- | --- | --- | --- | --- |
| `schemaVersion` | `integer` | Yes | — | Must be `1`. |
| `id` | `string` | Yes | — | Reverse-DNS recommended. Matches `^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$`. |
| `name` | `string` | Yes | — | Non-empty, `<= 100` chars. Fallback display name. |
| `localizedName` | `object` | No | `null` | `{ "<locale>": "<name>" }` for DirDeck's 10 locales. |
| `version` | `string` | Yes | — | Strict SemVer `major.minor.patch` (numeric components, e.g. `"1.0.0"`). |
| `author` | `string` | No | `""` | `<= 100` chars. |
| `summary` | `string` | Yes | — | Non-empty, `<= 240` chars. Keep concise (`<= 2` lines in Settings). |
| `localizedSummary` | `object` | No | `null` | `{ "<locale>": "<summary>" }`. |
| `category` | `string` | No | `"utility"` | One of `"media"`, `"text"`, `"files"`, `"dev"`, `"utility"`. |
| `icon` | `string` | No | `"puzzlepiece.extension"` | macOS 15+ SF Symbol name. |
| `iconFile` | `string \| null` | No | `null` | Optional marketplace/settings icon path (recommended `"icon.png"`, 512×512 metadata-free PNG, `<= 512 KiB`). |
| `previewFile` | `string \| null` | No | `null` | Optional pre-install preview image path (recommended `"preview.png"`, 640×640 fictional-data PNG, `<= 512 KiB`, published separately). |
| `menuIconFile` | `string \| null` | No | `null` | Optional monochrome static SVG path for context menus and Top Action Bar (recommended `"menu-icon.svg"`, `<= 32 KiB`). |
| `entry` | `string` | No | `"main.js"` | Safe relative path to `.js` entry script (must be `"main.js"` for catalog submissions). |
| `permissions` | `string[]` | No | `[]` | Subset of the 10 allowlisted permission strings (see [§10](#10-permissions-security--edition-boundaries)). |
| `allowedDomains` | `string[]` | Conditional | `[]` | **Required non-empty** when `"network"` is in `permissions`. Valid HTTPS hostnames or `*.domain.tld` only (no schemes, ports, paths, IPs, `localhost`, `*.local`, or `*`). |
| `timeoutSeconds` | `integer \| null` | No | `30` | Clamped to `5...120`. Wall-clock timeout for `prepare` / `handleAction`. (`renderPreview` uses a 5 s budget.) |
| `settingsSchema` | `PluginFormSchema \| null` | No | `null` | Optional schema rendered when the user clicks **Configure** on your plugin in **Settings → Advanced Features → Custom Plugins**. Saved values are passed into every hook as `ctx.settings`. |
| `commands` | `Command[]` | Yes | — | `1...32` commands with unique `id`s. |

### Command Entry (`commands[]`)

| Field | Type | Required | Default | Constraints & Notes |
| --- | --- | --- | --- | --- |
| `id` | `string` | Yes | — | Unique within plugin. Matches `^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$`. |
| `title` | `string` | Yes | — | Non-empty, `<= 100` chars. Menu item title (use trailing `…` if it opens a popup). |
| `localizedTitle` | `object` | No | `null` | Localized command titles by locale code. |
| `subtitle` | `string \| null` | No | `null` | Short description (`<= 200` chars). |
| `localizedSubtitle` | `object` | No | `null` | Localized command subtitles. |
| `icon` | `string` | No | `"puzzlepiece.extension"` | SF Symbol fallback name for menus and popups. |
| `iconFile` | `string \| null` | No | `null` | Optional per-command monochrome static SVG path (e.g. `"icons/diff.svg"`, `<= 32 KiB`), overriding `menuIconFile`. |
| `presentation` | `string` | No | `"form"` | `"instant"`, `"form"`, or `"studio"`. |
| `windowSize` | `{ width, height } \| null` | No | `null` | Preferred popup window size, clamped to `420...1240` × `320...860`. |
| `match` | `MatchSpec` | No | `{}` | Selection matching rules (see [§5](#5-file--selection-matching-rules-match)). |

### Supported DirDeck Locales

DirDeck ships in 10 locales: `en`, `zh-Hans`, `zh-Hant`, `fr`, `de`, `es`, `it`, `pt-BR`, `ja`, `ko`.
- Put static metadata translations (`name`, `summary`, `command.title`, `command.subtitle`) inside `manifest.json` (`localized*` maps).
- Put runtime UI strings (form labels, buttons, status banners) inside `locales/<locale>.json` and read them via `dirdeck.t(key, fallback)`.

---

## 5. File & Selection Matching Rules (`match`)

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

| Field | Type | Default | Semantics |
| --- | --- | --- | --- |
| `target` | `"files" \| "directories" \| "any"` | `"files"` | Whether selected items must all be files, all directories, or any mix. |
| `anyFile` | `boolean` | `false` | If `true`, skips `extensions` and `fileNames` filtering. |
| `extensions` | `string[]` | `[]` | Case-insensitive extensions without leading dot (a leading `.` is normalized away). |
| `fileNames` | `string[]` | `[]` | Case-insensitive exact filename matches (e.g. `["Dockerfile", "Makefile"]`). |
| `minSelection` | `integer` (`0...1000`) | `1` | Minimum selected items. **Set `0` to match the folder background when nothing is selected!** |
| `maxSelection` | `integer` (`max(min, 1)...1000`) | `max(min, 1)` | Maximum selected items. |

### Directory-Background Commands (`minSelection: 0`)

When a command sets `"minSelection": 0`:
- Right-clicking empty space inside a folder (with zero items selected) includes the command under **File Toolbox**, provided the pane has a real writable directory context.
- Inside `ctx`, `ctx.items` will be `[]` and `ctx.targetDirectory` points to the current folder.

### Automatic Integration Across All 5 File Toolbox Surfaces

Once enabled, matching commands appear automatically across DirDeck with zero extra wiring:

1. **Context Menu** (`File Toolbox` submenu on file selection and on folder background when `minSelection == 0`).
2. **Main Toolbar** (`File Toolbox` button enables automatically when any built-in tool or plugin command matches).
3. **Inspector** (File Toolbox menu button for the inspected item).
4. **Quick Orbit** (curated image plugin integration alongside Quick Orbit image tools).
5. **Archive Workspace** (materializes selected archive entries into a temporary directory, runs your plugin, and saves committed outputs cleanly back into the archive).

---

## 6. JavaScript Lifecycle Hooks (`main.js`)

DirDeck evaluates `main.js` inside a dedicated off-main-actor `JSContext`. Export your hook object on `globalThis.dirdeckPlugin` (CommonJS `module.exports` is also automatically shimmed):

```js
"use strict";

globalThis.dirdeckPlugin = {
  /**
   * Required. Called once when the user triggers a command.
   * Return a PluginPrepareResponse describing the popup UI,
   * or { mode: "instant", ... } to skip the popup and jump straight to handleAction().
   */
  prepare(ctx) { ... },

  /**
   * Optional. Called on debounced (~30 ms) control edits in "studio" or "form" mode.
   * Must be fast and side-effect-free (no output commits or clipboard writes).
   * Return { preview, statusBadges?, footerSummary? }.
   */
  renderPreview(ctx) { ... },

  /**
   * Required. Called when the user clicks a footer action button (ctx.actionId = button.id)
   * or immediately after prepare() for "instant" commands (ctx.actionId = "run").
   * Return a PluginActionResponse.
   */
  handleAction(ctx) { ... }
};
```

> **Performance tip for `studio` sessions**: DirDeck keeps the same `JSVirtualMachine` / `JSContext` alive while a popup window stays open and destroys it immediately on close. Cache immutable per-invocation data (such as `dirdeck.image.info()` results or `dirdeck.files.listDirectory()` listings) in module-level variables so `renderPreview()` completes in **< 5 ms** while users drag sliders.

### Invocation Context (`ctx`)

Passed to `prepare`, `renderPreview`, and `handleAction`:

```json
{
  "invocationId": "550E8400-E29B-41D4-A716-446655440000",
  "pluginId": "com.dirdeck.community.folder-diff",
  "commandId": "compare",
  "locale": "en",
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

- `appearance`: `"light"` or `"dark"` — useful for choosing matching initial styles.
- `settings`: Persisted plugin-level settings configured via `manifest.settingsSchema`.
- `values`: Current control values in `renderPreview` and `handleAction`.
- `actionId`: Present in `handleAction` (matches clicked footer action's `id`, or `"run"` in `instant` mode).

---

## 7. Declarative Native Popup UI (`instant`, `form`, `studio`, `result`)

### Presentation Modes

| Mode | When to Use | Return Shape from `prepare(ctx)` |
| --- | --- | --- |
| `instant` | One-click actions with no parameters | `{ mode: "instant", title, initialValues: {}, actions: [] }` → host immediately calls `handleAction(ctx)` with `actionId: "run"`. |
| `form` | Parameter sheet without a live split preview | `{ mode: "form", title, subtitle?, size?, initialValues, schema, actions }` |
| `studio` | Side-by-side / stacked / tabbed live preview + inspector controls | `{ mode: "studio", studioLayout: "split" \| "stack" \| "tabs", preview, statusBadges?, footerSummary?, initialValues, schema, actions }` |
| `result` | Structured read-only key/value result view (either directly from `prepare` or returned from `handleAction`) | Supply `resultView: { title, subtitle?, tone?, rows: [{ key, value, copyable? }], copyAllText? }` (and optionally `mode: "result"`). |

### All 11 Native Form Controls (`PluginFieldKind`)

Every field lives inside `schema.sections[].fields[]`:

| `kind` | Native macOS Control | Extra Field Properties | Value Type |
| --- | --- | --- | --- |
| `"segmented"` | Segmented `Picker` | `options: [{ value, label }]` | `string` |
| `"select"` | Dropdown `Picker` | `options: [{ value, label }]` | `string` |
| `"slider"` | `Slider` + formatted value | `min`, `max`, `step`, `unit` | `number` |
| `"toggle"` | Switch `Toggle` | `help` | `boolean` |
| `"text"` | Single-line `TextField` | `placeholder`, `required` | `string` |
| `"multiline"` | Multi-line `TextEditor` | `placeholder`, `required` | `string` |
| `"number"` | Numeric `TextField` | `min`, `max`, `step`, `unit` | `number` |
| `"colorSwatch"` | Gradient/solid swatch picker | `options: [{ value, label, swatchColors: ["#HEX", ...] }]` | `string` |
| `"colorPicker"` | Native `ColorPicker` | — | `string` (`#RRGGBB`) |
| `"stepper"` | Native `Stepper` | `min`, `max`, `step`, `unit` | `number` |
| `"note"` | Muted explanatory note (`<= 2` lines) | `label`, `help` | *(display only)* |

### Conditional Visibility (`visibleWhen`)

Hide or show fields dynamically without extra round-trips:

```json
{
  "id": "customColor",
  "kind": "colorPicker",
  "label": "Custom Color",
  "defaultValue": "#4F46E5",
  "visibleWhen": { "field": "backgroundPreset", "equals": "custom" }
}
```

Supported predicates on `visibleWhen`: `equals`, `notEquals`, and `inValues` (array of JSON values).

### Live Preview Panes (`PluginPreviewSpec`)

Discriminated by `"kind"`:

1. **`canvasPreview`** — Real-time in-memory CoreGraphics render (no temporary files written while dragging sliders):
   ```json
   {
     "kind": "canvasPreview",
     "canvas": { "...": "PluginCanvasSpec" },
     "caption": "shot.png · 1568 × 1066 px",
     "checkerboard": false
   }
   ```
2. **`imageCompare`** — Interactive native image diff viewer (zero JS calls during slider drag):
   ```json
   {
     "kind": "imageCompare",
     "beforePath": "/path/to/original.png",
     "afterPath": "/path/to/staged-after.png",
     "beforeLabel": "Original",
     "afterLabel": "Processed",
     "initialMode": "curtain"
   }
   ```
   `initialMode`: `"curtain"` | `"opacity"` | `"sideBySide"` | `"difference"`.
3. **`textPreview`** — Native AppKit `NSTextView` with monospaced font, non-contiguous layout, stats badges, and copy button:
   ```json
   {
     "kind": "textPreview",
     "text": "## README.md\n...",
     "language": "markdown",
     "stats": [
       { "label": "Files", "value": "8", "tone": "info" },
       { "label": "~Tokens", "value": "4,120", "tone": "success" }
     ],
     "copyable": true
   }
   ```
4. **`kvList`** — Key/value rows with per-row and copy-all actions:
   ```json
   {
     "kind": "kvList",
     "rows": [
       { "key": "SHA-256", "value": "e3b0c442...", "copyable": true }
     ],
     "copyAllText": "SHA-256: e3b0c442..."
   }
   ```
5. **`banner`** — Centered status/empty/warning message:
   ```json
   {
     "kind": "banner",
     "tone": "warning",
     "title": "No readable text files matched.",
     "message": "Adjust the extension filter or increase max file size."
   }
   ```
   `tone`: `"neutral"` | `"info"` | `"success"` | `"warning"` | `"error"`.

### Footer Actions & `PluginActionResponse`

Footer buttons declared in `prepare().actions`:

```json
{
  "id": "export",
  "title": "Export",
  "systemImage": "square.and.arrow.down",
  "role": "primary",
  "closesOnSuccess": true
}
```

`role`: `"primary"` (triggered by `⌘Return`), `"secondary"`, or `"destructive"`.

Return shape from `handleAction(ctx)`:

```json
{
  "ok": true,
  "message": "Exported shot-beautified.png.",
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

- `outputs`: Array of staged files written via `dirdeck.files.writeStaged*` or `dirdeck.canvas.render`. DirDeck commits them atomically into the target directory with unique non-overwriting names, registers Undo, and selects the new files in the pane.
- `copiedText`: Copies UTF-8 text to the macOS clipboard (requires `clipboard.write`).
- `copiedImageStagedPath`: Copies a rendered staged image to the macOS clipboard (requires `clipboard.write`).
- `keepOpen`: Keeps the popup open after success (ideal for **Copy** actions, showing `message` in the footer status banner).
- `patchValues` / `updatedPreview` / `resultView`: Mutate control values, refresh preview, or transition to a structured result card.

---

## 8. Native Canvas Rendering (`PluginCanvasSpec`)

Used by both `preview: { kind: "canvasPreview", canvas: spec }` (fast in-memory preview) and `dirdeck.canvas.render(spec)` (full-resolution PNG/JPEG/HEIC export to staging; WebP is supported as readable input only because macOS ImageIO `CGImageDestination` does not encode WebP).

- **Coordinate system**: Top-left origin `(0, 0)`, `x` right, `y` down, in logical canvas pixels.
- **Hard budgets**: Max `8192 × 8192` px, max `64,000,000` pixels (64 MP), max `256` layers.
- **Color syntax**: `#RGB`, `#RGBA`, `#RRGGBB`, `#RRGGBBAA`, plus `"transparent"`, `"clear"`, `"white"`, `"black"`.

### Top-Level `PluginCanvasSpec`

```json
{
  "width": 1600,
  "height": 1000,
  "scale": 1,
  "outputFormat": "png",
  "quality": 0.92,
  "outputFileName": "shot-beautified.png",
  "background": {
    "kind": "linearGradient",
    "colors": ["#FF6B6B", "#F97316", "#A855F7"],
    "angle": 135
  },
  "layers": [ ... ]
}
```

- `outputFormat`: `"png"`, `"jpg"` (also accepts `"jpeg"`), or `"heic"` (also accepts `"heif"`). *(Note: `"webp"` is readable as an input image format, but is unavailable for canvas export in macOS ImageIO `CGImageDestination`.)*
- `background.kind`:
  - `"solid"`: `{ "kind": "solid", "color": "#4F46E5" }`
  - `"linearGradient"`: `{ "kind": "linearGradient", "colors": ["#...", "#..."], "angle": 135 }`
  - `"radialGradient"`: `{ "kind": "radialGradient", "colors": ["#...", "#..."] }`
  - `"transparent"`: `{ "kind": "transparent" }`

### Supported Layer Kinds (`layers[]`)

| `kind` | Key Fields |
| --- | --- |
| `"rect"` | `x`, `y`, `width`, `height`, `cornerRadius`, `fill`, `background`, `stroke: { color, width }`, `shadow: { color, radius, dx, dy }`, `opacity` |
| `"roundedImage"` | `path` *(must be inside selected scope!)*, `x`, `y`, `width`, `height`, `cornerRadius`, `topCornerRadius`, `bottomCornerRadius`, `contentMode` (`"fit" \| "fill" \| "stretch"`), `shadow`, `stroke`, `opacity` |
| `"windowChrome"` | `x`, `y`, `width`, `height`, `titlebarHeight`, `cornerRadius`, `style` (`"dark" \| "light"`), `title`, `showTrafficLights`, `backgroundColor`, `shadow`, `stroke`, `opacity` |
| `"text"` | `text`, `x`, `y`, `width`, `height`, `fontSize`, `fontWeight` (`"ultraLight"`..`"black"`), `fontFamily` (`"system"` / `"monospace"` / `"serif"` / `"rounded"` / font name), `color`, `alignment` (`"left" \| "center" \| "right"`), `maxLines`, `opacity`, `rotation` |
| `"badge"` | `text`, `x`, `y`, `width?`, `height?`, `fontSize`, `fontWeight`, `textColor`, `backgroundColor`, `cornerRadius`, `paddingX`, `paddingY`, `stroke`, `opacity` |
| `"divider"` | `x`, `y`, `width`, `height`, `color`, `opacity` |

---

## 9. Complete `globalThis.dirdeck` Host API Reference

All `dirdeck.*` methods are **synchronous** inside the background `JSContext` worker thread (never blocking DirDeck's main UI thread). Every call checks cancellation, deadline, and declared permissions, throwing a JavaScript `Error` on failure.

### Execution, Progress, Logging & Localization *(no special permission required)*

| Method | Signature & Behavior |
| --- | --- |
| `dirdeck.checkCancelled()` | Throws immediately if the user cancelled or the command timed out. Call inside every loop. |
| `dirdeck.progress(completed, total, message?)` | Reports incremental batch progress (e.g. `dirdeck.progress(i, items.length, item.name)`). Currently enforces cancellation/deadline checkpoints on every call while the popup footer displays `"Running…"` during action execution. |
| `dirdeck.log(level, message)` | Appends to the plugin log ring buffer shown in **Settings → Advanced Features → Custom Plugins → Plugin Logs**. `level`: `"debug" \| "info" \| "warn" \| "error"`. |
| `dirdeck.t(key, fallback?)` | Looks up `key` in `locales/<activeLocale>.json`, falling back to `locales/en.json`, then `fallback ?? key`. |

### Files (`files.read` / `files.write`)

| Method | Permission | Signature & Notes |
| --- | --- | --- |
| `dirdeck.files.stat(path)` | `files.read` | Returns `{ path, name, isDirectory, size, modifiedAt }`. |
| `dirdeck.files.readText(path, maxBytes?)` | `files.read` | Reads UTF-8 string (`maxBytes` clamped to `16 MiB`). Decodes non-UTF-8 bytes lossily (replacing invalid sequences with `U+FFFD`); throws on out-of-scope paths or I/O errors. |
| `dirdeck.files.readBytesBase64(path, maxBytes?)` | `files.read` | Reads binary bytes as base64 (`<= 16 MiB`). |
| `dirdeck.files.listDirectory(path, options?)` | `files.read` | Returns `[{ path, relativePath, name, extension, isDirectory, size }]`. `options`: `{ recursive, includeHidden, maxDepth (<= 16), maxEntries (<= 10000), ignoreDirs }`. |
| `dirdeck.files.documentText(path)` | `files.read` | Reads selectable PDF text, DOCX paragraphs/headings, or XLSX first-sheet text. |
| `dirdeck.files.writeStagedText(relativePath, text)` | `files.write` | Writes UTF-8 text into invocation staging dir; returns `{ stagedPath, byteSize }`. Commit by returning `{ outputs: [{ stagedPath, targetName }] }`. |
| `dirdeck.files.writeStagedBytesBase64(relativePath, base64)` | `files.write` | Writes decoded binary data into staging dir; returns `{ stagedPath, byteSize }`. |
| `createFolders` *(action response)* | `files.write` | Return `{ ok: true, createFolders: ["May", "June"] }` from `handleAction` to create up to 500 folders safely (existing folders are skipped). |

### Images & Native Canvas (`image.read` / `canvas.render`)

| Method | Permission | Signature & Notes |
| --- | --- | --- |
| `dirdeck.image.info(path)` | `image.read` | Returns EXIF-orientation-normalized `{ width, height, format, hasAlpha, byteSize, dpiWidth?, dpiHeight?, colorProfile?, cameraMake?, cameraModel?, lensModel?, dateTimeOriginal?, focalLength?, focalLength35mm?, fNumber?, exposureTime?, iso? }`. |
| `dirdeck.canvas.render(spec)` | `canvas.render` | Renders `PluginCanvasSpec` via CoreGraphics/CoreText into staging dir; returns `{ stagedPath, width, height, byteSize, format }`. |

### Hashing, Clipboard, Storage, Secrets & Network

| Method | Permission | Signature & Notes |
| --- | --- | --- |
| `dirdeck.hash.sha256Text(text)` | `hash` | Returns lowercase hex SHA-256 digest of UTF-8 text. |
| `dirdeck.hash.sha256File(path)` | `hash` | Streams file via CryptoKit; returns lowercase hex SHA-256 digest. |
| `dirdeck.clipboard.readText()` | `clipboard.read` | Returns `string \| null`. |
| `dirdeck.clipboard.writeText(text)` | `clipboard.write` | Writes text to `NSPasteboard`; returns `boolean`. |
| `dirdeck.clipboard.writeImage(stagedPath)` | `clipboard.write` | Copies staged image file onto `NSPasteboard`; returns `boolean`. |
| `dirdeck.storage.get(key)` / `set(key, value)` / `remove(key)` | `storage` | Persistent JSON KV store at `<AppSupport>/DirDeck/Plugins/Data/<pluginID>/storage.json` (`<= 4 MiB`). |
| `dirdeck.secrets.get(key)` / `set(key, value)` / `remove(key)` | `secrets` | Stores sensitive tokens/API keys in macOS Keychain (`com.dirdeck.plugin.<pluginID>`). Never written to plaintext JSON or Settings backups. |
| `dirdeck.http.request({ url, method?, headers?, body? })` | `network` | HTTPS-only request restricted to `manifest.allowedDomains`. Returns `{ status, headers, bodyText?, bodyBase64? }` (`<= 16 MiB`). |

---

## 10. Permissions, Security & Edition Boundaries

### Permission Matrix

| Permission | What It Unlocks | Hard Guardrails |
| --- | --- | --- |
| `files.read` | Read & list selected files/folders | `PluginPathScope` (`realpath` + `O_NOFOLLOW`) blocks symlink escapes outside selected items; reads capped at `16 MiB`. |
| `files.write` | Write staged files & commit outputs | Plugins never write directly to user folders; DirDeck commits atomically with non-overwriting unique names, volume lease checks, and Undo recording. |
| `image.read` | Read image dimensions/format | Scoped by `PluginPathScope`; EXIF-normalized. |
| `canvas.render` | Native CoreGraphics canvas export | Max `8192×8192`, `64 MP`, `256` layers; image layers verified by `PluginPathScope`. |
| `hash` | CryptoKit SHA-256 | File hashing scoped by `PluginPathScope`. |
| `clipboard.read` | Read clipboard text | Explicit user consent on install. |
| `clipboard.write` | Copy text or staged image | Image path must reside in invocation staging directory. |
| `storage` | Persistent plugin JSON store | Isolated per `pluginID`; capped at `4 MiB`; removable on uninstall. |
| `secrets` | Per-plugin macOS Keychain | Isolated Keychain service per `pluginID`; excluded from backups; removable on uninstall. |
| `network` | HTTPS requests | Requires non-empty `allowedDomains`. Blocks HTTP, loopback (`127.0.0.0/8`, `::1`, `localhost`), RFC1918 private networks (`10/8`, `172.16/12`, `192.168/16`), link-local (`169.254/16`, `fe80::/10`), and ULA (`fc00::/7`) **both before connect and on every redirect**. |

### Direct (Website) vs. App Store Edition Boundaries

| Capability | DirDeck Direct (Website / Local) | DirDeck (Mac App Store) |
| --- | --- | --- |
| Install third-party `.ddplugin` or dev folder | Supported (with permission consent sheet) | Disabled at compile time & runtime |
| Reload & Uninstall third-party plugins | Supported | N/A (Settings → Advanced Features → Custom Plugins explains how to switch to the Website Edition) |

---

## 11. Debugging, Validation & Packaging (`pack_plugin.py`)

### CLI Cheat Sheet

```bash
# 1. Create a starter plugin
python3 scripts/pack_plugin.py --init ./my-plugin \
  --id com.example.my-plugin \
  --name "My Plugin" \
  --template studio

# 2. Validate a plugin directory or .ddplugin archive
python3 scripts/pack_plugin.py --validate ./my-plugin
python3 scripts/pack_plugin.py --validate ./dist/com.example.my-plugin-1.0.0.ddplugin

# 3. Package into <id>-<version>.ddplugin (deterministically sorted, self-verified)
python3 scripts/pack_plugin.py ./my-plugin -o ./dist
```

### Quick Local Syntax & Runtime Smoke Checks

Before installing into DirDeck, verify JavaScript syntax in under a second:

```bash
# Quick syntax check with Node (if installed)
node --check ./my-plugin/main.js

# Or syntax-check directly with macOS's exact JavaScriptCore binary
/System/Library/Frameworks/JavaScriptCore.framework/Versions/A/Helpers/jsc -e \
  "load('./my-plugin/main.js'); print(typeof globalThis.dirdeckPlugin.prepare);"
```

### Runtime Logs & Troubleshooting

- Open **Settings → Advanced Features → Custom Plugins → Plugin Logs** to inspect `dirdeck.log(...)` messages, execution durations, and script stack traces.
- **Common mistakes**:
  - Using Node/browser globals (`require`, `fs`, `fetch`, `Buffer`, `window`, `document`) — use `globalThis.dirdeck.*` instead.
  - Using `async` / `Promise` hooks — all `dirdeck.*` calls are synchronous on the worker queue; return plain objects directly from `prepare`, `renderPreview`, and `handleAction`.
  - Forgetting `dirdeck.checkCancelled()` inside loops — keeps batch cancellation snappy and avoids timeout stalls.
  - Returning a path outside `ctx.items` in `roundedImage.path` or `dirdeck.files.*` — blocked by `PluginPathScope`.

---


## 12. Submitting to the Official Marketplace (PR Workflow)

Once your plugin works locally in DirDeck, publish it to the signed marketplace (https://dirdeck.com/plugins/) in 4 steps:

1. **Place under `plugins/<your-id>/`**: Fork `fuxiaoai/dirdeck-plugins` and place your plugin in `plugins/<your-id>/` (folder name must equal `manifest.id`), with `icon.png`, `preview.png`, optional monochrome `menu-icon.svg`, and a concise `README.md`.
2. **Run local validation**:
   ```bash
   python3 scripts/pack_plugin.py --validate plugins/<your-id>
   node --check plugins/<your-id>/main.js
   node scripts/check-load.cjs < plugins/<your-id>/main.js
   ```
3. **Open one clean PR targeting `main`**: Only touch files inside `plugins/<your-id>/`, bump SemVer `version` on any package change, and complete the PR checklist (purpose, minimal permissions, exact HTTPS domains, test steps).
4. **Automated review & Ed25519 publishing**: `Validate contribution` CI runs automatically; after maintainer review and merge to `main`, GitHub Actions signs the catalog with Ed25519 and publishes to https://dirdeck.com/plugins/ for DirDeck Website Edition users. See [CONTRIBUTING.md](../CONTRIBUTING.md) and real examples in [plugins/](../plugins).
