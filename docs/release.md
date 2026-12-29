### 自定义笔记

支持多行提示词、本地 Markdown 或 TXT 导入、可选网页检索、长度及章节检查和 Markdown 导出。通过 **工具 → Codex 论文笔记 → 自定义提示词** 设置，保存后对新任务生效。检索默认关闭。

### 安装和更新

1. 下载下方 Assets 中以 **.xpi** 结尾的安装包。
2. 在 Zotero 10 中打开 **工具 → 插件 → 齿轮 → 从文件安装插件**，选择安装包。
3. 打开 **工具 → Codex 论文笔记 → 查看队列与检测 CLI**，检查版本和路径。

安装后默认处理个人文库中新保存的论文。插件会通过本机 Codex CLI 将题录及提取的论文文本交给模型，消耗账号额度。可从工具菜单暂停自动生成或仅处理“毕业论文”分类。

`updates.json` 供 Zotero 自动检查更新，无需手动安装。首次使用本地试用版的用户请手动安装一次公开版。

[使用说明](https://github.com/hdh0/zotero-codex-notes/blob/main/docs/usage.md) · [反馈问题](https://github.com/hdh0/zotero-codex-notes/issues)
