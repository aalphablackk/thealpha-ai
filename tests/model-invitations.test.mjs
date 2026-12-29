import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { route } from "../worker/index.ts";
import { vercelGateway } from "../server/vercelGateway.mjs";

const origin="https://thealpha--ai.web.app";
const app="https://thealpha-ai.vercel.app";
const url="https://alpha.test.workers.dev";
function setup(legacy=false){
  const sqlite=new DatabaseSync(":memory:");
  const schema=readFileSync(new URL("../worker/schema.sql",import.meta.url),"utf8");
  sqlite.exec(legacy?schema.split("-- Single-use model invitations")[0]:schema);
  const DB={prepare(sql){const statement=sqlite.prepare(sql);return {run:async()=>statement.run(),all:async()=>({results:statement.all()}),bind(...args){return {
    first:async()=>statement.get(...args)??null,
    all:async()=>({results:statement.all(...args)}),
    run:async()=>statement.run(...args),
  };}};}};
  const env={DB,MODEL_OWNER_UID:"owner",FIREBASE_PROJECT_ID:"alpha",APP_ORIGIN:origin,
    GROQ_API_KEY:"synthetic",GROQ_MODEL:"test-model",OPENAI_PAID_ENABLED:"true",OPENAI_API_KEY:"synthetic",OPENAI_MODEL:"gpt-6-luna",OPENAI_MONTHLY_BUDGET_USD:"15"};
  const call=(uid,path,method="GET",body)=>route(new Request(url+path,{method,headers:{Origin:origin,...(body===undefined?{}:{"Content-Type":"application/json"})},...(body===undefined?{}:{body:JSON.stringify(body)})}),env,async()=>uid);
  const invite=async(label="Guest")=>{
    const r=await call("owner","/model/invitations","POST",{label});
    assert.equal(r.status,201);
    return r.json();
  };
  return {sqlite,call,invite,env};
}
test("owner can create one-time invitation; sign-in and revocation are enforced in SQLite",async()=>{
  const {sqlite,call,invite}=setup();
  assert.equal((await call("guest","/model/providers")).status,403);
  assert.equal((await call("guest","/model/invitations","POST",{label:"x"})).status,403);
  assert.equal((await call("owner","/model/access")).status,200);
  const link=await invite("Second account");
  assert.match(link.token,/^[a-f0-9]{64}$/);
  const stored=sqlite.prepare("SELECT token_hash FROM model_invites").get();
  assert.notEqual(stored.token_hash,link.token);
  const before=await (await call("owner","/model/invitations")).json();
  assert.equal(before[0].redeemed,false);assert.ok(!JSON.stringify(before).includes(link.token));
  const [first,second]=await Promise.all([call("guest","/model/redeem","POST",{token:link.token}),call("other","/model/redeem","POST",{token:link.token})]);
  assert.deepEqual([first.status,second.status].sort(),[200,409]);
  const guest=first.status===200?"guest":"other";
  const list=await (await call(guest,"/model/providers")).json();
  assert.deepEqual(list.map(p=>p.id),["groq"]);
  assert.equal(await (await call(guest,"/model/budget")).json(),null);
  assert.equal((await call(guest,"/model/diagnostics")).status,403);
  assert.equal((await call(guest,"/model/invitations")).status,403);
  assert.notEqual((await call(guest,"/model/chat","POST",{provider:"openai",paidOptIn:true,messages:[{role:"user",content:"Hello"}]})).status,200);
  assert.equal((await call("owner","/model/invitations/"+link.id,"DELETE")).status,200);
  assert.equal((await call(guest,"/model/providers")).status,403);
  assert.equal((await call(guest,"/model/quota","POST",{})).status,403);
  assert.equal((await call("owner","/model/providers")).status,200);
});
test("expired and revoked tokens fail; active invite cap is enforced",async()=>{
  const {sqlite,call,invite}=setup();
  const expired=await invite();
  sqlite.prepare("UPDATE model_invites SET expires_at=0 WHERE id=?").run(expired.id);
  assert.equal((await call("guest","/model/redeem","POST",{token:expired.token})).status,409);
  const revoked=await invite();
  await call("owner","/model/invitations/"+revoked.id,"DELETE");
  assert.equal((await call("guest","/model/redeem","POST",{token:revoked.token})).status,409);
  for(let i=0;i<10;i++)await invite();
  assert.equal((await call("owner","/model/invitations","POST",{label:"Too many"})).status,409);
});
test("owner and invited accounts share 30 daily requests, with a ten-request guest cap",async()=>{
  const {call,invite,sqlite}=setup();
  for(const uid of ["a","b"]){
    const link=await invite(uid);assert.equal((await call(uid,"/model/redeem","POST",{token:link.token})).status,200);
  }
  const attempt=async(uid)=>call(uid,"/model/quota","POST",{});
  const pool=await Promise.all(Array.from({length:15},()=>attempt("a")));
  assert.equal(pool.filter(r=>r.status===200).length,10);
  for(let i=0;i<15;i++)assert.equal((await attempt("owner")).status,200);
  const remaining=await Promise.all(Array.from({length:10},()=>attempt("b")));
  assert.equal(remaining.filter(r=>r.status===200).length,5);
  assert.equal((await attempt("owner")).status,429);
  assert.equal(sqlite.prepare("SELECT SUM(count) AS n FROM model_quota").get().n,30);
});
test("Vercel serves invitation endpoints through authenticated Worker and gates diagnostics separately",async()=>{
  const {env:workerEnv,invite,call}=setup();
  const link=await invite();
  await call("guest","/model/redeem","POST",{token:link.token});
  const env={ALPHA_WORKER_URL:url,ALPHA_WORKER_APP_ORIGIN:origin,ALPHA_VERCEL_ORIGIN:app,ALPHA_VERCEL_FREE_PROVIDERS:"true",GEMINI_API_KEY:"synthetic",GEMINI_MODEL:"test"};
  const fetcher=(input,init)=>route(new Request(input,init),workerEnv,async()=>"guest");
  const request=(path,method="GET",body)=>new Request(app+"/api/alpha?route="+encodeURIComponent(path),{method,headers:{Origin:app,Authorization:"Bearer a.b.c",...(body===undefined?{}:{"Content-Type":"application/json"})},...(body===undefined?{}:{body:JSON.stringify(body)})});
  assert.deepEqual(await (await vercelGateway(request("/model/access"),env,fetcher)).json(),{role:"guest"});
  const list=await (await vercelGateway(request("/model/providers"),env,fetcher)).json();
  assert.deepEqual(list.map(p=>p.id),["groq","gemini"]);
  assert.equal((await vercelGateway(request("/model/diagnostics"),env,fetcher)).status,403);
  assert.equal((await vercelGateway(request("/model/invitations"),env,fetcher)).status,403);
});

 test("first explicit owner creation initializes invitation schema without touching existing quota",async()=>{
  const {sqlite,call,invite}=setup(true);
  sqlite.prepare("INSERT INTO model_quota(uid,day,count) VALUES(?,?,?)").run("owner",new Date().toISOString().slice(0,10),7);
  const hasTable=()=>!!sqlite.prepare("SELECT name FROM sqlite_master WHERE name='model_invites'").get();
  assert.equal(hasTable(),false);
  assert.equal((await call("guest","/model/invitations","POST",{label:"No"})).status,403);
  assert.deepEqual(await (await call("owner","/model/invitations")).json(),[]);
  assert.equal(hasTable(),false,"read and guest calls never migrate");
  const invitation=await invite();
  assert.equal(hasTable(),true);
  assert.equal(sqlite.prepare("SELECT count FROM model_quota").get().count,7);
  assert.equal((await call("guest","/model/redeem","POST",{token:invitation.token})).status,200);
});
