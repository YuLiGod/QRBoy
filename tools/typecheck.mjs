// Cocos 脚本类型检查：tsconfig.json 继承 Cocos 编辑器生成的 temp/tsconfig.cocos.json，
// temp/ 不入库，新克隆的仓库需先生成一次。
import { existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = fileURLToPath(new URL("../", import.meta.url));
const base = path.join(root, "temp/tsconfig.cocos.json");
if (!existsSync(base) || !existsSync(path.join(root, "temp/declarations"))) {
  console.error(
    [
      "缺少 temp/tsconfig.cocos.json 或 temp/declarations（由 Cocos Creator 生成，未入库）。",
      "请先执行以下任一操作后重试：",
      "  1. 用 Cocos Creator 3.8.8 打开本项目，等待资源导入完成；",
      "  2. 或运行一次命令行构建：COCOS_CREATOR=<CocosCreator 路径> npm run build:web",
      "纯逻辑模块（不依赖 cc）可先用 npm run build:preview 检查。",
    ].join("\n"),
  );
  process.exit(2);
}
const tsc = createRequire(import.meta.url).resolve("typescript/bin/tsc");
const r = spawnSync(
  process.execPath,
  [tsc, "--noEmit", "-p", path.join(root, "tsconfig.json"), ...process.argv.slice(2)],
  { stdio: "inherit" },
);
process.exit(r.status ?? 1);
