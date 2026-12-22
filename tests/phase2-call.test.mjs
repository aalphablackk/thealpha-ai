import test from "node:test";
import assert from "node:assert/strict";
import { createCallLifecycle } from "../src/callLifecycle.ts";
import { isWakePhrase,startWakeListener } from "../src/wakeWord.ts";
import { speechChunks } from "../src/speechChunks.ts";
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
test("call does not listen automatically before activation; follows completed responses",async()=>{
  const calls=[];
  const call=createCallLifecycle(()=>calls.push("listen"),active=>calls.push(active),5);
  await sleep(10);assert.deepEqual(calls,[]);
  call.start();await sleep(10);assert.deepEqual(calls,[true,"listen"]);
  call.next();await sleep(15);assert.deepEqual(calls,[true,"listen","listen"]);
  call.pause();call.next();await sleep(15);assert.equal(calls.length,3);
  call.resume();await sleep(15);assert.equal(calls.length,4);
  call.next();call.end();await sleep(15);assert.deepEqual(calls,[true,"listen","listen","listen",false]);
});
test("wake recognition matches only wake phrases, not speech containing words",()=>{
  assert.ok(isWakePhrase("Hi, TheAlpha!"));assert.ok(isWakePhrase("hey alpha"));
  assert.ok(!isWakePhrase("please say hey alpha"));assert.ok(!isWakePhrase("hi alpha delete my files"));
});
test("wake listener must require installed on-device recognition and cannot fall back",async()=>{
  let made=0,started=0;
  class R {
    static async available(opts){assert.equal(opts.processLocally,true);return "downloadable";}
    processLocally=false;
    constructor(){made++;}
    start(){started++;}
  }
  await assert.rejects(startWakeListener(R,new AbortController().signal,()=>assert.fail(),()=>assert.fail()),/language pack/);
  assert.equal(made,1);assert.equal(started,0);
});
test("wake only fires once for final local phrase and stops recognition",async()=>{
  let recognition,starts=0,aborts=0,wakes=0;
  class R {
    static async available(){return "available";}
    processLocally=false;
    constructor(){recognition=this;}
    start(){assert.equal(this.processLocally,true);starts++;}
    abort(){aborts++;this.onend?.();}
  }
  const controller=new AbortController();
  await startWakeListener(R,controller.signal,()=>wakes++,()=>assert.fail());
  assert.equal(starts,1);
  const result=(text,isFinal)=>Object.assign([{transcript:text}],{isFinal});
  recognition.onresult({results:[result("hi alpha",false)]});
  recognition.onresult({results:[result("hello world",true)]});
  assert.equal(wakes,0);
  recognition.onresult({results:[result("Hi, TheAlpha!",true)]});
  recognition.onresult({results:[result("Hi, TheAlpha!",true)]});
  controller.abort();assert.equal(wakes,1);assert.equal(aborts,1);
});
test("withdrawn wake opt-in cannot start a later microphone operation",async()=>{
  let release,started=0;
  class R {
    static available(){return new Promise(r=>release=r);}
    processLocally=false;
    start(){started++;}
  }
  const control=new AbortController();
  const pending=startWakeListener(R,control.signal,()=>assert.fail(),()=>assert.fail());
  control.abort();release("available");await pending;assert.equal(started,0);
});
test("speech chunks preserve words and keep utterances bounded",()=>{
  const text="This is a sentence. Another sentence followed by some words. ".repeat(30).trim();
  const chunks=speechChunks(text,100);
  assert.ok(chunks.every(x=>x.length<=100));
  assert.equal(chunks.join(" "),text);
});
