"use strict";

(function () {
  var STORAGE_TEMPLATE_KEY = "batchFolders.savedTemplate.v1";
  var MAX_FOLDERS = 500;
  var MAX_INPUT_CHARS = 131072;

  var csvTable = null;
  var initialImportText = "";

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

  function parseCSVRows(raw) {
    var input = String(raw || "").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
    var rows = [];
    var row = [];
    var field = "";
    var quoted = false;
    var closed = false;
    for (var i = 0; i <= input.length; i++) {
      var c = i < input.length ? input.charAt(i) : "\n";
      if (quoted) {
        if (c !== '"') field += c;
        else if (input.charAt(i + 1) === '"') { field += '"'; i++; }
        else { quoted = false; closed = true; }
      } else if (c === "," || c === "\n") {
        if (c === "\n" && !field && !row.length && !closed) continue;
        row.push(field.trim());
        field = "";
        closed = false;
        if (c === "\n") {
          rows.push(row);
          row = [];
        }
      } else if (closed) {
        throw new Error(t("error.csvQuotes", "Invalid CSV quotes. Wrap commas in double quotes."));
      } else if (c === '"') {
        if (field) throw new Error(t("error.csvQuotes", "Invalid CSV quotes. Wrap commas in double quotes."));
        quoted = true;
      } else {
        field += c;
      }
    }
    if (quoted) throw new Error(t("error.csvQuotes", "Invalid CSV quotes. Wrap commas in double quotes."));
    return rows;
  }

  function extractColumnText(rows, colIndex, skipHeader) {
    var start = skipHeader && rows.length > 1 ? 1 : 0;
    var lines = [];
    for (var i = start; i < rows.length; i++) {
      var val = rows[i][colIndex];
      if (val && val.trim()) lines.push(val.trim());
    }
    return lines.join("\n");
  }

  function loadSavedTemplate() {
    try {
      if (dirdeck.storage && typeof dirdeck.storage.get === "function") {
        var saved = dirdeck.storage.get(STORAGE_TEMPLATE_KEY);
        if (typeof saved === "string" && saved.trim()) return saved;
      }
    } catch (_) {}
    return "";
  }

  function builtInTemplateLines(templateId, isZh) {
    if (templateId === "months") {
      return isZh
        ? "01_一月\n02_二月\n03_三月\n04_四月\n05_五月\n06_六月\n07_七月\n08_八月\n09_九月\n10_十月\n11_十一月\n12_十二月"
        : "01_January\n02_February\n03_March\n04_April\n05_May\n06_June\n07_July\n08_August\n09_September\n10_October\n11_November\n12_December";
    }
    if (templateId === "quarters") {
      return "Q1\nQ2\nQ3\nQ4";
    }
    if (templateId === "project") {
      return isZh
        ? "01_需求文档\n02_原始素材\n03_设计稿\n04_评审记录\n05_最终交付"
        : "01_Brief\n02_Assets\n03_Design\n04_Review\n05_Delivery";
    }
    if (templateId === "saved") {
      return loadSavedTemplate();
    }
    return null;
  }

  function utf8Length(str) {
    return encodeURI(str).replace(/%../g, "x").length;
  }

  function buildFolderList(values, locale) {
    var isZh = String(locale || "").toLowerCase().indexOf("zh") === 0;
    var rawText = "";
    if (values.template && values.template !== "custom") {
      rawText = builtInTemplateLines(values.template, isZh) || "";
    } else if (csvTable && values.sourceMode === "csv") {
      var colIdx = Math.max(0, Number(values.csvColumn) || 0);
      rawText = extractColumnText(csvTable.rows, colIdx, Boolean(values.skipHeader));
    } else {
      rawText = String(values.names || "");
    }

    if (rawText.length > MAX_INPUT_CHARS) {
      throw new Error(t("error.tooLong", "Input is too long (maximum 128 KB)."));
    }

    var rawLines = rawText.split(/\r\n?|\n/);
    var cleaned = [];
    for (var i = 0; i < rawLines.length; i++) {
      var line = rawLines[i].trim().normalize("NFC");
      if (line) cleaned.push(line);
    }

    var prefix = String(values.prefix || "").trim();
    var suffix = String(values.suffix || "").trim();
    var padWidth = cleaned.length >= 100 ? 3 : 2;

    var seen = Object.create(null);
    var result = [];
    var duplicates = 0;

    for (var j = 0; j < cleaned.length; j++) {
      var base = cleaned[j];
      if (values.numbering === "zero") {
        var numStr = String(j + 1);
        while (numStr.length < padWidth) numStr = "0" + numStr;
        base = numStr + "_" + base;
      } else if (values.numbering === "dot") {
        base = String(j + 1) + ". " + base;
      }
      var candidate = (prefix + base + suffix).trim();
      if (values.sanitizeInvalid) {
        candidate = candidate.replace(/[\/\\:\u0000-\u001f\u007f]+/g, "-").replace(/^\.+/, "").trim();
      }
      if (!candidate || /^[.]|[\/\\:\u0000-\u001f\u007f]/.test(candidate) || utf8Length(candidate) > 255) {
        throw new Error(fmt(t("error.invalidName", "Invalid folder name: {name}"), { name: candidate.slice(0, 48) || "(empty)" }));
      }
      var lower = candidate.toLowerCase();
      if (seen[lower]) {
        duplicates++;
        continue;
      }
      seen[lower] = true;
      result.push(candidate);
      if (result.length > MAX_FOLDERS) {
        throw new Error(t("error.maxFolders", "Maximum 500 folders at once."));
      }
    }

    return { list: result, duplicates: duplicates, rawSourceText: rawText };
  }

  function normalizeValues(raw, hasCSV) {
    var s = raw && typeof raw === "object" ? raw : {};
    return {
      sourceMode: hasCSV && s.sourceMode === "csv" ? "csv" : "manual",
      csvColumn: typeof s.csvColumn === "string" ? s.csvColumn : "0",
      skipHeader: typeof s.skipHeader === "boolean" ? s.skipHeader : false,
      template: typeof s.template === "string" ? s.template : "custom",
      names: typeof s.names === "string" ? s.names : initialImportText,
      prefix: typeof s.prefix === "string" ? s.prefix.slice(0, 40) : "",
      suffix: typeof s.suffix === "string" ? s.suffix.slice(0, 40) : "",
      numbering: (s.numbering === "zero" || s.numbering === "dot") ? s.numbering : "none",
      sanitizeInvalid: typeof s.sanitizeInvalid === "boolean" ? s.sanitizeInvalid : true
    };
  }

  function buildSchema(hasCSV) {
    var templateOptions = [
      { value: "custom", label: t("template.custom", "Custom List") },
      { value: "project", label: t("template.project", "Project Standard (01–05)") },
      { value: "months", label: t("template.months", "12 Months (01–12)") },
      { value: "quarters", label: t("template.quarters", "Quarters (Q1–Q4)") }
    ];
    if (loadSavedTemplate()) {
      templateOptions.push({ value: "saved", label: t("template.saved", "My Saved Template") });
    }

    var inputFields = [];
    if (hasCSV) {
      inputFields.push({
        id: "sourceMode",
        kind: "segmented",
        label: t("field.sourceMode", "Source"),
        options: [
          { value: "csv", label: t("source.csv", "CSV Columns") },
          { value: "manual", label: t("source.manual", "Edit List") }
        ],
        defaultValue: "csv"
      });
      var colOptions = [];
      for (var c = 0; c < csvTable.maxCols; c++) {
        var header = csvTable.rows[0] && csvTable.rows[0][c] ? csvTable.rows[0][c] : ("Col " + (c + 1));
        colOptions.push({ value: String(c), label: (c + 1) + ": " + header.slice(0, 28) });
      }
      inputFields.push({
        id: "csvColumn",
        kind: "select",
        label: t("field.csvColumn", "Name Column"),
        options: colOptions,
        defaultValue: "0",
        visibleWhen: { field: "sourceMode", equals: "csv" }
      });
      inputFields.push({
        id: "skipHeader",
        kind: "toggle",
        label: t("field.skipHeader", "Skip First Row (Header)"),
        defaultValue: csvTable.maxCols > 1,
        visibleWhen: { field: "sourceMode", equals: "csv" }
      });
      inputFields.push({
        id: "names",
        kind: "multiline",
        label: t("field.names", "Folder Names (one per line)"),
        placeholder: t("field.names.placeholder", "Design\nAssets\nArchive"),
        defaultValue: initialImportText,
        visibleWhen: { field: "sourceMode", equals: "manual" }
      });
    } else {
      inputFields.push({
        id: "template",
        kind: "select",
        label: t("field.template", "Template"),
        options: templateOptions,
        defaultValue: "custom"
      });
      inputFields.push({
        id: "names",
        kind: "multiline",
        label: t("field.names", "Folder Names (one per line)"),
        placeholder: t("field.names.placeholder", "Design\nAssets\nArchive"),
        defaultValue: initialImportText,
        visibleWhen: { field: "template", equals: "custom" }
      });
    }

    return {
      sections: [
        {
          id: "input",
          title: t("section.input", "Folder List"),
          fields: inputFields
        },
        {
          id: "formatting",
          title: t("section.formatting", "Naming Rules"),
          fields: [
            {
              id: "numbering",
              kind: "segmented",
              label: t("field.numbering", "Auto Numbering"),
              options: [
                { value: "none", label: t("num.none", "None") },
                { value: "zero", label: "01_" },
                { value: "dot", label: "1. " }
              ],
              defaultValue: "none"
            },
            {
              id: "prefix",
              kind: "text",
              label: t("field.prefix", "Prefix"),
              placeholder: t("field.prefix.placeholder", "Optional, e.g. 2026-"),
              defaultValue: ""
            },
            {
              id: "suffix",
              kind: "text",
              label: t("field.suffix", "Suffix"),
              placeholder: t("field.suffix.placeholder", "Optional"),
              defaultValue: ""
            },
            {
              id: "sanitizeInvalid",
              kind: "toggle",
              label: t("field.sanitize", "Clean Invalid Characters"),
              help: t("field.sanitize.help", "Replaces / \\ : with - instead of rejecting the batch."),
              defaultValue: true
            }
          ]
        }
      ]
    };
  }

  function renderPreviewBundle(values, locale) {
    try {
      var parsed = buildFolderList(values, locale);
      if (parsed.list.length === 0) {
        return {
          preview: {
            kind: "banner",
            tone: "info",
            title: t("empty.title", "Enter folder names or pick a template."),
            message: t("empty.message", "Existing folders with the same name will be safely skipped.")
          },
          statusBadges: [{ label: t("badge.folders", "Folders"), value: "0", tone: "neutral" }],
          footerSummary: t("footer.empty", "No folders queued")
        };
      }
      var lines = parsed.list.map(function (name, idx) { return (idx + 1) + ".  " + name + "/"; });
      var badges = [
        { label: t("badge.folders", "Folders"), value: String(parsed.list.length), tone: "success" }
      ];
      if (parsed.duplicates > 0) {
        badges.push({ label: t("badge.deduped", "Duplicates Skipped"), value: String(parsed.duplicates), tone: "neutral" });
      }
      return {
        preview: { kind: "textPreview", text: lines.join("\n"), language: "text", copyable: true },
        statusBadges: badges,
        footerSummary: fmt(t("footer.ready", "Ready to create {count} folders (existing folders skipped)"), { count: parsed.list.length })
      };
    } catch (err) {
      return {
        preview: { kind: "banner", tone: "warning", title: t("error.bannerTitle", "Check folder names"), message: String(err.message || err) },
        statusBadges: [{ label: t("badge.status", "Status"), value: "!", tone: "warning" }],
        footerSummary: String(err.message || err)
      };
    }
  }

  var plugin = {
    prepare: function (ctx) {
      csvTable = null;
      initialImportText = "";
      var items = Array.isArray(ctx && ctx.items) ? ctx.items : [];
      var file = items[0];
      if (file) {
        var ext = String(file.extension || "").toLowerCase();
        if (ext === "xlsx") {
          var layout = dirdeck.doc.extractLayout(file.path, { includeBlocks: false });
          initialImportText = layout && typeof layout.text === "string" ? layout.text : "";
        } else {
          if (file.size > MAX_INPUT_CHARS) throw new Error(t("error.csvTooBig", "CSV file exceeds 128 KB limit."));
          var rows = parseCSVRows(dirdeck.files.readText(file.path));
          var maxCols = 0;
          for (var i = 0; i < rows.length; i++) if (rows[i].length > maxCols) maxCols = rows[i].length;
          if (maxCols > 1) {
            csvTable = { rows: rows, maxCols: Math.min(maxCols, 32) };
            initialImportText = extractColumnText(rows, 0, true);
          } else {
            initialImportText = extractColumnText(rows, 0, false);
          }
        }
      }
      var hasCSV = Boolean(csvTable);
      var values = normalizeValues({
        sourceMode: hasCSV ? "csv" : "manual",
        skipHeader: hasCSV,
        names: initialImportText
      }, hasCSV);
      var bundle = renderPreviewBundle(values, ctx.locale);
      return {
        mode: "studio",
        title: t("title", "Batch Folders"),
        subtitle: file ? file.name : t("subtitle.paste", "One name per line · Existing folders are skipped"),
        size: { width: 920, height: 640 },
        initialValues: values,
        schema: buildSchema(hasCSV),
        studioLayout: "split",
        preview: bundle.preview,
        statusBadges: bundle.statusBadges,
        footerSummary: bundle.footerSummary,
        actions: [
          { id: "saveTemplate", title: t("action.saveTemplate", "Save Template"), systemImage: "bookmark", role: "secondary", closesOnSuccess: false },
          { id: "create", title: t("action.create", "Create Folders"), systemImage: "folder.badge.plus", role: "primary", closesOnSuccess: true }
        ]
      };
    },

    renderPreview: function (ctx) {
      dirdeck.checkCancelled();
      var values = normalizeValues(ctx.values, Boolean(csvTable));
      return renderPreviewBundle(values, ctx.locale);
    },

    handleAction: function (ctx) {
      dirdeck.checkCancelled();
      var values = normalizeValues(ctx.values, Boolean(csvTable));
      var parsed = buildFolderList(values, ctx.locale);
      if (!parsed.list.length) {
        return { ok: false, message: t("error.empty", "Enter at least one folder name."), keepOpen: true };
      }
      if (ctx.actionId === "saveTemplate") {
        dirdeck.storage.set(STORAGE_TEMPLATE_KEY, parsed.list.join("\n"));
        return {
          ok: true,
          message: fmt(t("status.templateSaved", "Saved {count} folders as your personal template."), { count: parsed.list.length }),
          keepOpen: true
        };
      }
      return {
        ok: true,
        message: fmt(t("status.created", "Created {count} folders."), { count: parsed.list.length }),
        createFolders: parsed.list,
        keepOpen: false
      };
    }
  };

  globalThis.dirdeckPlugin = plugin;
  if (typeof module !== "undefined" && module.exports) module.exports = plugin;
})();
