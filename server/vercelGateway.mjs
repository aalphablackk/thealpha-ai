const error = (message, status) => Response.json({error: message}, {
  status, headers: {"Cache-Control":"no-store"},
});
const UUID = /^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i;
const FREE_PROVIDER_IDS = new Set(["groq", "gemini", "cloudflare", "openrouter"]);
const BEARER = /^Bearer [\w-]+\.[\w-]+\.[\w-]+$/;

// Only deployment variables, never posted URLs, select the upstream.
function httpsOrigin(value, worker = false) {
  if (!value) throw Error("Missing origin.");
  const url = new URL(value);
  if (url.protocol !== "https:" || url.origin !== value || url.port ||
      url.username || url.password ||
      (worker && !/^[a-z\d-]+\.[a-z\d-]+\.workers\.dev$/i.test(url.hostname)))
    throw Error("Invalid origin.");
  return url.origin;
}
function allowedRoute(path, method) {
  if (["/model/providers","/model/budget","/model/diagnostics","/feed"].includes(path)) return method === "GET";
  if (path === "/model/chat" || path === "/model/redeem") return method === "POST";
  if (path === "/model/access") return method === "GET";
  if (path === "/model/invitations") return ["GET","POST"].includes(method);
  if (path.startsWith("/model/invitations/") && UUID.test(path.slice("/model/invitations/".length))) return method === "DELETE";
  if (path === "/me") return ["GET","PUT","DELETE"].includes(method);
  if (path === "/automation/tasks") return ["GET","POST"].includes(method);
  if (path.startsWith("/automation/tasks/") && UUID.test(path.slice("/automation/tasks/".length)))
    return ["PUT","DELETE"].includes(method);
  return false;
}
async function boundedBody(request, limit) {
  if (!request.body || !(request.headers.get("Content-Type") ?? "").startsWith("application/json") ||
      Number(request.headers.get("Content-Length")) > limit) throw Error("Invalid body.");
  const reader = request.body.getReader();
  let size = 0;
  const chunks = [];
  try {
    for (;;) {
      const item = await reader.read();
      if (item.done) break;
      size += item.value.byteLength;
      if (size > limit) throw Error("Request is too large.");
      chunks.push(item.value);
    }
  } finally {
    await reader.cancel().catch(()=>{});
    reader.releaseLock();
  }
  return Buffer.concat(chunks).toString("utf8");
}

function freeProviderConfig(env) {
  if (env.ALPHA_VERCEL_FREE_PROVIDERS !== "true") return {};
  // No paid OpenAI credentials or Cloudflare REST tokens in this mode.
  return Object.fromEntries(
    ["GROQ_API_KEY","GROQ_MODEL","GEMINI_API_KEY","GEMINI_MODEL","OPENROUTER_API_KEY","OPENROUTER_MODEL"]
      .map(key => [key, env[key]])
  );
}
function safeReply(upstream) {
  const contentType = upstream.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json") && !contentType.includes("text/event-stream")) {
    void upstream.body?.cancel().catch(()=>{});
    return error("The configured Worker did not return a valid response. Check the Worker origin configuration.", upstream.ok ? 502 : upstream.status);
  }
  return new Response(upstream.body, { status:upstream.status, headers: {
    "Content-Type":contentType, "Cache-Control":"no-store", "X-Content-Type-Options":"nosniff"
  }});
}

