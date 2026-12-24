"use strict";

(function () {
  var MAX_TRAVERSAL_ENTRIES = 10000;
  var MAX_PREVIEW_CHARS = 48000;
  var IGNORED_DIRS = [
    ".git", ".svn", ".hg", "node_modules", "BuildArtifacts", "DerivedData",
    "target", ".build", "__pycache__", ".venv", "venv", ".idea", ".vscode",
    "Pods", ".swiftpm"
  ];
  var IGNORED_FILES = { ".ds_store": true, "thumbs.db": true, "desktop.ini": true };
  var listCache = Object.create(null);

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

  function extOf(name) {
    var s = String(name || "");
    var dot = s.lastIndexOf(".");
    if (dot <= 0 || dot === s.length - 1) return "(none)";
    return s.slice(dot + 1).toLowerCase();
  }

  function defaultValues() {
    return {
      mode: "tree",
      pathStyle: "full",
      manifestFormat: "markdown",
      maxDepth: 4,
      showSizes: true,
      includeSummary: true,
      ignoreHidden: true
    };
  }

  function normalizeValues(raw) {
    var s = raw && typeof raw === "object" ? raw : {};
    var depth = Math.max(1, Math.min(8, Math.round(Number(s.maxDepth !== undefined ? s.maxDepth : 4) || 4)));
    return {
      mode: (s.mode === "manifest" || s.mode === "paths") ? s.mode : "tree",
      pathStyle: (s.pathStyle === "relative" || s.pathStyle === "names") ? s.pathStyle : "full",
      manifestFormat: s.manifestFormat === "csv" ? "csv" : "markdown",
      maxDepth: depth,
      showSizes: typeof s.showSizes === "boolean" ? s.showSizes : true,
      includeSummary: typeof s.includeSummary === "boolean" ? s.includeSummary : true,
      ignoreHidden: typeof s.ignoreHidden === "boolean" ? s.ignoreHidden : true
    };
  }

  function listCached(dirPath, maxDepth, ignoreHidden) {
    var key = dirPath + "::" + maxDepth + "::" + (ignoreHidden ? "1" : "0");
    if (Object.prototype.hasOwnProperty.call(listCache, key)) return listCache[key];
    var list = dirdeck.files.listDirectory(dirPath, {
      recursive: true,
      includeHidden: !ignoreHidden,
      maxDepth: maxDepth,
      maxEntries: MAX_TRAVERSAL_ENTRIES,
      ignoreDirs: ignoreHidden ? IGNORED_DIRS : []
    });
    var arr = Array.isArray(list) ? list : [];
    listCache[key] = arr;
    return arr;
  }

  function shouldSkip(rel, ignoreHidden) {
    if (!ignoreHidden) return false;
    var parts = String(rel || "").split("/");
    for (var i = 0; i < parts.length; i++) {
      var seg = parts[i];
      if (!seg) continue;
      if (seg.charAt(0) === "." || IGNORED_FILES[seg.toLowerCase()]) return true;
    }
    return false;
  }

  function collectEntries(items, values) {
    var files = [];
    var dirCount = 0;
    var totalBytes = 0;
    var extStats = Object.create(null);
    var rootNode = { name: ".", isDir: true, size: 0, children: Object.create(null) };
    var multiRoot = items.length > 1;
    var truncated = false;

    function insertTree(relPath, isDir, size) {
      var parts = relPath.split("/");
      var node = rootNode;
      for (var i = 0; i < parts.length; i++) {
        var part = parts[i];
        if (!part) continue;
        var last = i === parts.length - 1;
        if (!Object.prototype.hasOwnProperty.call(node.children, part)) {
          node.children[part] = {
            name: part,
            isDir: last ? isDir : true,
            size: last ? size : 0,
            children: Object.create(null)
          };
        } else if (!last || isDir) {
          node.children[part].isDir = true;
        }
        node = node.children[part];
      }
    }

    for (var i = 0; i < items.length; i++) {
      dirdeck.checkCancelled();
      var item = items[i];
      if (!item || !item.path) continue;
      if (!item.isDirectory) {
        if (shouldSkip(item.name, values.ignoreHidden)) continue;
        var sz = Number(item.size) || 0;
        var ext = extOf(item.name);
        files.push({ path: item.path, rel: item.name, name: item.name, size: sz, ext: ext });
        totalBytes += sz;
        extStats[ext] = (extStats[ext] || 0) + 1;
        insertTree(item.name, false, sz);
      } else {
        dirCount++;
        if (multiRoot) insertTree(item.name, true, 0);
        var listed = listCached(item.path, values.maxDepth, values.ignoreHidden);
        if (listed.length >= MAX_TRAVERSAL_ENTRIES) truncated = true;
        for (var j = 0; j < listed.length; j++) {
          if ((j & 63) === 0) dirdeck.checkCancelled();
          var e = listed[j];
          var rel = e.relativePath || e.name;
          if (!rel || shouldSkip(rel, values.ignoreHidden)) continue;
          var displayRel = multiRoot ? (item.name + "/" + rel) : rel;
          if (e.isDirectory) {
            dirCount++;
            insertTree(displayRel, true, 0);
          } else {
            var fSize = Number(e.size) || 0;
            var fExt = extOf(e.name || rel);
            files.push({ path: e.path, rel: displayRel, name: e.name || rel, size: fSize, ext: fExt });
            totalBytes += fSize;
            extStats[fExt] = (extStats[fExt] || 0) + 1;
            insertTree(displayRel, false, fSize);
          }
        }
      }
    }

    files.sort(function (a, b) { return a.rel.localeCompare(b.rel); });
    return { files: files, dirCount: dirCount, totalBytes: totalBytes, extStats: extStats, rootNode: rootNode, truncated: truncated };
  }

  function renderTree(rootLabel, rootNode, showSizes) {
    var lines = [rootLabel];
    function walk(node, prefix) {
      var keys = Object.keys(node.children);
      keys.sort(function (a, b) {
        var ca = node.children[a];
        var cb = node.children[b];
        if (ca.isDir !== cb.isDir) return ca.isDir ? -1 : 1;
        return a.localeCompare(b);
      });
      for (var i = 0; i < keys.length; i++) {
        var child = node.children[keys[i]];
        var isLast = i === keys.length - 1;
        var branch = isLast ? "└── " : "├── ";
        var label = child.name + (child.isDir ? "/" : (showSizes ? "  (" + formatBytes(child.size) + ")" : ""));
        lines.push(prefix + branch + label);
        if (child.isDir) walk(child, prefix + (isLast ? "    " : "│   "));
      }
    }
    walk(rootNode, "");
    return lines.join("\n");
  }

  function csvCell(val) {
    var s = String(val === null || val === undefined ? "" : val).replace(/\r\n?/g, " ").replace(/\n/g, " ");
    if (/^\s*[=+\-@]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  }

  function formatSummaryLine(data) {
    var topTypes = Object.keys(data.extStats)
      .sort(function (a, b) { return data.extStats[b] - data.extStats[a]; })
      .slice(0, 5)
      .map(function (k) { return k + " × " + data.extStats[k]; })
      .join(" · ");
    var base = fmt(t("summary.totals", "{files} files · {dirs} folders · {size}"), {
      files: data.files.length,
      dirs: data.dirCount,
      size: formatBytes(data.totalBytes)
    });
    return topTypes ? base + "\n" + topTypes : base;
  }

  function buildOutput(items, values) {
    var data = collectEntries(items, values);
    var rootLabel = items.length === 1 ? items[0].name + (items[0].isDirectory ? "/" : "") : ".";
    var fullText = "";
    var language = "text";

    if (values.mode === "tree") {
      fullText = renderTree(rootLabel, data.rootNode, values.showSizes);
      if (values.includeSummary) {
        fullText += "\n\n" + formatSummaryLine(data);
      }
      fullText += "\n";
    } else if (values.mode === "paths") {
      var list = data.files.map(function (f) {
        if (values.pathStyle === "names") return f.name;
        if (values.pathStyle === "relative") return f.rel;
        return f.path;
      });
      fullText = list.join("\n") + (list.length ? "\n" : "");
    } else if (values.manifestFormat === "csv") {
      var rows = ["RelativePath,Name,Extension,Bytes,Size"];
      for (var i = 0; i < data.files.length; i++) {
        var f = data.files[i];
        rows.push([csvCell(f.rel), csvCell(f.name), csvCell(f.ext), f.size, csvCell(formatBytes(f.size))].join(","));
      }
      fullText = "\uFEFF" + rows.join("\r\n") + "\r\n";
    } else {
      language = "markdown";
      var md = ["# " + rootLabel, ""];
      if (values.includeSummary) {
        md.push(formatSummaryLine(data));
        md.push("");
      }
      md.push("| File | Type | Size |");
      md.push("| --- | --- | ---: |");
      for (var m = 0; m < data.files.length; m++) {
        var mf = data.files[m];
        md.push("| " + mf.rel.replace(/\|/g, "\\|") + " | " + mf.ext + " | " + formatBytes(mf.size) + " |");
      }
      fullText = md.join("\n") + "\n";
    }

    var display = fullText.replace(/^\uFEFF/, "");
    if (display.length > MAX_PREVIEW_CHARS) {
      display = display.slice(0, MAX_PREVIEW_CHARS) + "\n\n" + t("preview.truncated", "… Preview truncated. Copy or Save includes all entries.");
    }

    return {
      fullText: fullText,
      preview: { kind: "textPreview", text: display, language: language, copyable: true },
      statusBadges: [
        { label: t("badge.files", "Files"), value: String(data.files.length), tone: "info" },
        { label: t("badge.folders", "Folders"), value: String(data.dirCount), tone: "neutral" },
        { label: t("badge.size", "Total Size"), value: formatBytes(data.totalBytes), tone: "success" }
      ],
      footerSummary: data.truncated
        ? t("footer.truncated", "Reached 10,000-entry scan limit")
        : fmt(t("footer.ready", "{files} files · {size}"), { files: data.files.length, size: formatBytes(data.totalBytes) })
    };
  }

  function buildSchema() {
    return {
      sections: [
        {
          id: "mode",
          title: t("section.mode", "Output Style"),
          fields: [
            {
              id: "mode",
              kind: "segmented",
              label: t("field.mode", "Format"),
              options: [
                { value: "tree", label: t("mode.tree", "Tree") },
                { value: "manifest", label: t("mode.manifest", "Manifest") },
                { value: "paths", label: t("mode.paths", "Paths") }
              ],
              defaultValue: "tree"
            },
            {
              id: "pathStyle",
              kind: "segmented",
              label: t("field.pathStyle", "Path Style"),
              options: [
                { value: "full", label: t("path.full", "Full Paths") },
                { value: "relative", label: t("path.relative", "Relative") },
                { value: "names", label: t("path.names", "Names") }
              ],
              defaultValue: "full",
              visibleWhen: { field: "mode", equals: "paths" }
            },
            {
              id: "manifestFormat",
              kind: "segmented",
              label: t("field.manifestFormat", "Table Format"),
              options: [
                { value: "markdown", label: "Markdown" },
                { value: "csv", label: "CSV (Excel)" }
              ],
              defaultValue: "markdown",
              visibleWhen: { field: "mode", equals: "manifest" }
            }
          ]
        },
        {
          id: "options",
          title: t("section.options", "Depth & Filters"),
          fields: [
            {
              id: "maxDepth",
              kind: "slider",
              label: t("field.maxDepth", "Max Depth"),
              min: 1,
              max: 8,
              step: 1,
              defaultValue: 4
            },
            {
              id: "showSizes",
              kind: "toggle",
              label: t("field.showSizes", "Show File Sizes"),
              defaultValue: true,
              visibleWhen: { field: "mode", equals: "tree" }
            },
            {
              id: "includeSummary",
              kind: "toggle",
              label: t("field.includeSummary", "Include File Type Summary"),
              defaultValue: true,
              visibleWhen: { field: "mode", notEquals: "paths" }
            },
            {
              id: "ignoreHidden",
              kind: "toggle",
              label: t("field.ignoreHidden", "Skip Hidden & Build Folders"),
              defaultValue: true
            }
          ]
        }
      ]
    };
  }

  var plugin = {
    prepare: function (ctx) {
      var items = Array.isArray(ctx && ctx.items) ? ctx.items : [];
      var values = defaultValues();
      var bundle = buildOutput(items, values);
      return {
        mode: "studio",
        title: t("title", "Folder Tree & List"),
        subtitle: items.length === 1 ? items[0].name : fmt(t("subtitle.multi", "{count} items"), { count: items.length }),
        size: { width: 960, height: 640 },
        initialValues: values,
        schema: buildSchema(),
        studioLayout: "split",
        preview: bundle.preview,
        statusBadges: bundle.statusBadges,
        footerSummary: bundle.footerSummary,
        actions: [
          { id: "save", title: t("action.save", "Save File"), systemImage: "square.and.arrow.down", role: "secondary", closesOnSuccess: true },
          { id: "copy", title: t("action.copy", "Copy"), systemImage: "doc.on.doc", role: "primary", closesOnSuccess: false }
        ]
      };
    },
    renderPreview: function (ctx) {
      dirdeck.checkCancelled();
      var bundle = buildOutput(ctx.items || [], normalizeValues(ctx.values));
      return { preview: bundle.preview, statusBadges: bundle.statusBadges, footerSummary: bundle.footerSummary };
    },
    handleAction: function (ctx) {
      dirdeck.checkCancelled();
      var values = normalizeValues(ctx.values);
      var bundle = buildOutput(ctx.items || [], values);
      if (ctx.actionId === "copy") {
        return { ok: true, message: t("status.copied", "Copied to clipboard."), copiedText: bundle.fullText.replace(/^\uFEFF/, ""), keepOpen: true };
      }
      var stem = (ctx.items && ctx.items[0] && (ctx.items[0].stem || ctx.items[0].name)) || "folder";
      var clean = String(stem).replace(/[\/\\:*?"<>|]+/g, "-").trim() || "folder";
      var suffix = values.mode === "tree" ? "-tree.txt" : (values.mode === "paths" ? "-paths.txt" : (values.manifestFormat === "csv" ? "-manifest.csv" : "-manifest.md"));
      var fileName = clean + suffix;
      var staged = dirdeck.files.writeStagedText("output" + suffix, bundle.fullText);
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
