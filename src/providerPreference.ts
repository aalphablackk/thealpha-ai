// Automatic is a recommendation, not permission to send chat.
export function resolveProvider(choice: string, configured: {id: string}[]): string {
  const desired = choice === "auto" ? "groq" : choice;
  return configured.some(provider => provider.id === desired) ? desired : "";
}
