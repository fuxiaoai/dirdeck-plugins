globalThis.dirdeckPlugin = {
  prepare(ctx) {
    const [a, b] = ctx.items;
    return {
      mode: "studio", title: a.name + " ↔ " + b.name,
      preview: {kind: "imageCompare", beforePath: a.path, afterPath: b.path,
                beforeLabel: a.name, afterLabel: b.name, initialMode: "curtain"},
      actions: []
    };
  }
};
