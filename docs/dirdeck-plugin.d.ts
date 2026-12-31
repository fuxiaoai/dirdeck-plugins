// DirDeck Official Plugin Platform TypeScript Definitions (schemaVersion: 1)
// Source of truth: synced 1:1 with DirDeck Core Swift runtime (PluginWire, PluginManifest,
// PluginUIModels, PluginToolboxBridge, PluginDocumentLayoutAndOCR, PluginCanvasModels, PluginNetworkClient).
// Reference in JS/TS editors with: /// <reference path="./dirdeck-plugin.d.ts" />

// ============================================================================
// 1. Manifest & Permissions (manifest.json, schemaVersion: 1)
// ============================================================================

export type PluginCategory = "media" | "text" | "files" | "dev" | "utility";

export type PluginPermission =
  | "files.read"
  | "files.write"
  | "files.organize"
  | "files.modify"
  | "workspace.pick"
  | "image.read"
  | "canvas.render"
  | "hash"
  | "clipboard.read"
  | "clipboard.write"
  | "storage"
  | "secrets"
  | "network";

export type PluginSelectionTarget = "files" | "directories" | "any";
export type PluginPresentationMode = "instant" | "form" | "studio";
export type PluginStudioLayout = "split" | "stack" | "tabs";
export type PluginTone = "neutral" | "info" | "success" | "warning" | "error";

export interface PluginNetworkPolicy {
  /** Allow calling HTTPS domains entered by the user in a settingsSchema field of kind "endpoint". */
  allowUserConfiguredEndpoint?: boolean;
  /** Allow calling user-configured localhost / 127.0.0.1 / ::1 with explicit port (e.g. Ollama, LM Studio). */
  allowUserLoopback?: boolean;
}

export interface PluginPreviewContribution {
  id: string;
  /** 1..32 lowercase extensions without leading dot (e.g. ["ofd", "dxf"]). */
  extensions: string[];
  /** -100..100, default 0. */
  priority?: number;
  /** 1..64 MiB, default 32. */
  maxFileMb?: number;
}

export interface PluginContributions {
  /** At most 8 stateless file preview providers; requires "files.read" permission. */
  previews?: PluginPreviewContribution[];
}

export interface PluginSelectionMatch {
  target?: PluginSelectionTarget;
  anyFile?: boolean;
  extensions?: string[];
  fileNames?: string[];
  /** Directory context must contain at least one of these regular files (<= 16). */
  markerFiles?: string[];
  /** Directory context must contain at least one of these subdirectories (<= 16). */
  markerDirectories?: string[];
  /** 0..1000 (0 enables running on empty folder background). */
  minSelection?: number;
  /** max(minSelection, 1)..1000. */
  maxSelection?: number;
}

export interface PluginWindowSize {
  /** Clamped to 420..1240. */
  width: number;
  /** Clamped to 320..860. */
  height: number;
}

export interface PluginCommandManifest {
  id: string;
  /** Optional submenu / studio command switcher group ID (<= 64 chars). */
  group?: string | null;
  title: string;
  localizedTitle?: Record<string, string>;
  subtitle?: string | null;
  localizedSubtitle?: Record<string, string>;
  icon?: string;
  /** Optional relative monochrome static .svg path (<= 32 KiB). */
  iconFile?: string | null;
  presentation?: PluginPresentationMode;
  windowSize?: PluginWindowSize | null;
  /** Allow dropping additional files directly onto the open plugin window. */
  acceptsDroppedFiles?: boolean;
  match?: PluginSelectionMatch;
}

export interface PluginManifest {
  schemaVersion: 1;
  id: string;
  name: string;
  localizedName?: Record<string, string>;
  /** 3-part SemVer (major.minor.patch). */
  version: string;
  author?: string;
  summary: string;
  localizedSummary?: Record<string, string>;
  category?: PluginCategory;
  icon?: string;
  iconFile?: string | null;
  /** Optional monochrome static .svg path for context menu & Top Action Bar (<= 32 KiB). */
  menuIconFile?: string | null;
  /** Catalog preview image (640x640 metadata-free PNG, not bundled in .ddplugin). */
  previewFile?: string | null;
  tags?: string[];
  entry?: string;
  permissions?: PluginPermission[];
  allowedDomains?: string[];
  networkPolicy?: PluginNetworkPolicy | null;
  /** 5..300 seconds (default 30). */
  timeoutSeconds?: number | null;
  settingsSchema?: PluginFormSchema | null;
  contributions?: PluginContributions | null;
  commands?: PluginCommandManifest[];
}

