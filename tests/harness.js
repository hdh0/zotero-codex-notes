const startOriginal = startup;
startup = async (data) => {
  const dir = Zotero.DataDirectory.dir;
  if (dir !== testDir) return;
  const write = async (x) =>
    await IOUtils.writeUTF8(PathUtils.join(testDir, "testlog.json"), JSON.stringify(x, null, 2));
  const log = { step: "startup", zotero: Zotero.version, data: dir };
  await write(log);
  try {
    // The real CLI is used for --version only. Never contact a model from tests.
    const { Subprocess } = ChromeUtils.importESModule("resource://gre/modules/Subprocess.sys.mjs");
    NotesCLI = createNotesCLI({
      pathSearch: (name) => Subprocess.pathSearch(name),
      call(options) {
        if (options.arguments[0] === "--version") return Subprocess.call(options);
        if (options.arguments[0] !== "exec") throw Error("Unexpected test command");
        return Subprocess.call({
          ...options,
          command: testNode,
          arguments: [testHelper, ...options.arguments],
        });
      },
    });
    await startOriginal(data);
    log.menus = menuHandles;
    log.observer = jobs.observer;
    log.step = "ready";
    await write(log);
    setTimeout(testRun, 700);
  } catch (e) {
    log.error = e.message + " " + e.stack;
    await write(log);
    setTimeout(quit, 300);
  }
  function quit() {
    if (Zotero.DataDirectory.dir === testDir)
      Services.startup.quit(Components.interfaces.nsIAppStartup.eForceQuit);
  }
  async function testRun() {
    try {
      const delay = (ms) => new Promise((r) => setTimeout(r, ms));
      jobs.pauseMs = 450;
      jobs.log = (j, message) => {
        log.events = (log.events || []).concat([message]);
      };
      log.cli = await NotesCLI.version("");
      log.step = "CLI version";
      await write(log);
      const win = Zotero.getMainWindow();
      const elm = win.document.createXULElement("menupopup");
      Zotero.MenuManager.updateMenuPopup(elm, "main/menubar/tools", {
        event: new win.Event("popupshowing"),
        tabType: "library",
      });
      log.menuLabel = elm.querySelector("menu")?.getAttribute("label");
      const sub = elm.querySelector("menu > menupopup");
      if (sub) {
        sub.dispatchEvent(new win.Event("popupshowing"));
        log.actions = Array.from(sub.querySelectorAll("menuitem"), (e) => e.getAttribute("label"));
      }
      let calls = 0;
      const realGenerate = NotesCLI.generate;
      NotesCLI.generate = async (path, input, alive) => {
        ++calls;
        if (!alive() || !input.includes("[[P2]]") || !input.includes("42 red circles"))
          throw Error("Source pages not recovered");
        return await realGenerate(
          path,
          input + " 原文传输 sample block ".repeat(8000) + "完整性测试",
          alive,
        );
      };
      const before = Date.now();
      const paper = new Zotero.Item("journalArticle");
      paper.libraryID = Zotero.Libraries.userLibraryID;
      paper.setField("title", "Testing a new paper");
      await paper.saveTx();
      log.step = "saved article";
      await write(log);
      await delay(310);
      const attach = await Zotero.Attachments.importFromFile({
        file: PathUtils.join(dir, "sample.pdf"),
        parentItemID: paper.id,
        contentType: "application/pdf",
      });
      log.attachment = attach.key;
      log.step = "PDF attached";
      await write(log);
      for (let k = 0; k < 45; k++) {
        await delay(350);
        if (paper.getNotes().length) break;
      }
      log.runTime = Date.now() - before;
      log.generated = paper.getNotes().length;
      if (!log.generated) {
        log.queue = [...jobs.queue.values()];
        throw Error("No note saved");
      }
      const note = await Zotero.Items.getAsync(paper.getNotes()[0]);
      log.child = note.parentID === paper.id;
      log.html = note.getNote();
      log.pageLink = log.html.includes(attach.key + "?page=2");
      log.escaped = log.html.includes("&lt;script&gt;") && !log.html.includes("<script>");
      jobs.enqueue(paper, true);
      jobs.enqueue(paper, true);
      await delay(520);
      log.calls = calls;
      log.afterRepeat = paper.getNotes().length;
      log.unmatchedSkipped = !log.html.includes("假结果不能写入");
      jobs.reset("off");
      const other = new Zotero.Item("journalArticle");
      other.libraryID = Zotero.Libraries.userLibraryID;
      other.setField("title", "Second article");
      await other.saveTx();
      const short = new Zotero.Item("note");
      short.parentID = other.id;
      short.setNote("<p>保留这条个人备注</p>");
      await short.saveTx();
      await Zotero.Attachments.importFromFile({
        file: PathUtils.join(dir, "sample.pdf"),
        parentItemID: other.id,
        contentType: "application/pdf",
      });
      await delay(650);
      log.paused = jobs.queue.size === 0;
      const cliGeneration = NotesCLI.generate;
      NotesCLI.generate = async () => {
        throw Error("Test failure");
      };
      jobs.enqueue(other, true);
      await delay(1820);
      log.failedSafely = other.getNotes().length === 1 && jobs.queue.size === 0;
      NotesCLI.generate = cliGeneration;
      jobs.enqueue(other, true);
      for (let t = 0; t < 25 && other.getNotes().length < 2; t++) await delay(250);
      log.retried = other.getNotes().length === 2 && short.getNote().includes("保留这条个人备注");
      log.step = "done";
    } catch (e) {
      log.error = e.message + " " + e.stack;
    }
    await write(log);
    setTimeout(quit, 450);
  }
};
