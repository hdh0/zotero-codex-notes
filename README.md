# Zotero Codex Notes

[![Build and release](https://github.com/hdh0/zotero-codex-notes/actions/workflows/release.yml/badge.svg)](https://github.com/hdh0/zotero-codex-notes/actions/workflows/release.yml)

用本机 **Codex CLI** 为 Zotero 10 里的论文生成带原文页码链接的中文子笔记。保存论文后，插件会等待 PDF 下载完成，生成的笔记与 PDF 并列显示在论文条目下。

[下载 XPI 安装包](https://github.com/hdh0/zotero-codex-notes/releases/latest) · [使用说明](docs/usage.md) · [开发与测试](CONTRIBUTING.md) · [MIT License](LICENSE)

> [!IMPORTANT]
> 安装后默认自动处理个人文库中的新论文。插件在本机启动 CLI，并将题录、提取出的 PDF 文本及所设研究方向交给 Codex 模型处理，会消耗账号额度。处理敏感材料前，请在 **工具 → Codex 论文笔记** 中暂停自动生成。仅使用你有权交给模型处理的文献。

## 三步开始

1. 安装并登录 [Codex CLI](https://github.com/openai/codex)，在终端执行 `codex login status` 确认登录状态。
2. 在 [Releases](https://github.com/hdh0/zotero-codex-notes/releases/latest) 下载以 `.xpi` 结尾的文件。打开 Zotero 的 **工具 → 插件**，点击齿轮，选择 **从文件安装插件**。
3. 在 **工具 → Codex 论文笔记 → 查看队列与检测 CLI** 确认程序路径和版本。保存一篇带文字型 PDF 的论文，或右键已有论文，点击 **用 Codex 生成论文笔记**。

## 自定义提示词

打开 **工具 → Codex 论文笔记 → 自定义提示词**。粘贴多行指令或导入 UTF-8 编码的 Markdown、TXT 文件，勾选启用并保存。自定义指令会替换内置模板。工具菜单可以切回内置模板，原提示词仍留在本机。

- **可选网页检索** 默认关闭。开启后会请求 Codex 搜索公开资料，相关检索词可能发送给搜索服务。未检测到 CLI 完成检索时不会写入。
- **Markdown 格式** 支持标题、列表、加粗和行内链接。在文库中右键选中一条笔记，可导出为 Markdown。
- **可检查的输出要求** 写明“500字以内”即可启用字数检查。使用 `### 1. 背景` 形式列出多个章节时会检查标题和顺序。定位、格式或长度不符合要求时，最多自动修订一次，可能额外消耗额度。

[提示词示例与计数规则](docs/usage.md#自定义提示词)

## 内置模板包含什么

| 章节 | 主要内容 |
| --- | --- |
| 1–2　基本信息、研究问题 | 作者团队、发表信息和研究目标 |
| 3–5　核心创新、技术方法、研究基础与来源 | 区分前作和本文贡献，梳理输入、关键步骤与输出 |
| 6　实验结果 | 数据条件、基线和结果，附可定位的 PDF 页码 |
| 7–8　审稿质疑、复现价值 | 证据边界、数据与代码披露情况、建议复现的对照 |
| 一句话锐评 | 这篇文章最值得读的内容和主要局限 |

插件在本机匹配模型提供的原文片段，找不到的结果会略去。若所有结果都无法定位，插件不会写入笔记。页码匹配只检查原文位置，使用数字和结论前仍需核对原表及上下文。

## 日常使用

- **自动处理**　支持个人文库，也可限定到顶层“毕业论文”及其子分类。不会在安装时遍历历史论文。
- **批量补写**　选中多篇论文后从右键菜单操作。队列逐篇处理，已有完整子笔记的论文会跳过，短评会保留。
- **自定义研究方向**　在工具菜单设置关注的任务或方法，复现建议会结合相关背景。
- **原文不足时停止**　缺少 PDF 或文字太少时，请先补齐附件或做 OCR。超长论文按页节选并在笔记中标明。

## 版本更新

每次推送到 `main` 都会在测试通过后自动发布新版。[最新 Release](https://github.com/hdh0/zotero-codex-notes/releases/latest) 提供 XPI 和 Zotero 更新清单。早期本地试用版需要手动安装一次公开版，之后可以通过 Zotero 的插件更新功能获取新版。

## 兼容性和测试

面向 Zotero 10。已在 Windows、Zotero 10.0.11、Codex CLI 0.175.0 上运行隔离测试。测试调用真实 CLI 查询版本，用本地模拟结果验证正文传输、子笔记写入、去重和失败重试。实际模型生成质量和其他系统的兼容性需另行验证。

## English

A Zotero 10 extension that creates Chinese reading notes as child items using the locally installed Codex CLI. It links findings to matching passages in the attached PDF. Automatic processing of new personal-library papers is enabled by default. The CLI sends extracted text and metadata to the model and uses your account quota. You can pause automation under **Tools → Codex 论文笔记**.

本项目由社区独立维护，与 Zotero 和 OpenAI 无官方隶属关系。
