function parseCSV(input) {
  // One UTF-8 column. Quoted commas and doubled quotes are supported.
  return input.replace(/^\uFEFF/, "").split(/\r\n?|\n/).map(line => {
    if (/^"(?:[^"]|"")*"$/.test(line)) return line.slice(1, -1).replace(/""/g, '"');
    if (/[,"\t]/.test(line)) throw new Error("CSV: use one column, quote commas / CSV 只支持一列，逗号请用双引号包裹");
    return line;
  }).join("\n");
}

function names(input) {
  if (input.length > 131072) throw new Error("Input too long / 内容过长");
  const seen = new Set(), result = [];
  for (const raw of input.split(/\r\n?|\n/)) {
    const name = raw.trim().normalize("NFC");
    if (!name) continue;
    if (/^[.]|[\/\\:\u0000-\u001f\u007f]/.test(name) || encodeURI(name).replace(/%../g, "x").length > 255)
      throw new Error("Invalid folder name / 无效文件夹名 · " + name.slice(0, 48));
    const id = name.toLowerCase();
    if (!seen.has(id)) result.push(name);
    seen.add(id);
    if (result.length > 500) throw new Error("Maximum 500 folders / 最多 500 个文件夹");
  }
  return result;
}

function preview(text) {
  let value;
  try {
    const list = names(text);
    value = list.length + "\n\n" + list.join("\n");
  } catch (e) { value = e.message; }
  return {kind: "textPreview", text: value};
}

globalThis.dirdeckPlugin = {
  prepare(ctx) {
    const zh = ctx.locale.startsWith("zh"), file = ctx.items[0];
    let text = "";
    if (file) {
      if (file.extension.toLowerCase() === "xlsx") text = dirdeck.files.documentText(file.path);
      else {
        if (file.size > 131072) throw new Error("CSV: maximum 128 KiB");
        text = parseCSV(dirdeck.files.readText(file.path));
      }
    }
    return {
      mode: "studio", title: zh ? "批量创建文件夹" : "Create Folders from a List",
      subtitle: zh ? "每行一个名称，同名文件夹会跳过。" : "One name per line. Existing folders are skipped.",
      studioLayout: "split", initialValues: {names: text},
      schema: {sections: [{id: "input", fields: [
        {id: "names", kind: "multiline", label: zh ? "文件夹名称" : "Folder names", defaultValue: text}
      ]}]},
      preview: preview(text),
      actions: [{id: "create", title: zh ? "创建文件夹" : "Create Folders", role: "primary", closesOnSuccess: true}]
    };
  },
  renderPreview(ctx) { return {preview: preview(ctx.values.names || "")}; },
  handleAction(ctx) {
    const list = names(ctx.values.names || "");
    if (!list.length) return {ok: false, message: ctx.locale.startsWith("zh") ? "请填写文件夹名称。" : "Enter a folder name."};
    return {ok: true, createFolders: list};
  }
};
