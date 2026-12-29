import assert from "node:assert/strict";
import { createServer } from "vite";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import path from "node:path";
const root=fileURLToPath(new URL("../",import.meta.url));
const workspace=await mkdtemp(path.join(tmpdir(),"alpha-openai-http-"));
const savedFetch=globalThis.fetch;
let server, origin, upstream=0;
try {
  process.chdir(workspace);
  Object.assign(process.env,{OPENAI_PAID_ENABLED:"true",OPENAI_API_KEY:"mock-only-not-a-real-key",OPENAI_MODEL:"gpt-6-luna",OPENAI_MONTHLY_BUDGET_USD:"15"});
  globalThis.fetch=async(url,init)=>{
    if(url==="https://api.openai.com/v1/responses"){
      upstream++;
      assert.equal(JSON.parse(init.body).store,false);
      const events=[
        {type:"response.output_text.delta",delta:"Mock answer"},
        {type:"response.completed",response:{model:"gpt-6-luna",status:"completed",service_tier:"default",usage:{input_tokens:200,output_tokens:100}}}
      ];
      return new Response(events.map(e=>"data: "+JSON.stringify(e)+"\n\n").join(""),{headers:{"Content-Type":"text/event-stream"}});
    }
    if(typeof url==="string" && origin && url.startsWith(origin+"/")) return savedFetch(url,init);
    throw Error("Unexpected network call in smoke.");
  };
  server=await createServer({root,configFile:path.join(root,"vite.config.mjs"),server:{host:"127.0.0.1",port:0,strictPort:true}});
  await server.listen();
  origin="http://127.0.0.1:"+server.httpServer.address().port;
  const get=route=>savedFetch(origin+"/__alpha/model/"+route);
  const send=(payload,requestOrigin=origin)=>savedFetch(origin+"/__alpha/model/chat",{method:"POST",headers:{"Content-Type":"application/json",Origin:requestOrigin},body:JSON.stringify(payload)});
  const providers=await (await get("providers")).json();
  assert.equal(providers.find(p=>p.id==="openai").paid,true);
  assert.ok(!JSON.stringify(providers).includes("mock-only"));
  const data={provider:"openai",messages:[{role:"user",content:"Explain loops."}]};
  assert.equal((await send(data)).status,400);
  assert.equal((await send({...data,paidOptIn:true},"https://not-alpha.example")).status,403);
  assert.equal(upstream,0);
  const reply=await send({...data,paidOptIn:true});
  assert.equal(reply.status,200);
  assert.match(await reply.text(),/Mock answer/);
  const budget=await (await get("budget")).json();
  assert.equal(budget.reportedMicro,70);
  assert.equal(budget.reservedMicro,0);
  assert.equal(upstream,1);
  const page=await savedFetch(origin+"/");
  assert.equal(page.status,200);
  console.log("PASS: actual local Vite HTTP gateway, consent, origin, response SSE, ledger and app entry. No paid network calls.");
} finally {
  if(server) await server.close();
  globalThis.fetch=savedFetch;
  process.chdir(root);
  await rm(workspace,{recursive:true,force:true});
}
