/* Pass text only through stdin. No shell or user-supplied command line. */
function createNotesCLI(Subprocess) {
  const isWindows = Zotero.isWin;
  let active = null;
  const exe = isWindows ? "codex.exe" : "codex";
  const readable = async (path) => {
    try {
      return PathUtils.isAbsolute(path) && (await IOUtils.stat(path)).type === "regular";
    } catch {
      return false;
    }
  };
  async function resolve(value) {
    if (value) {
      const path = value.trim().replace(/^"(.*)"$/, "$1");
      if (
        (!isWindows || (/^[A-Za-z]:[\\/]/.test(path) && /\.exe$/i.test(path))) &&
        (await readable(path))
      )
        return path;
      throw Error("请指定本地 codex.exe 的完整路径");
    }
    if (isWindows) {
      const dirs = new Set();
      for (let dir of Services.env.get("PATH").split(";")) {
        dir = dir.trim().replace(/^"(.*)"$/, "$1");
        if (/^[A-Za-z]:[\\/]/.test(dir)) dirs.add(dir);
      }
      if (Services.env.get("APPDATA")) dirs.add(PathUtils.join(Services.env.get("APPDATA"), "npm"));
      for (const dir of dirs) {
        try {
          if (!(await IOUtils.exists(PathUtils.join(dir, "codex.cmd")))) continue;
          const root = PathUtils.join(
            dir,
            "node_modules",
            "@openai",
            "codex",
            "node_modules",
            "@openai",
          );
          for (const arch of ["x64", "arm64"]) {
            const vendor = PathUtils.join(
              root,
              "codex-win32-" + arch,
              "vendor",
              (arch === "x64" ? "x86_64" : "aarch64") + "-pc-windows-msvc",
            );
            for (const bin of ["bin", "codex"]) {
              const path = PathUtils.join(vendor, bin, exe);
              if (await readable(path)) return path;
            }
          }
        } catch {}
      }
    }
    try {
      const found = await Subprocess.pathSearch(exe);
      if (found && (!isWindows || /^[A-Za-z]:[\\/]/.test(found)) && (await readable(found)))
        return found;
    } catch {}
    throw Error("找不到 Codex CLI，请在工具菜单指定 codex.exe");
  }
  function args(schema, output, web) {
    return [
      "exec",
      "--ephemeral",
      "--ignore-user-config",
      "--skip-git-repo-check",
      "--sandbox",
      "read-only",
      "--disable",
      "apps",
      "--disable",
      "plugins",
      "--disable",
      "hooks",
      "--disable",
      "shell_tool",
      "--disable",
      "multi_agent",
      "--disable",
      "multi_agent_v2",
      "-c",
      web ? 'web_search="live"' : 'web_search="disabled"',
      ...(web ? ["--json"] : []),
      "-c",
      'model_reasoning_effort="medium"',
      "--color",
      "never",
      "--output-schema",
      schema,
      "-o",
      output,
      "-",
    ];
  }
  async function readPipe(pipe, keep, events) {
    let pending = "";
    function inspect(line) {
      try {
        const ev = JSON.parse(line);
        if (
          ev.type === "item.completed" &&
          ev.item?.type === "web_search" &&
          ev.item?.status !== "failed"
        )
          events.searched = true;
      } catch {}
    }
    let tail = "";
    const decoder = new TextDecoder();
    for (;;) {
      const data = await pipe.read();
      if (!data.byteLength) break;
      if (keep || events) {
        const decoded = decoder.decode(data, { stream: true });
        if (keep) tail = (tail + decoded).slice(-1900);
        if (events) {
          const lines = (pending + decoded).split("\n");
          pending = lines.pop().slice(-200000);
          for (const line of lines) inspect(line);
        }
      }
    }
    if (events && pending) inspect(pending);
    return tail;
  }
  async function child(
    command,
    argv,
    cwd,
    input,
    timeout,
    alive,
    keepOutput = false,
    events = null,
  ) {
    if (!alive()) throw Error("已取消");
    let proc;
    try {
      proc = await Subprocess.call({ command, arguments: argv, workdir: cwd, stderr: "pipe" });
    } catch {
      throw Error("无法启动命令行，请检查 Codex 程序位置");
    }
    if (!alive()) {
      await proc.kill();
      throw Error("已取消");
    }
    if (!keepOutput) active = proc;
    let timed = false;
    const timer = setTimeout(() => {
      timed = true;
      proc.kill().catch(() => {});
    }, timeout);
    try {
      const write = async () => {
        try {
          if (input) await proc.stdin.write(input);
        } catch {
        } finally {
          try {
            await proc.stdin.close();
          } catch {}
        }
      };
      const [info, out, err] = await Promise.all([
        proc.wait(),
        readPipe(proc.stdout, keepOutput, events),
        readPipe(proc.stderr, true),
        write(),
      ]);
      if (timed) throw Error("Codex 超时，可右键重新生成");
      if (!alive()) throw Error("已取消");
      if (info.exitCode !== 0) {
        if (/authenticat|401|log in|login required|not logged in/i.test(err))
          throw Error("请先在终端运行 codex login 登录");
        if (/usage limit|rate.limit|429|quota/i.test(err))
          throw Error("Codex 使用额度或速率受限，请稍后重试");
        if (/unexpected argument|unknown feature|unrecognized/i.test(err))
          throw Error("请更新本机 Codex CLI");
        throw Error("Codex 退出码 " + info.exitCode + "，请检查登录、网络和 CLI 版本");
      }
      return out.trim();
    } finally {
      clearTimeout(timer);
      if (active === proc) active = null;
      if (proc.exitCode == null) await proc.kill().catch(() => {});
    }
  }
  async function version(value) {
    const path = await resolve(value);
    const out = await child(path, ["--version"], PathUtils.tempDir, "", 12000, () => true, true);
    if (!/codex/i.test(out)) throw Error("该程序未返回 Codex 版本号");
    return out + "\n" + path;
  }
  async function generate(value, input, alive, options = {}) {
    const path = await resolve(value);
    const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (v) =>
      v.toString(16).padStart(2, "0"),
    ).join("");
    const dir = PathUtils.join(PathUtils.tempDir, "zotero-codex-" + id);
    await IOUtils.makeDirectory(dir, { ignoreExisting: false, permissions: 0o700 });
    const schema = PathUtils.join(dir, "schema.json"),
      output = PathUtils.join(dir, "note.json");
    try {
      await IOUtils.writeUTF8(schema, JSON.stringify(options.schema || PaperNotesCore.schema));
      const events = options.web ? { searched: false } : null;
      await child(
        path,
        args(schema, output, options.web),
        dir,
        input,
        480000,
        alive,
        false,
        events,
      );
      if (events && !events.searched)
        throw Error("未检测到 CLI 完成网页检索，已停止写入。请检查联网权限或关闭检索后重试");
      try {
        if ((await IOUtils.stat(output)).size > 90000) throw Error();
        return JSON.parse((await IOUtils.readUTF8(output)).replace(/^\uFEFF/, ""));
      } catch {
        throw Error("未收到有效的结构化笔记，可右键重试");
      }
    } finally {
      for (const file of [output, schema, dir])
        await IOUtils.remove(file, { ignoreAbsent: true }).catch(() => {});
    }
  }
  function cancel() {
    if (active) active.kill().catch(() => {});
  }
  return { generate, version, resolve, cancel };
}

var NotesCLI = createNotesCLI(
  ChromeUtils.importESModule("resource://gre/modules/Subprocess.sys.mjs").Subprocess,
);
