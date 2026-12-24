import { defineConfig, loadEnv } from "vite";
import { configuredProviders, modelChat, openAIBudgetStatus } from "./worker/modelGateway.ts";
import { Readable } from "node:stream";
import { createRealtimeBroker } from "./server/realtimeVoice.mjs";
import { localPaidBudget } from "./server/localPaidBudget.mjs";
export default defineConfig(({mode}) => {
  const config = loadEnv(mode, process.cwd(), "");
  let requests = 0, date = "";
  const paidBudget = localPaidBudget(process.cwd());
  const realtime = createRealtimeBroker(config,paidBudget,process.cwd());
  return {
    server: { fs: { deny: [".env", ".env.*", "**/.env*", "**/.alpha-paid-budget*", "**/.alpha-realtime-active", "**/.alpha-realtime-active/**", "**/.dev.vars*", "*.{crt,pem,key}", "**/.git/**", "**/*serviceAccount*.json", "**/*firebase-adminsdk*.json"] }},
    plugins: [{
    name: "alpha-local-model-gateway",
    configureServer(server) {
      server.httpServer?.once("close",()=>void realtime.close().catch(()=>{}));
      server.middlewares.use("/__alpha/model", async (req,res) => {
        const loopback = ["127.0.0.1","::1","::ffff:127.0.0.1"].includes(req.socket.remoteAddress);
        const host = /^((localhost|127\.0\.0\.1):\d+)$/.test(req.headers.host || "");
        const origin = "http://" + req.headers.host;
        if (!loopback || !host || (req.headers.origin && req.headers.origin !== origin) || (req.method === "POST" && req.headers.origin !== origin)) {
          res.writeHead(403).end("Forbidden"); return;
        }
        const controller = new AbortController();
        res.once("close", () => controller.abort());
        let reply;
        try {
          if (req.method === "GET" && req.url === "/providers") reply = Response.json(configuredProviders(config));
          else if (req.method === "GET" && req.url === "/budget") reply = Response.json(await openAIBudgetStatus(config,paidBudget));
          else if (req.url?.startsWith("/realtime/")) {
            let data;
            if(req.method==="POST") {
              let size=0; const chunks=[];
              for await (const chunk of req) {size+=chunk.length;if(size>65536)throw Error("Oversized offer");chunks.push(chunk);}
              data=JSON.parse(Buffer.concat(chunks).toString("utf8"));
            }
            reply=await realtime.route(req.method,req.url.slice("/realtime".length),data,controller.signal);
          }
          else if (req.url === "/chat" && req.method === "POST") {
            const request = new Request(origin + req.url, {method:"POST", headers:req.headers, body:Readable.toWeb(req), duplex:"half", signal:controller.signal});
            reply = await modelChat(request, config, async () => {
              const today = new Date().toISOString().slice(0,10);
              if (date !== today) { date = today; requests = 0; }
              if (requests >= 30) return false;
              requests++; return true;
            }, fetch, paidBudget);
          } else reply = Response.json({error:"Unknown model route."},{status:404});
          res.writeHead(reply.status, {...Object.fromEntries(reply.headers), "Cache-Control":"no-store"});
          if (reply.body) Readable.fromWeb(reply.body).on("error",()=>res.destroy()).pipe(res); else res.end();
        } catch { if (!res.headersSent) res.writeHead(500); res.end(); }
      });
    },
  }] };
});
