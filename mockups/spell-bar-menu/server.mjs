// Dependency-free server for the spell bar mockup.
//   node mockups/spell-bar-menu/server.mjs [port]
//
// Serves the mockup at `/` and the game's runtime JSON at `/data/<name>.json`
// straight out of public/data, so the mockup's numbers follow the shipped data.
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL(".", import.meta.url));
const DATA_ROOT = resolve(ROOT, "../../public/data");
const DATA_FILES = new Set([
  "spells.json",
  "items.json",
  "talents.json",
]);

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".woff2": "font/woff2",
};

const port = Number(process.argv[2] ?? process.env.PORT ?? 3017);

function send(res, status, body, headers = {}) {
  if (res.headersSent) return;
  res.writeHead(status, { "cache-control": "no-store", ...headers });
  res.end(body);
}

async function serveData(res, urlPath) {
  const name = urlPath.replace(/^\/data\//, "").split("?")[0];
  if (!DATA_FILES.has(name)) return send(res, 404, "unknown data file");
  try {
    const file = join(DATA_ROOT, name);
    const [body, info] = await Promise.all([readFile(file), stat(file)]);
    send(res, 200, body, {
      "content-type": MIME[".json"],
      "last-modified": info.mtime.toUTCString(),
    });
  } catch {
    send(res, 404, `missing ${name} in public/data`);
  }
}

async function serveStatic(res, urlPath) {
  let clean;
  try {
    clean = normalize(decodeURIComponent(urlPath.split("?")[0]));
  } catch {
    // Malformed percent-encoding from a probe or extension must not crash the
    // server: answer 400 and stay up.
    return send(res, 400, "bad path");
  }
  const rel = clean === "/" || clean === "" ? "index.html" : clean.replace(/^\/+/, "");
  const file = resolve(ROOT, rel);
  if (!file.startsWith(ROOT.endsWith(sep) ? ROOT : ROOT + sep)) {
    return send(res, 403, "outside the mockup folder");
  }
  // Only ship the mockup's own asset types; this also keeps server.mjs private.
  const ext = extname(file).toLowerCase();
  if (!(ext in MIME) || ext === ".json") return send(res, 404, "not a mockup asset");

  try {
    const info = await stat(file);
    const target = info.isDirectory() ? join(file, "index.html") : file;
    const body = await readFile(target);
    send(res, 200, body, {
      "content-type": MIME[extname(target).toLowerCase()] ?? "application/octet-stream",
    });
  } catch {
    send(res, 404, "not found");
  }
}

const server = createServer((req, res) => {
  const urlPath = req.url ?? "/";
  const route = urlPath.startsWith("/data/")
    ? serveData(res, urlPath)
    : serveStatic(res, urlPath);
  route.catch((err) => {
    console.error("request failed", urlPath, err);
    send(res, 500, "server error");
  });
});

server.on("clientError", (_err, socket) => {
  if (socket.writable) socket.end("HTTP/1.1 400 Bad Request\r\n\r\n");
});

server.listen(port, "0.0.0.0", () => {
  console.log(`spell bar mockup: http://0.0.0.0:${port}/  (data: ${DATA_ROOT})`);
});
