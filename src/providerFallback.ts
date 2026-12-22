import {fallbackProviders} from "./providerPreference.ts";

export class ProviderRequestError extends Error {
  readonly retryable: boolean;
  constructor(message: string, retryable: boolean) { super(message); this.retryable = retryable; }
}

export async function requestWithFallback(options: {
  automatic: boolean;
  enabled: boolean;
  primary: string;
  detailed?: boolean;
  configured: {id: string}[];
  consented: Set<string>;
  signal: AbortSignal;
  ask: (provider: string, onText: (text: string)=>void)=>Promise<string>;
  onText: (text: string)=>void;
  onFallback: (previous: string, next: string)=>void;
}) {
  if (!options.consented.has(options.primary)) throw Error("Provider consent required.");
  const queue = [options.primary, ...(options.automatic && options.enabled
    ? fallbackProviders(options.primary, options.configured, options.detailed).filter(id => options.consented.has(id)) : [])];
  let received = false;
  for (const [index, provider] of queue.entries()) {
    if (options.signal.aborted) throw Error("Reply cancelled.");
    try {
      const answer = await options.ask(provider, text => {
        if (text.length) received = true;
        options.onText(text);
      });
      return {answer, provider, usedFallback: index > 0};
    } catch (error) {
      // Never repeat a provider, retry after public/voice output, bypass local
      // quotas, or send to a provider whose consent wasn't granted.
      const next = queue[index+1];
      if (!next || received || options.signal.aborted
        || !(error instanceof ProviderRequestError) || !error.retryable) throw error;
      options.onFallback(provider, next);
    }
  }
  throw Error("No approved provider available.");
}
