function convert(ctx) {
  const file = ctx.items[0];
  if (file.size > 262144) throw new Error("Maximum 256 KiB / 文件上限 256 KiB");
  const data = dirdeck.files.readText(file.path).replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const rows = [];
  let row = [], field = "", quoted = false, closed = false;
  const invalid = () => { throw new Error("Check CSV quotes, header and column count / 请检查表头、引号和每行列数"); };
  for (let i = 0; i <= data.length; i++) {
    const c = data[i] ?? "\n";
    if (quoted) {
      if (c !== '"') field += c;
      else if (data[i+1] === '"') { field += '"'; i++; }
      else { quoted = false; closed = true; }
    } else if (c === "," || c === "\n") {
      if (c === "\n" && !field && !row.length && !closed) continue;
      row.push(field.replace(/\\/g, "\\\\").replace(/\|/g, "\\|")
        .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\n/g, "<br>"));
      field = ""; closed = false;
      if (row.length > 64 || rows.length > 2000) throw new Error("Maximum 2,000 rows and 64 columns / 最多 2000 行、64 列");
      if (c === "\n") {
        if (rows.length && row.length !== rows[0].length) invalid();
        rows.push(row);
        row = [];
      }
    } else if (closed) invalid();
    else if (c === '"') { if (field) invalid(); quoted = true; }
    else field += c;
  }
  if (quoted || !rows.length || rows[0].some(cell => !cell.trim())) invalid();
  rows.splice(1, 0, rows[0].map(() => "---"));
  return rows.map(r => "| " + r.join(" | ") + " |").join("\n") + "\n";
}

let text;
globalThis.dirdeckPlugin = {
  prepare(ctx) {
    text = convert(ctx);
    const zh = ctx.locale.startsWith("zh");
    if (!text.trim()) throw new Error(zh ? "没有可导出的内容。" : "No content to export.");
    return {
      mode: "studio", title: zh ? "CSV 转表格" : "CSV to Markdown",
      preview: {kind: "textPreview", text, language: "markdown", copyable: true},
      actions: [
        {id: "copy", role: "secondary", title: zh ? "复制" : "Copy"},
        {id: "save", role: "primary", title: zh ? "另存为新文件" : "Save New File"}
      ]
    };
  },
  handleAction(ctx) {
    if (ctx.actionId === "copy") return {ok: true, copiedText: text, keepOpen: true};
    const name = ctx.items[0].stem + "-table.md";
    const file = dirdeck.files.writeStagedText("output-table.md", text);
    return {ok: true, outputs: [{stagedPath: file.stagedPath, targetName: name}]};
  }
};
