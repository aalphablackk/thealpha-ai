import test from "node:test";
import assert from "node:assert/strict";
import { approvedFreeProviderIds, resolveProvider, fallbackProviders, hasRememberedFreeRouting, rememberFreeRouting } from "../src/providerPreference.ts";
import { requestWithFallback, ProviderRequestError } from "../src/providerFallback.ts";

test("remembered automatic routing permits only known free configured providers", () => {
  const configured = [
    {id:"groq"}, {id:"gemini", paid:true}, {id:"cloudflare"},
    {id:"openrouter"}, {id:"openai", paid:true}, {id:"new-provider"},
  ];
  assert.deepEqual(approvedFreeProviderIds(configured), ["groq","cloudflare","openrouter"]);
  assert.equal(resolveProvider("auto", configured, true), "groq");
  assert.deepEqual(fallbackProviders("groq", configured, true), ["cloudflare","openrouter"]);
  assert.equal(resolveProvider("openai", configured), "openai");
});

test("a single free routing approval permits transparent safe fallback without paid providers", async () => {
  const configured = [{id:"groq"},{id:"gemini"},{id:"cloudflare"},{id:"openai",paid:true}];
  const calls = [];
  const result = await requestWithFallback({
    automatic:true, enabled:true, primary:resolveProvider("auto",configured), configured,
    consented:new Set(approvedFreeProviderIds(configured)), signal:new AbortController().signal,
    ask:async id => {
      calls.push(id);
      if (id === "groq") throw new ProviderRequestError("Free provider unavailable",true);
      return "Answer";
    }, onText:()=>{}, onFallback:()=>{},
  });
  assert.deepEqual(calls,["groq","gemini"]);
  assert.equal(result.usedFallback,true);
  assert.equal(result.provider,"gemini");
});

test("automatic permission remembers only the chosen account on this device and can be revoked", () => {
  const data = new Map();
  const storage = {
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: key => data.delete(key),
  };
  assert.equal(hasRememberedFreeRouting(storage, "owner"), false);
  rememberFreeRouting(storage, "owner", true);
  assert.equal(hasRememberedFreeRouting(storage, "owner"), true);
  assert.equal(hasRememberedFreeRouting(storage, "other"), false);
  rememberFreeRouting(storage, "owner", false);
  assert.equal(hasRememberedFreeRouting(storage, "owner"), false);
  assert.equal(hasRememberedFreeRouting({getItem:()=>{throw Error("blocked");}}, "owner"), false);
});
