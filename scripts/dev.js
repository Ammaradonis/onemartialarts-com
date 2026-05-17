const fs = require("fs");
const http = require("http");
const path = require("path");
const { spawnSync } = require("child_process");

const ROOT = process.cwd();
const DIST = path.join(ROOT, "dist");
const START_PORT = Number(process.env.PORT || 5173);

const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".gif": "image/gif",
};

function buildSite() {
  const result = spawnSync(process.execPath, [path.join(ROOT, "scripts", "build.js")], {
    cwd: ROOT,
    stdio: "inherit",
  });
  if (result.status !== 0) {
    process.exit(result.status || 1);
  }
}

function resolveFile(requestUrl) {
  const parsed = new URL(requestUrl, "http://localhost");
  const decodedPath = decodeURIComponent(parsed.pathname);
  const safePath = path.normalize(decodedPath).replace(/^(\.\.[/\\])+/, "");
  let candidate = path.join(DIST, safePath);

  if (fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()) {
    candidate = path.join(candidate, "index.html");
  }
  if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
    return candidate;
  }

  const indexCandidate = path.join(DIST, safePath, "index.html");
  if (fs.existsSync(indexCandidate)) {
    return indexCandidate;
  }

  return path.join(DIST, "404.html");
}

function createServer(port) {
  const server = http.createServer((request, response) => {
    const target = resolveFile(request.url);
    const extension = path.extname(target).toLowerCase();
    const status = path.basename(target) === "404.html" ? 404 : 200;
    response.writeHead(status, {
      "Content-Type": types[extension] || "application/octet-stream",
      "Cache-Control": "no-store",
    });
    fs.createReadStream(target).pipe(response);
  });

  server.on("error", (error) => {
    if (error.code === "EADDRINUSE" && port < START_PORT + 20) {
      createServer(port + 1);
      return;
    }
    console.error(error);
    process.exit(1);
  });

  server.listen(port, () => {
    console.log(`One Martial Arts site running at http://localhost:${port}/`);
  });
}

buildSite();
createServer(START_PORT);