// ============================================================================
// 2. Declarative Form Schema (16 Native Field Kinds)
// ============================================================================

export type PluginFieldKind =
  | "segmented"
  | "select"
  | "slider"
  | "toggle"
  | "text"
  | "multiline"
  | "number"
  | "colorSwatch"
  | "colorPicker"
  | "stepper"
  | "note"
  | "button"
  | "password"
  | "chips"
  | "pathPicker"
  | "endpoint";

export interface PluginFieldOption {
  value: string;
  label: string;
  swatchColors?: string[];
}

export interface PluginVisibilityCondition {
  field: string;
  equals?: unknown;
  notEquals?: unknown;
  inValues?: unknown[];
}

export interface PluginFormField {
  id: string;
  kind: PluginFieldKind;
  label: string;
  help?: string;
  placeholder?: string;
  options?: PluginFieldOption[];
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  required?: boolean;
  defaultValue?: unknown;
  visibleWhen?: PluginVisibilityCondition;
  /** For kind="button": actionId dispatched to handleAction(ctx). */
  actionId?: string;
  /** Optional SF Symbol name (used on kind="button"). */
  systemImage?: string;
  /** For kind="password": automatically synced to macOS Keychain via secrets store. */
  bindSecretKey?: string;
  /** For kind="pathPicker": "directory" | "file" | "files". */
  pickerMode?: "directory" | "file" | "files";
  /** For kind="pathPicker": allowed file extensions without leading dot. */
  allowedExtensions?: string[];
  /** For kind="endpoint": whether http(s)://127.0.0.1:<port> or localhost:<port> is permitted. */
  allowsLoopback?: boolean;
}

export interface PluginFormSection {
  id: string;
  title?: string;
  description?: string;
  fields: PluginFormField[];
}

export interface PluginFormSchema {
  sections: PluginFormSection[];
}

// ============================================================================
// 3. Native Preview Specs (9 Kinds) & Interactive State
// ============================================================================

export interface PluginBadgeSpec {
  label: string;
  value: string;
  tone?: PluginTone;
}

export interface PluginKVRow {
  key: string;
  value: string;
  copyable?: boolean;
}

export interface PluginTableColumn {
  id: string;
  title: string;
  width?: number;
  editable?: boolean;
  monospace?: boolean;
}

export interface PluginTableRowAction {
  id: string;
  systemImage: string;
  tooltip?: string;
}

export interface PluginTableRow {
  id: string;
  sourcePath?: string;
  cells?: Record<string, string>;
  /** Used by style="diffCard": original name/path (red '-' row). */
  fromLabel?: string;
  /** Used by style="diffCard": proposed name/path (green '+' row, inline-editable if editable=true). */
  toLabel?: string;
  subtitle?: string;
  badge?: string;
  tone?: PluginTone;
  checked?: boolean;
  editable?: boolean;
  /** Native per-row icon buttons; clicking fires handleAction({ actionId, eventPayload: { rowId, sourcePath } }). */
  rowActions?: PluginTableRowAction[];
}

/** Shape stored by host inside ctx.values[spec.stateKey] for interactive tables. */
export interface PluginTableStateValue {
  checkedIds: string[];
  /** For style="diffCard", edited target label is stored under edits[rowId].toLabel or edits[rowId][editableColumn]. */
  edits: Record<string, Record<string, string>>;
}

export interface PluginTablePreviewSpec {
  kind: "table";
  stateKey?: string; // default "tableState"
  style?: "table" | "diffCard"; // default "table"
  columns?: PluginTableColumn[];
  rows: PluginTableRow[];
  checkable?: boolean; // default true
  editableColumn?: string;
  showFilterBar?: boolean; // default true
  searchable?: boolean; // default false
  validateFilenames?: boolean; // default false
  emptyTitle?: string;
  headerHint?: string;
}

export interface PluginGalleryItem {
  id: string;
  path: string;
  title: string;
  subtitle?: string;
  badge?: string;
  tone?: PluginTone;
  checked?: boolean;
}

