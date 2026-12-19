function convert(ctx) {
  const groups = new Map();
  const zh = ctx.locale.startsWith("zh");
  for (const item of ctx.items) {
    dirdeck.checkCancelled();
    const hash = dirdeck.hash.sha256File(item.path);
    if (!groups.has(hash)) groups.set(hash, []);
    groups.get(hash).push(item.name.replace(/[\r\n]/g, " "));
  }
  const duplicates = [...groups].filter(([, names]) => names.length > 1);
  if (!duplicates.length) return zh ? "没有内容相同的文件。" : "No identical files found.";
  return duplicates.map(([hash, names], i) =>
    (zh ? "重复组 " : "Group ") + (i + 1) + " · SHA-256 " + hash + "\n" + names.join("\n")
  ).join("\n\n") + "\n";
}

let text;
globalThis.dirdeckPlugin = {
  prepare(ctx) {
    text = convert(ctx);
    const zh = ctx.locale.startsWith("zh");
    if (!text.trim()) throw new Error(zh ? "没有可导出的内容。" : "No content to export.");
    return {
      mode: "studio", title: zh ? "查找重复文件" : "Find Duplicate Files",
      preview: {kind: "textPreview", text, language: "text", copyable: true},
      actions: [
        {id: "copy", role: "secondary", title: zh ? "复制" : "Copy"},
        {id: "save", role: "primary", title: zh ? "另存为新文件" : "Save New File"}
      ]
    };
  },
  handleAction(ctx) {
    if (ctx.actionId === "copy") return {ok: true, copiedText: text, keepOpen: true};
    const name = ctx.items[0].stem + "-duplicates.txt";
    const file = dirdeck.files.writeStagedText("output-duplicates.txt", text);
    return {ok: true, outputs: [{stagedPath: file.stagedPath, targetName: name}]};
  }
};
