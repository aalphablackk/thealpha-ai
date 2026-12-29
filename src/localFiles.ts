// Browser-granted, read-only file access. Handles never leave this closure,
// and operations never call a network endpoint, write, execute or persist data.
export type LocalDirectory = {
  kind: "directory";
  name: string;
  values(): AsyncIterable<LocalEntry>;
  getDirectoryHandle(name: string): Promise<LocalDirectory>;
  getFileHandle(name: string): Promise<LocalFile>;
};
export type LocalFile = {
  kind: "file";
  name: string;
  getFile(): Promise<Pick<File, "size" | "text">>;
};
type LocalEntry = LocalDirectory | LocalFile;
type FolderPicker = (options: {mode: "read"}) => Promise<LocalDirectory>;
export type LocalCommand =
  | {kind: "list" | "help" | "disconnect"}
  | {kind: "find" | "read"; value: string};

const MAX_ENTRIES = 500;
const MAX_DEPTH = 5;
const MAX_RESULTS = 60;
const MAX_BYTES = 64 * 1024;
const MAX_TEXT = 12000;

const denied = /^(node_modules|vendor|dist|build|coverage|__pycache__|credentials?|secrets?|passwords?|tokens?|keys?)$/i;
const secretName = /(?:^|[._ -])(passwords?|credentials?|secrets?|tokens?|private.key|api.key)(?:[._ -]|$)/i;
const keySuffix = /\.(pem|key|p12|pfx|kdbx|sqlite|db|env)$/i;
const textSuffix = /\.(md|txt|csv|json|js|mjs|cjs|jsx|ts|tsx|py|html|css|scss|yml|yaml|toml|xml|sql|ini|rst|log)$/i;