export interface PluginGalleryPreviewSpec {
  kind: "gallery";
  stateKey?: string; // default "galleryState"
  items: PluginGalleryItem[];
  checkable?: boolean; // default true
  columns?: number;
  emptyTitle?: string;
}

export interface PluginDiffViewerSpec {
  kind: "diffViewer";
  beforeText: string;
  afterText: string;
  beforeTitle?: string;
  afterTitle?: string;
  language?: string;
  mode?: "sideBySide" | "unified"; // default "sideBySide"
}

export interface PluginImageOverlay {
  /** Normalized 0..1 top-left coordinates. */
  x: number;
  y: number;
  width: number;
  height: number;
  label?: string;
  color?: string;
}

export interface PluginZoomImageSpec {
  kind: "zoomImage";
  path: string;
  caption?: string;
  overlays?: PluginImageOverlay[];
}

export type PluginPreviewSpec =
  | { kind: "canvasPreview"; canvas: PluginCanvasSpec; caption?: string; checkerboard?: boolean }
  | {
      kind: "imageCompare";
      beforePath: string;
      afterPath: string;
      beforeLabel?: string;
      afterLabel?: string;
      initialMode?: "curtain" | "opacity" | "sideBySide" | "difference";
    }
  | { kind: "textPreview"; text: string; language?: string; stats?: PluginBadgeSpec[]; copyable?: boolean }
  | { kind: "kvList"; rows: PluginKVRow[]; copyAllText?: string }
  | { kind: "banner"; tone?: PluginTone; title: string; message?: string }
  | PluginTablePreviewSpec
  | PluginGalleryPreviewSpec
  | PluginDiffViewerSpec
  | PluginZoomImageSpec;

export interface PluginFooterAction {
  id: string;
  title: string;
  systemImage?: string;
  role?: "primary" | "secondary" | "destructive";
  closesOnSuccess?: boolean;
  /** Bind live count badge from checked table/gallery rows (e.g. "checkedRows"). */
  countBinding?: "checkedRows";
  disabledWhenEmptySelection?: boolean;
}

export interface PluginResultViewSpec {
  title: string;
  subtitle?: string;
  tone?: PluginTone;
  rows?: PluginKVRow[];
  copyAllText?: string;
}

// ============================================================================
// 4. Native CoreGraphics Canvas v2 Spec (9 Layer Kinds)
// ============================================================================

export type PluginCanvasOutputFormat = "png" | "jpg" | "heic" | "webp";
export type PluginCanvasFontWeight =
  | "ultraLight" | "thin" | "light" | "regular" | "medium"
  | "semibold" | "bold" | "heavy" | "black";

export type PluginCanvasBackground =
  | { kind: "solid"; color: string }
  | { kind: "linearGradient"; colors: string[]; angle?: number }
  | { kind: "radialGradient"; colors: string[] }
  | { kind: "transparent" };

export interface PluginCanvasShadow { color?: string; radius?: number; dx?: number; dy?: number; }
export interface PluginCanvasStroke { color: string; width?: number; }
export interface PluginCanvasClipRect { x: number; y: number; width: number; height: number; }
export interface PluginCanvasTextSpan {
  text: string;
  fontSize?: number;
  fontWeight?: PluginCanvasFontWeight;
  fontFamily?: string;
  color?: string;
}

