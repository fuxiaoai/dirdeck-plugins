globalThis.dirdeckPlugin = {
  prepare(ctx) {
    const result = inspect(ctx.items);
    return {
      mode: "studio",
      title: tr("title"),
      subtitle: tr("warning"),
      preview: result.command
        ? { kind: "textPreview", language: "shell", text: tr("path") + "\n" + result.path + "\n\n" + tr("command") + "\n" + result.command + "\n\n" + result.notice, copyable: false }
        : { kind: "banner", tone: "warning", title: tr("blocked"), message: result.reason },
      actions: result.command
        ? [{ id: "copy", title: tr("copy"), systemImage: "doc.on.doc", role: "primary", closesOnSuccess: true }]
        : []
    };
  },

  handleAction(ctx) {
    if (ctx.actionId !== "copy") return { ok: false, keepOpen: true };
    const result = inspect(ctx.items);
    if (!result.command) return { ok: false, message: result.reason, keepOpen: true };
    return { ok: true, copiedText: result.command, message: tr("copied") };
  }
};

function tr(key) {
  return dirdeck.t(key, key);
}

function inspect(items) {
  if (items.length !== 1) return { reason: tr("single") };
  const item = items[0];
  const path = item.path;
  // Control and directional characters make a path difficult to review visually.
  if (!path.startsWith("/") || /[\x00-\x1f\x7f-\x9f\u061c\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]/.test(path)) {
    return { reason: tr("unreadable") };
  }
  const extension = path.split(".").pop().toLowerCase();
  if (!["app", "dmg", "pkg"].includes(extension)) return { reason: tr("type") };
  // The host validates paths for files.stat. Reject errors and changed paths.
  let stat;
  try {
    stat = dirdeck.files.stat(path);
  } catch (_) {
    return { reason: tr("unverified") };
  }
  if (!stat || stat.path !== path || (stat.isDirectory && extension !== "app")) {
    return { reason: tr("unverified") };
  }
  const quoted = "'" + path.replace(/'/g, "'\\''") + "'";
  const command = "/usr/bin/xattr " + (extension === "app" ? "-drs" : "-ds") + " com.apple.quarantine " + quoted;
  return { path, command, notice: tr(extension === "app" ? "recursive" : "singleFile") };
}
