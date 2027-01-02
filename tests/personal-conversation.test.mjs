import test from "node:test";
import assert from "node:assert/strict";
import { personalIntent, personalAnswer, createLocalConversation } from "../src/personalConversation.ts";
import { memoryIntent, makeMemory, matchingFacts } from "../src/memory.ts";
import { blank } from "../src/model.ts";
import { createPublicConversation } from "../src/publicConversation.ts";

test("natural personal requests match only owner workspace or history intent", () => {
  assert.deepEqual(personalIntent("Alpha, what are we working on now?"), {kind:"work"});
  assert.deepEqual(personalIntent("Can you please show my active projects?"), {kind:"work"});
  assert.deepEqual(personalIntent("What's the update on my project WriteMuse?"), {kind:"project",name:"WriteMuse"});
  assert.deepEqual(personalIntent("What did we discuss about publishing?"), {kind:"history",query:"publishing"});
  assert.deepEqual(personalIntent("What did we talk about last time?"), {kind:"history",query:""});
  for (const q of ["Check my GitHub repo", "What is Python?", "What's the update on GitHub?", "Show automations"]) assert.equal(personalIntent(q),null);
});
test("workspace answers distinguish saved status from real background work", () => {
  const project = {...blank(2),title:"WriteMuse",status:"In progress",notes:"EPUB review pending"};
  const task = {...blank(0),title:"Review export"};
  const finished = {...blank(2),title:"Finished",status:"Done"};
  const answers = personalAnswer({kind:"work"},[project,task,finished],[]);
  assert.match(answers,/WriteMuse/);
  assert.match(answers,/Review export/);
  assert.doesNotMatch(answers,/Finished/);
  assert.match(answers,/not background jobs/);
  assert.match(personalAnswer({kind:"project",name:"writemuse"},[project],[]),/EPUB review pending/);
  assert.match(personalAnswer({kind:"project",name:"Other"},[project],[]),/don't have a saved/);
});
test("history search is bounded, literal, recent, and never invents a match", () => {
  const turns = Array.from({length:8},(_,i)=>({id:String(i),createdAt:i,q:"publishing "+i,a:"[result](https://example.com)"}));
  const answer = personalAnswer({kind:"history",query:"publishing"},[],turns);
  assert.match(answer,/publishing 7/);
  assert.match(answer,/publishing 5/);
  assert.doesNotMatch(answer,/publishing 4/);
  assert.ok(answer.includes("\\[result\\]"));
  assert.match(personalAnswer({kind:"history",query:"unrelated"},[],turns),/couldn't find/);
});
test("explicit name or polite memory requests persist as owner facts, no implicit memory", () => {
  assert.deepEqual(memoryIntent("Call me Alpha"),{kind:"save",name:"Preferred name",value:"Alpha"});
  assert.deepEqual(memoryIntent("Please remember my preferred language is Python"),{kind:"save",name:"preferred language",value:"Python"});
  assert.equal(memoryIntent("I prefer Python"),null);
  assert.deepEqual(memoryIntent("Forget my preferred name"),{kind:"forget",name:"preferred name"});
  assert.equal(memoryIntent("Forget everything"),null);
  const fact=makeMemory("Preferred name","Alpha");
  assert.deepEqual(matchingFacts([fact],"name"),[fact]);
});
test("private on-device dialogue is bounded and isolated from cloud and calls", () => {
  const local = createLocalConversation(), call = createLocalConversation(), cloud = createPublicConversation();
  local.record("Private question","PRIVATE_TEST_SENTINEL");
  assert.match(local.buildPrompt("Continue",[]),/PRIVATE_TEST_SENTINEL/);
  assert.doesNotMatch(call.buildPrompt("Continue",[]),/PRIVATE_TEST_SENTINEL/);
  assert.doesNotMatch(JSON.stringify(cloud.payload("Continue",false)),/PRIVATE_TEST_SENTINEL/);
  for(let i=0;i<5;i++)local.record("Q"+i,"A"+i);
  assert.doesNotMatch(local.buildPrompt("Now",[]),/PRIVATE_TEST_SENTINEL/);
  local.record("gsk_abc123456789","forbidden");
  assert.doesNotMatch(local.buildPrompt("Now",[]),/forbidden/);
  local.clear(); assert.doesNotMatch(local.buildPrompt("Continue",[]),/Q4/);
});
