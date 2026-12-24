const IMAGE_EXTS = new Set(["png", "jpg", "jpeg", "heic", "heif", "webp", "tif", "tiff", "gif", "bmp"]);
const MAX_IMAGES = 500;

function gcd(a, b) {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x || 1;
}

function aspectRatioLabel(w, h) {
  if (!w || !h) return "";
  const g = gcd(w, h);
  const rw = Math.round(w / g);
  const rh = Math.round(h / g);
  if (rw <= 32 && rh <= 32) return rw + ":" + rh;
  return (w / h).toFixed(2) + ":1";
}

function orientationLabel(w, h) {
  if (!w || !h) return "";
  if (w > h) return "Landscape";
  if (h > w) return "Portrait";
  return "Square";
}

function formatBytes(bytes) {
  const n = Number(bytes || 0);
  if (n < 1024) return n + " B";
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + " KB";
  if (n < 1024 * 1024 * 1024) return (n / (1024 * 1024)).toFixed(2) + " MB";
  return (n / (1024 * 1024 * 1024)).toFixed(2) + " GB";
}

function formatExposure(exp) {
  if (typeof exp !== "number" || !isFinite(exp) || exp <= 0) return "";
  if (exp >= 1) return Number(exp.toFixed(2)) + "s";
  const denom = Math.round(1 / exp);
  return denom > 0 ? ("1/" + denom + "s") : (exp.toFixed(4) + "s");
}

