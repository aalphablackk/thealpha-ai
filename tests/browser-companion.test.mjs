import test from "node:test";
import assert from "node:assert/strict";
import { publicHost, publicAddress, validatedUrl, verifyDns, allowedOrigin } from "../companion/policy.mjs";
import { createCompanionServer } from "../companion/server.mjs";
import { createBrowser } from "../companion/browser.mjs";
import { createCompanionClient, browserIntent, browserDestination, companionState } from "../src/browserCompanion.ts";

test("exact hostname rules and DNS rejection block private/local, credentials, queries, fragments and lookalike targets", async () => {
  const allow = new Set(["github.com"]);
  assert.equal(validatedUrl("https://github.com/octocat", allow).href, "https://github.com/octocat");
  for (const url of ["http://github.com", "https://github.com.evil.example", "https://user:pass@github.com", "https://github.com:444", "https://github.com/?token=abc", "https://github.com/#secret", "https://127.0.0.1", "https://localhost", "https://[::1]"])
    assert.throws(() => validatedUrl(url, allow));
  for (const ip of ["127.0.0.1", "10.1.1.1", "192.168.1.1", "100.64.0.1", "169.254.169.254", "172.16.0.1", "172.31.0.1", "0.0.0.0", "224.0.0.1", "::1", "fc00::1", "fe80::1", "::ffff:127.0.0.1", "2001:db8::1"])
    assert.equal(publicAddress(ip),false,ip);
  assert.equal(publicAddress("140.82.112.4"),true);
  assert.equal(publicAddress("2606:4700::1111"),true);
  await assert.rejects(verifyDns("github.com",async()=>[{address:"140.82.112.4"},{address:"127.0.0.1"}]),/public internet/);
  assert.equal(publicHost("GitHub.COM"),"github.com");
  assert.throws(()=>allowedOrigin("http://example.com"));
});

