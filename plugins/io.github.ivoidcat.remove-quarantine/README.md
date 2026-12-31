# Quarantine Command Copier / 解除隔离命令

Select one APP, DMG or PKG in DirDeck, open the command, review the path and warning, and copy the command. Paste it into Terminal to run it manually.

在 DirDeck 中选择一个 APP、DMG 或 PKG，打开命令，核对路径和提示后复制，在终端手动执行。

## Permissions and path checks

`files.read` is used for the host's `files.stat` path validation; no file contents are read. `clipboard.write` copies the command after a user action. No network access is requested. The plugin rejects paths with control or invisible direction characters, host validation errors and changed paths. If the host cannot validate a path, copying is disabled. The host may reject a symbolic link before opening the preview. The command uses `xattr -s` to act on links themselves instead of following them. Host validation does not prevent a path from changing after the command is copied.

插件通过 `files.stat` 请求宿主校验路径，不读取文件内容；`clipboard.write` 用于复制命令。路径无法校验、包含控制字符或不可见方向字符时禁止复制。复制后路径仍可能被其他程序改变，请执行前再次核对。

## Safety

Removing quarantine does not establish that a file is safe. Terminal changes cannot be undone in DirDeck. For APP bundles the command recursively removes quarantine from contained files. For DMG files it does not change the contents of the image. Missing attributes or insufficient permissions may cause an error.

解除隔离不能证明文件安全，终端中的改动无法通过 DirDeck 撤销。APP 命令递归处理包内文件；DMG 命令不修改镜像内容。属性不存在或权限不足时，命令可能报错。
