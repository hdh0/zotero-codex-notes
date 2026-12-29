# 开发与测试

项目只依赖 Zotero 的插件接口和本机 Codex CLI。构建需要 Python 3.10+ 和 Node.js 18+，无需安装 npm 依赖。请在仓库根目录运行命令。

## 本地检查与构建

```sh
node tests/check.cjs
python build.py --check-feed
```

构建结果位于 `dist/`。构建器按固定顺序合并源码，检查 JavaScript 语法，使用固定的 ZIP 元数据，并核对包内文件名单。测试脚本和本机文库不进入安装包。

| 文件 | 职责 |
| --- | --- |
| `src/core.js` | 文本分段、输出格式、原文匹配及笔记 HTML |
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

可用 `--zotero` 传入自定义的 Zotero 可执行文件路径。脚本为测试创建临时配置和独立文库，生成一份双页 PDF。真实的 CLI 只执行版本查询，生成请求由 Node.js 本地模拟程序处理。测试验证工具菜单、自动排队、长文本传输、子笔记归属、页码跳转目标、重复触发、暂停、原有短评保护及失败后手动重试。测试失败时进程返回非零状态。

## 发布

1. 在 `src/manifest.json` 更新版本，保留插件 ID。维护分支或派生项目需要核对主页及更新源是否指向正确的发布仓库。
2. 运行 `python build.py --update-feed --check-feed` 更新 `updates.json`，运行上述测试。核对更新清单中的版本和 XPI 下载地址。
3. 提交源文件和清单，用 `v<版本号>` 创建 GitHub Release，上传 `dist/` 下同版本的 XPI。确认下载链接可用，包内的版本和发布标签一致。

## 提交问题

请提供系统、Zotero 及 Codex CLI 版本、最小复现步骤和去除敏感信息后的报错。不要附上真实文库、凭据、未获授权的论文或完整模型日志。
