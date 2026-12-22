import test from "node:test";
import assert from "node:assert/strict";
import {preferredVoice} from "../src/voicePreference.ts";
import {resolveProvider} from "../src/providerPreference.ts";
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
