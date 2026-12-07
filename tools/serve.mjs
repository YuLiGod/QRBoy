// 本地静态服务器：浏览器预览（/ → preview/index.html）与 Cocos Web 构建（/build/web-mobile/）。
// 只监听 127.0.0.1；仅允许访问仓库根目录内的文件，拒绝路径穿越与隐藏文件（.git、.env 等）。
import http from "node:http";
import { readFile } from "node:fs/promises";
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
const root = path.resolve(fileURLToPath(new URL("../", import.meta.url))),
  port = Number(process.env.PORT || 4173);
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".wasm": "application/wasm",
  ".bin": "application/octet-stream",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".astc": "image/astc",
  ".pkm": "application/octet-stream",
  ".wav": "audio/wav",
  ".mp3": "audio/mpeg",
  ".ogg": "audio/ogg",
  ".m4a": "audio/mp4",
  ".aac": "audio/aac",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};
/** 把 URL 路径映射为仓库内文件；越界或指向隐藏文件时返回 null。 */
export function resolveRequest(pathname) {
  if (pathname.includes("\0")) return null;
  const target =
    pathname === "/"
      ? "/preview/index.html"
      : pathname.endsWith("/")
        ? pathname + "index.html"
        : pathname;
  const file = path.resolve(root, "." + target);
  const relative = path.relative(root, file);
  if (
    !relative ||
    relative.startsWith("..") ||
    path.isAbsolute(relative) ||
    relative.split(path.sep).some((part) => part.startsWith("."))
  )
    return null;
  return file;
}
const send = (res, code, body = "") => {
  res.writeHead(code, { "Content-Type": "text/plain; charset=utf-8" });
  res.end(body);
};
const server = http.createServer(async (req, res) => {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
  } catch {
    return send(res, 400, "Bad request");
  }
  if (req.method !== "GET" && req.method !== "HEAD") return send(res, 405);
  const file = resolveRequest(pathname);
  if (!file) return send(res, 403, "Forbidden");
  try {
    const data = await readFile(file);
    res.writeHead(200, {
      "Content-Type":
        types[path.extname(file).toLowerCase()] || "application/octet-stream",
      "Content-Length": data.length,
      "Cache-Control": "no-store",
    });
    res.end(req.method === "HEAD" ? undefined : data);
  } catch {
    send(res, 404, "Not found");
  }
});
const isMain = () => {
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
};
if (isMain())
  server.listen(port, "127.0.0.1", () =>
    console.log(`千刃小侠：http://localhost:${port}`),
  );
