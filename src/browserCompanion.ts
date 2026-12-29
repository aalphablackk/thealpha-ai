export type BrowserState =
  | { state: "closed" | "manual" }
  | { state: "open"; url: string; title: string; checkedAt: number };
export type BrowserPreview = BrowserState & { jpeg?: string };
type Action = "status" | "open" | "preview" | "takeover" | "close";

export function companionState(value: unknown): BrowserPreview {
  if (!value || typeof value !== "object") throw Error("Invalid companion response.");
  const record = value as Record<string, unknown>;
  if (record.state === "closed" || record.state === "manual") return { state: record.state };
  if (record.state !== "open" || typeof record.url !== "string" ||
      typeof record.title !== "string" || record.title.length > 200 ||
      !Number.isSafeInteger(record.checkedAt) || Number(record.checkedAt) <= 0)
    throw Error("Invalid companion response.");
  const url = new URL(record.url);
  if (url.protocol !== "https:" || url.username || url.password || url.port || url.search || url.hash)
    throw Error("Invalid companion URL.");
  const state: BrowserPreview = {
    state: "open", url: url.href, title: record.title, checkedAt: Number(record.checkedAt),
  };
  if (typeof record.jpeg === "string" && record.jpeg.length <= 1024000 &&
      /^[A-Za-z0-9+/]+={0,2}$/.test(record.jpeg))
    state.jpeg = record.jpeg;
  return state;
}

export function browserIntent(question: string): string | null {
  const match = question.trim().match(/^(?:(?:can|could|would) you\s+)?(?:please\s+)?open (?:website|web page|browser)\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

export function browserDestination(input: string): string {
  const url = new URL(input);
  if (input.length > 1000 || url.protocol !== "https:" || url.username || url.password || url.port ||
      url.search || url.hash || !/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(url.hostname) ||
      /^[0-9.]+$/.test(url.hostname) || /\.(localhost|local|lan|internal|home|test|invalid|onion)$/.test(url.hostname))
    throw Error("A public HTTPS URL without credentials, query or fragment is required.");
  return url.href;
}

export function createCompanionClient(send: typeof fetch = fetch) {
  // Pairing stays in this closure only. No browser storage or provider payload.
  let token = "";
  const active = () => !!token;
  async function request(action: Action, input: Record<string, string> = {}, signal?: AbortSignal) {
    if (!active()) throw Error("Pair your local browser companion in Settings first.");
    const timeout = AbortSignal.timeout(25000);
    let response: Response;
    try {
      response = await send("http://127.0.0.1:43131/" + action, {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        body: JSON.stringify(input), credentials: "omit", cache: "no-store",
        redirect: "error", signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
    } catch {
      throw Error("Local companion could not be reached. Keep it running on this computer and allow browser local-network access if prompted.");
    }
    const data = await response.json().catch(() => null);
    if (!response.ok)
      throw Error(typeof data?.error === "string" ? data.error.slice(0, 300) : "Companion request failed.");
    return companionState(data);
  }
  return {
    active,
    async pair(code: string) {
      if (!/^[A-Za-z0-9_-]{43}$/.test(code)) throw Error("Enter the temporary startup pairing code.");
      token = code;
      try { return await request("status"); } catch (error) { token = ""; throw error; }
    },
    async disconnect() {
      try { if (token) await request("close"); } finally { token = ""; }
    },
    status: () => request("status"),
    async open(url: string, signal?: AbortSignal) {
      try { return await request("open", { url: browserDestination(url) }, signal); }
      catch (error) { if (signal?.aborted) await request("close").catch(()=>{}); throw error; }
    },
    preview: () => request("preview"),
    takeover: () => request("takeover"),
    close: () => request("close"),
  };
}
export type CompanionClient = ReturnType<typeof createCompanionClient>;
