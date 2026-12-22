// Automatic is a recommendation, not permission to send chat.
export const providerOrder = ["groq", "gemini", "cloudflare", "openrouter"] as const;
export function resolveProvider(choice: string, configured: {id: string}[]): string {
  if (choice === "auto") return providerOrder.find(id => configured.some(p => p.id === id)) ?? "";
  return configured.some(provider => provider.id === choice) ? choice : "";
}
export function fallbackProviders(primary: string, configured: {id: string}[]): string[] {
  const index = providerOrder.findIndex(id => id === primary);
  if (index < 0) return [];
  return providerOrder.slice(index + 1).filter(id => configured.some(p => p.id === id));
}
