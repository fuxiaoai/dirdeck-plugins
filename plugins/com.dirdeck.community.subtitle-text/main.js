function convert(ctx) {
  const file = ctx.items[0];
  if (file.size > 1048576) throw new Error("Maximum 1 MiB / 文件上限 1 MiB");
  const rows = [];
  let reading = false;
  const timing = /^(?:\d+:)?\d{2}:\d{2}[.,]\d{3}\s+-->\s+(?:\d+:)?\d{2}:\d{2}[.,]\d{3}/;
  for (const raw of dirdeck.files.readText(file.path).replace(/^\uFEFF/, "").split(/\r\n?|\n/)) {
    const line = raw.trim();
    if (timing.test(line)) { reading = true; continue; }
    if (!line) { reading = false; continue; }
    if (!reading) continue;
    const clean = line.replace(/<[^<>\n]{1,128}>/g, "").replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">").replace(/&amp;/g, "&").trim();
    if (clean && rows[rows.length - 1] !== clean) rows.push(clean);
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
      mode: "studio", title: zh ? "字幕转文稿" : "Subtitle Transcript",
      preview: {kind: "textPreview", text, language: "text", copyable: true},
      actions: [
        {id: "copy", role: "secondary", title: zh ? "复制" : "Copy"},
        {id: "save", role: "primary", title: zh ? "另存为新文件" : "Save New File"}
      ]
    };
  },
  handleAction(ctx) {
    if (ctx.actionId === "copy") return {ok: true, copiedText: text, keepOpen: true};
    const name = ctx.items[0].stem + "-transcript.txt";
    const file = dirdeck.files.writeStagedText("output-transcript.txt", text);
    return {ok: true, outputs: [{stagedPath: file.stagedPath, targetName: name}]};
  }
};
