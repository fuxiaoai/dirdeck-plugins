# DirDeck Plugins · DirDeck 开源插件

Small file tools for DirDeck on macOS. Each plugin is a readable JavaScript file and a manifest. The catalog is under development for DirDeck 2.5 Website Edition. No plugin is installed by default.

DirDeck 的 macOS 文件工具合集，面向开发中的 2.5 官网版。插件按需安装，默认不预装。打开「设置 → 插件 → 发现」，选择插件，核对权限再安装。安装后，在文件百宝箱里运行与当前选择匹配的工具。

## Try a plugin · 试用插件

1. In a compatible build, open **Settings → Plugins → Discover**. Choose **Install** and review permissions. The preview catalog may be restricted.
2. To try source locally, download the repository ZIP, extract it and choose **Settings → Plugins → Install Plugin…**. Select one folder inside [plugins](plugins) that contains a manifest.
3. Select a matching file in DirDeck and open **File Toolbox**. Disable or remove a tool in **Installed**.

预览市场暂未全面开放。也可以点 GitHub 的 **Code → Download ZIP**，解压后，在「设置 → 插件 → 安装插件」选择 [plugins](plugins) 下包含 manifest.json 的单个目录。确认后，选中对应文件，打开「文件百宝箱」。在「已安装」里可停用或卸载。

## Contribute · 参与贡献

See [contribution steps](CONTRIBUTING.md) and the [developer guide](docs/PLUGIN_DEVELOPER_GUIDE.md). Submit a pull request or [suggest a tool](https://github.com/fuxiaoai/dirdeck-plugins/issues/new/choose). Never include personal files or credentials.

阅读[贡献说明](CONTRIBUTING.md)和[中文开发指南](docs/PLUGIN_DEVELOPER_GUIDE_ZH.md)，提交 PR，或[描述你的需求](https://github.com/fuxiaoai/dirdeck-plugins/issues/new/choose)。请使用虚构样例，勿上传隐私文件或凭据。

[MIT License](LICENSE)