test("actual loopback HTTP endpoint requires origin, host and token, rejects unknown methods and payloads, returns authenticated evidence", async () => {
  let opens = 0, state = {state:"closed"};
  const browser = {status:()=>state,open:async url=>{opens++; state={state:"open",url,title:"GitHub",checkedAt:100};return state;},close:async()=>state={state:"closed"}};
  const origin="http://localhost:5173";
  const companion=createCompanionServer({browser,origins:[origin]});
  const addr=await companion.listen(0);
  const base="http://127.0.0.1:"+addr.port;
  const request=(action,input={},o=origin,key=companion.token)=>fetch(base+"/"+action,{
    method:"POST",headers:{Origin:o,Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify(input)
  });
  try {
    assert.equal((await request("status",{},"https://evil.example")).status,403);
    assert.equal((await request("open",{url:"https://github.com/"},"http://localhost:5173","invalid")).status,401);
    assert.equal((await request("open",{url:"https://github.com/",extra:true})).status,400);
    assert.equal((await request("execute",{code:"anything"})).status,400);
    assert.equal(opens,0);
    const open=await request("open",{url:"https://github.com/"});
    assert.equal(open.status,200);assert.equal((await open.json()).title,"GitHub");assert.equal(opens,1);
    assert.equal((await (await request("close")).json()).state,"closed");
  } finally { await new Promise(resolve=>companion.server.close(resolve)); }
});

test("managed browser isolates temporary context, handles manual takeover and permits no automatic preview or reopen until closed",async()=>{
  let closed=0, removed=0, captures=0;
  let page={goto:async()=>({ok:()=>true}),url:()=>"https://github.com/",title:async()=>"GitHub",isClosed:()=>false,screenshot:async()=>{captures++;return Buffer.from("jpeg")}};
  let socketHandler, socketClosed=0, socketConnected=0;
  const context={route:async()=>{},routeWebSocket:async(_pattern,handler)=>{socketHandler=handler},newPage:async()=>page,unrouteAll:async()=>{removed++}};
  const socket={close:async()=>{socketClosed++},connectToServer:()=>{socketConnected++}};
  const browser=createBrowser(new Set(["github.com"]),{resolve:async()=>[{address:"140.82.112.4"}],
    launch:async()=>({newContext:async options=>{assert.equal(options.acceptDownloads,false);assert.equal(options.serviceWorkers,"block");return context;},close:async()=>{closed++}})});
  assert.equal((await browser.open("https://github.com/")).title,"GitHub");
  await socketHandler(socket);assert.equal(socketClosed,1);assert.equal(socketConnected,0);
  assert.equal((await browser.preview()).jpeg,Buffer.from("jpeg").toString("base64"));assert.equal(captures,1);
  assert.equal((await browser.takeover()).state,"manual");assert.equal(removed,1);
  await socketHandler(socket);assert.equal(socketClosed,1);assert.equal(socketConnected,1);
  await assert.rejects(browser.preview(),/No automatic/);await assert.rejects(browser.open("https://github.com/"),/owner controls/);
  assert.equal(captures,1);assert.equal((await browser.close()).state,"closed");assert.equal(closed,1);
  page={...page,url:()=>"https://evil.example/"};
  await assert.rejects(browser.open("https://github.com/"),/Couldn't open/);assert.equal(browser.status().state,"closed");
});

test("client keeps credentials in headers for fixed loopback only; denial and disconnect are explicit",async()=>{
  const calls=[];
  const code="A".repeat(43);
  const client=createCompanionClient(async(url,init)=>{
    calls.push({url,init});return Response.json(url.endsWith("open")?{state:"open",url:"https://github.com/",title:"GitHub",checkedAt:100}:{state:"closed"});
  });
  await assert.rejects(client.status(),/Pair/);
  await client.pair(code);assert.ok(client.active());
  assert.equal(browserIntent("Open website https://github.com/"),"https://github.com/");
  assert.equal((await client.open("https://github.com/")).title,"GitHub");
  await client.disconnect();assert.ok(!client.active());
  assert.ok(calls.every(c=>c.url.startsWith("http://127.0.0.1:43131/") && c.init.headers.Authorization==="Bearer "+code && !c.init.body.includes(code)));
  assert.throws(()=>browserDestination("https://github.com/?token=x"));
  assert.throws(()=>companionState({state:"open",url:"https://u:p@github.com/",title:"bad",checkedAt:100}));
});

test("automatic browser route aborts off-host, writes and redirects without continuing them",async()=>{
  let handler, fetched=0, aborted=0, fulfilled=0;
  const page={goto:async()=>({ok:()=>true}),url:()=>"https://github.com/",title:async()=>"GitHub",isClosed:()=>false};
  const browser=createBrowser(new Set(["github.com"]),{resolve:async()=>[{address:"140.82.112.4"}],
    launch:async()=>({newContext:async()=>({route:async(_pattern,fn)=>{handler=fn},routeWebSocket:async()=>{},newPage:async()=>page}),close:async()=>{}})});
  await browser.open("https://github.com/");
  const check=(url,method,status)=>handler({
    request:()=>({url:()=>url,method:()=>method}),
    fetch:async options=>{assert.equal(options.maxRedirects,0);fetched++;return {status:()=>status}},
    abort:async()=>{aborted++},fulfill:async()=>{fulfilled++}
  });
  await check("https://evil.example/","GET",200);
  await check("https://github.com/submit","POST",200);
  await check("https://github.com/redirect","GET",302);
  await check("https://github.com/read","GET",200);
  assert.equal(fetched,2);assert.equal(aborted,3);assert.equal(fulfilled,1);
  await browser.close();
});


test("closed preview page is not presented as an open verified browser",async()=>{
  let isClosed=false;
  const page={goto:async()=>({ok:()=>true}),url:()=>"https://github.com/",title:async()=>"GitHub",isClosed:()=>isClosed};
  const browser=createBrowser(new Set(["github.com"]),{resolve:async()=>[{address:"140.82.112.4"}],
    launch:async()=>({newContext:async()=>({route:async()=>{},routeWebSocket:async()=>{},newPage:async()=>page}),close:async()=>{}})});
  await browser.open("https://github.com/");
  isClosed=true;
  assert.equal(browser.status().state,"closed");
  await assert.rejects(browser.preview(),/No automatic preview/);
  await browser.close();
});
