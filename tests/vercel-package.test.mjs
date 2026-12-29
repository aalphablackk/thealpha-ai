import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp, mkdir, copyFile, readFile, rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {pathToFileURL} from "node:url";

const app = "https://alpha.vercel.app";
const env = {
  ALPHA_WORKER_URL: "https://alpha.owner.workers.dev",
  ALPHA_WORKER_APP_ORIGIN: "https://thealpha--ai.web.app",
  ALPHA_VERCEL_ORIGIN: app,
};
const req = (authorized = false) => new Request(app + "/api/alpha?route=%2Fmodel%2Fproviders", {
  headers: {Origin: app, ...(authorized ? {Authorization: "Bearer abc.def.ghi"} : {})},
});
const declaredModules = ["modelGateway", "openaiBudget", "openaiStream"];

// Mirror the deployment directory, not the whole repository/node_modules.
// The Vercel runtime uses the declared list to include shared source modules.
async function isolate(t, includeWorker) {
  const root = await mkdtemp(join(tmpdir(), "alpha-vercel-package-"));
  t.after(() => rm(root, {recursive: true, force: true}));
  for (const dir of ["api", "server", "worker"]) await mkdir(join(root, dir));
  for (const file of ["api/alpha.mjs", "server/vercelGateway.mjs", "package.json"]) {
    await copyFile(new URL("../" + file, import.meta.url), join(root, file));
  }
  if (includeWorker) {
    for (const name of declaredModules) {
      const file = "worker/" + name + ".ts";
      await copyFile(new URL("../" + file, import.meta.url), join(root, file));
    }
  }
  const entry = await import(pathToFileURL(join(root, "api/alpha.mjs")));
  assert.equal(typeof entry.default.fetch, "function");
  return (await import(pathToFileURL(join(root, "server/vercelGateway.mjs")))).vercelGateway;
}

test("Vercel package declares all shared model modules and optional direct mode imports from isolated bundle", async t => {
  const config = JSON.parse(await readFile(new URL("../vercel.json", import.meta.url), "utf8"));
  assert.equal(config.functions["api/alpha.mjs"].includeFiles,
    "worker/{" + declaredModules.join(",") + "}.ts");
  const gateway = await isolate(t, true);
  const response = await gateway(req(true), {
    ...env, ALPHA_VERCEL_FREE_PROVIDERS: "true", GROQ_API_KEY: "synthetic-test", GROQ_MODEL: "test-model",
  }, async (url) => {
    assert.equal(url, env.ALPHA_WORKER_URL + "/model/providers");
    return Response.json([]);
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), [{id: "groq", name: "Groq", model: "test-model"}]);
});

test("a default proxy cold start works even without optional TypeScript files", async t => {
  const gateway = await isolate(t, false);
  assert.equal((await gateway(req(), {}, () => assert.fail("upstream called"))).status, 503);
  assert.equal((await gateway(req(), env, () => assert.fail("upstream called"))).status, 401);
  const result = await gateway(req(true), env, async () => Response.json([{id: "cloudflare"}]));
  assert.deepEqual(await result.json(), [{id: "cloudflare"}]);
  const missing = await gateway(req(true), {
    ...env, ALPHA_VERCEL_FREE_PROVIDERS: "true",
  }, async () => Response.json([]));
  assert.equal(missing.status, 502);
});

test("Vercel build always activates its same-origin gateway independently of dashboard variables", async () => {
  const config = JSON.parse(await readFile(new URL("../vercel.json", import.meta.url), "utf8"));
  assert.equal(config.buildCommand, "VITE_VERCEL_PROXY=true npm run build");
});
