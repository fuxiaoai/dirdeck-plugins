function convert(ctx) {
  const file = ctx.items[0];
  if (file.size > 1048576) throw new Error("Maximum 1 MiB");
  const source = dirdeck.files.readText(file.path).replace(/^\uFEFF/, "");
  JSON.parse(source);
  // Preserve original number literals, including 64-bit identifiers, and key order.
  let out = "", level = 0, quoted = false, escaped = false, last = "";
  const newline = () => "\n" + "  ".repeat(level);
  for (const ch of source) {
    if (quoted) {
      out += ch;
      if (!escaped && ch === '"') quoted = false;
      escaped = !escaped && ch === "\\";
    } else if (!/\s/.test(ch)) {
      if (ch === '"') quoted = true;
      if (ch === "}" || ch === "]") {
        level--;
        if (last !== "{" && last !== "[") out += newline();
      } else if ("[{,".includes(last)) out += newline();
      out += ch === ":" ? ": " : ch;
      if ((ch === "{" || ch === "[") && ++level > 64) throw new Error("Maximum depth 64");
      last = ch;
    }
    if (out.length > 4194304) throw new Error("Output exceeds 4 MiB");
  }
  return out + "\n";
}

let text;
globalThis.dirdeckPlugin = {
  prepare(ctx) {
    text = convert(ctx);
    const zh = ctx.locale.startsWith("zh");
    if (!text.trim()) throw new Error(zh ? "没有可导出的内容。" : "No content to export.");
    return {
      mode: "studio", title: zh ? "JSON 格式化" : "Format JSON",
      preview: {kind: "textPreview", text, language: "text", copyable: true},
      actions: [
        {id: "copy", role: "secondary", title: zh ? "复制" : "Copy"},
        {id: "save", role: "primary", title: zh ? "另存为新文件" : "Save New File"}
      ]
    };
  },
  handleAction(ctx) {
    if (ctx.actionId === "copy") return {ok: true, copiedText: text, keepOpen: true};
    const name = ctx.items[0].stem + "-formatted.json";
    const file = dirdeck.files.writeStagedText("output.json", text);
    return {ok: true, outputs: [{stagedPath: file.stagedPath, targetName: name}]};
  }
};
