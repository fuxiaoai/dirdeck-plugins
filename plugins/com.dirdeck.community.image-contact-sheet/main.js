let canvas;
globalThis.dirdeckPlugin = {
  prepare(ctx) {
    const columns = Math.ceil(Math.sqrt(ctx.items.length));
    const size = 480, margin = 20, gap = 14;
    const layers = ctx.items.map((file, i) => ({
      kind: "roundedImage", path: file.path, contentMode: "fit", cornerRadius: 10,
      x: margin + (i % columns) * (size + gap),
      y: margin + Math.floor(i / columns) * (size + gap),
      width: size, height: size
    }));
    canvas = {
      width: columns * (size + gap) + margin * 2 - gap,
      height: Math.ceil(layers.length / columns) * (size + gap) + margin * 2 - gap,
      scale: 1, outputFormat: "png", outputFileName: "Contact Sheet.png",
      background: {kind: "solid", color: "#F7F8FC"}, layers
    };
    const zh = ctx.locale.startsWith("zh");
    return {mode: "studio", title: zh ? "照片拼版" : "Photo Contact Sheet",
      preview: {kind: "canvasPreview", canvas},
      actions: [{id: "save", role: "primary", title: zh ? "导出 PNG" : "Export PNG"}]};
  },
  handleAction() {
    const file = dirdeck.canvas.render(canvas);
    return {ok: true, outputs: [{stagedPath: file.stagedPath, targetName: canvas.outputFileName}]};
  }
};
