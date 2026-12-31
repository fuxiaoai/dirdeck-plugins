# Contributing & Marketplace Submission Guide

[简体中文](CONTRIBUTING.md) · **English**

[DirDeck for Mac](https://dirdeck.com/en/) · [Plugin Marketplace](https://dirdeck.com/en/plugins/) · [Plugin Docs](https://dirdeck.com/en/plugins/docs/) · [DirDeck Community](https://github.com/fuxiaoai/dirdeck-community)

For help with an existing plugin, [report a bug](https://github.com/fuxiaoai/dirdeck-community/issues/new?template=bug_report.yml) in the DirDeck community. For new ideas, [suggest a plugin](https://github.com/fuxiaoai/dirdeck-plugins/issues/new?template=submit-plugin.yml) or [request a DirDeck feature](https://github.com/fuxiaoai/dirdeck-community/issues/new?template=feature_request.yml).

[Developer guide](docs/PLUGIN_DEVELOPER_GUIDE.md) · [AI agent specification](docs/AGENT_INTEGRATION_SPEC.md) · [TypeScript definitions](docs/dirdeck-plugin.d.ts)

> [!NOTE]
> **Building a private or team-internal plugin?** You do **not** need to fork this repository or open a pull request. Only `manifest.json` + `main.js` are required (no `preview.png`, any folder name works), and you can load a local folder, `.ddplugin`, or `.zip` in DirDeck 2.5 Website Edition via **Settings → Advanced Features → Custom Plugins → Install Local…** (or drag and drop).

---

## 1. Prerequisites

- **Python 3.10+** (`scripts/pack_plugin.py` uses Python's standard library only)
- **Node.js 22+** (for `node --check`, `scripts/check-load.cjs`, and functional tests)
- **DirDeck 2.5 Website Edition** (for native loading, interactive review, and `⌘Z` Undo testing)

---

## 2. Standard Directory Layout & CI File Allowlist

Choose a unique reverse-domain plugin ID (for example `org.example.my-tool`). **For marketplace PRs, the folder name under `plugins/` must match `manifest.json`'s `id` exactly.**

```text
plugins/<plugin-id>/
  manifest.json        # Required (schemaVersion: 1, <= 512 KiB)
  main.js              # Required (entry must be "main.js", <= 1 MiB)
  icon.png             # Recommended ("iconFile": "icon.png", 512x512 metadata-free PNG, <= 512 KiB)
  preview.png          # Recommended ("previewFile": "preview.png", 640x640 fictional PNG, <= 512 KiB)
  menu-icon.svg        # Optional ("menuIconFile": "menu-icon.svg", monochrome static SVG, <= 32 KiB)
  icons/*.svg          # Optional per-command monochrome SVGs (<= 32 KiB each)
  locales/*.json       # Optional flat localization maps (en.json, zh-Hans.json, ..., <= 256 KiB each)
  README.md            # Recommended overview, permissions, and manual test steps (excluded from .ddplugin)
```

> [!IMPORTANT]
> Any undeclared file, hidden file, symlink, path traversal, or native Mach-O binary is rejected by `scripts/build_catalog.py`. Extracted size must stay `<= 32 MiB` and `<= 500` entries.

---

## 3. Step-by-Step Submission Workflow

### Step 1 — Scaffold or Generate with an AI Agent

```bash
python3 scripts/pack_plugin.py --init plugins/org.example.my-tool \
  --id org.example.my-tool \
  --name "My Tool" \
  --template studio
```

Or paste the one-sentence Agent prompt from [`README.en.md`](README.en.md#build-a-plugin-in-one-sentence-with-your-ai-agent) into your coding Agent.

### Step 2 — Follow Runtime & Security Boundaries

- Use `globalThis.dirdeck.*` APIs only ([`docs/dirdeck-plugin.d.ts`](docs/dirdeck-plugin.d.ts)); every hook must return **synchronously** inside Apple `JavaScriptCore`.
- **Forbidden in `main.js`**: `eval(`, `Function(`, `require(`, `import(`, `fetch(`, `XMLHttpRequest(`, `WebSocket(`, `process.`, `Deno.`, `Bun.`, shell execution, telemetry, obfuscation, embedded secrets, or personal data.
- Request only the minimal permissions needed from the **13-permission allowlist**:
  `files.read`, `files.write`, `files.organize`, `files.modify`, `workspace.pick`, `image.read`, `canvas.render`, `hash`, `clipboard.read`, `clipboard.write`, `storage`, `secrets`, `network`.
- If requesting `network`, declare exact HTTPS hostnames in `allowedDomains` or declare `networkPolicy` (`allowUserConfiguredEndpoint` / `allowUserLoopback`) paired with a `settingsSchema` field of `kind: "endpoint"`.
- Return **at most one** atomic mutation array (`outputs`, `createFolders`, `renames`, `moves`, `replacements`, `tagUpdates`) per `handleAction()` call.
- Call `dirdeck.checkCancelled()` inside loops and keep `renderPreview()` strictly read-only.

### Step 3 — Prepare Artwork & Monochrome SVG

1. **`icon.png`** (`"iconFile": "icon.png"`): square static 8-bit RGB/RGBA PNG, **128–1024 px** (recommend **512×512**), `<= 512 KiB`, non-interlaced, zero metadata chunks (`IHDR`, optional `sRGB`, `IDAT`, `IEND`). Bundled inside `.ddplugin`.
2. **`preview.png`** (`"previewFile": "preview.png"`): distinct from `icon.png`, square static 8-bit RGB/RGBA PNG, **320–1024 px** (recommend **640×640**), `<= 512 KiB`, zero metadata, using **100% fictional filenames and sample data**. Published alongside the catalog, not bundled inside `.ddplugin`.
3. **Menu icons are optional.** You can omit SVG files when using system icons. Declare each bundled SVG in `menuIconFile` or the relevant command’s `iconFile`. Only static monochrome SVGs are supported, UTF-8, `<= 32 KiB`, 4-number `viewBox`, allowed geometric elements only (`svg`, `g`, `path`, `rect`, `circle`, `ellipse`, `line`, `polyline`, `polygon`), zero scripts, `url(`, external references, or event handlers.

### Step 4 — Validate, Offline-Test & Verify in DirDeck

```bash
python3 scripts/pack_plugin.py --validate plugins/org.example.my-tool
node --check plugins/org.example.my-tool/main.js
node scripts/check-load.cjs < plugins/org.example.my-tool/main.js
python3 scripts/pack_plugin.py --test plugins/org.example.my-tool --fixture ./fixtures
```

Then verify in **DirDeck Website Edition** (**Settings → Advanced Features → Custom Plugins → Install Local…** or drag and drop): confirm permissions, exercise normal, cancel, empty/error, and `⌘Z` Undo paths, and check **Plugin Logs**.

### Step 5 — Optional Full Catalog Verification

```bash
python3 -m venv .venv
.venv/bin/python -m pip install cryptography
.venv/bin/python -m unittest discover -s scripts/tests
.venv/bin/python scripts/build_catalog.py
node --test scripts/tests/plugins.test.cjs
```

### Step 6 — Open One Clean Pull Request

- Target `main` and modify **only** files inside `plugins/<your-plugin-id>/`.
- Whenever packaged files change, increment the 3-part SemVer `version` in `manifest.json` (`major.minor.patch`).
- Fill in the PR description with purpose, permissions, `allowedDomains`/`networkPolicy`, test steps, and edge cases.
- Once reviewed and merged to `main`, GitHub Actions automatically packs, signs (`Ed25519`), and publishes to the [marketplace](https://dirdeck.com/en/plugins/).

---

## Security Disclosure

Please report sensitive security issues privately through GitHub's **Security** tab instead of opening a public issue.
