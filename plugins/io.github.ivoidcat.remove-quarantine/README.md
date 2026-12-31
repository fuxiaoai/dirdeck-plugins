# Quarantine Command Copier / 解除隔离命令

Select an app, disk image, installer or archive, then open the command from the DirDeck context menu. Review and copy the generated command, and paste it into Terminal to execute it yourself.

在 DirDeck 中选择 APP、DMG、PKG 或常见压缩包，右键打开「解除隔离：复制命令…」，查看路径后复制命令，在终端粘贴执行。

## Permissions

Only `clipboard.write` is requested. No network access is used. The plugin does not execute commands or modify files. Paths are shell quoted; ordinary directories and paths containing control characters are excluded.

## Limits

The command recursively removes the quarantine attribute from selected app bundles. Removing it from a disk image does not remove it from an app inside the image. A missing attribute may produce an error from `xattr`. Removing quarantine does not verify the safety or signature of a download; only use it for trusted files.
