export type TaskKind = "reminder" | "github-watch";
export type TaskStatus = "scheduled" | "paused" | "completed" | "cancelled";
export type TaskAction = "pause" | "resume" | "cancel";

export type TaskInput =
  | { id: string; kind: "reminder"; label: string; dueAt: number }
  | { id: string; kind: "github-watch"; repo: string; intervalHours: 6 | 24 };

export type TaskResult =
  | { type: "reminder"; at: number }
  | {
      type: "github-watch";
      at: number;
      repo: string;
      stars: number;
      openIssues: number;
      pushedAt: string | null;
    };

export type DurableTask = {
  id: string;
  kind: TaskKind;
  label: string;
  repo: string | null;
  intervalHours: number | null;
  dueAt: number;
  nextAt: number;
  status: TaskStatus;
  lastAttemptAt: number | null;
  lastResult: TaskResult | null;
  error: string | null;
  checking: boolean;
};

export const MAX_TASKS = 5;
export const MINUTE = 60000;
export const HOUR = 60 * MINUTE;
const YEAR = 365 * 24 * HOUR;

export function validId(value: unknown): value is string {
  return typeof value === "string" &&
    /^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i.test(value);
}

export function publicRepo(value: unknown): string {
  if (typeof value !== "string") throw Error("Enter a public owner/repository.");
  const repo = value.trim();
  if (!/^[A-Za-z\d](?:[A-Za-z\d-]{0,38})\/[A-Za-z\d][A-Za-z\d_.-]{0,99}$/.test(repo) ||
      /\.\.$/.test(repo)) throw Error("Enter a public owner/repository, not a URL.");
  return repo;
}

function onlyKeys(object: Record<string, unknown>, keys: string[]) {
  if (Object.keys(object).length !== keys.length ||
      keys.some((key) => !Object.hasOwn(object, key))) throw Error("Invalid task fields.");
}

export function parseTaskInput(value: unknown, now: number): TaskInput {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw Error("Invalid task.");
  const input = value as Record<string, unknown>;
  if (!validId(input.id)) throw Error("Invalid task ID.");
  if (input.kind === "github-watch") {
    onlyKeys(input, ["id", "kind", "repo", "intervalHours"]);
    if (input.intervalHours !== 6 && input.intervalHours !== 24) throw Error("Choose 6 or 24 hours.");
    return { id: input.id, kind: input.kind, repo: publicRepo(input.repo), intervalHours: input.intervalHours };
  }
  if (input.kind !== "reminder") throw Error("Unsupported task type.");
  onlyKeys(input, ["id", "kind", "label", "dueAt"]);
  const label = typeof input.label === "string" ? input.label.trim() : "";
  if (!label || label.length > 120 || /[\r\n\x00-\x1f]|https?:\/\/|@|(?:api[_ -]?key|password|secret|token)\s*[:=]/i.test(label))
    throw Error("Enter a short non-sensitive reminder label.");
  const dueAt = input.dueAt;
  if (typeof dueAt !== "number" || !Number.isSafeInteger(dueAt) || dueAt <= 0 || dueAt > now + YEAR)
    throw Error("Choose a reminder within the next year.");
  return { id: input.id, kind: input.kind, label, dueAt };
}
