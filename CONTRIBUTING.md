# 开发与测试

项目只依赖 Zotero 的插件接口和本机 Codex CLI。构建需要 Python 3.10+ 和 Node.js 18+，无需安装 npm 依赖。请在仓库根目录运行命令。

## 本地检查与构建

```sh
node tests/check.cjs
python -m unittest discover -s tests -v
python build.py
```

构建结果位于 `dist/`。构建器按固定顺序合并源码，检查 JavaScript 语法，使用固定的 ZIP 元数据，并核对包内文件名单。测试脚本和本机文库不进入安装包。

| 文件 | 职责 |
| --- | --- |
| `src/core.js` | 文本分段、输出格式、原文匹配及笔记 HTML |
| `src/markdown.js` | 自定义模板、格式与引用检查、字数控制 |
| `src/settings.js` | 多行编辑、文件导入和 Markdown 导出 |
| `src/cli.js` | 查找可执行文件、标准输入、超时、中止及临时目录管理 |
| `src/jobs.js` | 条目事件、队列、附件选择、查重和事务写入 |
| `src/main.js` | Zotero 插件生命周期、工具菜单和右键操作 |
| `src/manifest.json` | 插件标识、版本及更新地址 |

## Windows 隔离测试

需要安装 Zotero 10、Codex CLI 和 Python 的 ReportLab。建议使用虚拟环境。

```powershell
python -m pip install reportlab
python tests/pilot.py
```

可用 `--zotero` 传入自定义的 Zotero 可执行文件路径。脚本为测试创建临时配置和独立文库，生成一份双页 PDF。真实的 CLI 只执行版本查询，生成请求由 Node.js 本地模拟程序处理。测试验证工具菜单、自动排队、长文本传输、子笔记归属、页码跳转目标、重复触发、暂停、原有短评保护及失败后手动重试、多行编辑、检索事件和 Markdown 导出。测试失败时进程返回非零状态。

## 自动发布

[发布工作流](.github/workflows/release.yml) 在每次推送到 `main` 时运行。你也可以从 Actions 页在 `main` 上手动运行。其他分支和拉取请求不会发布。

1. 工作流取完整标签历史，运行 Node.js 与 Python 测试，再以 `python build.py --release` 构建。普通本地构建 `python build.py` 使用源码清单中的基础版本。要重建指定版本，可用 `python build.py --version 1.0.2`。
2. 第一次使用 `src/manifest.json` 声明的版本。之后默认将仓库中最大的 `v主版本.次版本.补丁号` 标签的补丁号加一。若手动调高基础版本，则采用较高的新版本。版本号写入安装包和更新清单，无需机器人回推提交。
3. 工作流为触发提交创建标签及正式 Release，并上传匹配的 XPI 与 `updates.json`。同一提交已有正式发布时保留原始附件。只有同一提交的未发布草稿可以补传文件。
4. 开发者维护 [版本说明模板](docs/release.md)。自动发布仅依赖仓库内置的 GitHub Actions 令牌，无需提供个人令牌或 Codex 凭据。Windows 隔离测试须在本机另行运行。

派生项目发布前请更改插件 ID、主页、更新源和文档中的仓库链接，避免接收上游项目的更新。

## 提交问题

请提供系统、Zotero 及 Codex CLI 版本、最小复现步骤和去除敏感信息后的报错。不要附上真实文库、凭据、未获授权的论文或完整模型日志。
