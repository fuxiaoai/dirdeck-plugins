globalThis.dirdeckPlugin = {
  prepare(ctx) {
    const command = removalCommand(ctx.items);
    return {
      mode: "studio",
      title: tr("title", "Quarantine Command Copier"),
      subtitle: tr("subtitle", "Copy the command, then paste and run it in Terminal."),
      preview: command
        ? { kind: "textPreview", language: "shell", text: command, copyable: false }
        : { kind: "banner", tone: "warning", title: tr("empty", "No supported files selected") },
      actions: command
        ? [{ id: "copy", title: tr("copy", "Copy command"), systemImage: "doc.on.doc", role: "primary", closesOnSuccess: true }]
        : []
    };
  },

  handleAction(ctx) {
    const command = removalCommand(ctx.items);
    if (ctx.actionId !== "copy" || !command) {
      return { ok: false, message: tr("empty", "No supported files selected"), keepOpen: true };
    }
    return { ok: true, copiedText: command, message: tr("copied", "Command copied. Paste it into Terminal to run it.") };
  }
};

function tr(key, fallback) {
  return dirdeck.t(key, fallback);
}

function removalCommand(items) {
  const extensions = ["app", "dmg", "pkg", "zip", "7z", "rar", "tar", "gz", "tgz", "command", "sh"];
  const paths = items.filter(item => {
    const extension = item.extension.toLowerCase();
    return item.path.startsWith("/") && !/[\x00-\x1f\x7f]/.test(item.path) &&
      extensions.includes(extension) && (!item.isDirectory || extension === "app");
  }).map(item => "'" + item.path.replace(/'/g, "'\\''") + "'");
  return paths.length ? "/usr/bin/xattr -dr com.apple.quarantine " + paths.join(" ") : "";
}
