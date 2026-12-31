# 插件贡献与官方市场上架指南

**简体中文** · [English](CONTRIBUTING.en.md)

[DirDeck 官网](https://dirdeck.com) · [插件市场](https://dirdeck.com/plugins/) · [插件文档](https://dirdeck.com/plugins/docs/) · [DirDeck 社区](https://github.com/fuxiaoai/dirdeck-community)

使用现有插件遇到问题，请到 DirDeck 社区[反馈问题](https://github.com/fuxiaoai/dirdeck-community/issues/new?template=bug_report.yml)。如果想增加新能力，可以[提交插件想法](https://github.com/fuxiaoai/dirdeck-plugins/issues/new?template=submit-plugin.yml)或[提出 DirDeck 功能建议](https://github.com/fuxiaoai/dirdeck-community/issues/new?template=feature_request.yml)。

[中文开发指南](docs/PLUGIN_DEVELOPER_GUIDE_ZH.md) · [AI 接入规范](docs/AGENT_INTEGRATION_SPEC.md) · [TypeScript 类型定义](docs/dirdeck-plugin.d.ts)

> [!NOTE]
> **仅个人或团队内部使用的私有插件？** **无需** Fork 本仓库或提交 PR。任意目录下放入 `manifest.json` 与 `main.js`（不需要 `preview.png`），在 DirDeck 2.5 官网版中打开 **设置 → 高级功能 → 自定义插件**，开启后点 **安装本地插件…**，也可以拖入文件夹、`.ddplugin` 或 `.zip`。

---

## 1. 环境准备

- **Python 3.10+**（`scripts/pack_plugin.py` 仅使用标准库，零外部依赖）
- **Node.js 22+**（用于 `node --check` 语法检查、`scripts/check-load.cjs` 无宿主加载校验与单测）
- **DirDeck 2.5 官网版**（用于本地加载、交互验收与 `⌘Z` 撤销验证）

---

## 2. 标准目录与 CI 文件白名单

请使用唯一的反向域名插件 ID（如 `org.example.my-tool`）。**提交官方市场 PR 时，`plugins/` 下的目录名必须与 `manifest.json` 中的 `id` 完全一致。**

```text
plugins/<plugin-id>/
  manifest.json        # 必填（schemaVersion: 1，<= 512 KiB）
  main.js              # 必填（entry 须为 "main.js"，<= 1 MiB）
  icon.png             # 建议（"iconFile": "icon.png"，512x512 无元数据 PNG，<= 512 KiB）
  preview.png          # 建议（"previewFile": "preview.png"，640x640 虚构样例 PNG，<= 512 KiB）
  menu-icon.svg        # 可选（"menuIconFile": "menu-icon.svg"，单色静态 SVG，<= 32 KiB）
  icons/*.svg          # 可选，单命令专属单色静态 SVG（<= 32 KiB）
  locales/*.json       # 可选，扁平多语言词条（en.json、zh-Hans.json 等，<= 256 KiB）
  README.md            # 建议，说明功能、权限与测试步骤（不打入 .ddplugin）
```

> [!IMPORTANT]
> 任何未在白名单内的文件、隐藏文件、符号链接、路径穿越或原生 Mach-O 二进制都会被 `scripts/build_catalog.py` 直接拒绝。解包总大小上限 `32 MiB`、最多 `500` 个条目。

---

## 3. 分步接入与提交流程

### 第一步：生成脚手架或由 AI Agent 生成

```bash
python3 scripts/pack_plugin.py --init plugins/org.example.my-tool \
  --id org.example.my-tool \
  --name "我的插件" \
  --template studio
```

也可以直接复制 [`README.md`](README.md#一句话发给你的-ai--agent-完成插件开发) 顶部的一句话 Prompt 给你的 AI Agent 生成。

### 第二步：遵守运行时与安全红线

- 仅使用 `globalThis.dirdeck.*` 宿主 API（见 [`docs/dirdeck-plugin.d.ts`](docs/dirdeck-plugin.d.ts)），所有钩子必须在 Apple `JavaScriptCore` 中**同步返回**。
- **`main.js` 严格禁止**：`eval(`、`Function(`、`require(`、`import(`、`fetch(`、`XMLHttpRequest(`、`WebSocket(`、`process.`、`Deno.`、`Bun.`、Shell 执行、统计埋点、代码混淆、硬编码密钥或真实个人隐私数据。
- 按最小权限原则从 **13 项权限白名单**申请：`files.read`、`files.write`、`files.organize`、`files.modify`、`workspace.pick`、`image.read`、`canvas.render`、`hash`、`clipboard.read`、`clipboard.write`、`storage`、`secrets`、`network`。
- 申请 `network` 权限时，须在 `allowedDomains` 中声明精确 HTTPS 域名，或通过 `networkPolicy`（`allowUserConfiguredEndpoint` / `allowUserLoopback`）配合 `settingsSchema` 中的 `endpoint` 字段交由用户配置。
- 单次 `handleAction()` 返回中**最多提交 1 种**原子变更数组（`outputs`、`createFolders`、`renames`、`moves`、`replacements`、`tagUpdates`）。
- 在循环中调用 `dirdeck.checkCancelled()`，且 `renderPreview()` 必须严格保持只读。

### 第三步：准备图标与单色 SVG

1. **`icon.png`**（`"iconFile": "icon.png"`）：正方形静态 8 位 RGB/RGBA PNG，**128–1024 px**（推荐 **512×512**），≤ 512 KiB，非交错编码，清除全部元数据块（仅保留 `IHDR`、可选 `sRGB`、`IDAT`、`IEND`）。会打入 `.ddplugin`。
2. **`preview.png`**（`"previewFile": "preview.png"`）：与 `icon.png` 区分，正方形静态 8 位 RGB/RGBA PNG，**320–1024 px**（推荐 **640×640**），≤ 512 KiB，无元数据，必须全部使用**虚构文件名与样例数据**。随目录单独发布，不打入 `.ddplugin`。
3. **菜单图标可选。** 使用系统图标时可以省略 SVG。随包提交的每个 SVG 都要通过 `menuIconFile` 或对应命令的 `iconFile` 声明。仅支持单色静态 SVG，UTF-8，≤ 32 KiB，合法 4 数值 `viewBox`，仅允许几何元素（`svg`、`g`、`path`、`rect`、`circle`、`ellipse`、`line`、`polyline`、`polygon`），禁止脚本、`url(`、外链与事件属性。

### 第四步：本地校验、离线测试与真机验收

```bash
python3 scripts/pack_plugin.py --validate plugins/org.example.my-tool
node --check plugins/org.example.my-tool/main.js
node scripts/check-load.cjs < plugins/org.example.my-tool/main.js
python3 scripts/pack_plugin.py --test plugins/org.example.my-tool --fixture ./fixtures
```

随后在 **DirDeck 官网版**（**设置 → 高级功能 → 自定义插件 → 安装本地插件…** 或拖入文件夹）中完成真机验证：核对权限弹窗，覆盖正常流程、取消中断、空选区/异常输入与 `⌘Z` 撤销，并检查 **插件日志** 确认无报错。

### 第五步：全量目录构建自检（可选）

```bash
python3 -m venv .venv
.venv/bin/python -m pip install cryptography
.venv/bin/python -m unittest discover -s scripts/tests
.venv/bin/python scripts/build_catalog.py
node --test scripts/tests/plugins.test.cjs
```

### 第六步：提交单个干净的 Pull Request

- 目标分支为 `main`，且仅修改 `plugins/<你的插件 ID>/` 目录下的文件。
- 只要打包文件有变动，必须递增 `manifest.json` 中的三段式 SemVer 版本号（`major.minor.patch`）。
- 在 PR 说明中写清功能用途、权限与网络策略、测试步骤与边界限制。
- 审校合入 `main` 后，GitHub Actions 会自动打包、使用 Ed25519 签名并发布到[插件市场](https://dirdeck.com/plugins/)。

---

## 安全漏洞报告

敏感安全问题请通过 GitHub 仓库的 **Security** 页面私下提交，切勿直接发布公开 Issue。
