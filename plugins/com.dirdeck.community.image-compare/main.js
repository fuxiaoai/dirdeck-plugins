"use strict";

(function () {
  var infoCache = Object.create(null);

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
    return (kb / 1024).toFixed(2) + " MB";
  }

  function getInfo(item) {
    if (Object.prototype.hasOwnProperty.call(infoCache, item.path)) return infoCache[item.path];
    var info = dirdeck.image.info(item.path);
    var normalized = {
      width: Number(info && info.width) || 0,
      height: Number(info && info.height) || 0,
      format: String((info && info.format) || item.extension || "image").toUpperCase(),
      hasAlpha: Boolean(info && info.hasAlpha),
      byteSize: Number((info && info.byteSize) || item.size || 0)
    };
    infoCache[item.path] = normalized;
    return normalized;
  }

  function defaultValues() {
    return {
      swapOrder: false,
      viewMode: "curtain"
    };
  }

  function normalizeValues(raw) {
    var s = raw && typeof raw === "object" ? raw : {};
    var validModes = { curtain: true, opacity: true, sideBySide: true, difference: true };
    return {
      swapOrder: Boolean(s.swapOrder),
      viewMode: validModes[s.viewMode] ? s.viewMode : "curtain"
    };
  }

  function computeDelta(sizeA, sizeB) {
    if (sizeA <= 0 || sizeB <= 0 || sizeA === sizeB) {
      return { label: t("delta.same", "Same Size"), tone: "neutral" };
    }
    var diff = sizeB - sizeA;
    var pct = Math.abs((diff / sizeA) * 100);
    var sign = diff < 0 ? "-" : "+";
    return {
      label: sign + pct.toFixed(pct < 10 ? 1 : 0) + "% (" + sign + formatBytes(Math.abs(diff)) + ")",
      tone: diff < 0 ? "success" : "warning"
    };
  }

  function buildSchema(a, b, infoA, infoB) {
    var sameRes = infoA.width === infoB.width && infoA.height === infoB.height;
    var detail = a.name + ": " + infoA.width + "×" + infoA.height + " · " + infoA.format + " · " + formatBytes(infoA.byteSize) +
      "\n" + b.name + ": " + infoB.width + "×" + infoB.height + " · " + infoB.format + " · " + formatBytes(infoB.byteSize);
    return {
      sections: [
        {
          id: "controls",
          title: t("section.controls", "Compare Options"),
          fields: [
            {
              id: "swapOrder",
              kind: "toggle",
              label: t("field.swapOrder", "Swap Images (A ↔ B)"),
              defaultValue: false
            },
            {
              id: "viewMode",
              kind: "select",
              label: t("field.viewMode", "Default View"),
              options: [
                { value: "curtain", label: t("mode.curtain", "Split Curtain") },
                { value: "opacity", label: t("mode.opacity", "Opacity Blend") },
                { value: "sideBySide", label: t("mode.sideBySide", "Side by Side") },
                { value: "difference", label: t("mode.difference", "Pixel Difference") }
              ],
              defaultValue: "curtain"
            }
          ]
        },
        {
          id: "specs",
          title: t("section.specs", "Image Details"),
          fields: [
            {
              id: "resolutionNote",
              kind: "note",
              label: sameRes ? t("note.sameRes", "Matching Dimensions") : t("note.diffRes", "Different Dimensions"),
              help: detail
            }
          ]
        }
      ]
    };
  }

  function buildBundle(items, values) {
    var first = values.swapOrder ? items[1] : items[0];
    var second = values.swapOrder ? items[0] : items[1];
    var infoA = getInfo(first);
    var infoB = getInfo(second);
    var delta = computeDelta(infoA.byteSize, infoB.byteSize);
    var labelA = first.name + " · " + formatBytes(infoA.byteSize);
    var labelB = second.name + " · " + formatBytes(infoB.byteSize);

    var summaryText = [
      first.name + "  (" + infoA.width + "×" + infoA.height + ", " + infoA.format + ", " + formatBytes(infoA.byteSize) + ")",
      second.name + "  (" + infoB.width + "×" + infoB.height + ", " + infoB.format + ", " + formatBytes(infoB.byteSize) + ")",
      t("summary.deltaPrefix", "Size change: ") + delta.label
    ].join("\n");

    return {
      first: first,
      second: second,
      infoA: infoA,
      infoB: infoB,
      summaryText: summaryText,
      preview: {
        kind: "imageCompare",
        beforePath: first.path,
        afterPath: second.path,
        beforeLabel: labelA,
        afterLabel: labelB,
        initialMode: values.viewMode
      },
      statusBadges: [
        { label: "A", value: infoA.width + "×" + infoA.height + " · " + formatBytes(infoA.byteSize), tone: "neutral" },
        { label: "B", value: infoB.width + "×" + infoB.height + " · " + formatBytes(infoB.byteSize), tone: "info" },
        { label: t("badge.delta", "Size Δ"), value: delta.label, tone: delta.tone }
      ],
      footerSummary: infoA.format + " " + formatBytes(infoA.byteSize) + " → " + infoB.format + " " + formatBytes(infoB.byteSize) + " · " + delta.label
    };
  }

  var plugin = {
    prepare: function (ctx) {
      var items = Array.isArray(ctx && ctx.items) ? ctx.items : [];
      if (items.length !== 2) {
        return {
          mode: "studio",
          title: t("title", "Image Compare"),
          size: { width: 960, height: 660 },
          initialValues: defaultValues(),
          studioLayout: "split",
          preview: { kind: "banner", tone: "warning", title: t("error.needTwo", "Select exactly two images to compare.") },
          actions: []
        };
      }
      var values = defaultValues();
      var bundle = buildBundle(items, values);
      return {
        mode: "studio",
        title: t("title", "Image Compare"),
        subtitle: items[0].name + " ↔ " + items[1].name,
        size: { width: 1060, height: 700 },
        initialValues: values,
        schema: buildSchema(bundle.first, bundle.second, bundle.infoA, bundle.infoB),
        studioLayout: "split",
        preview: bundle.preview,
        statusBadges: bundle.statusBadges,
        footerSummary: bundle.footerSummary,
        actions: [
          { id: "copy", title: t("action.copy", "Copy Comparison"), systemImage: "doc.on.doc", role: "secondary", closesOnSuccess: false }
        ]
      };
    },
    renderPreview: function (ctx) {
      dirdeck.checkCancelled();
      var items = ctx.items || [];
      if (items.length !== 2) return { preview: { kind: "banner", tone: "warning", title: t("error.needTwo", "Select exactly two images to compare.") } };
      var bundle = buildBundle(items, normalizeValues(ctx.values));
      return { preview: bundle.preview, statusBadges: bundle.statusBadges, footerSummary: bundle.footerSummary };
    },
    handleAction: function (ctx) {
      dirdeck.checkCancelled();
      var items = ctx.items || [];
      if (items.length !== 2) return { ok: false, message: t("error.needTwo", "Select exactly two images to compare."), keepOpen: true };
      var bundle = buildBundle(items, normalizeValues(ctx.values));
      return {
        ok: true,
        message: t("status.copied", "Copied image comparison details."),
        copiedText: bundle.summaryText,
        keepOpen: true
      };
    }
  };

  globalThis.dirdeckPlugin = plugin;
  if (typeof module !== "undefined" && module.exports) module.exports = plugin;
})();
