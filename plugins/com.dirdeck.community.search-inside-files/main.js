"use strict";

(function () {
  var MAX_TRAVERSAL_DEPTH = 10;
  var MAX_TRAVERSAL_ENTRIES = 6000;
  var MAX_TEXT_FILES = 500;
  var MAX_OFFICE_FILES = 80;
  var MAX_TEXT_BYTES = 4 * 1024 * 1024;
  var MAX_OFFICE_BYTES = 16 * 1024 * 1024;
  var MAX_MATCHES_PER_FILE = 8;
  var MAX_TOTAL_MATCHES = 300;
  var MAX_PREVIEW_CHARS = 48000;

  var IGNORED_DIRS = [
    ".git", ".svn", ".hg", "node_modules", "BuildArtifacts", "DerivedData",
    "target", ".build", "__pycache__", ".venv", "venv", ".idea", ".vscode",
    "Pods", ".swiftpm", "dist", "build"
  ];
  var OFFICE_EXT = { pdf: true, docx: true };
  var BINARY_EXT = {
    png: true, jpg: true, jpeg: true, gif: true, webp: true, heic: true, heif: true,
    tiff: true, tif: true, bmp: true, ico: true, icns: true, psd: true, ai: true,
    zip: true, tar: true, gz: true, tgz: true, bz2: true, xz: true, "7z": true, rar: true,
    dmg: true, pkg: true, iso: true, ddplugin: true,
    mp3: true, wav: true, flac: true, aac: true, m4a: true, ogg: true,
    mp4: true, mov: true, avi: true, mkv: true, webm: true, m4v: true,
    woff: true, woff2: true, ttf: true, otf: true, eot: true,
    o: true, a: true, so: true, dylib: true, dll: true, exe: true, bin: true,
    class: true, jar: true, pyc: true, wasm: true, sqlite: true, db: true, car: true,
    doc: true, xls: true, xlsx: true, ppt: true, pptx: true
  };

  var dirCache = Object.create(null);
  var textCache = Object.create(null);
  var lastSearchKey = "";
  var lastSearchResult = null;

  function t(key, fallback) {
    if (typeof dirdeck !== "undefined" && typeof dirdeck.t === "function") {
      return dirdeck.t(key, fallback);
    }
    return fallback !== undefined ? fallback : key;
  }

  function fmt(template, vars) {
    var out = String(template);
    if (!vars) return out;
    var keys = Object.keys(vars);
    for (var i = 0; i < keys.length; i++) {
      out = out.split("{" + keys[i] + "}").join(String(vars[keys[i]]));
    }
    return out;
  }

  function extOf(name) {
    var s = String(name || "");
    var dot = s.lastIndexOf(".");
    if (dot <= 0 || dot === s.length - 1) return "";
    return s.slice(dot + 1).toLowerCase();
  }

  function defaultValues() {
    return {
      query: "",
      caseSensitive: false,
      includeOffice: true,
      extensionsFilter: "",
      outputMode: "snippets"
    };
  }

  function normalizeValues(raw) {
    var s = raw && typeof raw === "object" ? raw : {};
    return {
      query: typeof s.query === "string" ? s.query.slice(0, 200) : "",
      caseSensitive: Boolean(s.caseSensitive),
      includeOffice: typeof s.includeOffice === "boolean" ? s.includeOffice : true,
      extensionsFilter: typeof s.extensionsFilter === "string" ? s.extensionsFilter.slice(0, 200) : "",
      outputMode: s.outputMode === "paths" ? "paths" : "snippets"
    };
  }

  function parseExtFilter(raw) {
    if (!raw || !raw.trim()) return null;
    var parts = raw.split(/[\s,;]+/);
    var set = Object.create(null);
    var count = 0;
    for (var i = 0; i < parts.length; i++) {
      var token = parts[i].trim().toLowerCase().replace(/^\.+/, "");
      if (token) { set[token] = true; count++; }
    }
    return count > 0 ? set : null;
  }

  function listCached(dirPath) {
    if (Object.prototype.hasOwnProperty.call(dirCache, dirPath)) return dirCache[dirPath];
    var list = dirdeck.files.listDirectory(dirPath, {
      recursive: true,
      includeHidden: false,
      maxDepth: MAX_TRAVERSAL_DEPTH,
      maxEntries: MAX_TRAVERSAL_ENTRIES,
      ignoreDirs: IGNORED_DIRS
    });
    var arr = Array.isArray(list) ? list : [];
    dirCache[dirPath] = arr;
    return arr;
  }

  function collectCandidates(items, values) {
    var extSet = parseExtFilter(values.extensionsFilter);
    var seen = Object.create(null);
    var out = [];
    var multiRoot = items.length > 1;
    var officeCount = 0;
    var textCount = 0;
    var skippedOverBudget = 0;

    function maybeAdd(path, displayPath, name, size) {
      if (!path || seen[path]) return;
      seen[path] = true;
      var ext = extOf(name);
      if (extSet && !extSet[ext]) return;
      var isOffice = Boolean(OFFICE_EXT[ext]);
      if (isOffice) {
        if (!values.includeOffice) return;
        if (size > MAX_OFFICE_BYTES || officeCount >= MAX_OFFICE_FILES) { skippedOverBudget++; return; }
        officeCount++;
        out.push({ path: path, displayPath: displayPath, name: name, ext: ext, size: size, isOffice: true });
      } else {
        if (BINARY_EXT[ext]) return;
        if (size > MAX_TEXT_BYTES || textCount >= MAX_TEXT_FILES) { skippedOverBudget++; return; }
        textCount++;
        out.push({ path: path, displayPath: displayPath, name: name, ext: ext, size: size, isOffice: false });
      }
    }

    for (var i = 0; i < items.length; i++) {
      dirdeck.checkCancelled();
      var item = items[i];
      if (!item || !item.path) continue;
      if (!item.isDirectory) {
        maybeAdd(item.path, item.name, item.name, Number(item.size) || 0);
      } else {
        var listed = listCached(item.path);
        for (var j = 0; j < listed.length; j++) {
          if ((j & 63) === 0) dirdeck.checkCancelled();
          var e = listed[j];
          if (!e || e.isDirectory || !e.path) continue;
          var rel = e.relativePath || e.name;
          var disp = multiRoot ? (item.name + "/" + rel) : rel;
          maybeAdd(e.path, disp, e.name || rel, Number(e.size) || 0);
        }
      }
    }
    out.sort(function (a, b) { return a.displayPath.localeCompare(b.displayPath); });
    return { candidates: out, officeCount: officeCount, textCount: textCount, skippedOverBudget: skippedOverBudget };
  }

  function isLikelyBinary(text) {
    if (text.indexOf("\u0000") !== -1) return true;
    var len = Math.min(text.length, 2048);
    if (!len) return false;
    var bad = 0;
    for (var i = 0; i < len; i++) {
      var code = text.charCodeAt(i);
      if (code < 32 && code !== 9 && code !== 10 && code !== 13 && code !== 12) bad++;
    }
    return bad / len > 0.1;
  }

  function readContentCached(candidate) {
    if (Object.prototype.hasOwnProperty.call(textCache, candidate.path)) {
      return textCache[candidate.path];
    }
    try {
      var text = candidate.isOffice
        ? (dirdeck.doc.extractLayout(candidate.path, { includeBlocks: false }).text || "")
        : dirdeck.files.readText(candidate.path, MAX_TEXT_BYTES);
      if (typeof text !== "string" || (!candidate.isOffice && isLikelyBinary(text))) {
        textCache[candidate.path] = null;
        return null;
      }
      textCache[candidate.path] = text;
      return text;
    } catch (_) {
      textCache[candidate.path] = null;
      return null;
    }
  }

  function searchKeyFor(values) {
    return JSON.stringify([
      values.query.trim(),
      values.caseSensitive,
      values.includeOffice,
      values.extensionsFilter.trim().toLowerCase()
    ]);
  }

  function runSearch(items, values, reportProgress) {
    var needleRaw = values.query.trim();
    var needle = values.caseSensitive ? needleRaw : needleRaw.toLowerCase();
    var scan = collectCandidates(items, values);
    var candidates = scan.candidates;
    var hits = [];
    var totalMatches = 0;
    var scannedFiles = 0;
    var hitLimitReached = false;

    for (var i = 0; i < candidates.length; i++) {
      dirdeck.checkCancelled();
      var c = candidates[i];
      if (reportProgress && typeof dirdeck.progress === "function") {
        dirdeck.progress(i, candidates.length, c.name);
      }
      var content = readContentCached(c);
      if (!content) continue;
      scannedFiles++;

      var lines = content.replace(/\r\n?/g, "\n").split("\n");
      var fileMatches = [];
      for (var l = 0; l < lines.length; l++) {
        var line = lines[l];
        var hay = values.caseSensitive ? line : line.toLowerCase();
        var idx = hay.indexOf(needle);
        if (idx === -1) continue;
        var clean = line.trim().replace(/\s+/g, " ");
        if (clean.length > 180) {
          var start = Math.max(0, idx - 60);
          clean = (start > 0 ? "…" : "") + clean.slice(start, start + 180) + (start + 180 < clean.length ? "…" : "");
        }
        fileMatches.push({ lineNo: l + 1, snippet: clean });
        totalMatches++;
        if (fileMatches.length >= MAX_MATCHES_PER_FILE || totalMatches >= MAX_TOTAL_MATCHES) {
          if (totalMatches >= MAX_TOTAL_MATCHES) hitLimitReached = true;
          break;
        }
      }
      if (fileMatches.length > 0) {
        hits.push({ path: c.path, displayPath: c.displayPath, matches: fileMatches });
      }
      if (hitLimitReached) break;
    }

    var result = {
      query: needleRaw,
      scannedFiles: scannedFiles,
      candidateCount: candidates.length,
      skippedOverBudget: scan.skippedOverBudget,
      hits: hits,
      totalMatches: totalMatches,
      hitLimitReached: hitLimitReached
    };
    lastSearchKey = searchKeyFor(values);
    lastSearchResult = result;
    return result;
  }

  function formatSearchOutput(result, values) {
    if (result.hits.length === 0) {
      return {
        fullText: "",
        preview: {
          kind: "banner",
          tone: "neutral",
          title: fmt(t("empty.noMatch", "No matches for \"{query}\"."), { query: result.query }),
          message: fmt(t("empty.scanned", "Searched {count} readable files. Try another keyword or widen the extension filter."), { count: result.scannedFiles })
        },
        statusBadges: [
          { label: t("badge.matches", "Matches"), value: "0", tone: "neutral" },
          { label: t("badge.scanned", "Scanned"), value: String(result.scannedFiles), tone: "info" }
        ],
        footerSummary: fmt(t("footer.noMatch", "0 matches across {count} files"), { count: result.scannedFiles })
      };
    }

    var fullText;
    if (values.outputMode === "paths") {
      fullText = result.hits.map(function (h) { return h.path; }).join("\n") + "\n";
    } else {
      var out = [];
      out.push("# " + fmt(t("report.heading", "Search results for \"{query}\""), { query: result.query }));
      out.push(fmt(t("report.stats", "{matches} matches in {files} files (scanned {scanned} files)"), {
        matches: result.totalMatches,
        files: result.hits.length,
        scanned: result.scannedFiles
      }));
      if (result.skippedOverBudget > 0) {
        out.push("> " + fmt(t("warn.skipped", "{count} oversized or excess files were skipped to stay responsive."), { count: result.skippedOverBudget }));
      }
      for (var i = 0; i < result.hits.length; i++) {
        var h = result.hits[i];
        out.push("");
        out.push("## " + h.displayPath);
        out.push("`" + h.path + "`");
        for (var m = 0; m < h.matches.length; m++) {
          out.push("- L" + h.matches[m].lineNo + ": " + h.matches[m].snippet);
        }
      }
      fullText = out.join("\n") + "\n";
    }

    var display = fullText.length > MAX_PREVIEW_CHARS
      ? fullText.slice(0, MAX_PREVIEW_CHARS) + "\n\n" + t("preview.truncated", "… Preview truncated. Copy or Save includes all matches.")
      : fullText;

    return {
      fullText: fullText,
      preview: {
        kind: "textPreview",
        text: display,
        language: values.outputMode === "paths" ? "text" : "markdown",
        copyable: true
      },
      statusBadges: [
        { label: t("badge.files", "Files"), value: String(result.hits.length), tone: "success" },
        { label: t("badge.matches", "Matches"), value: String(result.totalMatches), tone: "info" },
        { label: t("badge.scanned", "Scanned"), value: String(result.scannedFiles), tone: "neutral" }
      ],
      footerSummary: fmt(t("footer.ready", "{matches} matches in {files} files"), {
        matches: result.totalMatches,
        files: result.hits.length
      })
    };
  }

  function buildSchema() {
    return {
      sections: [
        {
          id: "search",
          title: t("section.search", "Search Query"),
          fields: [
            {
              id: "query",
              kind: "text",
              label: t("field.query", "Keyword"),
              placeholder: t("field.query.placeholder", "Enter a word or phrase inside your files"),
              required: true,
              defaultValue: ""
            },
            {
              id: "caseSensitive",
              kind: "toggle",
              label: t("field.caseSensitive", "Match Case"),
              defaultValue: false
            }
          ]
        },
        {
          id: "scope",
          title: t("section.scope", "Scope & Output"),
          fields: [
            {
              id: "includeOffice",
              kind: "toggle",
              label: t("field.includeOffice", "Include PDF & Word (.docx)"),
              help: t("field.includeOffice.help", "Searches selectable text in PDFs and Word documents."),
              defaultValue: true
            },
            {
              id: "extensionsFilter",
              kind: "text",
              label: t("field.extensions", "Extensions Filter"),
              placeholder: t("field.extensions.placeholder", "Optional, e.g. pdf, docx, md"),
              defaultValue: ""
            },
            {
              id: "outputMode",
              kind: "segmented",
              label: t("field.outputMode", "Output Style"),
              options: [
                { value: "snippets", label: t("mode.snippets", "Matches & Context") },
                { value: "paths", label: t("mode.paths", "Paths Only") }
              ],
              defaultValue: "snippets"
            }
          ]
        }
      ]
    };
  }

  function canFastLiveSearch(scan) {
    if (scan.officeCount > 0 || scan.candidates.length > 20) return false;
    var total = 0;
    for (var i = 0; i < scan.candidates.length; i++) total += scan.candidates[i].size;
    return total <= 1024 * 1024;
  }

  var plugin = {
    prepare: function (ctx) {
      var items = Array.isArray(ctx && ctx.items) ? ctx.items : [];
      var values = defaultValues();
      var scan = collectCandidates(items, values);
      var subtitle = items.length === 1 ? items[0].name : fmt(t("subtitle.multi", "{count} items"), { count: items.length });

      return {
        mode: "studio",
        title: t("title", "Search Inside Files"),
        subtitle: subtitle,
        size: { width: 980, height: 660 },
        initialValues: values,
        schema: buildSchema(),
        studioLayout: "split",
        preview: {
          kind: "banner",
          tone: "info",
          title: t("banner.readyTitle", "Enter a keyword to search inside these files."),
          message: fmt(t("banner.readyMessage", "Ready to search {count} readable files (including {office} PDF/Word documents). Press ⌘Return or click Search."), {
            count: scan.candidates.length,
            office: scan.officeCount
          })
        },
        statusBadges: [
          { label: t("badge.ready", "Readable"), value: String(scan.candidates.length), tone: "info" }
        ],
        footerSummary: fmt(t("footer.candidates", "{count} readable files in scope"), { count: scan.candidates.length }),
        actions: [
          { id: "copy", title: t("action.copy", "Copy Results"), systemImage: "doc.on.doc", role: "secondary", closesOnSuccess: false },
          { id: "save", title: t("action.save", "Save Report"), systemImage: "square.and.arrow.down", role: "secondary", closesOnSuccess: true },
          { id: "search", title: t("action.search", "Search"), systemImage: "magnifyingglass", role: "primary", closesOnSuccess: false }
        ]
      };
    },

    renderPreview: function (ctx) {
      dirdeck.checkCancelled();
      var items = Array.isArray(ctx && ctx.items) ? ctx.items : [];
      var values = normalizeValues(ctx.values);
      if (!values.query.trim()) {
        var scanEmpty = collectCandidates(items, values);
        return {
          preview: {
            kind: "banner",
            tone: "info",
            title: t("banner.readyTitle", "Enter a keyword to search inside these files."),
            message: fmt(t("banner.readyMessage", "Ready to search {count} readable files (including {office} PDF/Word documents). Press ⌘Return or click Search."), {
              count: scanEmpty.candidates.length,
              office: scanEmpty.officeCount
            })
          },
          statusBadges: [{ label: t("badge.ready", "Readable"), value: String(scanEmpty.candidates.length), tone: "info" }],
          footerSummary: fmt(t("footer.candidates", "{count} readable files in scope"), { count: scanEmpty.candidates.length })
        };
      }

      var key = searchKeyFor(values);
      if (lastSearchResult && lastSearchKey === key) {
        var cached = formatSearchOutput(lastSearchResult, values);
        return { preview: cached.preview, statusBadges: cached.statusBadges, footerSummary: cached.footerSummary };
      }

      var scan = collectCandidates(items, values);
      if (canFastLiveSearch(scan)) {
        var live = runSearch(items, values, false);
        var formatted = formatSearchOutput(live, values);
        return { preview: formatted.preview, statusBadges: formatted.statusBadges, footerSummary: formatted.footerSummary };
      }

      return {
        preview: {
          kind: "banner",
          tone: "info",
          title: fmt(t("banner.pressSearch", "Click Search (⌘Return) to find \"{query}\""), { query: values.query.trim() }),
          message: fmt(t("banner.pressSearchDetail", "Will scan {count} readable files ({office} PDF/Word) safely in the background."), {
            count: scan.candidates.length,
            office: scan.officeCount
          })
        },
        statusBadges: [{ label: t("badge.ready", "Readable"), value: String(scan.candidates.length), tone: "info" }],
        footerSummary: t("footer.pressSearch", "Click Search to scan files")
      };
    },

    handleAction: function (ctx) {
      dirdeck.checkCancelled();
      var items = Array.isArray(ctx && ctx.items) ? ctx.items : [];
      var values = normalizeValues(ctx.values);
      if (!values.query.trim()) {
        return { ok: false, message: t("error.emptyQuery", "Enter a keyword to search."), keepOpen: true };
      }
      var key = searchKeyFor(values);
      var result = (ctx.actionId !== "search" && lastSearchResult && lastSearchKey === key)
        ? lastSearchResult
        : runSearch(items, values, true);
      var formatted = formatSearchOutput(result, values);

      if (ctx.actionId === "search") {
        return {
          ok: true,
          message: formatted.footerSummary,
          updatedPreview: formatted.preview,
          keepOpen: true
        };
      }
      if (!formatted.fullText) {
        return { ok: false, message: formatted.footerSummary, updatedPreview: formatted.preview, keepOpen: true };
      }
      if (ctx.actionId === "copy") {
        return {
          ok: true,
          message: t("status.copied", "Copied search results to clipboard."),
          copiedText: formatted.fullText,
          updatedPreview: formatted.preview,
          keepOpen: true
        };
      }
      var ext = values.outputMode === "paths" ? "txt" : "md";
      var fileName = "search-results." + ext;
      var staged = dirdeck.files.writeStagedText(fileName, formatted.fullText);
      return {
        ok: true,
        message: fmt(t("status.saved", "Saved {name}."), { name: fileName }),
        outputs: [{ stagedPath: staged.stagedPath, targetName: fileName }],
        keepOpen: false
      };
    }
  };

  globalThis.dirdeckPlugin = plugin;
  if (typeof module !== "undefined" && module.exports) module.exports = plugin;
})();
