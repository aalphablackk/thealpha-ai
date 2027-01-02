// Automatic is a recommendation, not permission to send chat.
export const providerOrder = ["groq", "gemini", "cloudflare", "openrouter"] as const;
export function needsDetailedAnswer(question:string, previousQuestion=""):boolean {
  const q=question.trim();
  // Local heuristic, no extra model call. Explicit short requests take precedence.
  if (/\b(?:briefly|one sentence|short answer|quick answer|keep it short)\b/i.test(q)) return false;
  return (/^(?:and |also |what about |how about |continue|go on|explain (?:that|it)|tell me more|why[?.!]*$)/i.test(q) && !!previousQuestion && needsDetailedAnswer(previousQuestion)) || q.length>160 || /\b(?:in detail|detailed|long(?:er)? answer|comprehensive|step[ -]by[ -]step|roadmap|tutorial|deep dive|debug|implement|refactor|algorithm|architecture|write (?:the |some )?code|machine learning|neural network|dataframe|pandas)\b/i.test(q)
    || /\b(?:how (?:can i|do i|to|should i))\s+(?:build|create|design|train|develop|implement|configure|deploy)\b/i.test(q);
}
function order(detailed:boolean) {
  return detailed ? ["gemini","groq","cloudflare","openrouter"] as const : providerOrder;
}
export type ConfiguredProvider = { id: string; paid?: boolean };
export function approvedFreeProviderIds(configured: ConfiguredProvider[]): string[] {
  return providerOrder.filter(id => configured.some(p => p.id === id && !p.paid));
}
export function resolveProvider(choice:string, configured:ConfiguredProvider[], detailed=false):string {
  if(choice==="auto") return order(detailed).find(id=>approvedFreeProviderIds(configured).includes(id))??"";
  return configured.some(provider=>provider.id===choice)?choice:"";
}
export function fallbackProviders(primary:string,configured:ConfiguredProvider[],detailed=false):string[] {
  const priorities=order(detailed);
  const index=priorities.findIndex(id=>id===primary);
  if(index<0)return [];
  return priorities.slice(index+1).filter(id=>approvedFreeProviderIds(configured).includes(id));
}

// The public-cloud permission is per account and device, never a paid grant.
type RoutingStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;
export function hasRememberedFreeRouting(storage: RoutingStorage, uid: string): boolean {
  try { return storage.getItem("free-routing."+uid) === "yes"; }
  catch { return false; }
}
export function rememberFreeRouting(storage: RoutingStorage, uid: string, enabled: boolean): void {
  try {
    if (enabled) storage.setItem("free-routing."+uid, "yes");
    else storage.removeItem("free-routing."+uid);
  } catch { /* The current session can proceed; no persistent grant was saved. */ }
}