function csvCell(raw) {
  if (raw === null || raw === undefined) return "";
  let s = String(raw);
  // Preserve finite signed numbers (e.g. negative GPS longitudes like -122.009000) while
  // neutralizing spreadsheet formula prefixes (=, +, -, @, leading tab/CR) on arbitrary text.
  if (!/^-?\d+(?:\.\d+)?$/.test(s) && (/^[\t\r]/.test(s) || /^[\t\r\n ]*[=+\-@]/.test(s))) {
    s = "'" + s;
  }
  if (/[",\r\n]/.test(s)) {
    return '"' + s.replace(/"/g, '""') + '"';
  }
  return s;
}

function mdCell(raw) {
  if (raw === null || raw === undefined) return "";
  return String(raw).replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
}

function fileExt(entry) {
  if (entry.extension) return String(entry.extension).toLowerCase();
  const name = String(entry.name || "");
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
}

function collectTargets(ctx, includeSubfolders) {
  const targets = [];
  let truncated = false;
  const maxDepth = includeSubfolders ? 6 : 0;

  for (const item of ctx.items) {
    dirdeck.checkCancelled();
    if (targets.length >= MAX_IMAGES) {
      truncated = true;
      break;
    }
    if (!item.isDirectory) {
      const ext = fileExt(item);
      if (IMAGE_EXTS.has(ext)) {
        targets.push({ path: item.path, name: item.name, relativePath: item.name, size: item.size || 0 });
      }
      continue;
    }
    const entries = dirdeck.files.listDirectory(item.path, {
      recursive: Boolean(includeSubfolders),
      maxDepth: maxDepth,
      maxEntries: 4000,
      includeHidden: false,
      ignoreDirs: [".git", "node_modules", ".DS_Store", "__MACOSX", "DerivedData", ".build"]
    });
    if (entries.length >= 4000) {
      truncated = true;
    }
    for (const entry of entries) {
      dirdeck.checkCancelled();
      if (entry.isDirectory) continue;
      if (!IMAGE_EXTS.has(fileExt(entry))) continue;
      if (targets.length >= MAX_IMAGES) {
        truncated = true;
        break;
      }
      const rel = ctx.items.length > 1 ? (item.name + "/" + entry.relativePath) : entry.relativePath;
      targets.push({ path: entry.path, name: entry.name, relativePath: rel, size: entry.size || 0 });
    }
  }
  return { targets, truncated };
}

let cachedScanKey = null;
let cachedScan = null;

function scanImages(ctx, includeSubfolders) {
  const key = (includeSubfolders ? "sub:1|" : "sub:0|") + (ctx.items || []).map(i => i.path || i.name).join("\n");
  if (cachedScanKey === key && cachedScan) return cachedScan;

  const { targets, truncated } = collectTargets(ctx, includeSubfolders);
  const rows = [];
  const skipped = [];
  let totalBytes = 0;
  let exifHits = 0;

  for (const t of targets) {
    dirdeck.checkCancelled();
    try {
      const info = dirdeck.image.info(t.path);
      const byteSize = typeof info.byteSize === "number" ? info.byteSize : t.size;
      totalBytes += byteSize;
      const mp = ((info.width * info.height) / 1000000).toFixed(2);
      const hasExif = Boolean(info.cameraModel || info.cameraMake || info.dateTimeOriginal || info.iso || info.fNumber);
      if (hasExif) exifHits += 1;

      const dpi = (info.dpiWidth && info.dpiHeight)
        ? (Math.round(info.dpiWidth) === Math.round(info.dpiHeight)
            ? String(Math.round(info.dpiWidth))
            : Math.round(info.dpiWidth) + "x" + Math.round(info.dpiHeight))
        : (info.dpiWidth ? String(Math.round(info.dpiWidth))
            : (info.dpiHeight ? String(Math.round(info.dpiHeight)) : ""));

      rows.push({
        name: t.name,
        relativePath: t.relativePath,
        format: String(info.format || "").toUpperCase(),
        width: info.width,
        height: info.height,
        resolution: info.width + "x" + info.height,
        megapixels: mp,
        aspectRatio: aspectRatioLabel(info.width, info.height),
        orientation: orientationLabel(info.width, info.height),
        bytes: byteSize,
        sizeReadable: formatBytes(byteSize),
        colorModel: info.colorModel || "",
        colorProfile: info.colorProfile || "",
        bitDepth: info.depth ? String(info.depth) : "",
        hasAlpha: info.hasAlpha ? "Yes" : "No",
        dpi: dpi,
        frames: info.frameCount || 1,
        cameraMake: info.cameraMake || "",
        cameraModel: info.cameraModel || "",
        lensModel: info.lensModel || "",
        dateTimeOriginal: info.dateTimeOriginal || "",
        focalLength: info.focalLength ? (Number(info.focalLength.toFixed(1)) + "mm") : "",
        aperture: info.fNumber ? ("f/" + Number(info.fNumber.toFixed(1))) : "",
        shutterSpeed: formatExposure(info.exposureTime),
        iso: info.iso ? String(info.iso) : "",
        hasGPS: info.hasGPS ? "Yes" : "No",
        gpsLatitude: typeof info.gpsLatitude === "number" ? info.gpsLatitude.toFixed(6) : "",
        gpsLongitude: typeof info.gpsLongitude === "number" ? info.gpsLongitude.toFixed(6) : ""
      });
    } catch (err) {
      dirdeck.checkCancelled();
      const msg = String((err && err.message) || err || "").toLowerCase();
      if (msg.includes("cancel") || msg.includes("timed out") || msg.includes("timeout")) {
        throw err;
      }
      skipped.push(t.relativePath);
    }
  }

  cachedScanKey = key;
  cachedScan = { rows, skipped, truncated, totalBytes, exifHits };
  return cachedScan;
}

function buildColumns(opts) {
  const cols = [
    ["name", "Name"],
    ["relativePath", "Relative Path"],
    ["format", "Format"],
    ["width", "Width (px)"],
    ["height", "Height (px)"],
    ["resolution", "Resolution"],
    ["megapixels", "Megapixels"],
    ["aspectRatio", "Aspect Ratio"],
    ["orientation", "Orientation"],
    ["sizeReadable", "Size"],
    ["bytes", "Bytes"]
  ];
  if (opts.includeColorPrint) {
    cols.push(
      ["colorModel", "Color Model"],
      ["colorProfile", "Color Profile"],
      ["bitDepth", "Bit Depth"],
      ["hasAlpha", "Alpha"],
      ["dpi", "DPI"],
      ["frames", "Frames"]
    );
  }
  if (opts.includeExif) {
    cols.push(
      ["cameraMake", "Camera Make"],
      ["cameraModel", "Camera Model"],
      ["lensModel", "Lens"],
      ["dateTimeOriginal", "Date Taken"],
      ["focalLength", "Focal Length"],
      ["aperture", "Aperture"],
      ["shutterSpeed", "Shutter"],
      ["iso", "ISO"]
    );
  }
  if (opts.includeGPS) {
    cols.push(
      ["hasGPS", "Has GPS"],
      ["gpsLatitude", "Latitude"],
      ["gpsLongitude", "Longitude"]
    );
  }
  return cols;
}

function buildCSV(scan, opts) {
  const cols = buildColumns(opts);
  const lines = [cols.map(c => csvCell(c[1])).join(",")];
  for (const row of scan.rows) {
    lines.push(cols.map(c => csvCell(row[c[0]])).join(","));
  }
  return lines.join("\r\n") + "\r\n";
}

function buildMarkdown(scan, opts) {
  const cols = [
    ["name", "File"],
    ["format", "Format"],
    ["resolution", "Dimensions"],
    ["aspectRatio", "Ratio"],
    ["sizeReadable", "Size"]
  ];
  if (opts.includeColorPrint) {
    cols.push(["colorProfile", "Profile"], ["dpi", "DPI"], ["hasAlpha", "Alpha"]);
  }
  if (opts.includeExif) {
    cols.push(["cameraModel", "Camera"], ["aperture", "Aperture"], ["iso", "ISO"], ["dateTimeOriginal", "Date"]);
  }
  if (opts.includeGPS) {
    cols.push(["gpsLatitude", "Latitude"], ["gpsLongitude", "Longitude"]);
  }
  const header = "| " + cols.map(c => mdCell(c[1])).join(" | ") + " |";
  const sep = "| " + cols.map(() => "---").join(" | ") + " |";
  const body = scan.rows.map(r => "| " + cols.map(c => mdCell(r[c[0]])).join(" | ") + " |");
  return [header, sep].concat(body).join("\n") + "\n";
}

function readOpts(values) {
  const v = values || {};
  return {
    includeColorPrint: v.includeColorPrint !== false,
    includeExif: v.includeExif !== false,
    includeGPS: Boolean(v.includeGPS),
    includeSubfolders: v.includeSubfolders !== false,
    excelBom: v.excelBom !== false,
    previewFormat: v.previewFormat === "markdown" ? "markdown" : "csv"
  };
}

function makePreview(scan, opts) {
  const text = scan.rows.length === 0
    ? dirdeck.t("empty", "No supported images found in the current selection.")
    : (opts.previewFormat === "markdown" ? buildMarkdown(scan, opts) : buildCSV(scan, opts));

  const stats = [
    { label: dirdeck.t("statImages", "Images"), value: String(scan.rows.length), tone: scan.rows.length > 0 ? "success" : "warning" },
    { label: dirdeck.t("statTotalSize", "Total Size"), value: formatBytes(scan.totalBytes), tone: "info" },
    { label: dirdeck.t("statExif", "With EXIF"), value: String(scan.exifHits), tone: "neutral" }
  ];
  if (scan.skipped.length > 0) {
    stats.push({ label: dirdeck.t("statSkipped", "Skipped"), value: String(scan.skipped.length), tone: "warning" });
  }
  if (scan.truncated) {
    stats.push({ label: dirdeck.t("statCapped", "Limit"), value: MAX_IMAGES + "+", tone: "warning" });
  }
  return {
    kind: "textPreview",
    text: text,
    language: opts.previewFormat === "markdown" ? "markdown" : "text",
    stats: stats,
    copyable: true
  };
}

function defaultExportName(ctx) {
  if (ctx.items.length === 1) {
    const first = ctx.items[0];
    const base = first.isDirectory ? (first.name || "images") : (first.stem || first.name || "images");
    return base + "-specs.csv";
  }
  return "image-specs.csv";
}

globalThis.dirdeckPlugin = {
  prepare(ctx) {
    cachedScanKey = null;
    cachedScan = null;
    const hasDirectory = ctx.items.some(i => i.isDirectory);
    const initialValues = {
      includeColorPrint: true,
      includeExif: true,
      includeGPS: false,
      includeSubfolders: true,
      excelBom: true,
      previewFormat: "csv"
    };
    const opts = readOpts(initialValues);
    const scan = scanImages(ctx, opts.includeSubfolders);

    const metadataFields = [
      { id: "includeColorPrint", kind: "toggle", label: dirdeck.t("includeColorPrint", "Color profile, bit depth, alpha & DPI"), defaultValue: true },
      { id: "includeExif", kind: "toggle", label: dirdeck.t("includeExif", "Camera & EXIF shooting metadata"), defaultValue: true },
      { id: "includeGPS", kind: "toggle", label: dirdeck.t("includeGPS", "Include GPS coordinates (privacy off by default)"), defaultValue: false }
    ];
    if (hasDirectory) {
      metadataFields.push({
        id: "includeSubfolders", kind: "toggle", label: dirdeck.t("includeSubfolders", "Scan subfolders (up to 500 images)"), defaultValue: true
      });
    }

    return {
      mode: "studio",
      title: dirdeck.t("title", "Image Specs Export"),
      subtitle: scan.rows.length + " " + dirdeck.t("imagesUnit", "images") + " · " + formatBytes(scan.totalBytes),
      initialValues: initialValues,
      studioLayout: "split",
      schema: {
        sections: [
          {
            id: "columns",
            title: dirdeck.t("secColumns", "Metadata Columns"),
            fields: metadataFields
          },
          {
            id: "export",
            title: dirdeck.t("secExport", "Export Format"),
            fields: [
              {
                id: "previewFormat",
                kind: "segmented",
                label: dirdeck.t("previewFormat", "Preview Mode"),
                options: [
                  { value: "csv", label: "CSV" },
                  { value: "markdown", label: "Markdown" }
                ],
                defaultValue: "csv"
              },
              {
                id: "excelBom",
                kind: "toggle",
                label: dirdeck.t("excelBom", "Excel UTF-8 BOM (prevents garbled Chinese)"),
                defaultValue: true
              }
            ]
          }
        ]
      },
      preview: makePreview(scan, opts),
      actions: [
        { id: "copyMd", title: dirdeck.t("copyMd", "Copy Table"), systemImage: "tablecells", role: "secondary", closesOnSuccess: false },
        { id: "copyCsv", title: dirdeck.t("copyCsv", "Copy CSV"), systemImage: "doc.on.doc", role: "secondary", closesOnSuccess: false },
        { id: "save", title: dirdeck.t("exportCsv", "Export CSV"), systemImage: "square.and.arrow.down", role: "primary", closesOnSuccess: true }
      ]
    };
  },

  renderPreview(ctx) {
    const opts = readOpts(ctx.values);
    const scan = scanImages(ctx, opts.includeSubfolders);
    return { preview: makePreview(scan, opts) };
  },

  handleAction(ctx) {
    const opts = readOpts(ctx.values);
    const scan = scanImages(ctx, opts.includeSubfolders);
    if (scan.rows.length === 0) {
      throw new Error(dirdeck.t("empty", "No supported images found in the current selection."));
    }
    if (ctx.actionId === "copyCsv") {
      return {
        ok: true,
        copiedText: buildCSV(scan, opts),
        message: dirdeck.t("copiedCsv", "Copied CSV to clipboard."),
        keepOpen: true
      };
    }
    if (ctx.actionId === "copyMd") {
      return {
        ok: true,
        copiedText: buildMarkdown(scan, opts),
        message: dirdeck.t("copiedMd", "Copied Markdown table to clipboard."),
        keepOpen: true
      };
    }
    const csvText = (opts.excelBom ? "\uFEFF" : "") + buildCSV(scan, opts);
    const fileName = defaultExportName(ctx);
    const staged = dirdeck.files.writeStagedText("image-specs.csv", csvText);
    return {
      ok: true,
      message: dirdeck.t("exported", "Exported CSV:") + " " + fileName,
      outputs: [{ stagedPath: staged.stagedPath, targetName: fileName }],
      keepOpen: false
    };
  }
};
