function convert(ctx) {
  return dirdeck.files.documentText(ctx.items[0].path);
}

let text;
globalThis.dirdeckPlugin = {
  prepare(ctx) {
    text = convert(ctx);
    const zh = ctx.locale.startsWith("zh");
    if (!text.trim()) throw new Error(zh ? "没有可导出的内容。" : "No content to export.");
    return {
      mode: "studio", title: zh ? "Word 转 Markdown" : "Word to Markdown",
      preview: {kind: "textPreview", text, language: "markdown", copyable: true},
      actions: [
        {id: "copy", role: "secondary", title: zh ? "复制" : "Copy"},
        {id: "save", role: "primary", title: zh ? "另存为新文件" : "Save New File"}
      ]
    };
  },
  handleAction(ctx) {
    if (ctx.actionId === "copy") return {ok: true, copiedText: text, keepOpen: true};
    const name = ctx.items[0].stem + ".md";
    const file = dirdeck.files.writeStagedText("output.md", text);
    return {ok: true, outputs: [{stagedPath: file.stagedPath, targetName: name}]};
  }
};
