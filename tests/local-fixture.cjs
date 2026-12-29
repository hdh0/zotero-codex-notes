const fs = require("node:fs");
const args = process.argv.slice(2);
const raw = fs.readFileSync(0, "utf8");
if (
  !raw.includes("题录 ") ||
  !raw.includes("42 red circles") ||
  !raw.includes("[[P2]]") ||
  !raw.endsWith("完整性测试") ||
  raw.length < 110000
)
  throw Error("Incomplete input");
if (
  !(
    args[0] === "exec" &&
    args.includes("--ephemeral") &&
    args.includes("read-only") &&
    args.at(-1) === "-"
  )
)
  throw Error("Incorrect options");
const schema = JSON.parse(fs.readFileSync(args[args.indexOf("--output-schema") + 1], "utf8"));
const key = JSON.parse(raw.split("\n题录 ")[1].split("\n")[0]).key;
if (schema.properties.markdown) {
  if (!raw.includes("### 1. 样例") || raw.includes("700 至 1000")) throw Error("Template conflict");
  const repair = raw.includes("修订要求");
  if (!repair && (!args.includes('web_search="live"') || !args.includes("--json")))
    throw Error("Live search was not requested");
  if (repair && !args.includes('web_search="disabled"'))
    throw Error("Unexpected second web request");
  if (!repair)
    process.stdout.write(
      JSON.stringify({
        type: "item.completed",
        item: { id: "s1", type: "web_search", query: "academic article" },
      }) + "\n",
    );
  const markdown =
    "## 1. 样例\n- **发现** [文章](https://example.org/paper)\n\n## 2. 结果\n- 42 个。[[P2]]" +
    (repair ? "" : "需压缩".repeat(120)) +
    "\n\n## 一句话锐评\n这里是测试。";
  fs.writeFileSync(
    args[args.indexOf("-o") + 1],
    JSON.stringify({
      key,
      markdown,
      evidence: [{ page: 2, quote: "42 red circles were visible on the second page" }],
    }),
  );
  process.exitCode = 0;
} else {
  const answer = {
    key,
    caption: "测试论文 · 计数",
    venue: "2026",
    team: "A & B",
    problem: "测试问题",
    advances: ["研究内容"],
    method: "方法",
    origins: ["已有方法"],
    results: [
      { claim: "完好的 42", page: 1, evidence: "42 red circles were visible on the second page" },
      { claim: "假结果不能写入", page: 1, evidence: "nonsense not found on any page" },
    ],
    limits: ["疑点"],
    availability: "数据",
    advice: "测试 <angle> & <script>",
    verdict: "完成，供测试。",
  };
  if (JSON.stringify(schema.required) !== JSON.stringify(Object.keys(answer)))
    throw Error("Schema mismatch");
  process.stderr.write("validate pipe".repeat(7000));
  fs.writeFileSync(args[args.indexOf("-o") + 1], JSON.stringify(answer));
  process.stdout.write(JSON.stringify(answer));
}
