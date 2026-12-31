"""The offline host preserves selected symbolic links without reading their targets."""
import json
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import pack_plugin


class FixtureLinkTests(unittest.TestCase):
    def test_offline_selection_and_preview_preserve_links_without_loading_targets(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            plugin = pack_plugin.init_plugin_scaffold(root / "link-test")
            fixtures = root / "fixtures"
            fixtures.mkdir()
            outside = root / "outside"
            outside.mkdir()
            target = outside / "target.txt"
            target.write_text("outside content", encoding="utf-8")
            (fixtures / "a-link.txt").symlink_to(target)
            (fixtures / "b-broken.txt").symlink_to(outside / "missing.txt")
            (fixtures / "c-folder").symlink_to(outside, target_is_directory=True)
            (fixtures / "d-file.txt").write_text("inside", encoding="utf-8")

            (plugin / "main.js").write_text("""
                function checkLink(item) {
                  if (item.isSymbolicLink !== true || !item.path.endsWith("/" + item.name) ||
                      dirdeck.files.readText(item.path) || dirdeck.hash.digestFile("sha256", item.path) !== "sha256:mock")
                    throw Error("Link was resolved or target content was loaded");
                }
                globalThis.dirdeckPlugin = {
                  prepare(ctx) {
                    const items = ctx.items;
                    if (items.length === 1 && items[0].name === "sample.txt") {
                      if (items[0].isSymbolicLink !== false) throw Error("Missing default flag");
                    } else {
                      if (items.length !== 4) throw Error("Missing link or followed directory");
                      items.slice(0, 3).forEach(checkLink);
                      if (items[3].isSymbolicLink !== false || dirdeck.files.readText(items[3].path) !== "inside")
                        throw Error("Regular fixture changed");
                      const listed = dirdeck.files.listDirectory(ctx.targetDirectory);
                      if (listed.length !== 1 || listed[0].name !== "d-file.txt" || "isSymbolicLink" in listed[0])
                        throw Error("Unexpected directory entry");
                    }
                    return {mode: "studio"};
                  },
                  previewOpen(ctx) { checkLink(ctx.file); return {pageCount: 1}; },
                  previewRender(ctx) { checkLink(ctx.file); return {canvas: {width: 1, height: 1, layers: []}}; }
                };
            """, encoding="utf-8")
            self.assertTrue(pack_plugin.test_plugin_offline(plugin, fixtures)["ok"])
            self.assertTrue(pack_plugin.test_plugin_offline(plugin)["ok"])
            with self.assertRaisesRegex(ValueError, "symbolic link"):
                pack_plugin.test_plugin_offline(plugin, fixtures / "c-folder")

            manifest = plugin / "manifest.json"
            data = json.loads(manifest.read_text(encoding="utf-8"))
            data["commands"] = []
            data["contributions"] = {"previews": [{"id": "preview", "extensions": ["txt"]}]}
            manifest.write_text(json.dumps(data), encoding="utf-8")
            self.assertEqual(pack_plugin.test_plugin_offline(plugin, fixtures)["previewId"], "preview")
