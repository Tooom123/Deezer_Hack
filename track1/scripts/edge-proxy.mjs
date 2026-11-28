// Proxy unique (une seule origine pour le tunnel HTTPS et les téléphones) :
//   /api/*, /ws/*  → API FastAPI (:8000)
//   le reste       → Next.js (:3000), y compris le WebSocket de rechargement à chaud.
import { existsSync, readFileSync } from "node:fs";
import http from "node:http";
import https from "node:https";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import httpProxy from "http-proxy";

const EDGE = Number(process.env.EDGE_PORT ?? 8080);
const API = `http://127.0.0.1:${process.env.API_PORT ?? 8000}`;
const WEB = `http://127.0.0.1:${process.env.WEB_PORT ?? 3000}`;

const proxy = httpProxy.createProxyServer({ xfwd: true, ws: true });
proxy.on("error", (err, _req, res) => {
  if (res && "writeHead" in res && !res.headersSent) {
    res.writeHead(502, { "content-type": "text/plain; charset=utf-8" });
    res.end("Deezy démarre… rechargez dans un instant.");
  } else if (res && "destroy" in res) res.destroy();
});

const target = (url = "") => (url.startsWith("/api") || url.startsWith("/ws") ? API : WEB);

const handle = (req, res) => proxy.web(req, res, { target: target(req.url) });
const upgrade = (req, socket, head) => proxy.ws(req, socket, head, { target: target(req.url) });

const server = http.createServer(handle);
server.on("upgrade", upgrade);
server.listen(EDGE, "0.0.0.0", () => console.log(`Deezy → http://localhost:${EDGE}`));

// HTTPS local (accéléromètre de l'iPhone) : certificat de scripts/https-local.sh, port 8443
const CERTS = join(dirname(fileURLToPath(import.meta.url)), "..", "certs");
const HTTPS_PORT = Number(process.env.EDGE_HTTPS_PORT ?? 8443);
if (existsSync(join(CERTS, "local.pem")) && existsSync(join(CERTS, "local-key.pem"))) {
  const secure = https.createServer(
    {
      cert: readFileSync(join(CERTS, "local.pem")),
      key: readFileSync(join(CERTS, "local-key.pem")),
    },
    handle,
  );
  secure.on("upgrade", upgrade);
  secure.listen(HTTPS_PORT, "0.0.0.0", () =>
    console.log(`Deezy (HTTPS, téléphones) → https://<ip>:${HTTPS_PORT}`),
  );
}
