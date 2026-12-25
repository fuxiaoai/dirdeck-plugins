"use strict";

(function () {
  var MAX_TEXT_BYTES = 4 * 1024 * 1024;
  var MAX_DIFF_LINES = 3500;
  var MAX_PREVIEW_CHARS = 48000;
  var OFFICE_EXT = { pdf: true, docx: true };
  var readCache = Object.create(null);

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
    var dot = String(name || "").lastIndexOf(".");
    return dot > 0 ? String(name).slice(dot + 1).toLowerCase() : "";
  }

  function readItemText(item) {
    if (Object.prototype.hasOwnProperty.call(readCache, item.path)) return readCache[item.path];
    var ext = (item.extension || extOf(item.name)).toLowerCase();
    var text = OFFICE_EXT[ext]
      ? (dirdeck.doc.extractLayout(item.path, { includeBlocks: false }).text || "")
      : dirdeck.files.readText(item.path, MAX_TEXT_BYTES);
    readCache[item.path] = String(text || "");
    return readCache[item.path];
  }

  function prepareLines(text, ignoreBlankLines) {
    var raw = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split("\n");
    if (!ignoreBlankLines) return raw;
    var out = [];
    for (var i = 0; i < raw.length; i++) {
      if (raw[i].trim()) out.push(raw[i]);
    }
    return out;
  }

  function normLine(line, ignoreWhitespace) {
    if (!ignoreWhitespace) return line;
    return line.trim().replace(/\s+/g, " ");
  }

  // Fast bounded LCS diff with common prefix/suffix trimming.
  function computeOps(linesA, linesB, ignoreWhitespace) {
    var aKeys = linesA.map(function (l) { return normLine(l, ignoreWhitespace); });
    var bKeys = linesB.map(function (l) { return normLine(l, ignoreWhitespace); });

    var start = 0;
    while (start < aKeys.length && start < bKeys.length && aKeys[start] === bKeys[start]) start++;

    var endA = aKeys.length;
    var endB = bKeys.length;
    while (endA > start && endB > start && aKeys[endA - 1] === bKeys[endB - 1]) {
      endA--;
      endB--;
    }

    var ops = [];
    for (var i = 0; i < start; i++) ops.push({ type: "same", a: i + 1, b: i + 1, text: linesA[i] });

    var midA = endA - start;
    var midB = endB - start;

    if (midA === 0 && midB === 0) {
      // Identical
    } else if (midA * midB <= 900000 && midA <= MAX_DIFF_LINES && midB <= MAX_DIFF_LINES) {
      var cols = midB + 1;
      var dp = new Int32Array((midA + 1) * cols);
      for (var r = midA - 1; r >= 0; r--) {
        if ((r & 63) === 0) dirdeck.checkCancelled();
        var rowOff = r * cols;
        var nextOff = (r + 1) * cols;
        for (var c = midB - 1; c >= 0; c--) {
          if (aKeys[start + r] === bKeys[start + c]) {
            dp[rowOff + c] = dp[nextOff + c + 1] + 1;
          } else {
            var down = dp[nextOff + c];
            var right = dp[rowOff + c + 1];
            dp[rowOff + c] = down >= right ? down : right;
          }
        }
      }
      var x = 0;
      var y = 0;
      while (x < midA && y < midB) {
        if (aKeys[start + x] === bKeys[start + y]) {
          ops.push({ type: "same", a: start + x + 1, b: start + y + 1, text: linesA[start + x] });
          x++; y++;
        } else if (dp[(x + 1) * cols + y] >= dp[x * cols + y + 1]) {
          ops.push({ type: "del", a: start + x + 1, b: null, text: linesA[start + x] });
          x++;
        } else {
          ops.push({ type: "add", a: null, b: start + y + 1, text: linesB[start + y] });
          y++;
        }
      }
      while (x < midA) { ops.push({ type: "del", a: start + x + 1, b: null, text: linesA[start + x] }); x++; }
      while (y < midB) { ops.push({ type: "add", a: null, b: start + y + 1, text: linesB[start + y] }); y++; }
    } else {
      // Line-index fallback for very large files so JS stays instant and bounded.
      var maxLen = Math.max(midA, midB);
      for (var k = 0; k < maxLen; k++) {
        if ((k & 127) === 0) dirdeck.checkCancelled();
        if (k < midA && k < midB && aKeys[start + k] === bKeys[start + k]) {
          ops.push({ type: "same", a: start + k + 1, b: start + k + 1, text: linesA[start + k] });
        } else {
          if (k < midA) ops.push({ type: "del", a: start + k + 1, b: null, text: linesA[start + k] });
          if (k < midB) ops.push({ type: "add", a: null, b: start + k + 1, text: linesB[start + k] });
        }
      }
    }

    for (var tIdx = endA; tIdx < linesA.length; tIdx++) {
      var bIdx = endB + (tIdx - endA);
      ops.push({ type: "same", a: tIdx + 1, b: bIdx + 1, text: linesA[tIdx] });
    }
    return ops;
  }

  function formatDiff(nameA, nameB, ops, values) {
    var added = 0, removed = 0, same = 0;
    for (var i = 0; i < ops.length; i++) {
      if (ops[i].type === "add") added++;
      else if (ops[i].type === "del") removed++;
      else same++;
    }

    if (added === 0 && removed === 0) {
      return {
        added: 0,
        removed: 0,
        same: same,
        fullText: "",
        preview: {
          kind: "banner",
          tone: "success",
          title: t("result.identical", "No text differences found."),
          message: fmt(t("result.identicalDetail", "{a} and {b} have identical text ({lines} lines)."), {
            a: nameA, b: nameB, lines: same
          })
        }
      };
    }

    var out = ["--- " + nameA, "+++ " + nameB];
    if (values.viewMode === "full") {
      for (var f = 0; f < ops.length; f++) {
        var op = ops[f];
        var ch = op.type === "add" ? "+" : (op.type === "del" ? "-" : " ");
        out.push(ch + " " + op.text);
      }
    } else {
      var ctxLines = 3;
      var keep = new Uint8Array(ops.length);
      for (var k = 0; k < ops.length; k++) {
        if (ops[k].type !== "same") {
          var lo = Math.max(0, k - ctxLines);
          var hi = Math.min(ops.length - 1, k + ctxLines);
          for (var z = lo; z <= hi; z++) keep[z] = 1;
        }
      }
      var idx = 0;
      while (idx < ops.length) {
        if (!keep[idx]) { idx++; continue; }
        var hStart = idx;
        while (idx < ops.length && keep[idx]) idx++;
        var hEnd = idx;
        var aFirst = 0, bFirst = 0, aCount = 0, bCount = 0;
        for (var h = hStart; h < hEnd; h++) {
          if (ops[h].a !== null) { if (!aFirst) aFirst = ops[h].a; aCount++; }
          if (ops[h].b !== null) { if (!bFirst) bFirst = ops[h].b; bCount++; }
        }
        out.push("@@ -" + aFirst + "," + aCount + " +" + bFirst + "," + bCount + " @@");
        for (var p = hStart; p < hEnd; p++) {
          var cur = ops[p];
          var sym = cur.type === "add" ? "+" : (cur.type === "del" ? "-" : " ");
          out.push(sym + " " + cur.text);
        }
      }
    }

    var fullText = out.join("\n") + "\n";
    var display = fullText.length > MAX_PREVIEW_CHARS
      ? fullText.slice(0, MAX_PREVIEW_CHARS) + "\n\n" + t("preview.truncated", "… Preview truncated. Copy or Save includes the full diff.")
      : fullText;

    return {
      added: added,
      removed: removed,
      same: same,
      fullText: fullText,
      preview: { kind: "textPreview", text: display, language: "diff", copyable: true }
    };
  }

  function defaultValues(items) {
    var hasOffice = items && items.some(function (it) {
      return OFFICE_EXT[(it.extension || extOf(it.name)).toLowerCase()];
    });
    return {
      viewMode: "changes",
      ignoreWhitespace: Boolean(hasOffice),
      ignoreBlankLines: Boolean(hasOffice),
      swapOrder: false
    };
  }

  function normalizeValues(raw, items) {
    var d = defaultValues(items);
    var s = raw && typeof raw === "object" ? raw : {};
    return {
      viewMode: s.viewMode === "full" ? "full" : "changes",
      ignoreWhitespace: typeof s.ignoreWhitespace === "boolean" ? s.ignoreWhitespace : d.ignoreWhitespace,
      ignoreBlankLines: typeof s.ignoreBlankLines === "boolean" ? s.ignoreBlankLines : d.ignoreBlankLines,
      swapOrder: Boolean(s.swapOrder)
    };
  }

  function buildSchema() {
    return {
      sections: [
        {
          id: "view",
          title: t("section.view", "Diff View"),
          fields: [
            {
              id: "viewMode",
              kind: "segmented",
              label: t("field.viewMode", "Context"),
              options: [
                { value: "changes", label: t("view.changes", "Changes Only") },
                { value: "full", label: t("view.full", "Full Text") }
              ],
              defaultValue: "changes"
            },
            {
              id: "swapOrder",
              kind: "toggle",
              label: t("field.swapOrder", "Swap Base & New File (A ↔ B)"),
              defaultValue: false
            }
          ]
        },
        {
          id: "matching",
          title: t("section.matching", "Matching Rules"),
          fields: [
            {
              id: "ignoreWhitespace",
              kind: "toggle",
              label: t("field.ignoreWhitespace", "Ignore Extra Spaces"),
              help: t("field.ignoreWhitespace.help", "Useful when comparing exported PDF or Word text."),
              defaultValue: false
            },
            {
              id: "ignoreBlankLines",
              kind: "toggle",
              label: t("field.ignoreBlankLines", "Ignore Blank Lines"),
              defaultValue: false
            }
          ]
        }
      ]
    };
  }

  function buildBundle(items, values) {
    var aItem = values.swapOrder ? items[1] : items[0];
    var bItem = values.swapOrder ? items[0] : items[1];
    var linesA = prepareLines(readItemText(aItem), values.ignoreBlankLines);
    var linesB = prepareLines(readItemText(bItem), values.ignoreBlankLines);
    var ops = computeOps(linesA, linesB, values.ignoreWhitespace);
    var res = formatDiff(aItem.name, bItem.name, ops, values);
    return {
      aItem: aItem,
      bItem: bItem,
      fullText: res.fullText,
      preview: res.preview,
      statusBadges: [
        { label: t("badge.added", "+Added"), value: String(res.added), tone: res.added ? "success" : "neutral" },
        { label: t("badge.removed", "-Removed"), value: String(res.removed), tone: res.removed ? "error" : "neutral" },
        { label: t("badge.same", "Unchanged"), value: String(res.same), tone: "neutral" }
      ],
      footerSummary: (res.added === 0 && res.removed === 0)
        ? t("footer.identical", "Files have identical text")
        : fmt(t("footer.summary", "+{added} added · -{removed} removed"), { added: res.added, removed: res.removed })
    };
  }

  function safeName(raw) {
    return String(raw || "file").replace(/[\/\\:*?"<>|]+/g, "-").trim() || "file";
  }

  var plugin = {
    prepare: function (ctx) {
      var items = Array.isArray(ctx && ctx.items) ? ctx.items : [];
      if (items.length !== 2) {
        return {
          mode: "studio",
          title: t("title", "File Diff"),
          size: { width: 960, height: 640 },
          initialValues: defaultValues(items),
          schema: buildSchema(),
          studioLayout: "split",
          preview: { kind: "banner", tone: "warning", title: t("error.needTwo", "Select exactly two files to compare.") },
          actions: []
        };
      }
      var values = defaultValues(items);
      var bundle = buildBundle(items, values);
      return {
        mode: "studio",
        title: t("title", "File Diff"),
        subtitle: items[0].name + " ↔ " + items[1].name,
        size: { width: 980, height: 660 },
        initialValues: values,
        schema: buildSchema(),
        studioLayout: "split",
        preview: bundle.preview,
        statusBadges: bundle.statusBadges,
        footerSummary: bundle.footerSummary,
        actions: [
          { id: "copy", title: t("action.copy", "Copy Diff"), systemImage: "doc.on.doc", role: "secondary", closesOnSuccess: false },
          { id: "save", title: t("action.save", "Save .diff"), systemImage: "square.and.arrow.down", role: "primary", closesOnSuccess: true }
        ]
      };
    },
    renderPreview: function (ctx) {
      dirdeck.checkCancelled();
      var items = ctx.items || [];
      if (items.length !== 2) return { preview: { kind: "banner", tone: "warning", title: t("error.needTwo", "Select exactly two files to compare.") } };
      var bundle = buildBundle(items, normalizeValues(ctx.values, items));
      return { preview: bundle.preview, statusBadges: bundle.statusBadges, footerSummary: bundle.footerSummary };
    },
    handleAction: function (ctx) {
      dirdeck.checkCancelled();
      var items = ctx.items || [];
      if (items.length !== 2) return { ok: false, message: t("error.needTwo", "Select exactly two files to compare."), keepOpen: true };
      var bundle = buildBundle(items, normalizeValues(ctx.values, items));
      if (!bundle.fullText) {
        return { ok: true, message: t("result.identical", "No text differences found."), keepOpen: true };
      }
      if (ctx.actionId === "copy") {
        return { ok: true, message: t("status.copied", "Copied diff to clipboard."), copiedText: bundle.fullText, keepOpen: true };
      }
      var fileName = safeName(bundle.aItem.stem || bundle.aItem.name) + "-vs-" + safeName(bundle.bItem.stem || bundle.bItem.name) + ".diff";
      var staged = dirdeck.files.writeStagedText("output.diff", bundle.fullText);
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
