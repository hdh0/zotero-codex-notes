var jobs,
  menuHandles = [];
var addonTitle = "Codex 论文笔记";
function install() {}
function uninstall() {}
function onMainWindowLoad() {}
function onMainWindowUnload() {}
function tell(message) {
  Services.prompt.alert(Zotero.getMainWindow(), addonTitle, message);
}
function ask(label, current) {
  const result = { value: current };
  if (
    Services.prompt.prompt(Zotero.getMainWindow(), addonTitle, label, result, null, {
      value: false,
    })
  )
    return result.value.trim();
}
function selected() {
  return Zotero.getActiveZoteroPane()?.getSelectedItems() || [];
}
async function manual() {
  const ready = new Map();
  for (const obj of selected()) {
    const paper = await jobs.parent(obj);
    if (paper) ready.set(paper.id, paper);
  }
  if (!ready.size) {
    tell("请选中个人文库中的论文条目，或该论文下的 PDF 附件。独立 PDF 需先识别为论文。");
    return;
  }
  if (
    ready.size > 1 &&
    !Services.prompt.confirm(
      Zotero.getMainWindow(),
      addonTitle,
      "为所选 " +
        ready.size +
        " 篇论文依次生成阅读笔记？已有完整笔记的条目将跳过。正文将通过本机 Codex CLI 发送给模型，消耗账号额度。",
    )
  )
    return;
  for (const item of ready.values()) jobs.enqueue(item, true);
  jobs.log({ title: "可在工具菜单查看队列" }, "已加入 " + ready.size + " 篇论文", true);
}
const scopes = { all: "我的文库", thesis: "仅毕业论文及子分类", off: "暂停自动生成" };
async function status() {
  const q = jobs;
  let cli;
  try {
    cli = await NotesCLI.version(q.get("executable", ""));
  } catch (e) {
    cli = e.message;
  }
  const current = q.running;
  tell(
    [
      "自动生成　" + scopes[q.mode],
      "提示词　" +
        (q.custom.enabled ? "自定义 Markdown（" + q.custom.text.length + " 字符）" : "内置模板"),
      "网页检索　" + (q.custom.web ? "开启" : "关闭"),
      "队列　" + q.queue.size + " 篇（含等待 PDF 的条目）",
      current ? (current.state || "检查中") + "　" + (current.title || current.key) : "",
      "\n" + cli + "\n",
      "本次会话",
      q.recent.join("\n") || "暂无处理记录",
      "\n个人文库的题录与正文会通过本机 Codex CLI 发送给所用模型并消耗账号额度。",
    ]
      .filter(Boolean)
      .join("\n"),
  );
}
async function chooseCLI() {
  const value = ask(
    "填写本机 Codex 可执行文件的完整路径（Windows 请选 codex.exe）。留空恢复自动查找。",
    jobs.get("executable", ""),
  );
  if (value === undefined) return;
  const path = value ? await NotesCLI.resolve(value) : "";
  const info = await NotesCLI.version(path);
  jobs.set("executable", path);
  tell("检测通过\n" + info);
}
function configureFocus() {
  const v = ask("笔记中的复现建议应关联什么研究方向？留空则仅按论文本身分析。", jobs.focus);
  if (v !== undefined) jobs.set("focus", v.slice(0, 550) || "仅按论文本身分析。");
}
function entry(label, act, show) {
  return {
    menuType: "menuitem",
    onShowing(_ev, ctx) {
      ctx.menuElem.setAttribute("label", typeof label === "function" ? label() : label);
      if (show) show(ctx);
    },
    onCommand() {
      Promise.resolve()
        .then(act)
        .catch((e) => tell(e.message));
    },
  };
}
function registerMenus(id) {
  const register = (menuID, target, menus) => {
    const handle = Zotero.MenuManager.registerMenu({ menuID, pluginID: id, target, menus });
    if (!handle) throw Error("无法注册 Zotero 菜单 " + menuID);
    menuHandles.push(handle);
  };
  const sep = () => ({ menuType: "separator" });
  const commands = [
    entry("为所选论文生成笔记", manual, (c) => c.setEnabled(selected().length > 0)),
    entry("查看队列与检测 CLI…", status),
    sep(),
    ...Object.entries(scopes).map(([key, name]) =>
      entry(
        () => (jobs.mode === key ? "✓　" : "　　") + name,
        () => {
          if (jobs.mode !== key) {
            jobs.reset(key);
            jobs.log({ title: "自动生成" }, name, true);
          }
        },
      ),
    ),
    sep(),
    entry("自定义提示词…", () => openPromptEditor(jobs)),
    entry(
      "导出所选笔记为 Markdown…",
      () => exportMarkdown(selected()),
      (c) => c.setEnabled(selected().length === 1 && selected()[0].isNote()),
    ),
    entry("设置研究方向…", configureFocus, (c) => c.setEnabled(!jobs.custom.enabled)),
    entry("指定 Codex 程序…", chooseCLI),
  ];
  register("paper-notes-tools", "main/menubar/tools", [
    {
      menuType: "submenu",
      onShowing(_ev, ctx) {
        ctx.menuElem.setAttribute(
          "label",
          addonTitle + (jobs.queue.size ? " (" + jobs.queue.size + ")" : ""),
        );
      },
      menus: commands,
    },
  ]);
  register("paper-notes-item", "main/library/item", [
    entry(
      "导出为 Markdown…",
      () => exportMarkdown(selected()),
      (c) => c.setVisible(selected().length === 1 && selected()[0].isNote()),
    ),
    entry("用 Codex 生成论文笔记", manual, (c) => {
      c.setVisible(
        selected().some(
          (obj) =>
            obj.libraryID === Zotero.Libraries.userLibraryID &&
            (obj.isPDFAttachment() ||
              PaperNotesCore.paperTypes.has(Zotero.ItemTypes.getName(obj.itemTypeID))),
        ),
      );
    }),
  ]);
}
async function startup({ id }) {
  await Zotero.initializationPromise;
  jobs = new NoteQueue();
  registerMenus(id);
  jobs.start();
}
function shutdown(_data, reason) {
  closePromptEditor();
  if (jobs) jobs.stop(reason !== APP_SHUTDOWN);
  for (const handle of menuHandles.splice(0)) Zotero.MenuManager.unregisterMenu(handle);
}
