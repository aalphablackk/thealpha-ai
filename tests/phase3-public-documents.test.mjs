import test from "node:test";
import assert from "node:assert/strict";
import { githubReadmeResearch } from "../src/githubReadmeResearch.ts";
import { paperResearch } from "../src/paperResearch.ts";
import { githubResearch } from "../src/githubResearch.ts";
import { createToolRegistry, formatResearch } from "../src/toolRegistry.ts";

const readme = (text, fields = {}) => ({
  type: "file", name: "README.md", encoding: "base64",
  size: Buffer.byteLength(text), content: Buffer.from(text).toString("base64"), ...fields,
});

test("explicit README lookup independently asks permission and returns a bounded escaped excerpt", async () => {
  let calls = 0;
  const tool = githubReadmeResearch(async (url, init) => {
    calls++;
    assert.equal(url, "https://api.github.com/repos/octocat/Hello-World/readme");
    assert.equal(init.credentials, "omit");
    assert.equal(init.redirect, "error");
    return Response.json(readme("# Overview\n![evil](https://evil.example) " + "é".repeat(1000)));
  });
  const registry = createToolRegistry([tool, githubResearch()]);
  assert.equal(registry.match("Check GitHub repo octocat/Hello-World").id, "github.public-repo");
  const request = registry.match("Please read GitHub README https://github.com/octocat/Hello-World");
  assert.equal(request.id, tool.id);
  assert.equal(request.input, "octocat/Hello-World");
  assert.throws(() => registry.match("Read GitHub README"), /owner\/repository/);
  assert.throws(() => registry.match("Read GitHub README https://evil.example/a/b"), /owner\/repository/);
  registry.approve("github.public-repo");
  await assert.rejects(registry.run(request.id, request.input), /not approved/);
  assert.equal(calls, 0);
  registry.approve(request.id);
  const result = await registry.run(request.id, request.input);
  assert.equal(calls, 1);
  assert.equal(result.sources[0].url, "https://github.com/octocat/Hello-World#readme");
  assert.ok(result.fields.find(f => f.label === "Excerpt").value.length <= 902);
  assert.match(formatResearch(result), /\\!\\\[evil\\\]/);
  assert.match(formatResearch(result), /not been tested/);
});

test("bad README inputs and malformed, rate-limited or oversized responses fail closed", async () => {
  for (const response of [
    new Response("", { status: 404 }),
    new Response("", { status: 429 }),
    Response.json(readme("ok", { name: "script.exe" })),
    Response.json(readme("ok", { size: 5 })),
    Response.json(readme("ok", { content: "!!" })),
    Response.json(readme("ok", { size: 128 * 1024 + 1 })),
    Response.json(readme("ok", { content: Buffer.from([0xff, 0xfe]).toString("base64") })),
  ]) {
    const t = githubReadmeResearch(async () => response);
    const registry = createToolRegistry([t]); registry.approve(t.id);
    await assert.rejects(registry.run(t.id, "octocat/Hello-World"));
  }
});

const sample = {
  DOI: "10.1234/alpha.1",
  title: ["Example [article](https://evil.example)"],
  author: [{ given: "Jane", family: "Doe" }, { family: "Smith" }],
  "container-title": ["Journal X"],
  published: { "date-parts": [[2024, 5]] },
  type: "journal-article",
  URL: "https://evil.example",
};

test("scholarly metadata search uses bounded public query and builds verified-origin DOI links", async () => {
  let requests = 0;
  const tool = paperResearch(async (url, init) => {
    requests++;
    const parsed = new URL(url);
    assert.equal(parsed.origin, "https://api.crossref.org");
    assert.equal(parsed.pathname, "/works");
    assert.equal(parsed.searchParams.get("query.bibliographic"), "edge computing");
    assert.equal(parsed.searchParams.get("rows"), "5");
    assert.equal(init.credentials, "omit");
    assert.equal(init.redirect, "error");
    return Response.json({ status: "ok", message: { items: [
      sample, { ...sample, DOI: "10.1234/ALPHA.1" },
      { ...sample, DOI: "10.1234/../../" }, { ...sample, DOI: "https://evil.example" },
      { ...sample, DOI: "10.1234/other(2)", title: ["Second paper"], published: undefined },
    ] } });
  });
  const registry = createToolRegistry([tool]);
  const request = registry.match("Find research papers on edge computing");
  assert.deepEqual(request.input, "edge computing");
  assert.equal(registry.match("Search Crossref for edge computing").id, tool.id);
  assert.equal(registry.match("Explain edge computing"), null);
  await assert.rejects(registry.run(tool.id, request.input), /not approved/);
  registry.approve(tool.id);
  await assert.rejects(registry.run(tool.id, "name@example.com"), /non-sensitive/);
  assert.equal(requests, 0);
  const result = await registry.run(tool.id, request.input);
  assert.equal(requests, 1);
  assert.equal(result.sources.length, 2);
  assert.equal(result.sources[0].url, "https://doi.org/10.1234/alpha.1");
  assert.equal(result.sources[1].url, "https://doi.org/10.1234/other(2)");
  assert.match(formatResearch(result), /Jane Doe, Smith · 2024 · Journal X/);
  assert.match(formatResearch(result), /Verify the full text/);
  assert.match(formatResearch(result), /\\\[article\\\]/);
});

test("missing scholarly matches have explicit no-record result; malformed and rate-limited results fail closed", async () => {
  const tool = paperResearch(async () => Response.json({ status: "ok", message: { items: [] } }));
  const r = createToolRegistry([tool]); r.approve(tool.id);
  const result = await r.run(tool.id, "rare topic");
  assert.match(formatResearch(result), /No usable DOI records/);
  assert.equal(new URL(result.sources[0].url).origin, "https://api.crossref.org");
  for (const response of [new Response("", { status: 429 }), Response.json({ status: "failed" }), Response.json({ status: "ok", message: { items: null } })]) {
    const t = paperResearch(async () => response);
    const registry = createToolRegistry([t]); registry.approve(t.id);
    await assert.rejects(registry.run(t.id, "rare topic"));
  }
});

test("research output cannot auto-link untrusted GFM text or encoded URLs", async () => {
  const { unified } = await import("unified");
  const { default: parse } = await import("remark-parse");
  const { default: gfm } = await import("remark-gfm");
  const text = formatResearch({
    title: "Public evidence",
    fields: [{ label: "Untrusted", value: "https://evil.example www.evil.example https&#58;//encoded.example a@evil.example [click](https://evil.example)" }],
    sources: [{ label: "Verified source", url: "https://github.com/octocat/Hello-World" }],
    checkedAt: 100,
  });
  const tree = unified().use(parse).use(gfm).parse(text);
  const urls = [];
  function walk(node) {
    if (node.type === "link" || node.type === "image") urls.push(node.url);
    for (const child of node.children || []) walk(child);
  }
  walk(tree);
  assert.deepEqual(urls, ["https://github.com/octocat/Hello-World"]);
});
