import { VERCEL_PROXY, serviceOrigin, serviceUrl } from "./serviceEndpoint";
import { readModelStream } from "./modelStream";
import type { ChatMessage } from "./modelHistory";
export { modelHistory } from "./modelHistory";
import type { Backend } from "./firebase";
import { ProviderRequestError } from "./providerFallback";
export type ProviderOption = { id: string; name: string; model: string; paid?: boolean };
export type PaidBudgetStatus = {month:string;limitMicro:number;reportedMicro:number;reservedMicro:number;inputTokens:number;outputTokens:number;requests:number;settled:number};
function endpoint() {
  const value = import.meta.env.VITE_MODEL_WORKER_URL?.trim();
  if (import.meta.env.VITE_VERCEL_PROXY === "true") return VERCEL_PROXY;
  if (value) {
    const origin = serviceOrigin(value);
    if (!origin) throw Error("Invalid model service origin.");
    return origin;
  }
  return import.meta.env.DEV ? "/__alpha" : "";
}
async function request(path: string, backend: Backend | null, init: RequestInit = {}) {
  const base = endpoint();
  if (!base) throw Error("No model gateway configured.");
  const headers = new Headers(init.headers);
  if (base.startsWith("https:") || base === VERCEL_PROXY) {
    const user = backend?.auth.currentUser;
    if (!user) throw Error("Sign in to use the model gateway.");
    headers.set("Authorization", "Bearer " + await user.getIdToken());
  }
  const res = await fetch(serviceUrl(base, "/model" + path), { ...init, headers, redirect: "error", cache: "no-store", credentials: "omit" });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new ProviderRequestError(typeof body.error === "string" ? body.error : "Model service unavailable.", body.retryable === true);
  }
  return res;
}
export async function getProviders(backend: Backend | null): Promise<ProviderOption[]> {
  const res = await request("/providers", backend, { signal: AbortSignal.timeout(10000) });
  const data = await res.json();
  if (!Array.isArray(data)) throw Error("Invalid provider list.");
  return data.filter(x => x && typeof x.id === "string" && typeof x.name === "string" && typeof x.model === "string");
}
export type ProviderDiagnostics = {
  directEnabled: boolean;
  diagnostics: Array<{ id: "groq" | "gemini" | "openrouter"; keyPresent: boolean;
    modelPresent: boolean; validPair: boolean; workerConfigured: boolean }>;
};
export async function getProviderDiagnostics(backend: Backend | null): Promise<ProviderDiagnostics | null> {
  if (endpoint() !== VERCEL_PROXY) return null;
  const response = await request("/diagnostics", backend, {signal: AbortSignal.timeout(10000)});
  const data = await response.json();
  if (typeof data?.directEnabled !== "boolean" || !Array.isArray(data.diagnostics) ||
      data.diagnostics.length !== 3 || new Set(data.diagnostics.map((row:any)=>row.id)).size !== 3 ||
      !data.diagnostics.every((row:any)=>row && ["groq","gemini","openrouter"].includes(row.id) &&
        ["keyPresent","modelPresent","validPair","workerConfigured"].every(key=>typeof row[key]==="boolean")))
    throw Error("Provider diagnostics unavailable.");
  return data;
}
export async function getPaidBudget(backend: Backend | null): Promise<PaidBudgetStatus | null> {
  const res = await request("/budget",backend,{signal:AbortSignal.timeout(10000)});
  const data = await res.json();
  if (data === null) return null;
  if (!data || typeof data !== "object" || !/^\d{4}-\d{2}$/.test(data.month) ||
    !["limitMicro","reportedMicro","reservedMicro","inputTokens","outputTokens","requests","settled"].every(key=>Number.isSafeInteger(data[key]) && data[key]>=0)) throw Error("Invalid paid budget response.");
  return data;
}
export async function askProvider(backend: Backend | null, provider: string, messages: ChatMessage[], onText: (text:string)=>void, signal: AbortSignal, paidOptIn = false, voice = false) {
  if (provider === "openai" && !paidOptIn) throw Error("Select and approve paid OpenAI manually.");
  const res = await request("/chat", backend, { method:"POST", headers:{"Content-Type":"application/json"}, body: JSON.stringify({provider,messages,...(provider === "openai" ? {paidOptIn:true} : {}),...(voice?{replyStyle:"voice"}:{})}), signal });
  if (!res.body) throw Error("No response stream.");
  return readModelStream(res.body, onText, signal);
}


export type ModelRole = "owner" | "guest" | "none";
export type Invitation = {id:string;label:string;created_at:number;expires_at:number;redeemed:boolean;redeemed_uid:string|null;redeemed_at:number|null;revoked_at:number|null};
export async function getModelAccess(backend: Backend | null):Promise<ModelRole> {
  const response = await request("/access",backend,{signal:AbortSignal.timeout(10000)});
  const data = await response.json();
  if (!["owner","guest","none"].includes(data?.role)) throw Error("Access status unavailable.");
  return data.role;
}
export async function listInvitations(backend: Backend | null):Promise<Invitation[]> {
  const data = await (await request("/invitations",backend,{signal:AbortSignal.timeout(10000)})).json();
  if (!Array.isArray(data)) throw Error("Invitations unavailable.");
  return data;
}
export async function createInvitation(backend: Backend | null,label:string):Promise<{token:string;expires_at:number}> {
  const data=await (await request("/invitations",backend,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({label}),signal:AbortSignal.timeout(10000)})).json();
  if (!/^[a-f0-9]{64}$/.test(data?.token) || !Number.isFinite(data?.expires_at)) throw Error("Invitation could not be verified.");
  return data;
}
export async function revokeInvitation(backend: Backend | null,id:string) {
  await request("/invitations/"+encodeURIComponent(id),backend,{method:"DELETE",signal:AbortSignal.timeout(10000)});
}
export async function redeemInvitation(backend: Backend | null,token:string) {
  const data=await (await request("/redeem",backend,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({token}),signal:AbortSignal.timeout(10000)})).json();
  if (data?.role !== "owner" && data?.role !== "guest") throw Error("Invitation could not be verified.");
  return data.role as "owner" | "guest";
}