export async function vercelGateway(request, env, send = fetch) {
  let worker, workerOrigin, app;
  try {
    worker = httpsOrigin(env.ALPHA_WORKER_URL, true);
    workerOrigin = httpsOrigin(env.ALPHA_WORKER_APP_ORIGIN);
    app = httpsOrigin(env.ALPHA_VERCEL_ORIGIN || (env.VERCEL_URL ? "https://" + env.VERCEL_URL : ""));
  } catch { return error("Server configuration is incomplete.",503); }
  const url = new URL(request.url);
  const origin = request.headers.get("Origin");
  // Browser cross-site requests fail before any credential or upstream use.
  if (url.origin !== app || (origin && origin !== app) ||
      (request.method !== "GET" && origin !== app) ||
      (request.method === "GET" && origin !== app && request.headers.get("Sec-Fetch-Site") !== "same-origin"))
    return error("Forbidden browser origin.",403);
  const path = url.searchParams.get("route");
  if (url.pathname !== "/api/alpha" || [...url.searchParams.keys()].length !== 1 ||
      !path || path.length > 160 || !allowedRoute(path, request.method))
    return error("Unknown service route.",404);
  const authorization = request.headers.get("Authorization") ?? "";
  if (authorization.length > 8192 || !BEARER.test(authorization))
    return error("Sign in again to use this service.",401);
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(path === "/model/chat" ? 95000 : 20000)]);
  let body;
  try {
    if (["POST","PUT"].includes(request.method))
      body = await boundedBody(request, path === "/model/chat" ? 28000 : 6000);
    else if (request.body) return error("Request body not supported.",400);
  } catch { return error("Invalid or oversized request.",400); }
  const forward = (route, method, payload) => send(worker + route, {
    method, redirect:"error", cache:"no-store", signal,
    headers:{ Origin:workerOrigin, Authorization:authorization,
      ...(payload !== undefined ? {"Content-Type":"application/json"} : {}) },
    body:payload,
  });
  try {
    // This one owner-only diagnostic reports configuration presence, never
    // actual secrets, model identifiers, tokens or environment values.
    if (path === "/model/diagnostics") {
      const verified = await forward("/model/diagnostics","GET");
      if (!verified.ok) return safeReply(verified);
      const workerProviders = await verified.json();
      if (!Array.isArray(workerProviders)) return error("Worker provider list unavailable.",502);
      const directEnabled = env.ALPHA_VERCEL_FREE_PROVIDERS === "true";
      const { configuredProviders } = await import("../worker/modelGateway.ts");
      const direct = configuredProviders(freeProviderConfig({...env, ALPHA_VERCEL_FREE_PROVIDERS:"true"}));
      const present = value => typeof value === "string" && value.trim().length > 0;
      const diagnostics = ["groq","gemini","openrouter"].map(id => ({
        id, keyPresent: present(env[id.toUpperCase()+"_API_KEY"]),
        modelPresent: present(env[id.toUpperCase()+"_MODEL"]),
        validPair: direct.some(provider => provider.id === id),
        workerConfigured: workerProviders.some(provider => provider?.id === id && !provider.paid),
      }));
      return Response.json({directEnabled, diagnostics}, {headers:{"Cache-Control":"no-store"}});
    }
    if (env.ALPHA_VERCEL_FREE_PROVIDERS === "true" && ["/model/providers","/model/chat","/model/budget"].includes(path)) {
      // The Worker still verifies the Firebase token and owner or explicitly invited Firebase UID.
      // No owner/provider information is inferred from client metadata.
      const verified = await forward("/model/providers","GET");
      if (!verified.ok) return safeReply(verified);
      const workerProviders = await verified.json();
      if (!Array.isArray(workerProviders)) return error("Worker provider list unavailable.",502);
      const workerFree = workerProviders.filter(provider =>
        provider && FREE_PROVIDER_IDS.has(provider.id) && !provider.paid &&
        typeof provider.name === "string" && typeof provider.model === "string");
      // The standard proxy needs no provider implementation at startup.
      // Vercel explicitly includes the three TypeScript modules for this optional mode.
      const { configuredProviders, modelChat } = await import("../worker/modelGateway.ts");
      const config = freeProviderConfig(env);
      const direct = configuredProviders(config);
      // Use Vercel credentials when present; keep Worker-backed free models
      // (including the native Cloudflare binding) available in the same list.
      const available = new Map(workerFree.map(provider => [provider.id, provider]));
      for (const provider of direct) available.set(provider.id, provider);
      if (path === "/model/providers") return Response.json([...available.values()],{headers:{"Cache-Control":"no-store"}});
      if (path === "/model/budget") return Response.json(null,{headers:{"Cache-Control":"no-store"}});
      let selected;
      try { selected = JSON.parse(body).provider; } catch { return error("Invalid model request.",400); }
      if (!FREE_PROVIDER_IDS.has(selected) || !available.has(selected))
        return error("This free provider is not configured.",400);
      if (!direct.some(provider => provider.id === selected)) {
        // Worker-backed requests already claim the same D1 quota themselves.
        return safeReply(await forward(path, request.method, body));
      }
      const quota = async () => {
        const check = await forward("/model/quota","POST","{}");
        if (check.status === 429) { await check.body?.cancel().catch(()=>{}); return false; }
        if (!check.ok) { await check.body?.cancel().catch(()=>{}); throw Error("Quota not verified."); }
        return (await check.json()).claimed === true;
      };
      const modelRequest = new Request(app + "/api/alpha", {
        method:"POST", headers:{"Content-Type":"application/json"}, body, signal,
      });
      return safeReply(await modelChat(modelRequest,config,quota,send));
    }
    // Default full proxy retains existing Worker provider and paid budget logic.
    return safeReply(await forward(path, request.method, body));
  } catch {
    return error("The configured service is unavailable. Try again later.",502);
  }
}
