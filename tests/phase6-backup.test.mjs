import test from "node:test";
import assert from "node:assert/strict";
import { blank, kinds } from "../src/model.ts";
import { createWorkspaceBackup, parseWorkspaceBackup, parseStoredWorkspaceRecords, planWorkspaceRestore, freshWorkspaceCopies, stageFreshWorkspaceCopies, MAX_BACKUP_BYTES, MAX_BACKUP_RECORDS } from "../src/workspaceBackup.ts";
const make = (area=0, changes={})=>({...blank(area,"2026-12-23",kinds[area][0]),title:"Fixture record "+area,notes:"Sample",...changes});
test("versioned backup round-trips all six sections and legacy raw arrays without account metadata",()=>{
  const records=Array.from({length:6},(_,area)=>make(area));
  const text=createWorkspaceBackup(records,new Date("2026-12-23T15:00:00Z"));
  const doc=JSON.parse(text);
  assert.deepEqual(Object.keys(doc),["format","version","createdAt","records"]);
  assert.equal(doc.version,1);
  assert.deepEqual(parseWorkspaceBackup(text),records);
  assert.deepEqual(parseWorkspaceBackup(JSON.stringify(records)),records);
  assert.deepEqual(parseWorkspaceBackup(createWorkspaceBackup([])),[]);
});
test("unexpected fields, missing fields, nested objects and prototype properties reject the entire file",()=>{
  const record=make();
  for(const invalid of [
    {...record,uid:"another-owner"}, {...record,token:"arbitrary-secret"}, {...record,notes:{secret:"bad"}},
    {...record,updated:0.5}, {...record,area:"0"}, {...record,completed:"2026-12-23"},
    {...record,id:"bad/path"}, {...record,date:"2026-02-30"}, {...record,id:""},
    {...record,link:"https://name:password@example.org/"}, {...record,link:"javascript:alert(1)"},
    JSON.parse(JSON.stringify(record).replace("}"," ,\"__proto__\":{\"poisoned\":true}}")),
  ]) assert.throws(()=>parseWorkspaceBackup(JSON.stringify([record,invalid])),/Record 2 is invalid/);
  const versioned=JSON.parse(createWorkspaceBackup([record]));
  assert.throws(()=>parseWorkspaceBackup(JSON.stringify({...versioned,version:2})),/Unsupported/);
  assert.throws(()=>parseWorkspaceBackup(JSON.stringify({...versioned,account:"not allowed"})),/Unsupported/);
  assert.throws(()=>parseWorkspaceBackup("not JSON"),/valid JSON/);
  assert.throws(()=>createWorkspaceBackup([record,{...record}]),/duplicated/);
  assert.throws(()=>createWorkspaceBackup([record,make(0,{notes:"Bearer header: Authorization: Bearer ABC123456789"})]),/credential/);
  for (const link of ["https://example.org/?access_token=fake123456", "https://example.org/?%61ccess%5Ftoken=fake", "https://example.org/#token=abc", "https://example.org/?X-Amz-Signature=signed"])
    assert.throws(()=>parseWorkspaceBackup(JSON.stringify([make(0,{link})])),/credential/);
});
test("size and count bounds fail closed before restoring",()=>{
  assert.throws(()=>parseWorkspaceBackup("x".repeat(MAX_BACKUP_BYTES+1)),/size/);
  const largerDemo = Array.from({length: MAX_BACKUP_RECORDS+1}, () => make());
  assert.throws(()=>createWorkspaceBackup(largerDemo),/at most/);
  assert.equal(parseStoredWorkspaceRecords(JSON.stringify(largerDemo)).length,MAX_BACKUP_RECORDS+1);
});
test("restore skips identical content, keeps changed content as copies, and creates fresh IDs without editing originals",()=>{
  const existing=make(0,{id:"existing-record"});
  const repeated=make(0,{id:"same-content",updated:5});
  const changed={...existing,id:"existing-record",title:"Different title"};
  const newcomer=make(1,{id:"newcomer"});
  const incoming=[repeated,changed,newcomer];
  const before=JSON.stringify([existing]);
  const plan=planWorkspaceRestore(incoming,[existing]);
  assert.equal(plan.skipped,1);
  assert.deepEqual(plan.additions,[changed,newcomer]);
  let n=0;
  const copies=freshWorkspaceCopies(incoming,[existing],()=>["existing-record","fresh-1","fresh-2"][n++],100);
  assert.deepEqual(copies.map(c=>c.id),["fresh-1","fresh-2"]);
  assert.ok(copies.every(c=>c.updated===100));
  assert.equal(JSON.stringify([existing]),before);
  assert.equal(planWorkspaceRestore(incoming,[...copies,existing]).skipped,3);
  assert.throws(()=>freshWorkspaceCopies([newcomer],[existing],()=>existing.id),/fresh record ID/);
});
test("completed record dates and valid HTTPS links are preserved without running workflows",()=>{
  const item=make(0,{id:"done-task",status:"Done",completed:"2026-12-23",link:"https://example.org/task"});
  const [copy]=freshWorkspaceCopies([item],[],()=>"fresh-copy",10);
  assert.equal(copy.completed,item.completed);
  assert.equal(copy.link,item.link);
  assert.equal(copy.status,"Done");
});

test("transaction staging checks all fresh IDs first and stages no records on collision or account switch", async()=>{
  const copies=freshWorkspaceCopies([make(0),make(1)],[]);
  const operations=[];
  await stageFreshWorkspaceCopies(copies,()=>true,async id=>{operations.push("read:"+id);return false},item=>operations.push("stage:"+item.id));
  assert.deepEqual(operations,[
    ...copies.map(item=>"read:"+item.id), ...copies.map(item=>"stage:"+item.id),
  ]);
  const forbidden=()=>assert.fail("No transaction writes expected");
  await assert.rejects(stageFreshWorkspaceCopies(copies,()=>false,async()=>{assert.fail("No foreign account reads expected")},forbidden),/active account changed/);
  await assert.rejects(stageFreshWorkspaceCopies(copies,()=>true,async id=>id===copies[1].id,forbidden),/record ID is already in use/);
  let sameOwner=true;
  await assert.rejects(stageFreshWorkspaceCopies(copies,()=>sameOwner,async()=>{sameOwner=false;return false},forbidden),/active account changed/);
  await assert.rejects(stageFreshWorkspaceCopies(copies,()=>true,async()=>{throw Error("Offline")},forbidden),/Offline/);
});
