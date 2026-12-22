export class ProviderRequestError extends Error {
  readonly retryable: boolean;
  constructor(message: string, retryable: boolean) { super(message); this.retryable = retryable; }
}

export function eligibleFallback(options: {
  automatic: boolean;
  enabled: boolean;
  primary: string;
  configured: {id: string}[];
  consented: Set<string>;
  received: boolean;
  aborted: boolean;
  error: unknown;
}) {
  // Only a temporary upstream rejection before any tokens, never a local
  // quota/auth error, model truncation, cancellation or manual provider choice.
  return options.automatic && options.enabled && options.primary === "groq"
    && options.configured.some(p => p.id === "gemini") && options.consented.has("gemini")
    && !options.received && !options.aborted
    && options.error instanceof ProviderRequestError && options.error.retryable;
}
