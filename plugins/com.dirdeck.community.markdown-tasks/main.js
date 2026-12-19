function convert(ctx) {
  const groups = [];
  let bytes = 0;
  for (const file of ctx.items) {
    bytes += file.size;
    if (bytes > 1048576) throw new Error("Maximum 1 MiB total / 文件合计最多 1 MiB");
    let fence = "";
    const tasks = [];
    const content = dirdeck.files.readText(file.path);
    for (const line of content.split(/\r\n?|\n/)) {
      const delimiter = line.match(/^ {0,3}(\x60{3,}|~{3,})(.*)$/);
      if (delimiter) {
        if (!fence) fence = delimiter[1];
        else if (delimiter[1].startsWith(fence) && !delimiter[2].trim()) fence = "";
        continue;
      }
      if (fence) continue;
      const m = line.match(/^\s*(?:[-+*]|\d+[.)])\s+\[ \]\s+(\S.*)$/);
      if (m) tasks.push("- [ ] " + m[1]);
    }
    if (tasks.length) groups.push("## " + file.name.replace(/[\r\n]/g, " ") + "\n\n" + tasks.join("\n"));
  }
  if (!groups.length) return ctx.locale.startsWith("zh") ? "没有未完成的任务。" : "No open tasks.";
  return groups.join("\n\n") + "\n";
}

let text;
globalThis.dirdeckPlugin = {
  prepare(ctx) {
    text = convert(ctx);
    const zh = ctx.locale.startsWith("zh");
    if (!text.trim()) throw new Error(zh ? "没有可导出的内容。" : "No content to export.");
    return {
      mode: "studio", title: zh ? "汇总未完成任务" : "Collect Open Tasks",
      preview: {kind: "textPreview", text, language: "markdown", copyable: true},
      actions: [
        {id: "copy", role: "secondary", title: zh ? "复制" : "Copy"},
        {id: "save", role: "primary", title: zh ? "另存为新文件" : "Save New File"}
      ]
    };
  },
  handleAction(ctx) {
    if (ctx.actionId === "copy") return {ok: true, copiedText: text, keepOpen: true};
    const name = ctx.items[0].stem + "-tasks.md";
    const file = dirdeck.files.writeStagedText("output-tasks.md", text);
    return {ok: true, outputs: [{stagedPath: file.stagedPath, targetName: name}]};
  }
};
