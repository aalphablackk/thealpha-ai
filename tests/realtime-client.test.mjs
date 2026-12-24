import test from "node:test";
import assert from "node:assert/strict";
import { createNativeCall } from "../src/realtimeVoice.ts";
test("browser mock verifies no early microphone, peer setup, interruption, mute and hangup",async()=>{
 const original={navigator:Object.getOwnPropertyDescriptor(globalThis,"navigator"),window:globalThis.window,document:globalThis.document,RTCPeerConnection:globalThis.RTCPeerConnection,fetch:globalThis.fetch};
 const states=[],errors=[],requests=[];let permissions=0,stopped=0,closed=0,peer;
 const track={enabled:true,stop(){stopped++;}},stream={getTracks:()=>[track],getAudioTracks:()=>[track]};
 class Peer{
  constructor(){peer=this;this.channel={close(){closed++;}};}
  addTrack(value,source){assert.equal(value,track);assert.equal(source,stream);}
  createDataChannel(name){assert.equal(name,"oai-events");return this.channel;}
  async createOffer(){return{type:"offer",sdp:"v=0\r\nm=audio 9"};}
  async setLocalDescription(offer){assert.equal(offer.type,"offer");}
  async setRemoteDescription(answer){assert.equal(answer.type,"answer");this.channel.onopen();}
  close(){closed++;}
 }
 const audio={style:{},setAttribute(){},pause(){},remove(){}};
 Object.defineProperty(globalThis,"navigator",{configurable:true,value:{mediaDevices:{getUserMedia:async constraints=>{permissions++;assert.equal(constraints.audio.echoCancellation,true);assert.equal(constraints.video,false);return stream;}}}});
 Object.assign(globalThis,{window:{RTCPeerConnection:Peer},document:{createElement:()=>audio,body:{append(){}}},RTCPeerConnection:Peer,fetch:async(url,init)=>{
  requests.push({url,data:JSON.parse(init.body)});return url.endsWith("/start")?Response.json({id:"fixture",sdp:"v=0",expires:Date.now()+120000}):Response.json({ended:true});
 }});
 try{
  const call=createNativeCall(s=>states.push(s),e=>errors.push(e),()=>{});assert.equal(permissions,0);await call.start();assert.equal(permissions,1);assert.equal(states.at(-1),"listening");
  assert.deepEqual(requests[0].data,{sdp:"v=0\r\nm=audio 9",paidOptIn:true});
  peer.channel.onmessage({data:JSON.stringify({type:"output_audio_buffer.started"})});assert.equal(states.at(-1),"speaking");
  peer.channel.onmessage({data:JSON.stringify({type:"input_audio_buffer.speech_started"})});assert.equal(states.at(-1),"listening");
  call.mute(true);assert.equal(track.enabled,false);assert.equal(states.at(-1),"muted");call.mute(false);assert.equal(track.enabled,true);
  await call.close();assert.equal(states.at(-1),"ended");assert.equal(stopped,1);assert.equal(closed,2);assert.deepEqual(requests[1],{url:"/__alpha/model/realtime/stop",data:{id:"fixture"}});assert.deepEqual(errors,[]);
 }finally{Object.defineProperty(globalThis,"navigator",original.navigator);for(const key of ["window","document","RTCPeerConnection","fetch"])if(original[key]===undefined)delete globalThis[key];else globalThis[key]=original[key];}
});
