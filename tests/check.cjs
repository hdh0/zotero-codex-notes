const fs = require("node:fs"),
  vm = require("node:vm"),
  assert = require("node:assert/strict");
process.chdir(require("node:path").join(__dirname, ".."));
const box = {};
vm.createContext(box);
for (const f of ["core", "jobs"]) vm.runInContext(fs.readFileSync("src/" + f + ".js", "utf8"), box);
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
console.log(tests, "checks completed");
