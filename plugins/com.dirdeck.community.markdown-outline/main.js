function convert(ctx) {
  const item = ctx.items[0];
  if (item.size > 2097152) throw new Error("Maximum 2 MiB");
  const used = new Set(), rows = [];
  let fence = "";
  for (const line of dirdeck.files.readText(item.path).split(/\r?\n/)) {
    const block = line.match(/^ {0,3}([`~]{3,})/);
    if (block) {
      if (!fence) fence = block[1];
      else if (block[1].startsWith(fence)) fence = "";
      continue;
    }
    const m = line.match(/^ {0,3}(#{1,6})\s+(.+)/);
    if (fence || !m) continue;
    const title = m[2].replace(/\s+#+\s*$/, "").trim();
    const base = title.toLowerCase().replace(/[^\p{L}\p{N}_ -]/gu, "").replace(/ /g, "-");
    let slug = base;
    for (let n = 1; used.has(slug); n++) slug = base + "-" + n;
    used.add(slug);
    rows.push("  ".repeat(m[1].length - 1) + "- [" + title.replace(/[[\]]/g, "\\$&") + "](#" + slug + ")");
    if (rows.length > 1000) throw new Error("Maximum 1000 headings");
  }
  return rows.join("\n");
}

let text;
globalThis.dirdeckPlugin = {
  prepare(ctx) {
    text = convert(ctx);
    const zh = ctx.locale.startsWith("zh");
    if (!text.trim()) throw new Error(zh ? "没有可导出的内容。" : "No content to export.");
    return {
      mode: "studio", title: zh ? "Markdown 目录" : "Markdown Contents",
      preview: {kind: "textPreview", text, language: "markdown", copyable: true},
      actions: [
        {id: "copy", role: "secondary", title: zh ? "复制" : "Copy"},
        {id: "save", role: "primary", title: zh ? "另存为新文件" : "Save New File"}
      ]
    };
  },
  handleAction(ctx) {
    if (ctx.actionId === "copy") return {ok: true, copiedText: text, keepOpen: true};
    const name = ctx.items[0].stem + "-toc.md";
    const file = dirdeck.files.writeStagedText("output.md", text);
    return {ok: true, outputs: [{stagedPath: file.stagedPath, targetName: name}]};
  }
};
