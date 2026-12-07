// 微信小游戏构建检查：node tools/verify-wechat.mjs [构建目录，默认 build/wechatgame]
// 1. assets/resources 下每个带原生文件的资源（图片、音频）都已打进构建目录；
// 2. 主包体积 < 4MB（超出报错，接近时警告），总包 < 30MB。
import { existsSync } from "node:fs";
import { readFile, readdir, stat, open } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const buildDir = path.resolve(root, process.argv[2] || "build/wechatgame");
const MB = 1024 * 1024;
const MAIN_LIMIT = 4 * MB,
  MAIN_WARN = 3.5 * MB,
  TOTAL_LIMIT = 30 * MB;
const rel = (p) => path.relative(root, p) || ".";
const fmt = (n) => `${(n / MB).toFixed(2)} MB（${n} 字节）`;

if (!existsSync(path.join(buildDir, "game.json"))) {
  console.error(
    [
      `未找到微信小游戏构建：${rel(buildDir)}/game.json`,
      "请先构建：COCOS_CREATOR=<CocosCreator 路径> npm run build:wechat",
      "（或在 Cocos 构建面板选择「微信小游戏」，配置见 build-configs/wechatgame.json）",
    ].join("\n"),
  );
  process.exit(1);
}

const errors = [],
  warnings = [];

// ---- 1. 资源打包检查 ----
const MAGIC = {
  ".png": [0x89, 0x50, 0x4e, 0x47],
  ".jpg": [0xff, 0xd8, 0xff],
  ".jpeg": [0xff, 0xd8, 0xff],
  ".webp": [0x52, 0x49, 0x46, 0x46],
  ".wav": [0x52, 0x49, 0x46, 0x46],
  ".ogg": [0x4f, 0x67, 0x67, 0x53],
};
async function* walk(dir) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) yield* walk(p);
    else if (e.isFile()) yield p;
  }
}
async function head(file, n) {
  const fh = await open(file, "r");
  try {
    const buf = Buffer.alloc(n);
    await fh.read(buf, 0, n, 0);
    return buf;
  } finally {
    await fh.close();
  }
}
const resources = path.join(root, "assets/resources");
let checked = 0;
for await (const source of walk(resources)) {
  if (source.endsWith(".meta") || path.basename(source).startsWith(".")) continue;
  const ext = path.extname(source).toLowerCase();
  let meta;
  try {
    meta = JSON.parse(await readFile(source + ".meta", "utf8"));
  } catch {
    warnings.push(`${rel(source)} 缺少可读的 .meta（需用 Cocos 编辑器导入）`);
    continue;
  }
  // 只有声明了原生文件（files 含源扩展名）的资源会在 native/ 下产出文件
  if (!meta.uuid || !Array.isArray(meta.files) || !meta.files.includes(ext)) continue;
  const dir = path.join(buildDir, "assets/resources/native", meta.uuid.slice(0, 2));
  const names = existsSync(dir) ? await readdir(dir) : [];
  // md5Cache 开启时文件名为 <uuid>.<md5><ext>
  const name = names.find((n) => n.startsWith(meta.uuid) && n.toLowerCase().endsWith(ext));
  if (!name) {
    errors.push(`${rel(source)} 未打进构建（缺 native/${meta.uuid.slice(0, 2)}/${meta.uuid}${ext}）`);
    continue;
  }
  const built = path.join(dir, name);
  const size = (await stat(built)).size;
  const magic = MAGIC[ext];
  if (size === 0 || (magic && !(await head(built, magic.length)).equals(Buffer.from(magic)))) {
    errors.push(`${rel(source)} 打包产物无效：${rel(built)}（${size} 字节）`);
    continue;
  }
  checked++;
  console.log(`OK  ${rel(source)} → ${name}（${size} 字节）`);
}
if (!checked) warnings.push("assets/resources 下没有检查到任何原生资源");

// ---- 2. 包体积检查 ----
let subRoots = [];
try {
  const game = JSON.parse(await readFile(path.join(buildDir, "game.json"), "utf8"));
  subRoots = (game.subpackages || game.subPackages || []).map((s) =>
    path.resolve(buildDir, s.root.replace(/^\//, "")),
  );
} catch (e) {
  errors.push(`game.json 解析失败：${e.message}`);
}
const inSub = (f) => subRoots.some((r) => f === r || f.startsWith(r + path.sep));
let main = 0,
  total = 0;
const files = [];
for await (const f of walk(buildDir)) {
  if (path.basename(f) === ".DS_Store") continue;
  const size = (await stat(f)).size;
  total += size;
  if (!inSub(f)) {
    main += size;
    files.push([size, path.relative(buildDir, f)]);
  }
}
console.log(`主包：${fmt(main)}；总包：${fmt(total)}；分包 ${subRoots.length} 个`);
if (main > MAIN_LIMIT) {
  files.sort((a, b) => b[0] - a[0]);
  errors.push(
    `主包超过 4MB 上限：${fmt(main)}。最大的文件：\n` +
      files
        .slice(0, 8)
        .map(([s, f]) => `    ${(s / 1024).toFixed(0).padStart(6)} KB  ${f}`)
        .join("\n"),
  );
} else if (main > MAIN_WARN) warnings.push(`主包已超过 3.5MB，接近 4MB 上限：${fmt(main)}`);
if (total > TOTAL_LIMIT) errors.push(`总包超过 30MB：${fmt(total)}`);

for (const w of warnings) console.warn(`警告：${w}`);
if (errors.length) {
  for (const e of errors) console.error(`错误：${e}`);
  process.exit(1);
}
console.log("微信构建检查通过");
