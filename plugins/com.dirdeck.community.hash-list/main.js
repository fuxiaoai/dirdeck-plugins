function convert(ctx) {
  return ctx.items.map(item => {
    dirdeck.checkCancelled();
    if (/[\\\r\n]/.test(item.name)) throw new Error("Unsupported file name");
    return dirdeck.hash.sha256File(item.path) + "  " + item.name;
  }).join("\n") + "\n";
}

let text;
globalThis.dirdeckPlugin = {
  prepare(ctx) {
    text = convert(ctx);
    const zh = ctx.locale.startsWith("zh");
    if (!text.trim()) throw new Error(zh ? "没有可导出的内容。" : "No content to export.");
    return {
      mode: "studio", title: zh ? "文件校验清单" : "SHA-256 Checksums",
      preview: {kind: "textPreview", text, language: "text", copyable: true},
      actions: [
        {id: "copy", role: "secondary", title: zh ? "复制" : "Copy"},
        {id: "save", role: "primary", title: zh ? "另存为新文件" : "Save New File"}
      ]
    };
  },
  handleAction(ctx) {
    if (ctx.actionId === "copy") return {ok: true, copiedText: text, keepOpen: true};
    const name = ctx.items[0].stem + ".sha256";
    const file = dirdeck.files.writeStagedText("output.sha256", text);
    return {ok: true, outputs: [{stagedPath: file.stagedPath, targetName: name}]};
  }
};
