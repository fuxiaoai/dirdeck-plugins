"use strict";

(function () {
  var STORAGE_KEY = "beautifier.preferences.v1";
  var MAX_CANVAS_EDGE = 4096;
  var MAX_CANVAS_PIXELS = 48000000;

  var GRADIENT_PRESETS = {
    sunset: {
      colors: ["#FF6B6B", "#F97316", "#A855F7"],
      angle: 135,
      isLight: false
    },
    ocean: {
      colors: ["#0EA5E9", "#2563EB", "#312E81"],
      angle: 135,
      isLight: false
    },
    aurora: {
      colors: ["#10B981", "#06B6D4", "#6366F1"],
      angle: 135,
      isLight: false
    },
    midnight: {
      colors: ["#0F172A", "#1E293B", "#334155"],
      angle: 135,
      isLight: false
    },
    peach: {
      colors: ["#FDA4AF", "#FDBA74", "#FDE68A"],
      angle: 135,
      isLight: true
    },
    minimal: {
      colors: ["#F1F5F9", "#E2E8F0", "#CBD5E1"],
      angle: 135,
      isLight: true
    },
    slate: {
      colors: ["#334155", "#1E293B", "#0F172A"],
      angle: 135,
      isLight: false
    }
  };

  var ASPECT_RATIOS = {
    "auto": null,
    "16:9": 16 / 9,
    "4:3": 4 / 3,
    "1:1": 1,
    "3:4": 3 / 4
  };

  var OUTPUT_FORMATS = {
    png: { format: "png", ext: "png", label: "PNG", quality: 1.0 },
    jpg: { format: "jpg", ext: "jpg", label: "JPEG", quality: 0.92 },
    heic: { format: "heic", ext: "heic", label: "HEIC", quality: 0.92 }
  };

  // Session-scoped metadata cache so slider drags avoid repeated disk stat/header reads.
  var imageInfoCache = Object.create(null);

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

  function clamp(num, min, max) {
    if (typeof num !== "number" || !isFinite(num)) return min;
    if (num < min) return min;
    if (num > max) return max;
    return num;
  }

  function normalizeHex(raw, fallback) {
    if (typeof raw !== "string") return fallback;
    var s = raw.trim();
    if (/^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(s)) {
      return s.toUpperCase();
    }
    if (/^#[0-9a-fA-F]{3}$/.test(s)) {
      return (
        "#" +
        s[1] + s[1] +
        s[2] + s[2] +
        s[3] + s[3]
      ).toUpperCase();
    }
    return fallback;
  }

  function isLightHexColor(hex) {
    var clean = normalizeHex(hex, "#4F46E5");
    var r = parseInt(clean.slice(1, 3), 16);
    var g = parseInt(clean.slice(3, 5), 16);
    var b = parseInt(clean.slice(5, 7), 16);
    var luminance = 0.299 * r + 0.587 * g + 0.114 * b;
    return luminance > 175;
  }

  function defaultValues(ctx) {
    var defaultWindowStyle = ctx && ctx.appearance === "light" ? "light" : "dark";
    return {
      backgroundPreset: "sunset",
      customColor: "#4F46E5",
      aspectRatio: "auto",
      padding: 64,
      cornerRadius: 14,
      shadow: "soft",
      windowChrome: true,
      windowStyle: defaultWindowStyle,
      watermark: "",
      outputFormat: "png"
    };
  }

  function normalizeValues(raw, ctx) {
    var base = defaultValues(ctx);
    var src = raw && typeof raw === "object" ? raw : {};

    var preset = typeof src.backgroundPreset === "string" ? src.backgroundPreset : base.backgroundPreset;
    if (preset !== "custom" && !Object.prototype.hasOwnProperty.call(GRADIENT_PRESETS, preset)) {
      preset = base.backgroundPreset;
    }

    var aspectRatio = typeof src.aspectRatio === "string" && Object.prototype.hasOwnProperty.call(ASPECT_RATIOS, src.aspectRatio)
      ? src.aspectRatio
      : base.aspectRatio;

    var shadow = (src.shadow === "none" || src.shadow === "soft" || src.shadow === "dramatic")
      ? src.shadow
      : base.shadow;

    var windowStyle = (src.windowStyle === "dark" || src.windowStyle === "light")
      ? src.windowStyle
      : base.windowStyle;

    var outputFormat = typeof src.outputFormat === "string" && Object.prototype.hasOwnProperty.call(OUTPUT_FORMATS, src.outputFormat)
      ? src.outputFormat
      : base.outputFormat;

    return {
      backgroundPreset: preset,
      customColor: normalizeHex(src.customColor, base.customColor),
      aspectRatio: aspectRatio,
      padding: Math.round(clamp(Number(src.padding !== undefined ? src.padding : base.padding), 16, 160)),
      cornerRadius: Math.round(clamp(Number(src.cornerRadius !== undefined ? src.cornerRadius : base.cornerRadius), 0, 40)),
      shadow: shadow,
      windowChrome: typeof src.windowChrome === "boolean" ? src.windowChrome : base.windowChrome,
      windowStyle: windowStyle,
      watermark: typeof src.watermark === "string" ? src.watermark.slice(0, 80) : base.watermark,
      outputFormat: outputFormat
    };
  }

  function loadPersistedValues(ctx) {
    var base = defaultValues(ctx);
    try {
      if (dirdeck.storage && typeof dirdeck.storage.get === "function") {
        var saved = dirdeck.storage.get(STORAGE_KEY);
        if (saved && typeof saved === "object") {
          return normalizeValues(saved, ctx);
        }
      }
    } catch (err) {
      safeLog("warn", "Failed to load saved beautifier preferences: " + String(err));
    }
    return base;
  }

  function persistValues(values) {
    try {
      if (dirdeck.storage && typeof dirdeck.storage.set === "function") {
        dirdeck.storage.set(STORAGE_KEY, {
          backgroundPreset: values.backgroundPreset,
          customColor: values.customColor,
          aspectRatio: values.aspectRatio,
          padding: values.padding,
          cornerRadius: values.cornerRadius,
          shadow: values.shadow,
          windowChrome: values.windowChrome,
          windowStyle: values.windowStyle,
          watermark: values.watermark,
          outputFormat: values.outputFormat
        });
      }
    } catch (err) {
      safeLog("warn", "Failed to save beautifier preferences: " + String(err));
    }
  }

  function safeLog(level, message) {
    try {
      if (dirdeck && typeof dirdeck.log === "function") {
        dirdeck.log(level, message);
      }
    } catch (_) {
      // Never fail rendering due to logging.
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

  function getImageInfo(item) {
    if (!item || !item.path) {
      return { width: 1280, height: 800, format: "png", hasAlpha: false, byteSize: 0 };
    }
    if (Object.prototype.hasOwnProperty.call(imageInfoCache, item.path)) {
      return imageInfoCache[item.path];
    }
    var info = null;
    try {
      info = dirdeck.image.info(item.path);
    } catch (err) {
      safeLog("warn", "Could not read image metadata for " + item.name + ": " + String(err));
    }
    var normalized = {
      width: info && info.width > 0 ? Math.round(info.width) : 1280,
      height: info && info.height > 0 ? Math.round(info.height) : 800,
      format: info && info.format ? String(info.format) : "png",
      hasAlpha: Boolean(info && info.hasAlpha),
      byteSize: info && info.byteSize ? Number(info.byteSize) : 0
    };
    imageInfoCache[item.path] = normalized;
    return normalized;
  }

  function buildBackgroundSpec(values) {
    if (values.backgroundPreset === "custom") {
      var color = normalizeHex(values.customColor, "#4F46E5");
      return {
        background: {
          kind: "solid",
          color: color
        },
        isLight: isLightHexColor(color)
      };
    }

    var preset = GRADIENT_PRESETS[values.backgroundPreset] || GRADIENT_PRESETS.sunset;
    return {
      background: {
        kind: "linearGradient",
        colors: preset.colors.slice(),
        angle: preset.angle
      },
      isLight: preset.isLight
    };
  }

  function buildShadowSpec(shadowMode, scaleFactor) {
    if (shadowMode === "none") {
      return null;
    }
    if (shadowMode === "dramatic") {
      return {
        color: "#0000008C",
        radius: Math.max(8, Math.round(52 * scaleFactor)),
        dx: 0,
        dy: Math.max(4, Math.round(26 * scaleFactor))
      };
    }
    return {
      color: "#00000055",
      radius: Math.max(6, Math.round(28 * scaleFactor)),
      dx: 0,
      dy: Math.max(3, Math.round(14 * scaleFactor))
    };
  }

  function buildCanvasSpec(item, values) {
    var info = getImageInfo(item);
    var imgW = Math.max(1, info.width);
    var imgH = Math.max(1, info.height);

    // Keep exact 1:1 pixel spacing for standard screenshots (<= 1400 px),
    // and smoothly scale padding/titlebar/radius proportionally for 2x/3x Retina captures.
    var uiScale = Math.max(1.0, Math.min(2.2, Math.max(imgW, imgH) / 1400));

    var pad = Math.round(values.padding * uiScale);
    var titlebarH = values.windowChrome ? Math.round(38 * uiScale) : 0;
    var watermarkText = values.watermark.trim();
    var hasWatermark = watermarkText.length > 0;
    var extraBottomForWatermark = hasWatermark && pad < Math.round(44 * uiScale)
      ? Math.round(28 * uiScale)
      : 0;

    var frameW = imgW;
    var frameH = imgH + titlebarH;

    var minCanvasW = frameW + pad * 2;
    var minCanvasH = frameH + pad * 2 + extraBottomForWatermark;

    var canvasW = minCanvasW;
    var canvasH = minCanvasH;
    var targetRatio = ASPECT_RATIOS[values.aspectRatio];
    if (targetRatio) {
      if (minCanvasW / minCanvasH < targetRatio) {
        canvasH = minCanvasH;
        canvasW = Math.round(canvasH * targetRatio);
      } else {
        canvasW = minCanvasW;
        canvasH = Math.round(canvasW / targetRatio);
      }
    }

    // Center the framed screenshot inside the canvas, preserving bottom breathing room for watermark.
    var frameX = Math.round((canvasW - frameW) / 2);
    var frameY = Math.round((canvasH - extraBottomForWatermark - frameH) / 2);
    var radius = Math.round(values.cornerRadius * uiScale);

    // Guard against exceeding CoreGraphics hard resolution / megapixel budgets on ultra-wide panoramas.
    var downscale = 1.0;
    var maxEdge = Math.max(canvasW, canvasH);
    if (maxEdge > MAX_CANVAS_EDGE) {
      downscale = Math.min(downscale, MAX_CANVAS_EDGE / maxEdge);
    }
    if (canvasW * canvasH * downscale * downscale > MAX_CANVAS_PIXELS) {
      downscale = Math.min(downscale, Math.sqrt(MAX_CANVAS_PIXELS / (canvasW * canvasH)));
    }

    if (downscale < 1.0) {
      canvasW = Math.max(64, Math.round(canvasW * downscale));
      canvasH = Math.max(64, Math.round(canvasH * downscale));
      frameW = Math.max(32, Math.round(frameW * downscale));
      frameH = Math.max(32, Math.round(frameH * downscale));
      frameX = Math.round(frameX * downscale);
      frameY = Math.round(frameY * downscale);
      titlebarH = values.windowChrome ? Math.max(16, Math.round(titlebarH * downscale)) : 0;
      radius = Math.round(radius * downscale);
      pad = Math.round(pad * downscale);
    }

    var effectiveScale = uiScale * downscale;
    var bgInfo = buildBackgroundSpec(values);
    var shadowSpec = buildShadowSpec(values.shadow, effectiveScale);
    var layers = [];

    if (values.windowChrome) {
      var chromeLayer = {
        kind: "windowChrome",
        x: frameX,
        y: frameY,
        width: frameW,
        height: frameH,
        titlebarHeight: titlebarH,
        cornerRadius: radius,
        style: values.windowStyle,
        title: item.name || "Screenshot",
        showTrafficLights: true
      };
      if (shadowSpec) {
        chromeLayer.shadow = shadowSpec;
      }
      layers.push(chromeLayer);

      layers.push({
        kind: "roundedImage",
        path: item.path,
        x: frameX,
        y: frameY + titlebarH,
        width: frameW,
        height: Math.max(1, frameH - titlebarH),
        cornerRadius: 0,
        topCornerRadius: 0,
        bottomCornerRadius: radius,
        contentMode: "fit"
      });
    } else {
      var imageLayer = {
        kind: "roundedImage",
        path: item.path,
        x: frameX,
        y: frameY,
        width: frameW,
        height: frameH,
        cornerRadius: radius,
        contentMode: "fit",
        stroke: {
          color: bgInfo.isLight ? "#00000018" : "#FFFFFF26",
          width: Math.max(1, Math.round(1 * effectiveScale))
        }
      };
      if (shadowSpec) {
        imageLayer.shadow = shadowSpec;
      }
      layers.push(imageLayer);
    }

    if (hasWatermark) {
      var fontSize = Math.max(12, Math.round(15 * effectiveScale));
      var textHeight = Math.max(20, Math.round(28 * effectiveScale));
      var sideInset = Math.max(16, Math.round(pad * 0.6));
      var bottomAreaTop = frameY + frameH;
      var availableBottom = Math.max(0, canvasH - bottomAreaTop);
      var textY = availableBottom >= textHeight + 8
        ? Math.round(bottomAreaTop + (availableBottom - textHeight) / 2)
        : Math.max(8, canvasH - textHeight - Math.round(10 * effectiveScale));

      layers.push({
        kind: "text",
        text: watermarkText,
        x: sideInset,
        y: textY,
        width: Math.max(80, canvasW - sideInset * 2),
        height: textHeight,
        fontSize: fontSize,
        fontWeight: "semibold",
        fontFamily: "system",
        color: bgInfo.isLight ? "#0F172AB8" : "#FFFFFFCC",
        alignment: "right",
        maxLines: 1,
        opacity: 0.88,
        rotation: 0
      });
    }

    var fmtInfo = OUTPUT_FORMATS[values.outputFormat] || OUTPUT_FORMATS.png;
    var stem = (item && item.stem) ? item.stem : "screenshot";

    return {
      width: canvasW,
      height: canvasH,
      scale: 1,
      outputFormat: fmtInfo.format,
      quality: fmtInfo.quality,
      outputFileName: stem + "-beautified." + fmtInfo.ext,
      background: bgInfo.background,
      layers: layers
    };
  }

  function buildSchema() {
    return {
      sections: [
        {
          id: "canvas",
          title: t("section.canvas", "Background & Canvas"),
          fields: [
            {
              id: "backgroundPreset",
              kind: "colorSwatch",
              label: t("field.backgroundPreset", "Background"),
              options: [
                { value: "sunset", label: t("preset.sunset", "Sunset"), swatchColors: GRADIENT_PRESETS.sunset.colors },
                { value: "ocean", label: t("preset.ocean", "Ocean"), swatchColors: GRADIENT_PRESETS.ocean.colors },
                { value: "aurora", label: t("preset.aurora", "Aurora"), swatchColors: GRADIENT_PRESETS.aurora.colors },
                { value: "midnight", label: t("preset.midnight", "Midnight"), swatchColors: GRADIENT_PRESETS.midnight.colors },
                { value: "peach", label: t("preset.peach", "Peach"), swatchColors: GRADIENT_PRESETS.peach.colors },
                { value: "minimal", label: t("preset.minimal", "Minimal"), swatchColors: GRADIENT_PRESETS.minimal.colors },
                { value: "custom", label: t("preset.custom", "Custom"), swatchColors: ["#4F46E5", "#EC4899"] }
              ],
              defaultValue: "sunset"
            },
            {
              id: "customColor",
              kind: "colorPicker",
              label: t("field.customColor", "Custom Color"),
              defaultValue: "#4F46E5",
              visibleWhen: { field: "backgroundPreset", equals: "custom" }
            },
            {
              id: "aspectRatio",
              kind: "segmented",
              label: t("field.aspectRatio", "Aspect Ratio"),
              options: [
                { value: "auto", label: t("ratio.auto", "Auto") },
                { value: "16:9", label: "16:9" },
                { value: "4:3", label: "4:3" },
                { value: "1:1", label: "1:1" },
                { value: "3:4", label: "3:4" }
              ],
              defaultValue: "auto"
            },
            {
              id: "padding",
              kind: "slider",
              label: t("field.padding", "Padding"),
              min: 16,
              max: 160,
              step: 4,
              unit: "px",
              defaultValue: 64
            }
          ]
        },
        {
          id: "frame",
          title: t("section.frame", "Frame & Chrome"),
          fields: [
            {
              id: "cornerRadius",
              kind: "slider",
              label: t("field.cornerRadius", "Corner Radius"),
              min: 0,
              max: 40,
              step: 2,
              unit: "px",
              defaultValue: 14
            },
            {
              id: "shadow",
              kind: "segmented",
              label: t("field.shadow", "Shadow"),
              options: [
                { value: "none", label: t("shadow.none", "None") },
                { value: "soft", label: t("shadow.soft", "Soft") },
                { value: "dramatic", label: t("shadow.dramatic", "Dramatic") }
              ],
              defaultValue: "soft"
            },
            {
              id: "windowChrome",
              kind: "toggle",
              label: t("field.windowChrome", "macOS Window Frame"),
              help: t("field.windowChrome.help", "Adds a macOS titlebar with traffic lights above the image."),
              defaultValue: true
            },
            {
              id: "windowStyle",
              kind: "segmented",
              label: t("field.windowStyle", "Titlebar Style"),
              options: [
                { value: "dark", label: t("windowStyle.dark", "Dark") },
                { value: "light", label: t("windowStyle.light", "Light") }
              ],
              defaultValue: "dark",
              visibleWhen: { field: "windowChrome", equals: true }
            }
          ]
        },
        {
          id: "export",
          title: t("section.export", "Watermark & Export"),
          fields: [
            {
              id: "watermark",
              kind: "text",
              label: t("field.watermark", "Corner Watermark"),
              placeholder: t("field.watermark.placeholder", "Optional subtle label (e.g. DirDeck)"),
              defaultValue: ""
            },
            {
              id: "outputFormat",
              kind: "segmented",
              label: t("field.outputFormat", "Output Format"),
              options: [
                { value: "png", label: "PNG" },
                { value: "jpg", label: "JPEG" },
                { value: "heic", label: "HEIC" }
              ],
              defaultValue: "png"
            }
          ]
        }
      ]
    };
  }

  function buildPreviewBundle(items, values) {
    var firstItem = items[0];
    var canvasSpec = buildCanvasSpec(firstItem, values);
    var fmtInfo = OUTPUT_FORMATS[values.outputFormat] || OUTPUT_FORMATS.png;

    var presetLabel = values.backgroundPreset === "custom"
      ? t("preset.custom", "Custom")
      : t("preset." + values.backgroundPreset, values.backgroundPreset);
    var ratioLabel = values.aspectRatio === "auto"
      ? t("ratio.auto", "Auto")
      : values.aspectRatio;

    var caption = items.length > 1
      ? fmt(t("caption.batch", "Preview 1/{count}: {name}"), {
          count: items.length,
          name: firstItem.name
        })
      : fmt(t("caption.single", "{name}"), {
          name: firstItem.name
        });

    var statusBadges = [
      {
        label: t("badge.format", "Format"),
        value: fmtInfo.label,
        tone: "info"
      }
    ];
    if (items.length > 1) {
      statusBadges.push({
        label: t("badge.batch", "Batch"),
        value: String(items.length),
        tone: "neutral"
      });
    }

    var footerSummary = items.length > 1
      ? fmt(t("footer.batch", "Batch: {count} images · {format}"), {
          count: items.length,
          format: fmtInfo.label
        })
      : fmt(t("footer.single", "{preset} · {ratio} · {format}"), {
          preset: presetLabel,
          ratio: ratioLabel,
          format: fmtInfo.label
        });

    return {
      preview: {
        kind: "canvasPreview",
        canvas: canvasSpec,
        caption: caption,
        checkerboard: false
      },
      statusBadges: statusBadges,
      footerSummary: footerSummary
    };
  }

  var plugin = {
    prepare: function (ctx) {
      var items = Array.isArray(ctx && ctx.items) ? ctx.items : [];
      if (items.length === 0) {
        return {
          mode: "studio",
          title: t("title", "Screenshot Beautifier"),
          subtitle: null,
          size: { width: 980, height: 680 },
          initialValues: defaultValues(ctx),
          schema: buildSchema(),
          studioLayout: "split",
          preview: {
            kind: "banner",
            tone: "warning",
            title: t("error.noImages", "Select at least one image to beautify."),
            message: null
          },
          statusBadges: [],
          footerSummary: null,
          actions: []
        };
      }

      var values = loadPersistedValues(ctx);
      var bundle = buildPreviewBundle(items, values);
      var firstItem = items[0];
      var subtitle = items.length > 1
        ? fmt(t("subtitle.batch", "{count} images selected · Previewing {name}"), {
            count: items.length,
            name: firstItem.name
          })
        : fmt(t("subtitle.single", "{name}"), { name: firstItem.name });

      var exportTitle = items.length > 1
        ? fmt(t("action.exportBatch", "Export {count} Images"), { count: items.length })
        : t("action.export", "Export");

      return {
        mode: "studio",
        title: t("title", "Screenshot Beautifier"),
        subtitle: subtitle,
        size: { width: 980, height: 680 },
        initialValues: values,
        schema: buildSchema(),
        studioLayout: "split",
        preview: bundle.preview,
        statusBadges: bundle.statusBadges,
        footerSummary: bundle.footerSummary,
        actions: [
          {
            id: "copy",
            title: t("action.copy", "Copy Image"),
            systemImage: "doc.on.doc",
            role: "secondary",
            closesOnSuccess: false
          },
          {
            id: "export",
            title: exportTitle,
            systemImage: "square.and.arrow.down",
            role: "primary",
            closesOnSuccess: true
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
            title: t("error.noImages", "Select at least one image to beautify."),
            message: null
          },
          statusBadges: [],
          footerSummary: null
        };
      }
      var values = normalizeValues(ctx.values, ctx);
      return buildPreviewBundle(items, values);
    },

    handleAction: function (ctx) {
      dirdeck.checkCancelled();
      var items = Array.isArray(ctx && ctx.items) ? ctx.items : [];
      if (items.length === 0) {
        return {
          ok: false,
          message: t("error.noImages", "Select at least one image to beautify."),
          keepOpen: true
        };
      }

      var values = normalizeValues(ctx.values, ctx);
      persistValues(values);

      if (ctx.actionId === "copy") {
        var firstSpec = buildCanvasSpec(items[0], values);
        safeProgress(0, 1, fmt(t("progress.rendering", "Rendering {index}/{total}: {name}"), {
          index: 1,
          total: 1,
          name: items[0].name
        }));
        var renderedCopy = dirdeck.canvas.render(firstSpec);
        safeProgress(1, 1, items[0].name);
        safeLog("info", "Rendered beautified image for clipboard (" + renderedCopy.width + "x" + renderedCopy.height + ")");
        return {
          ok: true,
          message: t("status.copiedImage", "Copied beautified image to clipboard."),
          copiedImageStagedPath: renderedCopy.stagedPath,
          keepOpen: true
        };
      }

      // Default / "export" action: batch render all selected screenshots.
      var outputs = [];
      for (var i = 0; i < items.length; i++) {
        dirdeck.checkCancelled();
        var item = items[i];
        safeProgress(i, items.length, fmt(t("progress.rendering", "Rendering {index}/{total}: {name}"), {
          index: i + 1,
          total: items.length,
          name: item.name
        }));
        var spec = buildCanvasSpec(item, values);
        var rendered = dirdeck.canvas.render(spec);
        outputs.push({
          stagedPath: rendered.stagedPath,
          targetName: spec.outputFileName
        });
      }
      safeProgress(items.length, items.length, "");

      safeLog("info", "Exported " + outputs.length + " beautified image(s) as " + values.outputFormat.toUpperCase());

      var doneMessage = outputs.length === 1
        ? fmt(t("status.exportedSingle", "Exported {name}."), { name: outputs[0].targetName })
        : fmt(t("status.exportedBatch", "Exported {count} beautified images."), { count: outputs.length });

      return {
        ok: true,
        message: doneMessage,
        outputs: outputs,
        keepOpen: false
      };
    }
  };

  globalThis.dirdeckPlugin = plugin;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = plugin;
  }
})();