export type PluginCanvasLayer =
  | {
      kind: "rect";
      x: number; y: number; width: number; height: number;
      cornerRadius?: number; fill?: string; background?: PluginCanvasBackground;
      stroke?: PluginCanvasStroke; shadow?: PluginCanvasShadow; opacity?: number;
    }
  | {
      kind: "roundedImage" | "image";
      path: string;
      x: number; y: number; width: number; height: number;
      cornerRadius?: number; topCornerRadius?: number; bottomCornerRadius?: number;
      contentMode?: "fit" | "fill" | "stretch";
      srcRect?: PluginCanvasClipRect; clipRect?: PluginCanvasClipRect;
      blurRadius?: number; flipX?: boolean; flipY?: boolean; rotation?: number;
      shadow?: PluginCanvasShadow; stroke?: PluginCanvasStroke; opacity?: number;
    }
  | {
      kind: "windowChrome";
      x: number; y: number; width: number; height: number;
      titlebarHeight?: number; cornerRadius?: number; style?: "dark" | "light";
      title?: string; showTrafficLights?: boolean; backgroundColor?: string;
      shadow?: PluginCanvasShadow; stroke?: PluginCanvasStroke; opacity?: number;
    }
  | {
      kind: "text";
      text?: string; spans?: PluginCanvasTextSpan[];
      x: number; y: number; width: number; height: number;
      fontSize?: number; fontWeight?: PluginCanvasFontWeight; fontFamily?: string;
      color?: string; alignment?: "left" | "center" | "right"; maxLines?: number;
      opacity?: number; rotation?: number;
    }
  | {
      kind: "badge";
      text: string;
      x: number; y: number; width?: number; height?: number;
      fontSize?: number; fontWeight?: PluginCanvasFontWeight;
      textColor?: string; backgroundColor?: string;
      cornerRadius?: number; paddingX?: number; paddingY?: number;
      stroke?: PluginCanvasStroke; opacity?: number;
    }
  | { kind: "divider"; x: number; y: number; width: number; height?: number; color?: string; opacity?: number }
  | { kind: "line"; x1: number; y1: number; x2: number; y2: number; strokeWidth?: number; color?: string; dash?: number[]; opacity?: number }
  | { kind: "svg"; svgText?: string; path?: string; x: number; y: number; width: number; height: number; tintColor?: string; opacity?: number }
  | { kind: "qr"; data: string; x: number; y: number; width: number; height: number; color?: string; backgroundColor?: string; opacity?: number };

export interface PluginCanvasSpec {
  /** Max 8192 per side, total pixels <= 64,000,000, layers <= 256. */
  width: number;
  height: number;
  scale?: number;
  outputFormat?: PluginCanvasOutputFormat;
  quality?: number;
  outputFileName?: string;
  background?: PluginCanvasBackground;
  layers: PluginCanvasLayer[];
}

// ============================================================================
// 5. Data Models & 14-Namespace Host API (globalThis.dirdeck)
// ============================================================================

export interface PluginFileItem {
  path: string;
  name: string;
  stem: string;
  extension: string;
  isDirectory: boolean;
  /** 2.6 SDK selection snapshot. Missing on 2.5 (unknown). Grants no access or path safety guarantee. */
  isSymbolicLink?: boolean;
  size: number;
}

export interface PluginDirectoryEntry {
  path: string;
  relativePath: string;
  name: string;
  extension: string;
  isDirectory: boolean;
  size: number;
}

export interface PluginLayoutBlock {
  text: string;
  /** Normalized 0..1 top-left coordinates. */
  x: number;
  y: number;
  width: number;
  height: number;
  confidence?: number;
}

export interface PluginLayoutPage {
  /** 1-based page number. */
  pageNumber: number;
  width: number;
  height: number;
  blocks: PluginLayoutBlock[];
}

export interface PluginLayoutTable {
  sheetName: string;
  rows: string[][];
}

export interface PluginLayoutDocument {
  /** "pdf-text" | "ofd-text" | "docx" | "xlsx" | "epub" | "vision-ocr" */
  sourceKind: string;
  pageCount: number;
  hasTextLayer: boolean;
  text: string;
  pages: PluginLayoutPage[];
  tables?: PluginLayoutTable[];
}

export interface PluginStagedFileResult {
  stagedPath: string;
  byteSize: number;
}

export interface PluginHTTPResponse {
  status: number;
  headers: Record<string, string>;
  bodyText?: string | null;
  bodyBase64?: string | null;
}

export interface DirDeckHostAPI {
  checkCancelled(): void;
  log(level: "debug" | "info" | "warn" | "error", message: string): void;
  progress(completed: number, total: number, message?: string): void;
  t(key: string, fallback?: string): string;

