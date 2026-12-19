function convert(ctx) {
  const rows = ["Name,Width,Height,Format,Alpha,Bytes"];
  for (const file of ctx.items) {
    dirdeck.checkCancelled();
    const info = dirdeck.image.info(file.path);
    const safe = file.name.replace(/^(\s*[=+\-@]|\s)/, "'$1").replace(/"/g, '""');
    rows.push(['"' + safe + '"', info.width, info.height, info.format, info.hasAlpha, file.size].join(","));
  }
  return rows.join("\r\n");
}

let text;
globalThis.dirdeckPlugin = {
  prepare(ctx) {
    text = convert(ctx);
    const zh = ctx.locale.startsWith("zh");
    if (!text.trim()) throw new Error(zh ? "没有可导出的内容。" : "No content to export.");
    return {
      mode: "studio", title: zh ? "图片规格清单" : "Image Inventory",
      preview: {kind: "textPreview", text, language: "text", copyable: true},
      actions: [
        {id: "copy", role: "secondary", title: zh ? "复制" : "Copy"},
        {id: "save", role: "primary", title: zh ? "另存为新文件" : "Save New File"}
      ]
    };
  },
  handleAction(ctx) {
    if (ctx.actionId === "copy") return {ok: true, copiedText: text, keepOpen: true};
    const name = ctx.items[0].stem + "-images.csv";
    const file = dirdeck.files.writeStagedText("output.csv", text);
    return {ok: true, outputs: [{stagedPath: file.stagedPath, targetName: name}]};
  }
};
