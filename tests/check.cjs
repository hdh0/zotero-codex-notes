const fs = require("node:fs"),
  vm = require("node:vm"),
  assert = require("node:assert/strict");
process.chdir(require("node:path").join(__dirname, ".."));
const box = { URL };
vm.createContext(box);
for (const f of ["core", "markdown", "jobs"])
  vm.runInContext(fs.readFileSync("src/" + f + ".js", "utf8"), box);
const c = box.PaperNotesCore;
let tests = 0;
function test(name, f) {
  f();
  tests++;
  console.log("PASS", name);
}
test("keep short comments", () => assert.equal(c.complete("<p>保留这条个人备注</p>"), false));
test("protect full note", () => assert(c.complete("<p>基本信息 研究问题 复现价值</p>")));
test("protect free-form long notes", () => assert(c.complete("<p>" + "内容".repeat(300) + "</p>")));
test("no abstract fallback", () =>
  assert.throws(() => c.pages({ text: "", totalPages: 2 }), /OCR/));
const s = c.pages({
  text:
    "Test article on feature learning. ".repeat(24) +
    "\fExperimental results on 472 samples. Accuracy was 93 percent.",
  totalPages: 2,
});
test("identify page from source", () =>
  assert.equal(
    c.verifyPage({ page: 1, evidence: "on 472 samples. Accuracy was 93 percent." }, s),
    2,
  ));
test("reject missing evidence", () =>
  assert.equal(c.verifyPage({ page: 1, evidence: "there were 9876 samples" }, s), 0));
test("no unverified page numbers", () =>
  assert.equal(c.pages({ text: s.body, totalPages: 6 }).numbered, false));
test("protect all page boundaries in long thesis", () => {
  const t = c.pages({
    text: Array.from({ length: 240 }, (_, i) => "page" + i + "中文摘要".repeat(800) + "尾部").join(
      "\f",
    ),
    totalPages: 240,
  });
  assert(
    t.trimmed &&
      t.body.length < 80000 &&
      t.body.includes("[[P240]] page239") &&
      t.body.endsWith("尾部"),
  );
});
test("paper types", () =>
  assert(
    c.paperTypes.has("thesis") &&
      c.paperTypes.has("journalArticle") &&
      !c.paperTypes.has("note") &&
      !c.paperTypes.has("attachment"),
  ));
test("thesis collection and nested subcollection", () => {
  let scope = "thesis";
  box.Zotero = {
    Prefs: { get: () => scope },
    Collections: {
      get: (id) =>
        ({ 1: { name: "毕业论文" }, 2: { name: "其他" }, 3: { name: "子分类", parentID: 1 } })[id],
    },
  };
  const q = new box.NoteQueue();
  assert(q.inScope({ getCollections: () => [3] }));
  assert(!q.inScope({ getCollections: () => [2] }));
  scope = "off";
  assert(!q.inScope({ getCollections: () => [1] }));
  scope = "all";
  assert(q.inScope({ getCollections: () => [] }));
});
test("block attachment mismatch", () =>
  assert.throws(() => c.render({ key: "ABCD1234" }, { key: "23456789" }, "123456AB", s), /不匹配/));
test("reject fabricated evidence instead of attaching an empty note", () =>
  assert.throws(
    () =>
      c.render(
        {
          key: "ABCD1234",
          results: [{ evidence: "fabricated statement", page: 1, claim: "irrelevant" }],
        },
        { key: "ABCD1234" },
        "123456AB",
        s,
      ),
    /定位/,
  ));
const md = box.NoteMarkdown;
const settings = {
  text: "### 1. 对比\n### 2. 证据\n在140字以内，以 ## 一句话锐评 收尾。",
  web: true,
};
const draft = {
  key: "TEST1234",
  markdown:
    "## 1. 对比\n- **发现** [出处](https://example.org/study)\n## 2. 证据\n- 样本共 472 个。[[P1]]\n## 一句话锐评\n这是测试。",
  evidence: [{ page: 1, quote: "on 472 samples. Accuracy was 93 percent." }],
};
const meta = { key: draft.key, title: "Paper" };
const make = (d = draft, cfg = settings, prior = null) =>
  md.render(d, meta, "TEST2345", s, cfg, prior);
test("custom prompt takes precedence", () => {
  const p = md.prompt(meta, s, settings);
  assert(p.includes(settings.text) && p.includes("网页检索") && !p.includes("700 至 1000"));
  assert.equal(md.rules(settings.text).limit, 140);
  assert.equal(md.rules(settings.text).headings.length, 3);
  assert(md.prompt(meta, s, { ...settings, web: false }).includes("关闭联网"));
});
test("Markdown retains headings, links and corrected page number", () => {
  const r = make();
  assert(r.html.includes("<h2>一句话锐评</h2>") && r.html.includes("<strong>发现</strong>"));
  assert(r.markdown.endsWith("这是测试。") && r.markdown.includes("?page=2"));
  assert.equal(md.count("## 标题\n- **样本**[文](https://example.org)"), 5);
});
test("reject overlong notes instead of slicing off conclusions", () => {
  assert.throws(
    () => make({ ...draft, markdown: draft.markdown.replace("发现", "长度".repeat(200)) }),
    /超出上限/,
  );
});
test("require supplied sections and one final sentence", () => {
  assert.throws(
    () => make({ ...draft, markdown: draft.markdown.replace("## 2. 证据", "") }),
    /标题/,
  );
  assert.throws(() => make({ ...draft, markdown: draft.markdown + "多余的一句。" }), /一句话/);
});
test("escape HTML and reject injected link targets", () => {
  assert(md.html("**<script>**", "pdf").includes("&lt;script&gt;"));
  for (const href of [
    "javascript:alert",
    "file:///x",
    "https://user:pass@example.org",
    "data:text/html,1",
    "zotero://select/library/items/TEST9999",
  ]) {
    assert.throws(() =>
      make({ ...draft, markdown: draft.markdown.replace("https://example.org/study", href) }),
    );
  }
});
test("repair may not add a source URL", () => {
  assert.throws(
    () => make({ ...draft, markdown: draft.markdown.replace("study", "other") }, settings, draft),
    /引入/,
  );
});
test("unmatched quotes block the custom note", () => {
  assert.throws(
    () => make({ ...draft, evidence: [{ page: 1, quote: "made up content and numbers" }] }),
    /定位失败/,
  );
});
console.log(tests, "checks completed");
