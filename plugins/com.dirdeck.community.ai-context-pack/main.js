"use strict";

(function () {
  var STORAGE_KEY = "aicontext.preferences.v1";
  var MAX_PACKED_FILES = 250;
  var MAX_TOTAL_CHARS = 2000000;
  var MAX_PREVIEW_CHARS = 48000;
  var MAX_TRAVERSAL_DEPTH = 12;
  var MAX_TRAVERSAL_ENTRIES = 4000;

  var DEFAULT_IGNORED_DIRS = [
    ".git",
    ".svn",
    ".hg",
    "node_modules",
    "BuildArtifacts",
    "DerivedData",
    "target",
    ".build",
    "__pycache__",
    ".venv",
    "venv",
    ".idea",
    ".vscode",
    "Pods",
    ".swiftpm",
    "dist",
    "build"
  ];

  var DEFAULT_IGNORED_DIR_SET = Object.create(null);
  for (var di = 0; di < DEFAULT_IGNORED_DIRS.length; di++) {
    DEFAULT_IGNORED_DIR_SET[DEFAULT_IGNORED_DIRS[di].toLowerCase()] = true;
  }

  var DEFAULT_IGNORED_FILES = {
    ".ds_store": true,
    "thumbs.db": true,
    "desktop.ini": true
  };

  var BINARY_EXTENSIONS = {
    png: true, jpg: true, jpeg: true, gif: true, webp: true, heic: true, heif: true,
    tiff: true, tif: true, bmp: true, ico: true, icns: true, psd: true, ai: true,
    pdf: true, zip: true, tar: true, gz: true, tgz: true, bz2: true, xz: true,
    "7z": true, rar: true, dmg: true, pkg: true, iso: true, ddplugin: true,
    mp3: true, wav: true, flac: true, aac: true, m4a: true, ogg: true,
    mp4: true, mov: true, avi: true, mkv: true, webm: true, m4v: true,
    woff: true, woff2: true, ttf: true, otf: true, eot: true,
    o: true, a: true, so: true, dylib: true, dll: true, exe: true, bin: true,
    class: true, jar: true, war: true, pyc: true, pyo: true, wasm: true,
    sqlite: true, sqlite3: true, db: true, realm: true, car: true, nib: true,
    xcuserstate: true, mobileprovision: true, p12: true, der: true,
    doc: true, docx: true, xls: true, xlsx: true, ppt: true, pptx: true
  };

  var LANGUAGE_BY_EXT = {
    swift: "swift",
    ts: "typescript",
    tsx: "tsx",
    js: "javascript",
    jsx: "jsx",
    mjs: "javascript",
    cjs: "javascript",
    py: "python",
    rb: "ruby",
    rs: "rust",
    go: "go",
    java: "java",
    kt: "kotlin",
    kts: "kotlin",
    c: "c",
    h: "c",
    cpp: "cpp",
    cc: "cpp",
    cxx: "cpp",
    hpp: "cpp",
    hh: "cpp",
    m: "objectivec",
    mm: "objectivecpp",
    cs: "csharp",
    php: "php",
    sh: "bash",
    bash: "bash",
    zsh: "zsh",
    fish: "fish",
    ps1: "powershell",
    json: "json",
    jsonc: "json",
    xcstrings: "json",
    yaml: "yaml",
    yml: "yaml",
    toml: "toml",
    xml: "xml",
    plist: "xml",
    svg: "xml",
    html: "html",
    htm: "html",
    css: "css",
    scss: "scss",
    sass: "sass",
    less: "less",
    sql: "sql",
    graphql: "graphql",
    gql: "graphql",
    md: "markdown",
    markdown: "markdown",
    mdx: "mdx",
    proto: "protobuf",
    vue: "vue",
    svelte: "svelte",
    astro: "astro",
    dart: "dart",
    lua: "lua",
    r: "r",
    scala: "scala",
    ex: "elixir",
    exs: "elixir",
    erl: "erlang",
    zig: "zig",
    tf: "hcl",
    hcl: "hcl",
    ini: "ini",
    cfg: "ini",
    conf: "ini",
    env: "dotenv",
    dockerfile: "dockerfile",
    makefile: "makefile",
    cmake: "cmake",
    gradle: "groovy",
    groovy: "groovy",
    tex: "latex",
    diff: "diff",
    patch: "diff"
  };

  var LANGUAGE_BY_NAME = {
    dockerfile: "dockerfile",
    makefile: "makefile",
    podfile: "ruby",
    gemfile: "ruby",
    rakefile: "ruby",
    cmakelists: "cmake",
    "cmakelists.txt": "cmake",
    vagrantfile: "ruby",
    justfile: "makefile"
  };

  // Session caches keep format/tree toggles instant without re-reading disk.
  var directoryCache = Object.create(null);
  var fileReadCache = Object.create(null);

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
      var k = keys[i];
      out = out.split("{" + k + "}").join(String(vars[k]));
    }
    return out;
  }

  function safeLog(level, message) {
    try {
      if (dirdeck && typeof dirdeck.log === "function") {
        dirdeck.log(level, message);
      }
    } catch (_) {
      // Ignore logging failure.
    }
  }

  function safeProgress(completed, total, message) {
    try {
      if (dirdeck && typeof dirdeck.progress === "function") {
        dirdeck.progress(completed, total, message);
      }
    } catch (_) {
      // Optional host hook.
    }
  }

  function clamp(num, min, max) {
    if (typeof num !== "number" || !isFinite(num)) return min;
    if (num < min) return min;
    if (num > max) return max;
    return num;
  }

  function formatNumber(n) {
    var s = String(Math.max(0, Math.round(n)));
    return s.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  }

  function formatByteSize(charCount) {
    var bytes = Math.max(0, charCount);
    if (bytes < 1024) {
      return bytes + " B";
    }
    var kb = bytes / 1024;
    if (kb < 1024) {
      return (kb < 10 ? kb.toFixed(1) : String(Math.round(kb))) + " KB";
    }
    return (kb / 1024).toFixed(2) + " MB";
  }

  function extractExtension(name) {
    if (!name || typeof name !== "string") return "";
    var base = name;
    var slash = base.lastIndexOf("/");
    if (slash >= 0) base = base.slice(slash + 1);
    var dot = base.lastIndexOf(".");
    if (dot <= 0 || dot === base.length - 1) return "";
    return base.slice(dot + 1).toLowerCase();
  }

  function inferLanguage(name, ext) {
    var lowerName = String(name || "").toLowerCase();
    if (Object.prototype.hasOwnProperty.call(LANGUAGE_BY_NAME, lowerName)) {
      return LANGUAGE_BY_NAME[lowerName];
    }
    var lowerExt = String(ext || "").toLowerCase();
    if (Object.prototype.hasOwnProperty.call(LANGUAGE_BY_EXT, lowerExt)) {
      return LANGUAGE_BY_EXT[lowerExt];
    }
    return "";
  }

  function defaultValues() {
    return {
      format: "markdown",
      includeTree: true,
      ignoreHidden: true,
      extensionsFilter: "",
      maxKBPerFile: 128
    };
  }

  function normalizeValues(raw) {
    var base = defaultValues();
    var src = raw && typeof raw === "object" ? raw : {};
    return {
      format: src.format === "xml" ? "xml" : "markdown",
      includeTree: typeof src.includeTree === "boolean" ? src.includeTree : base.includeTree,
      ignoreHidden: typeof src.ignoreHidden === "boolean" ? src.ignoreHidden : base.ignoreHidden,
      extensionsFilter: typeof src.extensionsFilter === "string" ? src.extensionsFilter.slice(0, 200) : base.extensionsFilter,
      maxKBPerFile: Math.round(clamp(Number(src.maxKBPerFile !== undefined ? src.maxKBPerFile : base.maxKBPerFile), 8, 512))
    };
  }

  function loadPersistedValues() {
    try {
      if (dirdeck.storage && typeof dirdeck.storage.get === "function") {
        var saved = dirdeck.storage.get(STORAGE_KEY);
        if (saved && typeof saved === "object") {
          return normalizeValues(saved);
        }
      }
    } catch (err) {
      safeLog("warn", "Failed to load saved AI Context Pack preferences: " + String(err));
    }
    return defaultValues();
  }

  function persistValues(values) {
    try {
      if (dirdeck.storage && typeof dirdeck.storage.set === "function") {
        dirdeck.storage.set(STORAGE_KEY, {
          format: values.format,
          includeTree: values.includeTree,
          ignoreHidden: values.ignoreHidden,
          extensionsFilter: values.extensionsFilter,
          maxKBPerFile: values.maxKBPerFile
        });
      }
    } catch (err) {
      safeLog("warn", "Failed to save AI Context Pack preferences: " + String(err));
    }
  }

  function parseExtensionsFilter(raw) {
    if (!raw || typeof raw !== "string") return null;
    var parts = raw.split(/[\s,;]+/);
    var set = Object.create(null);
    var count = 0;
    for (var i = 0; i < parts.length; i++) {
      var token = parts[i].trim().toLowerCase().replace(/^\.+/, "");
      if (token.length > 0) {
        set[token] = true;
        count++;
      }
    }
    return count > 0 ? set : null;
  }

  function shouldSkipRelativePath(relativePath, ignoreHidden) {
    var parts = String(relativePath || "").split("/");
    for (var i = 0; i < parts.length; i++) {
      var segment = parts[i];
      if (!segment) continue;
      var lower = segment.toLowerCase();
      if (DEFAULT_IGNORED_FILES[lower]) {
        return true;
      }
      if (ignoreHidden) {
        if (segment.charAt(0) === ".") {
          return true;
        }
        if (i < parts.length - 1 && DEFAULT_IGNORED_DIR_SET[lower]) {
          return true;
        }
      }
    }
    return false;
  }

  function isLikelyBinaryText(text) {
    if (text.indexOf("\u0000") !== -1) {
      return true;
    }
    var sampleLen = Math.min(text.length, 4096);
    if (sampleLen === 0) return false;
    var suspicious = 0;
    for (var i = 0; i < sampleLen; i++) {
      var code = text.charCodeAt(i);
      if (code < 32 && code !== 9 && code !== 10 && code !== 13 && code !== 12) {
        suspicious++;
      }
    }
    return (suspicious / sampleLen) > 0.1;
  }

  function listDirectoryCached(dirPath, ignoreHidden) {
    var cacheKey = dirPath + "::" + (ignoreHidden ? "1" : "0");
    if (Object.prototype.hasOwnProperty.call(directoryCache, cacheKey)) {
      return directoryCache[cacheKey];
    }
    var entries = dirdeck.files.listDirectory(dirPath, {
      recursive: true,
      includeHidden: !ignoreHidden,
      maxDepth: MAX_TRAVERSAL_DEPTH,
      maxEntries: MAX_TRAVERSAL_ENTRIES,
      ignoreDirs: ignoreHidden ? DEFAULT_IGNORED_DIRS : []
    });
    var result = Array.isArray(entries) ? entries : [];
    directoryCache[cacheKey] = result;
    return result;
  }

  function readFileCached(filePath, maxBytes) {
    var cacheKey = filePath + "::" + String(maxBytes);
    if (Object.prototype.hasOwnProperty.call(fileReadCache, cacheKey)) {
      return fileReadCache[cacheKey];
    }
    try {
      var text = dirdeck.files.readText(filePath, maxBytes);
      var entry = { ok: true, text: typeof text === "string" ? text : "" };
      fileReadCache[cacheKey] = entry;
      return entry;
    } catch (err) {
      var failed = { ok: false, error: String(err) };
      fileReadCache[cacheKey] = failed;
      return failed;
    }
  }

  function countLines(text) {
    if (!text) return 0;
    var normalized = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    if (normalized.charAt(normalized.length - 1) === "\n") {
      normalized = normalized.slice(0, -1);
    }
    if (normalized.length === 0) return 0;
    return normalized.split("\n").length;
  }

  function computeCodeFence(content) {
    var maxRun = 2;
    var matches = content.match(/`+/g);
    if (matches) {
      for (var i = 0; i < matches.length; i++) {
        if (matches[i].length > maxRun) {
          maxRun = matches[i].length;
        }
      }
    }
    var fence = "";
    for (var j = 0; j < maxRun + 1; j++) {
      fence += "`";
    }
    return fence;
  }

  function escapeXmlAttr(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&apos;");
  }

  function sanitizeXmlText(str) {
    // Strip characters disallowed in XML 1.0 (keeping tab, LF, CR).
    return String(str).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");
  }

  function wrapXmlCdata(str) {
    var clean = sanitizeXmlText(str);
    return "<![CDATA[" + clean.split("]]>").join("]]]]><![CDATA[>") + "]]>";
  }

  function buildAsciiTree(displayPaths) {
    var root = { children: Object.create(null) };
    for (var i = 0; i < displayPaths.length; i++) {
      var parts = displayPaths[i].split("/");
      var node = root;
      for (var p = 0; p < parts.length; p++) {
        var part = parts[p];
        if (!part) continue;
        if (!Object.prototype.hasOwnProperty.call(node.children, part)) {
          node.children[part] = {
            name: part,
            isDir: p < parts.length - 1,
            children: Object.create(null)
          };
        } else if (p < parts.length - 1) {
          node.children[part].isDir = true;
        }
        node = node.children[part];
      }
    }

    var lines = ["."];
    function renderNode(node, prefix) {
      var keys = Object.keys(node.children);
      keys.sort(function (a, b) {
        var ca = node.children[a];
        var cb = node.children[b];
        if (ca.isDir !== cb.isDir) return ca.isDir ? -1 : 1;
        return a.localeCompare(b);
      });
      for (var k = 0; k < keys.length; k++) {
        var child = node.children[keys[k]];
        var isLast = k === keys.length - 1;
        var branch = isLast ? "└── " : "├── ";
        lines.push(prefix + branch + child.name + (child.isDir ? "/" : ""));
        if (child.isDir) {
          renderNode(child, prefix + (isLast ? "    " : "│   "));
        }
      }
    }

    renderNode(root, "");
    return lines.join("\n");
  }

  function collectCandidates(items, values) {
    var candidates = [];
    var seenPaths = Object.create(null);
    var skippedCount = 0;
    var hasMultipleRoots = items.length > 1;
    var hasLooseFiles = false;
    for (var r = 0; r < items.length; r++) {
      if (!items[r].isDirectory) {
        hasLooseFiles = true;
        break;
      }
    }

    for (var i = 0; i < items.length; i++) {
      dirdeck.checkCancelled();
      var item = items[i];
      if (!item || !item.path) continue;

      if (!item.isDirectory) {
        if (seenPaths[item.path]) continue;
        seenPaths[item.path] = true;
        var fileName = item.name || item.path.split("/").pop() || "file";
        if (shouldSkipRelativePath(fileName, values.ignoreHidden)) {
          skippedCount++;
          continue;
        }
        candidates.push({
          path: item.path,
          displayPath: fileName,
          name: fileName,
          extension: (item.extension || extractExtension(fileName)).toLowerCase(),
          size: typeof item.size === "number" ? item.size : 0
        });
      } else {
        var listed = listDirectoryCached(item.path, values.ignoreHidden);
        for (var j = 0; j < listed.length; j++) {
          if ((j & 63) === 0) dirdeck.checkCancelled();
          var entry = listed[j];
          if (!entry || entry.isDirectory || !entry.path) continue;
          if (seenPaths[entry.path]) continue;
          seenPaths[entry.path] = true;

          var rel = entry.relativePath || entry.name || "";
          if (shouldSkipRelativePath(rel, values.ignoreHidden)) {
            skippedCount++;
            continue;
          }
          var displayPath = (hasMultipleRoots || hasLooseFiles)
            ? (item.name + "/" + rel)
            : rel;

          candidates.push({
            path: entry.path,
            displayPath: displayPath,
            name: entry.name || rel.split("/").pop() || "file",
            extension: (entry.extension || extractExtension(entry.name || rel)).toLowerCase(),
            size: typeof entry.size === "number" ? entry.size : 0
          });
        }
      }
    }

    candidates.sort(function (a, b) {
      return a.displayPath.localeCompare(b.displayPath);
    });

    return {
      candidates: candidates,
      skippedCount: skippedCount
    };
  }

  function buildPackedContext(items, values, reportProgress) {
    var extSet = parseExtensionsFilter(values.extensionsFilter);
    var maxBytes = values.maxKBPerFile * 1024;
    var collected = collectCandidates(items, values);
    var candidates = collected.candidates;
    var skippedCount = collected.skippedCount;

    var packedFiles = [];
    var totalLines = 0;
    var totalContentChars = 0;
    var hitCap = false;

    for (var i = 0; i < candidates.length; i++) {
      if ((i & 7) === 0) dirdeck.checkCancelled();
      var candidate = candidates[i];

      if (reportProgress) {
        safeProgress(i, candidates.length, fmt(t("progress.packing", "Packing {index}/{total}: {name}"), {
          index: i + 1,
          total: candidates.length,
          name: candidate.name
        }));
      }

      if (extSet && !extSet[candidate.extension]) {
        skippedCount++;
        continue;
      }

      if (BINARY_EXTENSIONS[candidate.extension]) {
        skippedCount++;
        continue;
      }

      if (candidate.size > maxBytes) {
        skippedCount++;
        continue;
      }

      if (packedFiles.length >= MAX_PACKED_FILES || totalContentChars >= MAX_TOTAL_CHARS) {
        hitCap = true;
        skippedCount += (candidates.length - i);
        break;
      }

      var readResult = readFileCached(candidate.path, maxBytes + 1);
      if (!readResult.ok) {
        skippedCount++;
        continue;
      }

      var text = readResult.text;
      if (text.length > maxBytes) {
        skippedCount++;
        continue;
      }
      if (isLikelyBinaryText(text)) {
        skippedCount++;
        continue;
      }

      if (totalContentChars + text.length > MAX_TOTAL_CHARS && packedFiles.length > 0) {
        hitCap = true;
        skippedCount += (candidates.length - i);
        break;
      }

      var lines = countLines(text);
      packedFiles.push({
        displayPath: candidate.displayPath,
        name: candidate.name,
        extension: candidate.extension,
        language: inferLanguage(candidate.name, candidate.extension),
        lines: lines,
        content: text
      });
      totalLines += lines;
      totalContentChars += text.length;
    }

    if (reportProgress) {
      safeProgress(candidates.length, candidates.length, "");
    }

    if (packedFiles.length === 0) {
      return {
        fileCount: 0,
        lineCount: 0,
        estimatedTokens: 0,
        skippedCount: skippedCount,
        hitCap: false,
        fullText: ""
      };
    }

    var displayPaths = [];
    for (var p = 0; p < packedFiles.length; p++) {
      displayPaths.push(packedFiles[p].displayPath);
    }
    var treeText = values.includeTree ? buildAsciiTree(displayPaths) : "";
    var fullText = "";

    if (values.format === "xml") {
      var xmlParts = [];
      var draftTokens = Math.max(1, Math.ceil(totalContentChars / 4));
      xmlParts.push(
        '<context files="' + packedFiles.length +
        '" lines="' + totalLines +
        '" estimated_tokens="' + draftTokens + '">'
      );
      if (values.includeTree) {
        xmlParts.push("  <tree>");
        xmlParts.push(sanitizeXmlText(treeText));
        xmlParts.push("  </tree>");
      }
      xmlParts.push("  <files>");
      for (var x = 0; x < packedFiles.length; x++) {
        var xf = packedFiles[x];
        xmlParts.push(
          '    <file path="' + escapeXmlAttr(xf.displayPath) +
          '" lines="' + xf.lines + '">' +
          wrapXmlCdata(xf.content) +
          "</file>"
        );
      }
      xmlParts.push("  </files>");
      xmlParts.push("</context>\n");
      fullText = xmlParts.join("\n");
    } else {
      var mdParts = [];
      if (values.includeTree) {
        mdParts.push("## Directory Tree\n");
        mdParts.push("```text\n" + treeText + "\n```\n");
      }
      for (var m = 0; m < packedFiles.length; m++) {
        var mf = packedFiles[m];
        var fence = computeCodeFence(mf.content);
        var body = mf.content;
        if (body.length > 0 && body.charAt(body.length - 1) !== "\n") {
          body += "\n";
        }
        mdParts.push("## " + mf.displayPath + "\n");
        mdParts.push(fence + mf.language + "\n" + body + fence + "\n");
      }
      fullText = mdParts.join("\n");
    }

    var estimatedTokens = Math.max(1, Math.ceil(fullText.length / 4));
    var totalOutputLines = countLines(fullText);

    return {
      fileCount: packedFiles.length,
      lineCount: totalLines,
      outputLineCount: totalOutputLines,
      estimatedTokens: estimatedTokens,
      skippedCount: skippedCount,
      hitCap: hitCap,
      fullText: fullText
    };
  }

  function buildSchema() {
    return {
      sections: [
        {
          id: "output",
          title: t("section.output", "Output Format"),
          fields: [
            {
              id: "format",
              kind: "segmented",
              label: t("field.format", "Format"),
              options: [
                { value: "markdown", label: t("format.markdown", "Markdown") },
                { value: "xml", label: t("format.xml", "XML") }
              ],
              defaultValue: "markdown"
            },
            {
              id: "includeTree",
              kind: "toggle",
              label: t("field.includeTree", "Include Directory Tree"),
              help: t("field.includeTree.help", "Prepend a visual tree of all included paths at the top."),
              defaultValue: true
            }
          ]
        },
        {
          id: "filter",
          title: t("section.filter", "Filtering & Limits"),
          fields: [
            {
              id: "ignoreHidden",
              kind: "toggle",
              label: t("field.ignoreHidden", "Skip Hidden & Build Artifacts"),
              help: t("field.ignoreHidden.help", "Skips dot-files, .git, node_modules, DerivedData, target, and binaries."),
              defaultValue: true
            },
            {
              id: "extensionsFilter",
              kind: "text",
              label: t("field.extensionsFilter", "Extensions Filter"),
              placeholder: t("field.extensionsFilter.placeholder", "Optional, e.g. swift, ts, md (empty = all text)"),
              help: t("field.extensionsFilter.help", "Comma-separated list of file extensions to include."),
              defaultValue: ""
            },
            {
              id: "maxKBPerFile",
              kind: "slider",
              label: t("field.maxKBPerFile", "Max Size Per File"),
              min: 8,
              max: 512,
              step: 8,
              unit: "KB",
              defaultValue: 128
            }
          ]
        }
      ]
    };
  }

  function buildPreviewBundle(items, values) {
    var packed = buildPackedContext(items, values, false);

    if (packed.fileCount === 0) {
      var emptyBadges = [
        { label: t("badge.files", "Files"), value: "0", tone: "warning" }
      ];
      if (packed.skippedCount > 0) {
        emptyBadges.push({
          label: t("badge.skipped", "Skipped"),
          value: formatNumber(packed.skippedCount),
          tone: "neutral"
        });
      }
      return {
        preview: {
          kind: "banner",
          tone: "warning",
          title: t("empty.title", "No readable text files matched the current filters."),
          message: t("empty.message", "Adjust the extension filter, increase the max file size, or turn off skipping hidden files.")
        },
        statusBadges: emptyBadges,
        footerSummary: t("empty.title", "No readable text files matched the current filters.")
      };
    }

    var headerBadges = [
      { label: t("badge.files", "Files"), value: formatNumber(packed.fileCount), tone: "info" },
      { label: t("badge.lines", "Lines"), value: formatNumber(packed.lineCount), tone: "neutral" },
      { label: t("badge.tokens", "~Tokens"), value: formatNumber(packed.estimatedTokens), tone: "success" }
    ];
    if (packed.skippedCount > 0) {
      headerBadges.push({
        label: t("badge.skipped", "Skipped"),
        value: formatNumber(packed.skippedCount),
        tone: "neutral"
      });
    }

    var sizeLabel = formatByteSize(packed.fullText.length);
    var formatLabel = values.format === "xml"
      ? t("format.xml", "XML")
      : t("format.markdown", "Markdown");
    var previewStats = [
      { label: t("badge.size", "Size"), value: sizeLabel, tone: "neutral" }
    ];

    var previewText = packed.fullText;
    if (previewText.length > MAX_PREVIEW_CHARS) {
      var shownKB = Math.round(MAX_PREVIEW_CHARS / 1024);
      var totalKB = Math.max(shownKB + 1, Math.round(previewText.length / 1024));
      previewText =
        previewText.slice(0, MAX_PREVIEW_CHARS) +
        fmt(
          t("preview.truncatedNotice", "\n\n... Preview truncated for display ({shownKB} KB of {totalKB} KB shown). Copy or Export includes the full output. ..."),
          { shownKB: shownKB, totalKB: totalKB }
        );
    }

    var footerSummary;
    if (packed.hitCap) {
      footerSummary = fmt(t("footer.truncatedCap", "Reached file/size safety cap ({files} files packed)"), {
        files: formatNumber(packed.fileCount)
      });
    } else if (packed.skippedCount > 0) {
      footerSummary = fmt(t("footer.skippedOnly", "{skipped} skipped (hidden, binary, or over limit)"), {
        skipped: formatNumber(packed.skippedCount)
      });
    } else {
      footerSummary = fmt(t("footer.ready", "Ready · {format} ({size})"), {
        format: formatLabel,
        size: sizeLabel
      });
    }

    return {
      preview: {
        kind: "textPreview",
        text: previewText,
        language: values.format === "xml" ? "xml" : "markdown",
        stats: previewStats,
        copyable: true
      },
      statusBadges: headerBadges,
      footerSummary: footerSummary
    };
  }

  function buildExportFileName(items, format) {
    var ext = format === "xml" ? "xml" : "md";
    if (items.length === 1) {
      var rawBase = items[0].stem || items[0].name || "ai-context";
      var cleanBase = String(rawBase).replace(/[\/\\:*?"<>|]+/g, "-").trim() || "ai-context";
      return cleanBase + "-context." + ext;
    }
    return "ai-context-pack." + ext;
  }

  var plugin = {
    prepare: function (ctx) {
      var items = Array.isArray(ctx && ctx.items) ? ctx.items : [];
      if (items.length === 0) {
        return {
          mode: "studio",
          title: t("title", "AI Context Pack"),
          subtitle: null,
          size: { width: 980, height: 660 },
          initialValues: defaultValues(),
          schema: buildSchema(),
          studioLayout: "split",
          preview: {
            kind: "banner",
            tone: "warning",
            title: t("error.noItems", "Select at least one file or folder to pack."),
            message: null
          },
          statusBadges: [],
          footerSummary: null,
          actions: []
        };
      }

      var values = loadPersistedValues();
      var bundle = buildPreviewBundle(items, values);
      var subtitle = items.length === 1
        ? fmt(t("subtitle.single", "{name}"), { name: items[0].name })
        : fmt(t("subtitle.batch", "{count} items selected"), { count: items.length });

      return {
        mode: "studio",
        title: t("title", "AI Context Pack"),
        subtitle: subtitle,
        size: { width: 980, height: 660 },
        initialValues: values,
        schema: buildSchema(),
        studioLayout: "split",
        preview: bundle.preview,
        statusBadges: bundle.statusBadges,
        footerSummary: bundle.footerSummary,
        actions: [
          {
            id: "export",
            title: t("action.export", "Export File"),
            systemImage: "square.and.arrow.down",
            role: "secondary",
            closesOnSuccess: true
          },
          {
            id: "copy",
            title: t("action.copy", "Copy Context"),
            systemImage: "doc.on.doc",
            role: "primary",
            closesOnSuccess: false
          }
        ]
      };
    },

    renderPreview: function (ctx) {
      dirdeck.checkCancelled();
      var items = Array.isArray(ctx && ctx.items) ? ctx.items : [];
      if (items.length === 0) {
        return {
          preview: {
            kind: "banner",
            tone: "warning",
            title: t("error.noItems", "Select at least one file or folder to pack."),
            message: null
          },
          statusBadges: [],
          footerSummary: null
        };
      }
      var values = normalizeValues(ctx.values);
      return buildPreviewBundle(items, values);
    },

    handleAction: function (ctx) {
      dirdeck.checkCancelled();
      var items = Array.isArray(ctx && ctx.items) ? ctx.items : [];
      if (items.length === 0) {
        return {
          ok: false,
          message: t("error.noItems", "Select at least one file or folder to pack."),
          keepOpen: true
        };
      }

      var values = normalizeValues(ctx.values);
      persistValues(values);

      var packed = buildPackedContext(items, values, true);
      if (packed.fileCount === 0) {
        return {
          ok: false,
          message: t("error.emptyOutput", "No readable text files matched the current filters."),
          keepOpen: true
        };
      }

      if (ctx.actionId === "export") {
        var fileName = buildExportFileName(items, values.format);
        var staged = dirdeck.files.writeStagedText(fileName, packed.fullText);
        safeLog("info", "Exported AI context pack " + fileName + " (" + packed.fileCount + " files, ~" + packed.estimatedTokens + " tokens)");
        return {
          ok: true,
          message: fmt(t("status.exported", "Exported {name} ({files} files, ~{tokens} tokens)."), {
            name: fileName,
            files: formatNumber(packed.fileCount),
            tokens: formatNumber(packed.estimatedTokens)
          }),
          outputs: [
            {
              stagedPath: staged.stagedPath,
              targetName: fileName
            }
          ],
          keepOpen: false
        };
      }

      // Default / "copy" action: copy complete packed context to clipboard.
      safeLog("info", "Copied AI context pack (" + packed.fileCount + " files, ~" + packed.estimatedTokens + " tokens)");
      return {
        ok: true,
        message: fmt(t("status.copied", "Copied {files} files (~{tokens} tokens) to clipboard."), {
          files: formatNumber(packed.fileCount),
          tokens: formatNumber(packed.estimatedTokens)
        }),
        copiedText: packed.fullText,
        keepOpen: true
      };
    }
  };

  globalThis.dirdeckPlugin = plugin;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = plugin;
  }
})();
