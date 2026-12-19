# Contributing · 贡献指南

Start with Python 3.10+ and Node 22+. The packager only needs the Python standard library. Use a unique reverse-domain identifier. The folder name must match the manifest.

使用 Python 3.10 及以上版本和 Node 22 及以上版本。单个插件的打包工具只需 Python 标准库。将示例中的 ID 换成你自己的唯一标识，目录名与清单 ID 一致。

    python3 scripts/pack_plugin.py --init plugins/org.example.my-tool --id org.example.my-tool --name "My Tool"
    python3 scripts/pack_plugin.py --validate plugins/org.example.my-tool
    node --check plugins/org.example.my-tool/main.js
    python3 scripts/pack_plugin.py plugins/org.example.my-tool -o dist

Open one PR against main with only changes under your plugin directory. Include a short README, test steps, sample inputs, error handling, permissions and exact HTTPS domains. Use readable source, no tracking, shell commands, native binaries, dynamic code generation, secrets or personal data. Request only essential permissions. Bump the three-part version on every package change. Code owners review the source and permissions before merge. Review is asynchronous with no guaranteed turnaround. Publication runs automatically on merge.

向 main 提交 PR，只改自己的插件目录。附上简短说明、验证步骤、示例输入、失败处理、所需权限和准确域名。使用可读源码，只申请必要权限。禁止跟踪、执行系统命令、二进制程序、动态生成代码、凭据和个人数据。包内容有变动时递增三段版本号。维护者审核源码和权限后合并，合并触发发布。审核没有固定时限。

## Local catalog checks · 本地目录检查

    python3 -m venv .venv
    .venv/bin/python -m pip install cryptography
    .venv/bin/python -m unittest discover -s scripts/tests
    .venv/bin/python scripts/build_catalog.py

For reviewed source, run `node --test scripts/tests/plugins.test.cjs` to exercise example inputs. Only run these functional tests on code you trust.

Tests generate disposable signing material in memory. No publication access is needed. Report sensitive issues privately through the GitHub Security tab.

测试在内存中生成一次性签名材料，无需发布权限。敏感问题请通过 GitHub 的 Security 页面私下报告。

## Artwork · 图标与预览

Please include two different, square, still PNGs in your plugin folder. Set "iconFile" to "icon.png" and "previewFile" to "preview.png" in manifest.json. Use RGB or RGBA, 8 bits per channel, no interlacing and no metadata. Keep each file at or below 512 KiB. The icon should be legible at 48 points. Use 128–1024 pixels for the icon and 320–1024 pixels for the example. The example appears in a circle before installation. Center the important content. Show a realistic output with invented data. Remove personal filenames and account details. Only submit art you have permission to distribute.

请在插件目录里提供两张不同的正方形静态 PNG，在 manifest.json 声明 "iconFile" 为 "icon.png"，"previewFile" 为 "preview.png"。图标边长 128 至 1024 像素，在小尺寸下也应清晰。预览图边长 320 至 1024 像素，展示实际效果，将重点留在圆形裁切的中心。使用虚构样例，不包含私人文件名和账号。仅提交有权发布的图片。每张最多 512 KiB，使用 8 位 RGB 或 RGBA，无交错、无元数据。

The preview is published separately. The icon ships in the package. Changing a packaged file requires a version increase. Missing art is flagged during review. Run the catalog checks above to validate the artwork.

预览图单独发布，图标随包安装。更改包内文件要增加版本号。缺图时审核会提示补充。按上面的步骤检查图片。
