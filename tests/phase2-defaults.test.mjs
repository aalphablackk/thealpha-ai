import test from "node:test";
import assert from "node:assert/strict";
import {preferredVoice} from "../src/voicePreference.ts";
import {resolveProvider,needsDetailedAnswer,fallbackProviders} from "../src/providerPreference.ts";
test("automatic voice uses documented female English voices over male default, preserving explicit choices", () => {
  const voices = [
    {voiceURI:"d", name:"Microsoft David - English (United States)",lang:"en-US",default:true},
    {voiceURI:"z", name:"Microsoft Zira - English (United States)",lang:"en-US"},
    {voiceURI:"h", name:"Microsoft Hazel - English (Great Britain)",lang:"en-GB"},
    {voiceURI:"s", name:"Microsoft Sonia Online (Natural) - English (United Kingdom)",lang:"en-GB"},
    {voiceURI:"fake", name:"Sonia",lang:"en-GB"},
  ];
  assert.equal(preferredVoice(voices, "").voiceURI,"s");
  assert.equal(preferredVoice(voices.slice(0,3),"").voiceURI,"h");
  assert.equal(preferredVoice(voices.slice(0,2),"").voiceURI,"z");
  assert.equal(preferredVoice(voices,"d").voiceURI,"d");
  assert.equal(preferredVoice([voices[0],voices[4]],"").voiceURI,"d");
});
test("automatic chooses Groq then first configured provider, explicit selection or local only respected", () => {
  const options=[{id:"groq"},{id:"gemini"}];
  assert.equal(resolveProvider("auto",options),"groq");
  assert.equal(resolveProvider("auto",options.slice(1)),"gemini");
  assert.equal(resolveProvider("auto",[{id:"openrouter"},{id:"cloudflare"}]),"cloudflare");
  assert.equal(resolveProvider("auto",[]),"");
  assert.equal(resolveProvider("gemini",options),"gemini");
  assert.equal(resolveProvider("",options),"");
  assert.equal(resolveProvider("gemini",options.slice(0,1)),"");
});

test("smart routing prefers Gemini for detailed technical prompts, Groq for quick and preserves manual choice",()=>{
  const cfg=[{id:"groq"},{id:"gemini"},{id:"cloudflare"},{id:"openrouter"}];
  for(const q of ["How can I build my own ML model?","Explain machine learning","Give me a step-by-step roadmap","Give me a longer answer"])assert.equal(needsDetailedAnswer(q),true,q);
  for(const q of ["Hi","What is Python?","Explain machine learning briefly","What can you do?"])assert.equal(needsDetailedAnswer(q),false,q);
  assert.equal(resolveProvider("auto",cfg,true),"gemini");
  assert.equal(resolveProvider("groq",cfg,true),"groq");
  assert.deepEqual(fallbackProviders("gemini",cfg,true),["groq","cloudflare","openrouter"]);
});
