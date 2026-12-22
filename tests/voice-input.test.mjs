import test from "node:test";
import assert from "node:assert/strict";
import {acquireProcessedInput,describeInput,supportsRecognitionTrack,voiceInputError} from "../src/voiceInput.ts";
test("speech-track feature gate is conservative and diagnostics never claim unconfirmed suppression",()=>{
  assert.equal(supportsRecognitionTrack("Mozilla/5.0 Windows Chrome/135.0.0.0"),true);
  assert.equal(supportsRecognitionTrack("Mozilla/5.0 Windows Chrome/134.0.0.0"),false);
  assert.equal(supportsRecognitionTrack("Mozilla/5.0 Android Chrome/140.0 Mobile"),false);
  assert.equal(supportsRecognitionTrack("Firefox/140.0"),false);
  assert.match(describeInput({noiseSuppression:true,echoCancellation:true}),/Noise suppression confirmed/);
  assert.match(describeInput({echoCancellation:true}),/Noise suppression not confirmed/);
  assert.match(voiceInputError("no-speech"),/fan noise/i);
  assert.match(voiceInputError("not-allowed"),/permission denied/i);
});
test("constrained capture releases every track immediately on abort and even if permission resolves late",async()=>{
  const oldNavigator=Object.getOwnPropertyDescriptor(globalThis,"navigator");
  const oldAudio=globalThis.AudioContext;
  let stopped=0,requests=0,resolve;
  const track={kind:"audio",readyState:"live",getSettings:()=>({noiseSuppression:true}),stop(){stopped++}};
  const stream={getTracks:()=>[track],getAudioTracks:()=>[track]};
  Object.defineProperty(globalThis,"navigator",{configurable:true,value:{mediaDevices:{getUserMedia(options){
    requests++;assert.deepEqual(options,{audio:{noiseSuppression:true,echoCancellation:true,autoGainControl:true},video:false});
    return new Promise(r=>resolve=r);
  }}}});
  globalThis.AudioContext=undefined;
  try{
    const late=new AbortController(),pending=acquireProcessedInput(late.signal,()=>{});
    late.abort();resolve(stream);assert.equal(await pending,null);assert.equal(stopped,1);
    const control=new AbortController(),acquiring=acquireProcessedInput(control.signal,()=>{});
    resolve(stream);const captured=await acquiring;assert.equal(captured.track,track);
    control.abort();captured.release();assert.equal(stopped,2);assert.equal(requests,2);
  }finally{
    if(oldNavigator)Object.defineProperty(globalThis,"navigator",oldNavigator);else delete globalThis.navigator;
    if(oldAudio===undefined)delete globalThis.AudioContext;else globalThis.AudioContext=oldAudio;
  }
});
