/* Keep the editor in the Zotero window. No remote resources or scripts. */
var promptEditor = null;
function closePromptEditor() {
  if (promptEditor) {
    try {
      promptEditor.close();
      promptEditor.remove();
    } catch {}
    promptEditor = null;
  }
}
function picker(mode, title) {
  const { FilePicker } = ChromeUtils.importESModule(
    "chrome://zotero/content/modules/filePicker.mjs",
  );
  const p = new FilePicker();
  p.init(Zotero.getMainWindow(), title, p[mode]);
  return p;
}
function openPromptEditor(queue) {
  const win = Zotero.getMainWindow(),
    doc = win.document;
  closePromptEditor();
  function el(parent, tag, body, styles = {}) {
    const node = doc.createElementNS("http://www.w3.org/1999/xhtml", tag);
    if (body) node.textContent = body;
    Object.assign(node.style, styles);
    parent.appendChild(node);
    return node;
  }
  const dialog = el(doc.documentElement, "dialog", "", {
    width: "min(760px, 85vw)",
    maxHeight: "88vh",
    margin: "auto",
    border: "1px solid #89999866",
    borderRadius: "14px",
    padding: "0",
    background: "Canvas",
    color: "CanvasText",
    boxShadow: "0 16px 68px #0004",
    font: "14px system-ui, sans-serif",
    textAlign: "left",
  });
  dialog.id = "paper-notes-editor";
  dialog.setAttribute("aria-label", "Codex 论文笔记 · 自定义提示词");
  promptEditor = dialog;
  const wrap = el(dialog, "div", "", {
    display: "flex",
    flexDirection: "column",
    gap: "14px",
    padding: "22px 24px",
  });
  const row = { display: "flex", alignItems: "center", gap: "14px", flexWrap: "wrap" };
  const top = el(wrap, "div", "", { ...row, justifyContent: "space-between" });
  el(top, "div", "自定义提示词", { fontSize: "20px", fontWeight: "650" });
  const count = el(top, "span", "", { fontSize: "13px", opacity: ".78" });
  const opts = el(wrap, "div", "", { ...row, gap: "24px" });
  const cfg = queue.custom;
  function checkbox(name, label, checked) {
    const l = el(opts, "label", "", {
      display: "inline-flex",
      alignItems: "center",
      gap: "7px",
      cursor: "pointer",
    });
    const c = el(l, "input", "", {
      width: "17px",
      height: "17px",
      accentColor: "#14655e",
      margin: "0",
    });
    c.id = "paper-notes-" + name;
    c.type = "checkbox";
    c.checked = checked;
    c.setAttribute("aria-label", label);
    el(l, "span", label);
    return c;
  }
  const enable = checkbox("enabled", "启用自定义提示词", cfg.enabled);
  const web = checkbox("web", "使用网页检索", cfg.web);
  const field = el(wrap, "textarea", "", {
    background: "Field",
    color: "FieldText",
    padding: "14px",
    font: "14px/1.65 system-ui, sans-serif",
    minHeight: "180px",
    height: "min(43vh, 440px)",
    resize: "vertical",
    width: "100%",
    border: "1px solid #809a9688",
    borderRadius: "7px",
    boxSizing: "border-box",
    whiteSpace: "pre-wrap",
    userSelect: "text",
    cursor: "text",
  });
  field.id = "paper-notes-instructions";
  field.setAttribute("aria-label", "完整提示词");
  field.placeholder =
    "粘贴完整提示词，也可以从 Markdown 或纯文本文件导入。论文题录和正文由插件自动附加。";
  field.spellcheck = false;
  field.maxLength = 25000;
  field.value = cfg.text;
  const notice = el(wrap, "div", "", { fontSize: "13px", lineHeight: "1.6", opacity: ".87" });
  const controls = el(wrap, "div", "", { ...row, justifyContent: "space-between" });
  const right = el(controls, "div", "", row);
  function button(parent, label, handler, primary = false) {
    const b = el(parent, "button", label, {
      color: primary ? "white" : "CanvasText",
      background: primary ? "#14655e" : "transparent",
      padding: "7px 15px",
      border: "1px solid #78908c88",
      borderRadius: "7px",
      font: "inherit",
      cursor: "pointer",
    });
    b.type = "button";
    b.addEventListener("click", () => {
      try {
        handler();
      } catch (e) {
        notice.textContent = e.message;
      }
    });
    return b;
  }
  const importBtn = button(controls, "导入文件…", () => {
    (async () => {
      const fp = picker("modeOpen", "选择 Markdown 或文本提示词");
      fp.appendFilter("提示词", "*.md; *.txt");
      if ((await fp.show()) !== fp.returnOK || !fp.file) return;
      if ((await IOUtils.stat(fp.file)).size > 100000) throw Error("提示词文件过大");
      field.value = NoteMarkdown.instructions(await IOUtils.readUTF8(fp.file));
      enable.checked = true;
      update();
      field.focus();
    })().catch((e) => {
      notice.textContent = e.message;
    });
  });
  controls.insertBefore(importBtn, right);
  button(right, "取消", closePromptEditor);
  const save = button(
    right,
    "保存设置",
    () => {
      const text = NoteMarkdown.instructions(field.value);
      if (enable.checked && !text) throw Error("请输入提示词，或取消勾选以使用内置模板");
      queue.set(
        "customPrompt",
        JSON.stringify({ text, enabled: enable.checked, web: web.checked && enable.checked }),
      );
      closePromptEditor();
    },
    true,
  );
  save.id = "paper-notes-save";
  function update() {
    const t = field.value.trim();
    const { limit, headings } = NoteMarkdown.rules(t);
    count.textContent = [
      t.length + " 个字符",
      limit ? "上限 " + limit + " 字" : "",
      headings.length > 1 ? headings.length + " 个标题" : "",
    ]
      .filter(Boolean)
      .join("  ·  ");
    web.disabled = !enable.checked;
    notice.textContent = !enable.checked
      ? "当前使用内置模板。保存后可随时切回自定义提示词。"
      : "新任务将使用此提示词替换内置模板。生成时会将提示词与提取的论文内容交给 Codex。" +
        (web.checked
          ? "开启检索后，公开题录和学术关键词可能用于网页搜索。"
          : "当前不使用网页搜索。");
  }
  field.addEventListener("input", () => {
    if (field.value.trim()) enable.checked = true;
    update();
  });
  enable.addEventListener("change", update);
  web.addEventListener("change", update);
  dialog.addEventListener("keydown", (event) => event.stopPropagation());
  dialog.addEventListener(
    "close",
    () => {
      if (promptEditor === dialog) promptEditor = null;
      dialog.remove();
    },
    { once: true },
  );
  update();
  dialog.showModal();
  field.focus();
  return dialog;
}

