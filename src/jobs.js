var NoteQueue = class {
  constructor() {
    this.live = true;
    this.queue = new Map();
    this.recent = [];
    this.standalone = new Map();
    this.running = null;
    this.timer = null;
    this.pauseMs = 3400;
  }
  get(key, fallback) {
    return Zotero.Prefs.get("codexPaperNotes." + key) ?? fallback;
  }
  set(key, v) {
    Zotero.Prefs.set("codexPaperNotes." + key, v);
  }
  get mode() {
    return this.get("scope", "all");
  }
  get focus() {
    return this.get("focus", "根据论文所属领域，优先分析核心贡献、关键对照和可复现性。");
  }
  get custom() {
    const data = JSON.parse(this.get("customPrompt", "{}"));
    const text = NoteMarkdown.instructions(data.text);
    return {
      text,
      enabled: !!text && data.enabled === true,
      web: !!text && data.enabled === true && data.web === true,
    };
  }
  async compose(j, meta, source, key) {
    const executable = this.get("executable", ""),
      live = () => this.alive(j),
      options = this.custom;
    if (!options.enabled) {
      j.state = "Codex 生成中";
      const out = await NotesCLI.generate(
        executable,
        PaperNotesCore.prompt(meta, source, this.focus),
        live,
      );
      return PaperNotesCore.render(out, meta, key, source);
    }
    let correction = null;
    for (let pass = 0; pass < 2; pass++) {
      if (!live()) throw Error("已取消");
      j.state = correction
        ? "校对 Markdown"
        : options.web
          ? "Codex 联网核实中"
          : "Codex 自定义笔记";
      const input = NoteMarkdown.prompt(meta, source, options, correction);
      const out = await NotesCLI.generate(executable, input, live, {
        schema: NoteMarkdown.schema,
        web: options.web && !correction,
      });
      if (!live()) throw Error("已取消");
      if (out.key !== meta.key) throw Error("条目键不匹配");
      try {
        return NoteMarkdown.render(out, meta, key, source, options, correction?.previous).html;
      } catch (e) {
        if (pass || typeof out.markdown !== "string" || out.markdown.length > 32000) throw e;
        correction = { previous: out, reason: e.message };
      }
    }
  }
  saveQueue() {
    this.set(
      "pending",
      JSON.stringify(Array.from(this.queue.values(), (j) => [j.id, j.key, j.manual, j.until])),
    );
  }
  start() {
    this.observer = Zotero.Notifier.registerObserver(this, ["item"], "codexPaperNotes");
    try {
      for (const [id, key, manual, until] of JSON.parse(this.get("pending", "[]"))) {
        if (
          !Number.isInteger(id) ||
          !/^[A-Z0-9]{8}$/.test(key) ||
          until < Date.now() ||
          (!manual && this.mode === "off")
        )
          continue;
        this.queue.set(id, { id, key, manual, until, due: Date.now() + this.pauseMs, tries: 0 });
      }
    } catch {}
    this.pump();
  }
  stop(remove = false) {
    this.live = false;
    clearTimeout(this.timer);
    if (this.observer) Zotero.Notifier.unregisterObserver(this.observer);
    NotesCLI.cancel();
    if (remove) this.queue.clear();
    this.saveQueue();
  }
  reset(scope) {
    this.set("scope", scope);
    for (const [id, j] of this.queue) if (!j.manual) this.queue.delete(id);
    if (this.running && !this.running.manual) NotesCLI.cancel();
    this.saveQueue();
    this.pump();
  }
  notify(event, type, ids, extra) {
    if (!this.live || this.mode === "off" || type !== "item" || !["add", "modify"].includes(event))
      return;
    // Do not block Zotero's database transaction or react to unrelated edits.
    const selected = ids.filter(
      (id) =>
        event === "add" ||
        this.standalone.has(Number(id)) ||
        this.queue.has(Number(id)) ||
        Object.hasOwn(extra?.[id]?.changed || {}, "parentKey"),
    );
    if (!selected.length) return;
    setTimeout(async () => {
      if (!this.live || this.mode === "off") return;
      for (const id of selected) {
        try {
          const obj = await Zotero.Items.getAsync(Number(id));
          if (!obj || obj.deleted || obj.libraryID !== Zotero.Libraries.userLibraryID) continue;
          if (event === "add" && (obj.synced || extra?.[id]?.fromSync)) continue;
          if (obj.isPDFAttachment() && !obj.parentID) {
            this.standalone.set(obj.id, Date.now());
            for (const [i, when] of this.standalone)
              if (Date.now() - when > 3600000) this.standalone.delete(i);
            continue;
          }
          if (obj.isPDFAttachment()) this.standalone.delete(obj.id);
          const item = await this.parent(obj);
          if (item) this.enqueue(item, false);
        } catch (e) {
          Zotero.debug("Codex 论文笔记：事件读取失败 " + e.name);
        }
      }
    }, 40);
  }
  async parent(obj) {
    if (!obj || obj.deleted || obj.libraryID !== Zotero.Libraries.userLibraryID) return null;
    const item =
      obj.isPDFAttachment() && obj.parentID ? await Zotero.Items.getAsync(obj.parentID) : obj;
    if (
      !item ||
      item.deleted ||
      item.libraryID !== Zotero.Libraries.userLibraryID ||
      !item.isRegularItem() ||
      !PaperNotesCore.paperTypes.has(Zotero.ItemTypes.getName(item.itemTypeID))
    )
      return null;
    return item;
  }
  inScope(item) {
    if (this.mode === "all") return true;
    if (this.mode === "off") return false;
    return item.getCollections().some((id) => {
      let c = Zotero.Collections.get(id);
      while (c && c.parentID) c = Zotero.Collections.get(c.parentID);
      return c?.name === "毕业论文";
    });
  }
  enqueue(item, manual) {
    if (!this.live || (!manual && this.mode === "off")) return;
    const j = this.queue.get(item.id);
    if (j) {
      if (manual) j.manual = true;
      if (j !== this.running) j.due = Date.now() + (manual ? 50 : this.pauseMs);
    } else {
      this.queue.set(item.id, {
        id: item.id,
        key: item.key,
        manual,
        due: Date.now() + (manual ? 50 : this.pauseMs),
        until: Date.now() + 24 * 3600000,
        tries: 0,
      });
    }
    this.saveQueue();
    this.pump();
  }
  pump() {
    clearTimeout(this.timer);
    if (!this.live || this.running || !this.queue.size) return;
    const j = Array.from(this.queue.values()).sort((a, b) => a.due - b.due)[0];
    this.timer = setTimeout(
      async () => {
        if (!this.live || this.queue.get(j.id) !== j) return;
        this.running = j;
        let retry = false;
        try {
          retry = await this.run(j);
        } catch (e) {
          if (this.alive(j))
            this.log(j, "未生成 · " + String(e.message || "处理失败").slice(0, 120), true);
        } finally {
          if (this.live) {
            if (this.queue.get(j.id) === j) {
              if (retry && Date.now() < j.until) {
                j.tries++;
                j.due = Date.now() + Math.min(60000, 2500 * 2 ** Math.min(5, j.tries));
              } else this.queue.delete(j.id);
            }
            this.running = null;
            this.saveQueue();
            this.pump();
          }
        }
      },
      Math.max(20, j.due - Date.now()),
    );
  }
  alive(j) {
    return this.live && this.queue.get(j.id) === j && (j.manual || this.mode !== "off");
  }
  log(j, message, show = false) {
    const title = (j.title || j.key || "").replace(/[<>\r\n]/g, " ").slice(0, 50);
    this.recent.unshift(new Date().toLocaleTimeString() + "　" + message + "\n" + title);
    this.recent = this.recent.slice(0, 7);
    if (show && this.live) {
      try {
        const win = new Zotero.ProgressWindow({ closeOnClick: true });
        win.changeHeadline("Codex 论文笔记");
        win.addDescription((message + "　" + title).replace(/[<&>]/g, " "));
        win.show();
        win.startCloseTimer(4700);
      } catch {}
    }
  }
  async existing(item) {
    for (const id of item.getNotes()) {
      const n = await Zotero.Items.getAsync(id);
      if (n && !n.deleted && PaperNotesCore.complete(n.getNote())) return true;
    }
    return false;
  }
  async attachments(item) {
    const out = [];
    for (const id of item.getAttachments()) {
      const a = await Zotero.Items.getAsync(id);
      if (!a || a.deleted || !a.isPDFAttachment()) continue;
      const path = await a.getFilePathAsync();
      if (!path) continue;
      try {
        const stat = await IOUtils.stat(path);
        if (stat.size < 120) continue;
        out.push({
          a,
          path,
          stat,
          secondary:
            /[._ -](?:compare|translated|supplement|supporting|appendix|mono|dual)|译文|补充材料/i.test(
              a.attachmentFilename || "",
            ),
        });
      } catch {}
    }
    return out.sort((a, b) => Number(a.secondary) - Number(b.secondary) || a.a.id - b.a.id);
  }
  async run(j) {
    const item = await this.parent(await Zotero.Items.getAsync(j.id));
    if (!item || item.key !== j.key || !this.alive(j)) return;
    j.title = item.getField("title");
    if (!j.manual && !this.inScope(item)) return j.tries < 2;
    if (await this.existing(item)) {
      this.log(j, "跳过，已有完整笔记", j.manual);
      return;
    }
    if (!j.title?.trim()) {
      if (!j.manual && j.tries < 7) return true;
      throw Error("论文标题为空");
    }
    const files = await this.attachments(item);
    if (!files.length) {
      if (!j.manual && j.tries < 18) return true;
      this.log(j, "等待本地 PDF，补附件后可右键重试", j.manual);
      return;
    }
    let chosen, source, why;
    for (const f of files) {
      if (!this.alive(j)) return;
      try {
        await new Promise((res) => setTimeout(res, 1200));
        const stable = await IOUtils.stat(f.path);
        if (stable.size !== f.stat.size || stable.lastModified !== f.stat.lastModified) return true;
        j.state = "读取 PDF";
        const full = await Zotero.PDFWorker.getFullText(f.a.id, null);
        source = PaperNotesCore.pages(full);
        chosen = f;
        break;
      } catch (e) {
        why = e.message;
      }
    }
    if (!source) {
      if (!j.manual && j.tries < 3) return true;
      throw Error(why?.includes("OCR") ? why : "PDF 无法提取，请检查下载、加密或 OCR");
    }
    if (!this.alive(j) || (await this.existing(item))) return;
    const meta = {
      key: item.key,
      title: j.title,
      year: item.getField("date").slice(0, 12),
      publication: item.getField("publicationTitle", false, true),
      DOI: item.getField("DOI"),
    };
    const noteHTML = await this.compose(j, meta, source, chosen.a.key);
    if (!this.alive(j)) return;
    const stat = await IOUtils.stat(chosen.path);
    if (stat.size !== chosen.stat.size || stat.lastModified !== chosen.stat.lastModified)
      throw Error("附件已更新，请重新生成");
    j.state = "保存中";
    const saved = await Zotero.DB.executeTransaction(async () => {
      const fresh = await this.parent(await Zotero.Items.getAsync(j.id));
      const pdf = await Zotero.Items.getAsync(chosen.a.id);
      if (
        !fresh ||
        fresh.key !== j.key ||
        !pdf ||
        pdf.deleted ||
        pdf.parentID !== fresh.id ||
        pdf.key !== chosen.a.key ||
        fresh.getField("title") !== meta.title ||
        (!j.manual && !this.inScope(fresh))
      )
        return false;
      if ((await this.existing(fresh)) || !this.alive(j)) return false;
      const note = new Zotero.Item("note");
      note.libraryID = fresh.libraryID;
      note.parentID = fresh.id;
      note.setNote(noteHTML);
      await note.save({ skipSelect: true });
      return true;
    });
    this.log(j, saved ? "已添加阅读笔记" : "已跳过，条目或笔记发生变化", saved || j.manual);
  }
};
