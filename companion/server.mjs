import { createServer } from "node:http";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { allowedOrigin, port } from "./policy.mjs";

const validActions = new Set(["status", "open", "preview", "takeover", "close"]);
const maxBytes = 4096;

export function createCompanionServer({ browser, origins, token = randomBytes(32).toString("base64url") }) {
  const permitted = new Set(origins.map(allowedOrigin));
  const key = Buffer.from("Bearer " + token);
  let running = false;
  let windowStarted = Date.now(), attempts = 0;

  const server = createServer(async (req, res) => {
    const origin = req.headers.origin;
    function reply(status, payload) {
      if (res.destroyed || res.headersSent) return;
      res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
      res.end(JSON.stringify(payload));
    }
    if (req.socket.remoteAddress !== "127.0.0.1" ||
        req.headers.host !== "127.0.0.1:" + server.address().port ||
        !origin || !permitted.has(origin)) return reply(403, { error: "Forbidden browser origin or host." });
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    if (req.method === "OPTIONS") {
      if (req.headers["access-control-request-method"] !== "POST") return reply(405, {error:"POST required."});
      res.writeHead(204, {
        "Access-Control-Allow-Methods": "POST",
        "Access-Control-Allow-Headers": "authorization, content-type",
        "Access-Control-Allow-Private-Network": "true",
        "Cache-Control": "no-store",
      });
      return res.end();
    }
    const action = req.url?.slice(1);
    if (req.method !== "POST" || !validActions.has(action) ||
        req.headers["content-type"] !== "application/json")
      return reply(400, { error: "Invalid companion request." });
    const auth = Buffer.from(req.headers.authorization || "");
    if (auth.length !== key.length || !timingSafeEqual(auth, key))
      return reply(401, { error: "Pair again using the startup code." });
    if (Date.now() - windowStarted >= 60000) { windowStarted = Date.now(); attempts = 0; }
    if (action !== "close" && ++attempts > 40)
      return reply(429, { error: "Local companion request limit reached. Wait one minute." });
    let input = {}, size = 0;
    try {
      let chunks = [];
      for await (const chunk of req) {
        size += chunk.length;
        if (size > maxBytes) { reply(413, {error:"Request too large."}); return; }
        chunks.push(chunk);
      }
      input = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      const expected = action === "open" ? ["url"] : [];
      if (!input || typeof input !== "object" || Array.isArray(input) ||
          Object.keys(input).length !== expected.length || expected.some(name => typeof input[name] !== "string"))
        return reply(400, { error: "Invalid companion input." });
    } catch { return reply(400, { error: "Invalid JSON." }); }
    if (running && action !== "close" && action !== "status")
      return reply(409, { error: "A companion action is already in progress." });
    try {
      if (action === "status") return reply(200, browser.status());
      if (action === "close") return reply(200, await browser.close());
      running = true;
      const result = action === "open" ? await browser.open(input.url) : await browser[action]();
      reply(200, result);
    } catch (error) {
      reply(400, { error: error instanceof Error ? error.message.slice(0, 300) : "Companion action failed." });
    } finally {
      if (action !== "close" && action !== "status") running = false;
    }
  });
  server.requestTimeout = 25000;
  server.headersTimeout = 10000;
  server.keepAliveTimeout = 5000;
  return { server, token, listen: (listenPort = port) => new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(listenPort, "127.0.0.1", () => resolve(server.address()));
  }) };
}
