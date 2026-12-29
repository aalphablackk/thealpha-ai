import test from "node:test";
import assert from "node:assert/strict";
import {createLocalFiles, localFileIntent} from "../src/localFiles.ts";

function tree(entries, name = "Project") {
  const handles = Object.entries(entries).map(([name, value]) => typeof value === "object"
    ? tree(value, name)
    : {kind: "file", name, async getFile() { return {size: Buffer.byteLength(value), text: async () => value}; }});
  return {
    kind:"directory", name,
    async *values() { yield* handles; },
    async getDirectoryHandle(name) { const entry = handles.find(x=>x.name===name && x.kind==="directory"); if(!entry) throw Error("not found");return entry;},
    async getFileHandle(name) { const entry=handles.find(x=>x.name===name && x.kind==="file");if(!entry) throw Error("not found");return entry;},
  };
}
test("read-only picker, bounded list/find/read, no traversal or excluded secrets",async()=>{
  let picks=0;
  const fixture=tree({"README.md":"hello",src:{"main.py":"print('hello')"}, ".env":"secret", ".git":{"config":"secret"}, "credentials.json":"secret", "private-key.txt":"secret", "image.png":"binary","node_modules":{"x.js":"not visible"}});
  const files=createLocalFiles(async options=>{picks++;assert.deepEqual(options,{mode:"read"});return fixture;});
  await assert.rejects(files.run({kind:"list"}),/Choose/);
  assert.equal(await files.pair(),"Project"); assert.equal(picks,1);
  assert.match(await files.run({kind:"list"}),/src\/main.py/);
  assert.doesNotMatch(await files.run({kind:"list"}),/env|credentials|private-key|image|node_modules/);
  assert.match(await files.run({kind:"find",value:"main"}),/src\/main.py/);
  assert.match(await files.run({kind:"read",value:"src/main.py"}),/print/);
  for(const value of ["../README.md","/README.md","src\\main.py",".env","credentials.json","C:/README.md","private-key.txt","node_modules/x.js","image.png"])
    await assert.rejects(files.run({kind:"read",value}),/safe relative|supported plain/);
  files.disconnect();
  assert.equal(files.active(),false);
  await assert.rejects(files.run({kind:"read",value:"README.md"}),/Choose/);
});

test("bounded size, output, binary content, cancellation and revocation",async()=>{
  const files=createLocalFiles(async()=>tree({"big.txt":"a".repeat(66000),"long.txt":"a".repeat(15000),"null.txt":"abc\u0000abc"}));
  await files.pair();
  await assert.rejects(files.run({kind:"read",value:"big.txt"}),/64 KB/);
  assert.match(await files.run({kind:"read",value:"long.txt"}),/truncated/);
  await assert.rejects(files.run({kind:"read",value:"null.txt"}),/Binary/);
  const c=new AbortController();c.abort();
  await assert.rejects(files.run({kind:"list"},c.signal),/abort/i);
  let release;
  const pending=createLocalFiles(()=>new Promise(resolve=>{release=resolve;}));
  const p=pending.pair(); pending.disconnect(); release(tree({"README.md":"secret"}));
  await assert.rejects(p,/cancelled/);
  assert.equal(pending.active(),false);
});

test("scanning limits count even skipped entries, result count and folder depth",async()=>{
  const many=Object.fromEntries(Array.from({length:650},(_,i)=>[".secret-"+i,"secret"]));
  const files=createLocalFiles(async()=>tree({...many,"README.md":"beyond bound"}));
  await files.pair();
  const result=await files.run({kind:"list"});
  assert.match(result,/Bounded preview/);
  assert.doesNotMatch(result,/README/);
});

test("explicit local commands intercepted; ordinary AI requests remain ordinary",()=>{
  assert.deepEqual(localFileIntent("/local read src/main.py"),{kind:"read",value:"src/main.py"});
  assert.deepEqual(localFileIntent("/local find README"),{kind:"find",value:"README"});
  assert.deepEqual(localFileIntent("/local nonsense"),{kind:"help"});
  assert.deepEqual(localFileIntent("Read local file README.md"),{kind:"read",value:"README.md"});
  assert.equal(localFileIntent("Explain Python"),null);
});