  files: {
    stat(path: string): { path: string; name: string; isDirectory: boolean; size: number; modifiedAt: string };
    metadata(path: string): {
      path: string;
      name: string;
      extension: string;
      isDirectory: boolean;
      isHidden: boolean;
      size: number;
      createdAt: string;
      modifiedAt: string;
      uti: string;
      finderTags: string[];
      rawFinderTags: string[];
      labelNumber?: number;
    };
    readText(path: string, maxBytes?: number): string;
    readBytesBase64(path: string, maxBytes?: number): string;
    listDirectory(
      path: string,
      options?: {
        recursive?: boolean;
        includeHidden?: boolean;
        maxDepth?: number;
        maxEntries?: number;
        ignoreDirs?: string[];
      }
    ): PluginDirectoryEntry[];
    writeStagedText(relativePath: string, text: string): PluginStagedFileResult;
    writeStagedBytesBase64(relativePath: string, base64: string): PluginStagedFileResult;
    copyToStaged(sourcePath: string, relativePath: string): PluginStagedFileResult;
    searchContent(
      dirPath: string,
      query: string,
      options?: { maxMatches?: number }
    ): Array<{ path: string; relativePath: string; name: string; line: number; snippet: string }>;
  };

  doc: {
    /** Extract normalized top-left layout + reading text from PDF, OFD, DOCX, XLSX, EPUB. */
    extractLayout(
      path: string,
      options?: { pages?: number[]; maxPages?: number; includeBlocks?: boolean; includeTables?: boolean }
    ): PluginLayoutDocument;
  };

  ocr: {
    /** On-device offline Apple Vision OCR on images, scanned PDFs, and OFD files (max 8 pages/call). */
    recognize(
      path: string,
      options?: { languages?: string[]; level?: "fast" | "accurate"; pages?: number[]; maxDimension?: number }
    ): PluginLayoutDocument;
  };

  image: {
    info(path: string): {
      width: number;
      height: number;
      pixelWidth: number;
      pixelHeight: number;
      orientation: number;
      format: string;
      hasAlpha: boolean;
      byteSize: number;
      frameCount: number;
      dpiWidth?: number;
      dpiHeight?: number;
      depth?: number;
      colorModel?: string;
      colorProfile?: string;
      cameraMake?: string;
      cameraModel?: string;
      software?: string;
      lensModel?: string;
      dateTimeOriginal?: string;
      focalLength?: number;
      focalLength35mm?: number;
      fNumber?: number;
      exposureTime?: number;
      iso?: number;
      hasGPS: boolean;
      gpsLatitude?: number;
      gpsLongitude?: number;
    };
    palette(path: string, count?: number): { colors: string[] };
    transform(
      path: string,
      spec: {
        operation: "convert" | "compress" | "rotate" | "crop" | "watermark" | "removeBackground" | "stripLocation" | "mosaic";
        format?: "png" | "jpg" | "jpeg" | "heic" | "tiff";
        outputName?: string;
        quality?: number; // 0..1
        maxWidth?: number;
        maxHeight?: number;
        direction?: "left" | "right";
        x?: number; y?: number; width?: number; height?: number;
        text?: string; layout?: "tiled" | "centered"; angle?: number; opacity?: number;
        relativeFontSize?: number; relativeSpacing?: number; color?: string;
        regions?: Array<{ x: number; y: number; width: number; height: number; normalized?: boolean }>;
        blockSize?: number;
      }
    ): PluginStagedFileResult & { width: number; height: number };
  };

  canvas: {
    render(spec: PluginCanvasSpec): PluginStagedFileResult & { width: number; height: number; format: PluginCanvasOutputFormat };
    measureText(spec: {
      text?: string;
      spans?: PluginCanvasTextSpan[];
      fontSize?: number;
      fontWeight?: PluginCanvasFontWeight;
      fontFamily?: string;
      wrapWidth?: number;
    }): { width: number; height: number; lineCount: number };
  };