function allowedName(name: string) {
  return !!name && name.length <= 180 && !name.startsWith(".") &&
    !/[\\/:\x00-\x1f\x7f]/.test(name) && !denied.test(name) &&
    !secretName.test(name) && !keySuffix.test(name);
}
function pathParts(path: string) {
  if (path.length > 600) throw Error("Local path is too long.");
  const parts = path.split("/");
  if (!parts.length || parts.length > MAX_DEPTH + 1 || !parts.every(allowedName))
    throw Error("Use a safe relative path inside the chosen folder; hidden and sensitive names are excluded.");
  return parts;
}
export function localFileIntent(input: string): LocalCommand | null {
  const q = input.trim().replace(/^(?:(?:can|could|would) you\s+)?(?:please\s+)?(?=(?:find|read|list|show|check|search|disconnect)\b)/i, "");
  if (/^(\/local(?: help)?|local files|show local files|check my local files)$/i.test(q))
    return {kind: /^\/(?:local)(?: help)?$/i.test(q) ? "help" : "list"};
  if (/^(?:\/local list|list (?:my )?local files|show (?:the )?files in (?:my |the )?local folder|what(?: is|[’']s) in (?:my |the )?local folder\??)$/i.test(q)) return {kind: "list"};
  if (/^(?:\/local disconnect|disconnect (?:my |the )?local folder)$/i.test(q)) return {kind: "disconnect"};
  if (/^(?:can you access (?:my )?(?:local )?(?:computer|machine|files)|how (?:do i|can i) connect (?:my )?local folder)\??$/i.test(q)) return {kind: "help"};
  const search = q.match(/^search (?:my |the )?local folder for (.+)$/i);
  if (search) return {kind:"find",value:search[1].trim()};
  const preview = q.match(/^read (.+) from (?:my |the )?local folder$/i);
  if (preview) return {kind:"read",value:preview[1].trim()};
  const match = q.match(/^\/local (find|read)\s+(.+)$/i) ??
    q.match(/^(find|read) local file(?:s)?\s+(.+)$/i);
  if (match) return {kind: match[1].toLowerCase() as "find" | "read", value: match[2].trim()};
  // Catch malformed explicit commands so they never become cloud prompts.
  return /^\/local\b/i.test(q) ? {kind: "help"} : null;
}

export const LOCAL_FILE_HELP = "Connect one folder in Settings → Connected tools → Local files. Then say “List my local files”, “Search my local folder for README”, “Read README.md from my local folder”, or “Disconnect my local folder”. Slash commands /local list, /local find, /local read and /local disconnect also work. Only supported text files from the selected folder can be previewed. Results stay in this session; no automatic upload, editing or execution.";

export function createLocalFiles(picker?: FolderPicker) {
  let root: LocalDirectory | null = null;
  let epoch = 0;
  const currentPicker = () => picker ??
    (typeof window !== "undefined" ? (window as unknown as {showDirectoryPicker?: FolderPicker}).showDirectoryPicker?.bind(window) : undefined);
  function guard(version: number, signal?: AbortSignal) {
    signal?.throwIfAborted();
    if (!root || epoch !== version) throw Error("Local folder access has changed. Reconnect to continue.");
  }
  return {
    supported: () => !!currentPicker(),
    active: () => !!root,
    name: () => root?.name ?? "",
    async pair() {
      const select = currentPicker();
      if (!select) throw Error("This browser does not support folder access. Use Chrome or Edge on a secure site or localhost.");
      const version = ++epoch;
      root = null;
      const chosen = await select({mode: "read"});
      if (version !== epoch) throw Error("Folder selection cancelled.");
      if (chosen.kind !== "directory") throw Error("Select a folder.");
      root = chosen;
      return chosen.name;
    },
    disconnect() { root = null; epoch++; },
    async run(command: LocalCommand, signal?: AbortSignal): Promise<string> {
      if (command.kind === "help" || command.kind === "disconnect")
        throw Error("Use the connection controls for that action.");
      if (!root) throw Error("Choose a local folder in Settings → Connected tools first.");
      const selected = root, version = epoch;
      guard(version, signal);
      if (command.kind === "read") {
        const parts = pathParts(command.value);
        const name = parts.pop()!;
        if (!textSuffix.test(name)) throw Error("Only supported plain-text files can be previewed.");
        let directory = selected;
        for (const part of parts) {
          directory = await directory.getDirectoryHandle(part);
          guard(version, signal);
        }
        const file = await (await directory.getFileHandle(name)).getFile();
        guard(version, signal);
        if (file.size > MAX_BYTES) throw Error("This text file exceeds the 64 KB preview size limit.");
        const text = await file.text();
        guard(version, signal);
        if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(text))
          throw Error("Binary or control-character content is not supported.");
        return "Local preview: " + command.value + "\n\n" + text.slice(0, MAX_TEXT) +
          (text.length > MAX_TEXT ? "\n\n[Preview truncated]" : "");
      }
      const query = command.kind === "find" ? command.value.toLowerCase().trim() : "";
      if (command.kind === "find" && (!query || query.length > 160)) throw Error("Enter a filename search of 1–160 characters.");
      const found: string[] = [];
      let visited = 0;
      let bounded = false;
      async function walk(dir: LocalDirectory, prefix: string, depth: number) {
        for await (const entry of dir.values()) {
          guard(version, signal);
          if (++visited > MAX_ENTRIES || found.length >= MAX_RESULTS) { bounded = true; return; }
          if (!allowedName(entry.name)) continue;
          const path = prefix + entry.name;
          if (entry.kind === "file" && textSuffix.test(entry.name) && path.length <= 600 &&
              (!query || path.toLowerCase().includes(query))) found.push(path);
          if (entry.kind === "directory" && depth < MAX_DEPTH) {
            await walk(entry, path + "/", depth + 1);
            if (bounded) return;
          }
        }
      }
      await walk(selected, "", 0);
      guard(version, signal);
      return [
        query ? "Matching local text files:" : "Local text files:",
        found.length ? found.join("\n") : "No matching supported files found within the scan limit.",
        bounded ? "Bounded preview; additional entries may exist." : "",
      ].filter(Boolean).join("\n\n");
    },
  };
}
export type LocalFiles = ReturnType<typeof createLocalFiles>;
