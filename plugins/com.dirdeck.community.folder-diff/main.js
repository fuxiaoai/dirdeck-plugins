"use strict";

(function () {
  var MAX_TRAVERSAL_DEPTH = 12;
  var MAX_TRAVERSAL_ENTRIES = 10000;
  var MAX_PREVIEW_CHARS = 48000;
  var MAX_HASH_PAIRS = 400;
  var MAX_HASH_TOTAL_BYTES = 256 * 1024 * 1024;
  var MAX_SINGLE_HASH_BYTES = 64 * 1024 * 1024;

  var BUILD_DIRS = [
    ".git", ".svn", ".hg", "node_modules", "BuildArtifacts", "DerivedData",
    "target", ".build", "__pycache__", ".venv", "venv", ".idea", ".vscode",
    "Pods", ".swiftpm", "dist", "build"
  ];
  var IGNORED_FILES = { ".ds_store": true, "thumbs.db": true, "desktop.ini": true };

  var dirCache = Object.create(null);
  var hashCache = Object.create(null);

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

  function formatBytes(bytes) {
    var n = Math.max(0, Number(bytes) || 0);
    if (n < 1024) return n + " B";
    var kb = n / 1024;
    if (kb < 1024) return (kb < 10 ? kb.toFixed(1) : Math.round(kb)) + " KB";
    var mb = kb / 1024;
    if (mb < 1024) return (mb < 10 ? mb.toFixed(2) : mb.toFixed(1)) + " MB";
    return (mb / 1024).toFixed(2) + " GB";
  }

  function formatDelta(a, b) {
    var diff = (Number(b) || 0) - (Number(a) || 0);
    if (diff === 0) return "0 B";
    return (diff > 0 ? "+" : "-") + formatBytes(Math.abs(diff));
  }

  function defaultValues() {
    return {
      mode: "fast",
      filter: "diff",
      ignoreHidden: true,
      ignoreBuildDirs: true,
      reportFormat: "markdown"
    };
  }

  function normalizeValues(raw) {
    var b = defaultValues();
    var s = raw && typeof raw === "object" ? raw : {};
    return {
      mode: s.mode === "exact" ? "exact" : "fast",
      filter: s.filter === "all" ? "all" : "diff",
      ignoreHidden: typeof s.ignoreHidden === "boolean" ? s.ignoreHidden : b.ignoreHidden,
      ignoreBuildDirs: typeof s.ignoreBuildDirs === "boolean" ? s.ignoreBuildDirs : b.ignoreBuildDirs,
      reportFormat: s.reportFormat === "csv" ? "csv" : "markdown"
    };
  }

  function shouldSkip(rel, ignoreHidden, ignoreBuildDirs) {
    var parts = String(rel || "").split("/");
    for (var i = 0; i < parts.length; i++) {
      var seg = parts[i];
      if (!seg) continue;
      var low = seg.toLowerCase();
      if (ignoreHidden && (IGNORED_FILES[low] || seg.charAt(0) === ".")) return true;
      if (ignoreBuildDirs && i < parts.length - 1 && BUILD_DIRS.indexOf(seg) !== -1) return true;
    }
    return false;
  }

  function scanFolder(dirPath, ignoreHidden, ignoreBuildDirs) {
    var key = dirPath + "::" + (ignoreHidden ? "1" : "0") + "::" + (ignoreBuildDirs ? "1" : "0");
    if (Object.prototype.hasOwnProperty.call(dirCache, key)) {
      return dirCache[key];
    }
    var entries = dirdeck.files.listDirectory(dirPath, {
      recursive: true,
      includeHidden: !ignoreHidden,
      maxDepth: MAX_TRAVERSAL_DEPTH,
      maxEntries: MAX_TRAVERSAL_ENTRIES,
      ignoreDirs: ignoreBuildDirs ? BUILD_DIRS : []
    });
    var map = Object.create(null);
    var list = Array.isArray(entries) ? entries : [];
    for (var i = 0; i < list.length; i++) {
      if ((i & 63) === 0) dirdeck.checkCancelled();
      var e = list[i];
      if (!e || e.isDirectory || !e.path) continue;
      var rel = e.relativePath || e.name;
      if (!rel || shouldSkip(rel, ignoreHidden, ignoreBuildDirs)) continue;
      map[rel] = { path: e.path, relativePath: rel, size: Number(e.size) || 0 };
    }
    var result = { map: map, truncated: list.length >= MAX_TRAVERSAL_ENTRIES };
    dirCache[key] = result;
    return result;
  }

  function fileHashCached(filePath) {
    if (Object.prototype.hasOwnProperty.call(hashCache, filePath)) {
      return hashCache[filePath];
    }
    var digest = dirdeck.hash.digestFile("sha256", filePath);
    hashCache[filePath] = digest;
    return digest;
  }

  function compareFolders(itemA, itemB, values) {
    var scanA = scanFolder(itemA.path, values.ignoreHidden, values.ignoreBuildDirs);
    var scanB = scanFolder(itemB.path, values.ignoreHidden, values.ignoreBuildDirs);

    var keys = Object.create(null);
    var kA = Object.keys(scanA.map);
    var kB = Object.keys(scanB.map);
    for (var i = 0; i < kA.length; i++) keys[kA[i]] = true;
    for (var j = 0; j < kB.length; j++) keys[kB[j]] = true;
    var allPaths = Object.keys(keys).sort();

    var onlyA = [];
    var onlyB = [];
    var changed = [];
    var identical = [];
    var hashPairsChecked = 0;
    var hashBytesChecked = 0;
    var hashSkipped = 0;

    for (var p = 0; p < allPaths.length; p++) {
      if ((p & 31) === 0) dirdeck.checkCancelled();
      var rel = allPaths[p];
      var a = scanA.map[rel];
      var b = scanB.map[rel];
      if (a && !b) {
        onlyA.push({ rel: rel, sizeA: a.size, sizeB: null, reason: "onlyA" });
      } else if (!a && b) {
        onlyB.push({ rel: rel, sizeA: null, sizeB: b.size, reason: "onlyB" });
      } else if (a.size !== b.size) {
        changed.push({ rel: rel, sizeA: a.size, sizeB: b.size, reason: "size" });
      } else if (values.mode === "exact") {
        if (a.size <= MAX_SINGLE_HASH_BYTES &&
            hashPairsChecked < MAX_HASH_PAIRS &&
            hashBytesChecked + a.size <= MAX_HASH_TOTAL_BYTES) {
          dirdeck.checkCancelled();
          var hA = fileHashCached(a.path);
          var hB = fileHashCached(b.path);
          hashPairsChecked++;
          hashBytesChecked += a.size;
          if (hA !== hB) {
            changed.push({ rel: rel, sizeA: a.size, sizeB: b.size, reason: "content" });
          } else {
            identical.push({ rel: rel, sizeA: a.size, sizeB: b.size, reason: "identical" });
          }
        } else {
          hashSkipped++;
          identical.push({ rel: rel, sizeA: a.size, sizeB: b.size, reason: "sizeMatch" });
        }
      } else {
        identical.push({ rel: rel, sizeA: a.size, sizeB: b.size, reason: "sizeMatch" });
      }
    }

    return {
      nameA: itemA.name,
      nameB: itemB.name,
      onlyA: onlyA,
      onlyB: onlyB,
      changed: changed,
      identical: identical,
      truncated: scanA.truncated || scanB.truncated,
      hashSkipped: hashSkipped
    };
  }

  function csvCell(val) {
    var s = String(val === null || val === undefined ? "" : val).replace(/\r\n?/g, " ").replace(/\n/g, " ");
    if (/^\s*[=+\-@]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  }

  function renderReport(diff, values) {
    if (values.reportFormat === "csv") {
      var rows = ["Status,RelativePath,FolderA_Bytes,FolderB_Bytes,Note"];
      function pushRows(arr, status, noteFn) {
        for (var i = 0; i < arr.length; i++) {
          var r = arr[i];
          rows.push([
            csvCell(status),
            csvCell(r.rel),
            r.sizeA === null ? "" : r.sizeA,
            r.sizeB === null ? "" : r.sizeB,
            csvCell(noteFn(r))
          ].join(","));
        }
      }
      pushRows(diff.onlyA, "Only in " + diff.nameA, function () { return "Missing in " + diff.nameB; });
      pushRows(diff.onlyB, "Only in " + diff.nameB, function () { return "Missing in " + diff.nameA; });
      pushRows(diff.changed, "Changed", function (r) {
        return r.reason === "content" ? "SHA-256 differs (same size)" : "Size delta " + formatDelta(r.sizeA, r.sizeB);
      });
      if (values.filter === "all") {
        pushRows(diff.identical, "Identical", function (r) {
          return r.reason === "identical" ? "SHA-256 verified" : "Same path and size";
        });
      }
      return "\uFEFF" + rows.join("\r\n") + "\r\n";
    }

    var lines = [];
    lines.push("# " + diff.nameA + " ↔ " + diff.nameB);
    lines.push("");
    lines.push(fmt(
      t("summary.line", "Only in {a}: {onlyA}  ·  Only in {b}: {onlyB}  ·  Changed: {changed}  ·  Identical: {same}"),
      {
        a: diff.nameA,
        b: diff.nameB,
        onlyA: diff.onlyA.length,
        onlyB: diff.onlyB.length,
        changed: diff.changed.length,
        same: diff.identical.length
      }
    ));

    if (diff.truncated) {
      lines.push("");
      lines.push("> " + t("warn.truncated", "Reached the 10,000-item scan limit per folder. Narrow the folder for a complete audit."));
    }
    if (diff.hashSkipped > 0) {
      lines.push("");
      lines.push("> " + fmt(
        t("warn.hashCap", "{count} large or excess same-size files were matched by size only (SHA-256 budget limit)."),
        { count: diff.hashSkipped }
      ));
    }

    var hasDiff = diff.onlyA.length + diff.onlyB.length + diff.changed.length > 0;
    if (!hasDiff && values.filter === "diff") {
      lines.push("");
      lines.push(t("result.allSame", "No differences found. Both folders match."));
      return lines.join("\n") + "\n";
    }

    if (diff.changed.length > 0) {
      lines.push("");
      lines.push("## " + fmt(t("section.changed", "Changed ({count})"), { count: diff.changed.length }));
      for (var c = 0; c < diff.changed.length; c++) {
        var ch = diff.changed[c];
        var detail = ch.reason === "content"
          ? t("reason.sha", "content differs · SHA-256")
          : formatBytes(ch.sizeA) + " → " + formatBytes(ch.sizeB) + " (" + formatDelta(ch.sizeA, ch.sizeB) + ")";
        lines.push("~ " + ch.rel + "  [" + detail + "]");
      }
    }

    if (diff.onlyA.length > 0) {
      lines.push("");
      lines.push("## " + fmt(t("section.onlyA", "Only in {name} ({count})"), { name: diff.nameA, count: diff.onlyA.length }));
      for (var a = 0; a < diff.onlyA.length; a++) {
        lines.push("- " + diff.onlyA[a].rel + "  (" + formatBytes(diff.onlyA[a].sizeA) + ")");
      }
    }

    if (diff.onlyB.length > 0) {
      lines.push("");
      lines.push("## " + fmt(t("section.onlyB", "Only in {name} ({count})"), { name: diff.nameB, count: diff.onlyB.length }));
      for (var b = 0; b < diff.onlyB.length; b++) {
        lines.push("+ " + diff.onlyB[b].rel + "  (" + formatBytes(diff.onlyB[b].sizeB) + ")");
      }
    }

    if (values.filter === "all" && diff.identical.length > 0) {
      lines.push("");
      lines.push("## " + fmt(t("section.same", "Identical ({count})"), { count: diff.identical.length }));
      for (var s = 0; s < diff.identical.length; s++) {
        lines.push("= " + diff.identical[s].rel + "  (" + formatBytes(diff.identical[s].sizeA) + ")");
      }
    }

    return lines.join("\n") + "\n";
  }

  function buildSchema() {
    return {
      sections: [
        {
          id: "comparison",
          title: t("section.comparison", "Comparison"),
          fields: [
            {
              id: "mode",
              kind: "segmented",
              label: t("field.mode", "Accuracy"),
              options: [
                { value: "fast", label: t("mode.fast", "Fast (Size)") },
                { value: "exact", label: t("mode.exact", "Exact (SHA-256)") }
              ],
              help: t("field.mode.help", "Exact mode hashes same-size files to catch silent edits."),
              defaultValue: "fast"
            },
            {
              id: "filter",
              kind: "segmented",
              label: t("field.filter", "Display"),
              options: [
                { value: "diff", label: t("filter.diff", "Differences") },
                { value: "all", label: t("filter.all", "All Files") }
              ],
              defaultValue: "diff"
            }
          ]
        },
        {
          id: "scope",
          title: t("section.scope", "Filters & Report"),
          fields: [
            {
              id: "ignoreHidden",
              kind: "toggle",
              label: t("field.ignoreHidden", "Ignore Hidden & System Files"),
              help: t("field.ignoreHidden.help", "Skips .DS_Store, dot-files, and system metadata."),
              defaultValue: true
            },
            {
              id: "ignoreBuildDirs",
              kind: "toggle",
              label: t("field.ignoreBuildDirs", "Skip Build & Git Folders"),
              help: t("field.ignoreBuildDirs.help", "Skips .git, node_modules, DerivedData, and build caches."),
              defaultValue: true
            },
            {
              id: "reportFormat",
              kind: "segmented",
              label: t("field.reportFormat", "Report Format"),
              options: [
                { value: "markdown", label: "Markdown" },
                { value: "csv", label: "CSV (Excel)" }
              ],
              defaultValue: "markdown"
            }
          ]
        }
      ]
    };
  }

  function buildBundle(items, values) {
    var diff = compareFolders(items[0], items[1], values);
    var fullText = renderReport(diff, values);
    var display = fullText.replace(/^\uFEFF/, "");
    if (display.length > MAX_PREVIEW_CHARS) {
      display = display.slice(0, MAX_PREVIEW_CHARS) + "\n\n" +
        t("preview.truncated", "… Preview truncated. Copy or Save includes the complete report.");
    }
    var diffCount = diff.onlyA.length + diff.onlyB.length + diff.changed.length;
    var badges = [
      { label: t("badge.onlyA", "Only in A"), value: String(diff.onlyA.length), tone: diff.onlyA.length ? "warning" : "neutral" },
      { label: t("badge.onlyB", "Only in B"), value: String(diff.onlyB.length), tone: diff.onlyB.length ? "info" : "neutral" },
      { label: t("badge.changed", "Changed"), value: String(diff.changed.length), tone: diff.changed.length ? "error" : "neutral" },
      { label: t("badge.same", "Identical"), value: String(diff.identical.length), tone: diffCount === 0 ? "success" : "neutral" }
    ];
    var footer = diffCount === 0
      ? t("footer.match", "Folders match · Read-only audit")
      : fmt(t("footer.diffs", "{count} differences found · Read-only audit"), { count: diffCount });
    return {
      fullText: fullText,
      diffCount: diffCount,
      preview: {
        kind: "textPreview",
        text: display,
        language: values.reportFormat === "csv" ? "text" : "markdown",
        copyable: true
      },
      statusBadges: badges,
      footerSummary: footer
    };
  }

  function safeName(raw) {
    return String(raw || "folder").replace(/[\/\\:*?"<>|]+/g, "-").trim() || "folder";
  }

  var plugin = {
    prepare: function (ctx) {
      var items = Array.isArray(ctx && ctx.items) ? ctx.items : [];
      if (items.length !== 2 || !items[0].isDirectory || !items[1].isDirectory) {
        return {
          mode: "studio",
          title: t("title", "Folder Diff"),
          size: { width: 960, height: 640 },
          initialValues: defaultValues(),
          schema: buildSchema(),
          studioLayout: "split",
          preview: {
            kind: "banner",
            tone: "warning",
            title: t("error.needTwoFolders", "Select exactly two folders to compare."),
            message: null
          },
          actions: []
        };
      }
      var values = defaultValues();
      var bundle = buildBundle(items, values);
      return {
        mode: "studio",
        title: t("title", "Folder Diff"),
        subtitle: items[0].name + " ↔ " + items[1].name,
        size: { width: 960, height: 640 },
        initialValues: values,
        schema: buildSchema(),
        studioLayout: "split",
        preview: bundle.preview,
        statusBadges: bundle.statusBadges,
        footerSummary: bundle.footerSummary,
        actions: [
          { id: "copy", title: t("action.copy", "Copy Report"), systemImage: "doc.on.doc", role: "secondary", closesOnSuccess: false },
          { id: "save", title: t("action.save", "Save Report"), systemImage: "square.and.arrow.down", role: "primary", closesOnSuccess: true }
        ]
      };
    },
    renderPreview: function (ctx) {
      dirdeck.checkCancelled();
      var items = Array.isArray(ctx && ctx.items) ? ctx.items : [];
      if (items.length !== 2) return { preview: { kind: "banner", tone: "warning", title: t("error.needTwoFolders", "Select exactly two folders to compare.") } };
      var bundle = buildBundle(items, normalizeValues(ctx.values));
      return { preview: bundle.preview, statusBadges: bundle.statusBadges, footerSummary: bundle.footerSummary };
    },
    handleAction: function (ctx) {
      dirdeck.checkCancelled();
      var items = Array.isArray(ctx && ctx.items) ? ctx.items : [];
      if (items.length !== 2) return { ok: false, message: t("error.needTwoFolders", "Select exactly two folders to compare."), keepOpen: true };
      var values = normalizeValues(ctx.values);
      var bundle = buildBundle(items, values);
      if (ctx.actionId === "copy") {
        return { ok: true, message: t("status.copied", "Copied folder diff report."), copiedText: bundle.fullText.replace(/^\uFEFF/, ""), keepOpen: true };
      }
      var ext = values.reportFormat === "csv" ? "csv" : "md";
      var fileName = safeName(items[0].name) + "-vs-" + safeName(items[1].name) + "-diff." + ext;
      var staged = dirdeck.files.writeStagedText("folder-diff." + ext, bundle.fullText);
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