// Convert the current, possibly edited note. Parse into an inert template so
// images and scripts in unrelated Zotero notes cannot load during export.
function asMarkdown(html) {
  const doc = Zotero.getMainWindow().document;
  const template = doc.createElementNS("http://www.w3.org/1999/xhtml", "template");
  template.innerHTML = html;
  function convert(n) {
    if (n.nodeType === 3) return n.textContent;
    if (n.nodeType !== 1 && n.nodeType !== 11) return "";
    const tag = n.localName;
    if (["script", "style", "iframe", "object", "embed", "img"].includes(tag)) return "";
    const contents = Array.from(n.childNodes, convert).join("");
    switch (tag) {
      case "h1":
      case "h2":
      case "h3":
      case "h4":
      case "h5":
      case "h6":
        return "## " + contents.trim() + "\n\n";
      case "p":
        return contents.trim() + "\n\n";
      case "br":
        return "\n";
      case "li":
        return "- " + contents.trim() + "\n";
      case "ul":
      case "ol":
        return contents.trim() + "\n\n";
      case "hr":
        return "---\n\n";
      case "strong":
      case "b":
        return "**" + contents + "**";
      case "em":
      case "i":
        return "*" + contents + "*";
      case "code":
        return "\x60" + contents + "\x60";
      case "a": {
        const url = n.getAttribute("href") || "";
        if (
          !NoteMarkdown.safeURL(url) &&
          !/^zotero:\/\/(?:open-pdf|select)\/library\/items\/[A-Z0-9]{8}(?:\?page=\d+)?$/.test(url)
        )
          return contents;
        return (
          "[" +
          contents.replace(/\]/g, "\\]") +
          "](" +
          url.replace(/\(/g, "%28").replace(/\)/g, "%29") +
          ")"
        );
      }
      default:
        return contents;
    }
  }
  return (
    convert(template.content)
      .replace(/\n{3,}/g, "\n\n")
      .trim() + "\n"
  );
}
async function exportMarkdown(items) {
  if (items.length !== 1 || !items[0].isNote()) throw Error("请先选择一条笔记");
  const n = items[0];
  const body = asMarkdown(n.getNote());
  const paper = n.parentID ? await Zotero.Items.getAsync(n.parentID) : null;
  const title = paper?.getField("title") || n.getNoteTitle() || n.key;
  const fp = picker("modeSave", "导出笔记为 Markdown");
  fp.appendFilter("Markdown", "*.md");
  fp.defaultString =
    title
      .replace(/[\\/:*?"<>|\r\n]/g, " ")
      .trim()
      .slice(0, 96) +
    "-" +
    n.key +
    ".md";
  const result = await fp.show();
  if (![fp.returnOK, fp.returnReplace].includes(result) || !fp.file) return;
  const path = /\.md$/i.test(fp.file) ? fp.file : fp.file + ".md";
  if (path !== fp.file && (await IOUtils.exists(path)))
    throw Error("同名 .md 文件已存在，请更换文件名");
  await IOUtils.writeUTF8(path, body, {
    mode: result === fp.returnReplace && path === fp.file ? "overwrite" : "create",
  });
}
