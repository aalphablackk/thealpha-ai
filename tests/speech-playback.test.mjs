import test from "node:test";
import assert from "node:assert/strict";
import {createSpeechPlayback} from "../src/speechPlayback.ts";
import {needsDetailedAnswer} from "../src/providerPreference.ts";

test("unstarted named voice failure retries once with default and advances chunks",()=>{
  const spoken=[];let completed=0,failed=0,cancelled=0;
  const player=createSpeechPlayback({chunks:["first","second"],create:text=>({text}),speak:u=>spoken.push(u),cancel:()=>cancelled++,voice:{lang:"en-GB"},completed:()=>completed++,failed:()=>failed++});
  player.start();
  spoken[0].onerror();
  assert.equal(spoken.length,2);
  assert.equal(spoken[1].voice,undefined);
  spoken[0].onend();assert.equal(spoken.length,2);
  spoken[1].onstart();spoken[1].onend();
  spoken[2].onstart();spoken[2].onend();
  assert.equal(completed,1);assert.equal(failed,0);assert.equal(cancelled,1);
});
test("failure after output does not repeat the same audio; stalled voice recovers",async()=>{
  const spoken=[];let reason="";
  const player=createSpeechPlayback({chunks:["first"],create:text=>({text}),speak:u=>spoken.push(u),cancel(){},voice:{lang:"en-GB"},completed(){assert.fail("unexpected completion");},failed:r=>reason=r,startTimeout:5,finishTimeout:5});
  player.start();
  // No onstart from the chosen voice; default fallback is used.
  await new Promise(resolve=>setTimeout(resolve,15));
  assert.equal(spoken.length,2);
  assert.match(reason,/did not begin/);
  const second=createSpeechPlayback({chunks:["second"],create:text=>({text}),speak:u=>spoken.push(u),cancel(){},voice:{lang:"en-GB"},completed(){},failed:r=>reason=r,finishTimeout:5});
  second.start();spoken.at(-1).onstart();spoken.at(-1).onerror();
  assert.equal(spoken.length,3);
  assert.match(reason,/unavailable/);
});
test("explicit cancellation prevents late browser callbacks and further speech",()=>{
  const spoken=[];let completed=false;
  const player=createSpeechPlayback({chunks:["first","second"],create:text=>({text}),speak:u=>spoken.push(u),cancel(){},completed:()=>completed=true,failed(){assert.fail("failure after cancel");}});
  player.start();player.cancel();spoken[0].onend();spoken[0].onerror();
  assert.equal(spoken.length,1);assert.equal(completed,false);
});
test("short follow-ups inherit detailed routing while explicitly concise replies override it",()=>{
  assert.equal(needsDetailedAnswer("Explain that", "Help me design a machine learning architecture"),true);
  assert.equal(needsDetailedAnswer("Continue", "Hello"),false);
  assert.equal(needsDetailedAnswer("Briefly explain that", "Help me design a neural network"),false);
});