  pdf: {
    info(path: string): {
      pageCount: number;
      isLocked: boolean;
      isEncrypted: boolean;
      allowsCopying: boolean;
      allowsPrinting: boolean;
      title: string;
      author: string;
      pageSizes: Array<{ width: number; height: number }>;
    };
    merge(paths: string[], options?: { outputName?: string }): PluginStagedFileResult & { pageCount: number };
    split(
      path: string,
      options?: { everyPages?: number; targetFileCount?: number; ranges?: Array<{ firstPage: number; lastPage: number }> }
    ): { outputs: Array<PluginStagedFileResult & { name: string; pageCount: number }> };
    extractPages(path: string, pages: number[], options?: Record<string, unknown>): PluginStagedFileResult & { pageCount: number };
    compress(
      path: string,
      options?: { level?: "compact" | "balanced" | "small" }
    ): PluginStagedFileResult & { pageCount: number; sourceByteSize: number; didReduceSize: boolean };
    rotate(
      path: string,
      degrees: 90 | -90 | 180 | 270,
      pages?: number[],
      options?: Record<string, unknown>
    ): PluginStagedFileResult & { pageCount: number };
    toImages(
      path: string,
      options?: { format?: "png" | "jpg"; dpi?: 72 | 150 | 300; quality?: number }
    ): { pageCount: number; byteSize: number; images: Array<PluginStagedFileResult & { name: string }> };
    fromImages(
      paths: string[],
      options?: { pageLayout?: "fit-image" | "a4" | "a4-landscape" | "letter"; fitToPage?: boolean; allowUpscaling?: boolean; outputName?: string }
    ): PluginStagedFileResult & { pageCount: number };
    watermark(
      path: string,
      spec: { text: string; opacity?: number; angle?: number; fontSize?: number; layout?: "tiled" | "centered"; color?: string; outputName?: string }
    ): PluginStagedFileResult & { pageCount: number };
  };

  media: {
    info(path: string): {
      path: string;
      durationSeconds: number;
      hasVideo: boolean;
      hasAudio: boolean;
      width?: number;
      height?: number;
      fps?: number;
      videoBitrate?: number;
      audioBitrate?: number;
    };
    extractFrames(
      path: string,
      options?: { count?: number; timestamps?: number[]; maxDimension?: number }
    ): { frames: Array<PluginStagedFileResult & { timestamp: number; width: number; height: number }> };
    extractAudio(path: string): PluginStagedFileResult & { name: string };
  };

  convert: {
    formats(path: string): { sourceFormat: string | null; category?: string; targets: string[] };
    run(
      path: string,
      targetFormat: string,
      options?: { quality?: number; maxDimension?: number; keepMetadata?: boolean; pdfDpi?: number; pageRange?: string }
    ): PluginStagedFileResult & { name: string };
  };

  archive: {
    list(path: string): {
      totalEntries: number;
      entries: Array<{ path: string; isDirectory: boolean; compressedSize: number; uncompressedSize: number }>;
    };
    extract(
      path: string,
      options?: { prefix?: string }
    ): { directory: string; files: Array<PluginStagedFileResult & { relativePath: string }> };
    create(paths: string[], options?: { outputName?: string }): PluginStagedFileResult & { entryCount: number };
  };

  hash: {
    digest(algorithm: "md5" | "sha1" | "sha256" | "sha384" | "sha512", text: string): string;
    digestFile(algorithm: "md5" | "sha1" | "sha256" | "sha384" | "sha512", path: string): string;
  };

  folder: {
    diff(
      leftPath: string,
      rightPath: string,
      options?: { includeHidden?: boolean }
    ): {
      leftOnly: number;
      rightOnly: number;
      updates: number;
      conflicts: number;
      unchanged: number;
      items: Array<{ relativePath: string; kind: string; action: string; conflictReason: string | null }>;
    };
  };

  workspace: {
    /** Prompts user via native NSOpenPanel and grants read/output scope for the picked directory. */
    pickDirectory(options?: { title?: string }): { path: string; name: string } | null;
    /** Prompts user via native NSOpenPanel and grants read scope for the picked files. */
    pickFiles(options?: { title?: string; extensions?: string[]; multiple?: boolean }): Array<{ path: string; name: string }>;
    reveal(paths: string[]): boolean;
    openFolder(path: string): boolean;
  };

  clipboard: {
    readText(): string | null;
    writeText(text: string): boolean;
    writeImage(stagedPath: string): boolean;
  };

  storage: {
    get(key: string): unknown;
    set(key: string, value: unknown): void;
    remove(key: string): void;
    keys(prefix?: string): string[];
  };

  secrets: {
    get(key: string): string | null;
    set(key: string, value: string): void;
    remove(key: string): void;
  };

  http: {
    request(req: {
      url: string;
      method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "HEAD";
      headers?: Record<string, string>;
      body?: string;
    }): PluginHTTPResponse;
    uploadFile(req: {
      url: string;
      filePath: string;
      method?: "POST" | "PUT";
      fieldName?: string;
      fields?: Record<string, string>;
      headers?: Record<string, string>;
      timeoutSeconds?: number;
    }): PluginHTTPResponse;
    downloadToStaged(req: {
      url: string;
      relativePath: string;
      headers?: Record<string, string>;
      timeoutSeconds?: number;
      maxBytes?: number;
    }): { status: number; headers: Record<string, string>; stagedPath: string; byteSize: number };
  };
}

