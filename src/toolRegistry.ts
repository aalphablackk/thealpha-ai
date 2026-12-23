export type ToolResult = {
  title: string;
  fields: { label: string; value: string }[];
  sources: { label: string; url: string }[];
  checkedAt: number;
};
export type ReadTool = {
  id: string;
  version: 1;
  description: string;
  access: "read-only";
  destination: string;
  sourceOrigins: readonly string[];
  inputSchema: {
    type: "string";
    minLength: 1;
    maxLength: number;
    description: string;
  };
  validate(input: string): string;
  // Match and validate input locally before any permission or network operation.
  match(question: string): string | null;
  execute(input: string, signal: AbortSignal): Promise<ToolResult>;
};

export function createToolRegistry(initial: ReadTool[] = []) {
  const tools = new Map<string, ReadTool>();
  const approved = new Set<string>();
  const active = new Map<string, AbortController>();
  let attempts = 0;
  function validatedInput(tool: ReadTool, input: string) {
    if (
      typeof input !== "string" ||
      input.length < tool.inputSchema.minLength ||
      input.length > tool.inputSchema.maxLength
    )
      throw Error("Tool input is outside allowed bounds.");
    return tool.validate(input);
  }
  function register(tool: ReadTool) {
    if (
      tools.has(tool.id) ||
      !/^[a-z][a-z0-9.-]{0,79}$/.test(tool.id) ||
      tool.access !== "read-only" ||
      tool.version !== 1 ||
      typeof tool.match !== "function" ||
      typeof tool.validate !== "function" ||
      typeof tool.execute !== "function" ||
      tool.inputSchema?.type !== "string" ||
      tool.inputSchema.minLength !== 1 ||
      !Number.isSafeInteger(tool.inputSchema.maxLength) ||
      tool.inputSchema.maxLength < 1 ||
      tool.inputSchema.maxLength > 3200 ||
      !tool.sourceOrigins.length ||
      tool.sourceOrigins.some((origin) => {
        try {
          return (
            new URL(origin).origin !== origin || !origin.startsWith("https://")
          );
        } catch {
          return true;
        }
      })
    )
      throw Error("Invalid or duplicate read-only tool.");
    tools.set(tool.id, tool);
  }
  initial.forEach(register);
  return {
    register,
    manifests: () =>
      [...tools.values()].map(
        ({ id, version, description, access, destination, inputSchema }) => ({
          id,
          version,
          description,
          access,
          destination,
          inputSchema,
        }),
      ),
    match(question: string) {
      for (const tool of tools.values()) {
        const input = tool.match(question);
        if (input !== null)
          return {
            id: tool.id,
            description: tool.description,
            destination: tool.destination,
            input: validatedInput(tool, input),
          };
      }
      return null;
    },
    isApproved: (id: string) => approved.has(id),
    approve(id: string) {
      if (!tools.has(id)) throw Error("Unknown tool.");
      approved.add(id);
    },
    revoke(id: string) {
      approved.delete(id);
      active.get(id)?.abort();
    },
    close() {
      for (const control of active.values()) control.abort();
      approved.clear();
    },
    async run(id: string, input: string, signal?: AbortSignal) {
      const tool = tools.get(id);
      if (!tool || !approved.has(id))
        throw Error("Read-only tool not approved.");
      if (attempts >= 20)
        throw Error("Read-only session budget reached. Reopen Alpha later.");
      if (active.has(id)) throw Error("This tool is already working.");
      const validated = validatedInput(tool, input);
      signal?.throwIfAborted();
      const control = new AbortController();
      const cancel = () => control.abort();
      signal?.addEventListener("abort", cancel, { once: true });
      active.set(id, control);
      attempts++;
      const timer = setTimeout(cancel, 12000);
      // Race the timeout even if an adapter ignores cancellation; no stale result.
      let stop: (() => void) | undefined;
      try {
        const result = await Promise.race([
          tool.execute(validated, control.signal),
          new Promise<never>((_, reject) => {
            stop = () => reject(Error("Tool stopped or timed out."));
            control.signal.addEventListener("abort", stop, { once: true });
            if (control.signal.aborted) stop();
          }),
        ]);
        control.signal.throwIfAborted();
        if (!approved.has(id)) throw Error("Tool permission revoked.");
        if (
          !result ||
          typeof result.title !== "string" ||
          result.title.length > 200 ||
          !Array.isArray(result.fields) ||
          result.fields.length > 20 ||
          !result.fields.every(
            (f) =>
              typeof f.label === "string" &&
              f.label.length <= 100 &&
              typeof f.value === "string" &&
              f.value.length <= 1000,
          ) ||
          !Array.isArray(result.sources) ||
          !result.sources.length ||
          result.sources.length > 10 ||
          !result.sources.every((source) => {
            try {
              const url = new URL(source.url);
              return (
                typeof source.label === "string" &&
                source.label.length <= 100 &&
                url.protocol === "https:" &&
                !url.username &&
                !url.password &&
                tool.sourceOrigins.includes(url.origin)
              );
            } catch {
              return false;
            }
          }) ||
          !Number.isSafeInteger(result.checkedAt) ||
          result.checkedAt <= 0
        )
          throw Error("Tool returned invalid evidence.");
        return result;
      } finally {
        clearTimeout(timer);
        signal?.removeEventListener("abort", cancel);
        if (stop) control.signal.removeEventListener("abort", stop);
        active.delete(id);
      }
    },
  };
}

// Escape untrusted field text and prevent GFM from auto-linking raw addresses.
// Only the separately validated source URLs should become research links.
const plain = (value: string) =>
  value
    .replace(/\b(https?):\/\//gi, "$1[:]//")
    .replace(/\bwww\./gi, "www[.]")
    .replace(/@/g, "[@]")
    .replace(/[\\`*_{}\[\]()#+\-.!<>|&]/g, "\\$&")
    .replace(/[\r\n]+/g, " ");
export function formatResearch(result: ToolResult) {
  return [
    "## " + plain(result.title),
    ...result.fields.map(
      (f) => "- **" + plain(f.label) + ":** " + plain(f.value),
    ),
    "Checked " +
      new Date(result.checkedAt).toISOString() +
      " · public read-only lookup",
    ...result.sources.map(
      (s) =>
        "[" +
        plain(s.label) +
        "](" +
        new URL(s.url).href.replace(/\(/g, "%28").replace(/\)/g, "%29") +
        ")",
    ),
  ].join("\n\n");
}
