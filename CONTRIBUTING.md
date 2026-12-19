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

Tests generate disposable signing material in memory. No publication access is needed. Report sensitive issues privately through the GitHub Security tab.

测试在内存中生成一次性签名材料，无需发布权限。敏感问题请通过 GitHub 的 Security 页面私下报告。
