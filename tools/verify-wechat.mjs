import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../", import.meta.url));
for (const name of ["actors-run-v2.png", "terrain-v2.jpg"]) {
  const source = path.join(root, "assets/resources/art", name);
  const meta = JSON.parse(await readFile(source + ".meta", "utf8"));
  const built = path.join(
    root,
    "build/wechatgame/assets/resources/native",
    meta.uuid.slice(0, 2),
    meta.uuid + path.extname(name),
  );
  const size = (await stat(built)).size;
  if (size < 10000) throw new Error(`Missing/invalid image: ${name}`);
  console.log(`${name}: ${size} bytes, packaged native file exists`);
}
