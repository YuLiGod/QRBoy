// Cocos Creator 命令行构建包装：node tools/cocos-build.mjs <web-mobile|wechatgame>
// - 编辑器路径来自环境变量 COCOS_CREATOR（.app 目录或其中的可执行文件均可）。
// - Cocos CLI 构建成功时退出码为 36（不是 0），这里把 0/36 视为成功，其余视为失败。
// - 同一项目同一时间只能有一个构建，用目录锁串行化（QRBOY_BUILD_LOCK 可改锁路径）。
import { existsSync, mkdirSync, readdirSync, readFileSync, rmdirSync, statSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import path from "node:path";

const SUCCESS = new Set([0, 36]);
const root = fileURLToPath(new URL("../", import.meta.url)).replace(/\/$/, "");
const target = process.argv[2];
const config = target && path.join(root, "build-configs", `${target}.json`);
if (!target || !existsSync(config)) {
  console.error(
    "用法：node tools/cocos-build.mjs <web-mobile|wechatgame>（对应 build-configs/<名称>.json）",
  );
  process.exit(2);
}

let creator = process.env.COCOS_CREATOR;
if (!creator) {
  console.error(
    [
      "未配置环境变量 COCOS_CREATOR（Cocos Creator 3.8.8 可执行文件或 .app 路径）。例如：",
      "  export COCOS_CREATOR=/Applications/Cocos/Creator/3.8.8/CocosCreator.app",
      "  # Windows: set COCOS_CREATOR=C:\\CocosDashboard\\resources\\.editors\\Creator\\3.8.8\\CocosCreator.exe",
    ].join("\n"),
  );
  process.exit(2);
}
if (creator.endsWith(".app") || (existsSync(creator) && statSync(creator).isDirectory()))
  creator = path.join(creator, "Contents/MacOS/CocosCreator");
if (!existsSync(creator)) {
  console.error(`COCOS_CREATOR 指向的文件不存在：${creator}`);
  process.exit(2);
}

const lock =
  process.env.QRBOY_BUILD_LOCK ||
  (process.platform === "win32" ? path.join(tmpdir(), "qrboy-cocos.lock") : "/tmp/qrboy-cocos.lock");
const waitStart = Date.now();
for (;;) {
  try {
    mkdirSync(lock);
    break;
  } catch (e) {
    if (e.code !== "EEXIST") throw e;
    if (Date.now() - waitStart > 20 * 60_000) {
      console.error(`等待构建锁超时：${lock}（若无构建在进行，可手动删除该目录）`);
      process.exit(3);
    }
    if (Date.now() - waitStart < 1000) console.log(`等待其他构建释放锁 ${lock} …`);
    spawnSync("sleep", ["5"]);
  }
}
const release = () => {
  try {
    rmdirSync(lock);
  } catch {}
};
process.on("SIGINT", () => (release(), process.exit(130)));
process.on("SIGTERM", () => (release(), process.exit(143)));

// Creator 3.8.8 的 CLI 偶发未注册导入器：此时会把所有 .meta 改写成 importer "*"，
// 构建出 0 个场景却仍返回 36；之后的“正常”构建还可能把贴图设置重置为默认值。
// 对策：构建前给 assets 下全部 .meta 拍快照；构建后若发现损坏，恢复快照并重试；
// 构建成功时，已有 .meta 的任何改动也还原（CLI 构建不应修改资源设置），新资源的 .meta 保留。
function listMetas(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const file = path.join(dir, name);
    if (statSync(file).isDirectory()) listMetas(file, out);
    else if (name.endsWith(".meta")) out.push(file);
  }
  return out;
}
const assetsDir = path.join(root, "assets");
const snapshot = new Map(listMetas(assetsDir).map((f) => [f, readFileSync(f, "utf8")]));
const rel = (f) => path.relative(root, f);
function restoreSnapshot() {
  const changed = [];
  for (const [file, text] of snapshot)
    if (!existsSync(file) || readFileSync(file, "utf8") !== text) {
      writeFileSync(file, text);
      changed.push(rel(file));
    }
  return changed;
}
const corrupted = () =>
  listMetas(assetsDir).filter((f) => /"importer"\s*:\s*"\*"/.test(readFileSync(f, "utf8"))).map(rel);

const ATTEMPTS = 5;
let code = 1;
try {
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    console.log(`Cocos 构建 ${target}（第 ${attempt} 次）…`);
    const r = spawnSync(creator, ["--project", root, "--build", `configPath=${config}`], {
      stdio: ["inherit", "pipe", "pipe"],
      maxBuffer: 256 * 1024 * 1024,
    });
    if (r.error) throw r.error;
    const log = `${r.stdout ?? ""}${r.stderr ?? ""}`;
    process.stdout.write(log);
    code = r.status ?? 1;
    if (!SUCCESS.has(code)) break;
    const problems = [];
    if (/Importer exec warning/.test(log)) problems.push("日志出现 Importer exec warning（导入器未注册）");
    if (/Number of all scenes:\s*0\b/.test(log)) problems.push("构建结果没有场景");
    const bad = corrupted();
    if (bad.length) problems.push(`${bad.length} 个 .meta 被改写为 importer "*"，例如 ${bad.slice(0, 3).join("、")}`);
    if (!problems.length) {
      const reverted = restoreSnapshot();
      if (reverted.length) console.log(`已还原构建中被改动的 ${reverted.length} 个 .meta：${reverted.slice(0, 5).join("、")}`);
      console.log(`构建成功（Cocos 退出码 ${code}）：build/${target}`);
      code = 0;
      break;
    }
    const reverted = restoreSnapshot();
    const stillBad = corrupted();
    console.error(
      ["构建无效（Cocos 返回成功但产物损坏）：", ...problems.map((p) => "  - " + p), `  已从快照还原 ${reverted.length} 个 .meta。`].join("\n"),
    );
    if (stillBad.length) {
      console.error(`仍有损坏的 .meta（构建前就已损坏或为新资源）：${stillBad.join("、")}，请手动恢复后重试。`);
      code = 4;
      break;
    }
    code = 4;
    if (attempt < ATTEMPTS) console.error("自动重试…");
  }
} finally {
  release();
}
// 用 exitCode 而非 process.exit()：输出接到管道时，process.exit 会截断尚未写完的日志。
if (code === 0) process.exitCode = 0;
else if (code === 4) {
  console.error("构建失败：Cocos 多次产出损坏的构建。");
  process.exitCode = 4;
} else {
  console.error(`构建失败：Cocos 退出码 ${code}`);
  process.exitCode = code || 1;
}
