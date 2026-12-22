// Automatic is a recommendation, not permission to send chat.
export const providerOrder = ["groq", "gemini", "cloudflare", "openrouter"] as const;
export function needsDetailedAnswer(question:string) {
  const q=question.trim();
  // Local heuristic, no extra model call. Explicit short requests take precedence.
  if (/\b(?:briefly|one sentence|short answer|quick answer|keep it short)\b/i.test(q)) return false;
  return q.length>160 || /\b(?:in detail|detailed|long(?:er)? answer|comprehensive|step[ -]by[ -]step|roadmap|tutorial|deep dive|debug|implement|refactor|algorithm|architecture|write (?:the |some )?code|machine learning|neural network|dataframe|pandas)\b/i.test(q)
    || /\b(?:how (?:can i|do i|to|should i))\s+(?:build|create|design|train|develop|implement|configure|deploy)\b/i.test(q);
}
function order(detailed:boolean) {
  return detailed ? ["gemini","groq","cloudflare","openrouter"] as const : providerOrder;
}
export function resolveProvider(choice:string, configured:{id:string}[], detailed=false):string {
  if(choice==="auto") return order(detailed).find(id=>configured.some(p=>p.id===id))??"";
  return configured.some(provider=>provider.id===choice)?choice:"";
}
export function fallbackProviders(primary:string,configured:{id:string}[],detailed=false):string[] {
  const priorities=order(detailed);
  const index=priorities.findIndex(id=>id===primary);
  if(index<0)return [];
  return priorities.slice(index+1).filter(id=>configured.some(p=>p.id===id));
}