// ============================================================================
// 6. Lifecycle Hooks & Atomic Mutation Proposals
// ============================================================================

export interface PluginInvocationContext {
  invocationId: string;
  pluginId: string;
  commandId: string;
  locale: string;
  appearance: "light" | "dark";
  targetDirectory: string;
  items: PluginFileItem[];
  settings: Record<string, unknown>;
  values: Record<string, unknown>;
  actionId?: string;
  eventPayload?: Record<string, unknown>;
}

export interface PluginPrepareResponse {
  mode: PluginPresentationMode;
  title: string;
  subtitle?: string;
  size?: PluginWindowSize;
  initialValues?: Record<string, unknown>;
  initialAction?: string;
  acceptsDroppedFiles?: boolean;
  schema?: PluginFormSchema;
  studioLayout?: PluginStudioLayout;
  preview?: PluginPreviewSpec;
  statusBadges?: PluginBadgeSpec[];
  footerSummary?: string;
  actions?: PluginFooterAction[];
  resultView?: PluginResultViewSpec;
}

export interface PluginPreviewUpdate {
  preview?: PluginPreviewSpec;
  statusBadges?: PluginBadgeSpec[];
  footerSummary?: string;
}

export interface PluginStagedOutputRequest {
  stagedPath: string;
  targetName?: string;
  relativeDirectory?: string;
  commitInsideSelectedDirectory?: boolean;
  /** Must be targetDirectory or a directory explicitly chosen via dirdeck.workspace.pickDirectory(). */
  targetRootPath?: string;
}

export interface PluginRenameProposal {
  sourcePath: string;
  /** Basename only (no path separators). Requires "files.organize". */
  targetName: string;
}

export interface PluginMoveProposal {
  sourcePath: string;
  /** Safe relative subdirectory inside targetRootPath (or targetDirectory). Requires "files.organize". */
  relativeDirectory: string;
  targetName?: string;
  targetRootPath?: string;
}

export interface PluginReplaceProposal {
  sourcePath: string;
  /** Staged file that atomically replaces sourcePath (original safely backed up for Undo). Requires "files.modify". */
  stagedPath: string;
}

export interface PluginTagUpdateProposal {
  sourcePath: string;
  add?: string[];
  remove?: string[];
  replace?: string[];
}

export interface PluginActionResponse {
  ok: boolean;
  message?: string;
  copiedText?: string;
  copiedImageStagedPath?: string;
  /** Return AT MOST ONE of outputs / createFolders / renames / moves / replacements / tagUpdates per action for atomic Undo. */
  outputs?: PluginStagedOutputRequest[];
  createFolders?: string[];
  renames?: PluginRenameProposal[];
  moves?: PluginMoveProposal[];
  replacements?: PluginReplaceProposal[];
  tagUpdates?: PluginTagUpdateProposal[];
  updatedPreview?: PluginPreviewSpec;
  updatedSchema?: PluginFormSchema;
  updatedActions?: PluginFooterAction[];
  updatedStatusBadges?: PluginBadgeSpec[];
  updatedFooterSummary?: string;
  patchValues?: Record<string, unknown>;
  resultView?: PluginResultViewSpec;
  keepOpen?: boolean;
}

export interface DirDeckPluginModule {
  prepare?(ctx: PluginInvocationContext): PluginPrepareResponse;
  renderPreview?(ctx: PluginInvocationContext): PluginPreviewUpdate;
  handleAction?(ctx: PluginInvocationContext): PluginActionResponse;
  previewOpen?(ctx: { providerId: string; locale: string; file: PluginFileItem }): { pageCount: number; title?: string };
  previewRender?(ctx: {
    providerId: string;
    locale: string;
    file: PluginFileItem;
    pageIndex: number;
    targetWidth: number;
    targetHeight: number;
  }): { stagedImagePath?: string; canvas?: PluginCanvasSpec; widthPx?: number; heightPx?: number };
}

declare global {
  const dirdeck: DirDeckHostAPI;
  var dirdeckPlugin: DirDeckPluginModule;
}
