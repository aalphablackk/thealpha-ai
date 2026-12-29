import {
  HOUR, MINUTE, MAX_TASKS, parseTaskInput, publicRepo, validId,
  type DurableTask, type TaskAction, type TaskInput,
} from "./tasks.ts";

type Draft =
  | { kind: "reminder"; label: string; dueAt: number }
  | { kind: "github-watch"; repo: string; intervalHours: 6 | 24 };

export type AutomationIntent =
  | { kind: "list" }
  | { kind: "help"; reason?: string }
  | { kind: "create"; draft: Draft; key: string }
  | { kind: "change"; action: TaskAction; target: string };

export const AUTOMATION_HELP = [
  "Try these chat commands:",
  "- Remind me in 30 minutes to review my project",
  "- Remind me tomorrow at 9am to check applications",
  "- Remind me on 2027-01-05 at 14:00 to review an application",
  "- Watch public GitHub repo octocat/Hello-World every 24 hours",
  "- Show automations",
  "- Pause automation: Watch octocat/Hello-World",
  "- Resume automation: Watch octocat/Hello-World",
  "- Cancel automation: Watch octocat/Hello-World",
  "",
  "Use a short, non-sensitive label. The optional signed-in Worker stores the schedule. Check Activities or Automation Centre for results; closed-tab push/email/audio delivery is not implemented.",
].join("\n");

function clock(value: string) {
  const parts = value.trim().match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i);
  if (!parts) throw Error("Choose a time such as 9am or 14:00.");
  let hour = Number(parts[1]);
  const minute = Number(parts[2] ?? 0);
  const suffix = parts[3]?.toLowerCase();
  if (minute > 59 || (suffix ? hour < 1 || hour > 12 : !parts[2] || hour > 23))
    throw Error("Choose an unambiguous time such as 9am or 14:00.");
  if (suffix) hour = hour % 12 + (suffix === "pm" ? 12 : 0);
  return { hour, minute };
}

function localDate(day: string, clockValue: string, now: number) {
  const { hour, minute } = clock(clockValue);
  let year: number, month: number, date: number;
  if (/^(?:today|tomorrow)$/i.test(day)) {
    const midnight = new Date(now);
    midnight.setHours(0, 0, 0, 0);
    if (day.toLowerCase() === "tomorrow") midnight.setDate(midnight.getDate() + 1);
    year = midnight.getFullYear(); month = midnight.getMonth(); date = midnight.getDate();
  } else {
    const parts = day.split("-").map(Number);
    [year, month, date] = parts;
    month--;
  }
  const time = new Date(year, month, date, hour, minute, 0, 0);
  // Reject impossible dates or a missing local hour rather than silently shifting it.
  if (time.getFullYear() !== year || time.getMonth() !== month || time.getDate() !== date ||
      time.getHours() !== hour || time.getMinutes() !== minute)
    throw Error("That local date or time does not exist. Choose another time.");
  return time.getTime();
}

/** Deliberately bounded local grammar; never lets a model invent a schedule or action. */
export function automationIntent(question: string, now = Date.now()): AutomationIntent | null {
  const q = question.trim().replace(/^(?:(?:please|(?:can|could|would) you)\s+){1,3}/i, "").trim();
  if (/^(?:show|list|check) (?:me )?(?:my )?(?:automations|durable tasks|scheduled reminders)[?.!]*$/i.test(q))
    return { kind: "list" };
  if (/^(?:automation help|how do i schedule (?:a )?reminder)[?.!]*$/i.test(q)) return { kind: "help" };
  const management = q.match(/^(pause|resume|cancel) (?:my )?(?:automation|reminder|watch)\s*:?[ \t]+(.+)$/i);
  if (management) return { kind: "change", action: management[1].toLowerCase() as TaskAction, target: management[2].trim() };
  if (/^(?:pause|resume|cancel) (?:my )?(?:automation|reminder|watch)[?.!]*$/i.test(q))
    return { kind: "help", reason: "Include the exact task label from Show automations." };

  let draft: Draft | undefined;
  try {
    const r = q.match(/^remind me in (\d{1,4}) (minute|hour|day)s? to (.+)$/i);
    const at = q.match(/^remind me (?:on )?(today|tomorrow|\d{4}-\d{2}-\d{2}) at (\d{1,2}(?::\d{2})?\s*(?:am|pm)?)\s+to (.+)$/i);
    const watch = q.match(/^watch (?:public )?github (?:repo(?:sitory)? )?([^\s]+) every (6|24) hours?[.!?]*$/i);
    if (r) {
      const unit = r[2].toLowerCase();
      const delay = Number(r[1]) * (unit === "minute" ? MINUTE : unit === "hour" ? HOUR : 24 * HOUR);
      draft = { kind: "reminder", label: r[3].trim(), dueAt: now + delay };
    } else if (at) {
      draft = { kind: "reminder", label: at[3].trim(), dueAt: localDate(at[1], at[2], now) };
    } else if (watch) {
      draft = { kind: "github-watch", repo: publicRepo(watch[1]), intervalHours: watch[2] === "6" ? 6 : 24 };
    } else if (/^(?:remind me|schedule (?:a )?reminder|watch (?:public )?github)\b/i.test(q)) {
      return { kind: "help", reason: "I need an exact date/time or duration, and a short label; public GitHub watches use 6 or 24 hours." };
    } else return null;
    // Reuse the server's complete validation with a non-real UUID, then revalidate
    // at approval/creation time using the actual fresh id.
    parseTaskInput({ ...draft, id: "00000000-0000-4000-8000-000000000000" }, now);
    if (draft.kind === "reminder" && draft.dueAt < now + 2 * MINUTE)
      throw Error("Choose a reminder at least two minutes ahead so you have time to approve it.");
    return { kind: "create", draft, key: q.replace(/\s+/g, " ").toLowerCase() };
  } catch (error) {
    return { kind: "help", reason: (error as Error).message };
  }
}

function nonNegative(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0;
}

/** Worker responses are evidence: display only bounded, internally matching data. */
export function isDurableTask(value: unknown): value is DurableTask {
  if (!value || typeof value !== "object") return false;
  const t = value as DurableTask;
  if (!validId(t.id) || !nonNegative(t.dueAt) || !nonNegative(t.nextAt) ||
      !["scheduled", "paused", "completed", "cancelled"].includes(t.status) ||
      typeof t.checking !== "boolean" || (t.lastAttemptAt !== null && !nonNegative(t.lastAttemptAt)) ||
      (t.error !== null && (typeof t.error !== "string" || t.error.length > 200)) ||
      (t.checking && t.status !== "scheduled")) return false;
  try {
    if (t.kind === "reminder") {
      if (t.repo !== null || t.intervalHours !== null) return false;
      parseTaskInput({ id: t.id, kind: t.kind, label: t.label, dueAt: t.dueAt }, Date.now());
    } else if (t.kind === "github-watch") {
      if (t.label !== "Watch " + publicRepo(t.repo)) return false;
      parseTaskInput({ id: t.id, kind: t.kind, repo: t.repo, intervalHours: t.intervalHours }, Date.now());
    } else return false;
    if (t.lastResult === null) return true;
    const r = t.lastResult;
    if (r.type !== t.kind || !nonNegative(r.at)) return false;
    return r.type === "reminder" || (r.repo === t.repo &&
      nonNegative(r.stars) && nonNegative(r.openIssues) &&
      (r.pushedAt === null || (typeof r.pushedAt === "string" && Number.isFinite(Date.parse(r.pushedAt)))));
  } catch { return false; }
}

export function checkedList(value: unknown): DurableTask[] {
  if (!Array.isArray(value) || value.length > MAX_TASKS || !value.every(isDurableTask) ||
      new Set(value.map(t => t.id)).size !== value.length)
    throw Error("The Worker returned an invalid task list. No task status was verified.");
  return value;
}

export const taskTime = (value: number) => new Date(value).toLocaleString();
const plain = (value: string) => value.replace(/\b(https?):\/\//gi, "$1[:]//")
  .replace(/\bwww\./gi, "www[.]").replace(/@/g, "[@]")
  .replace(/[\\`*_{}\[\]()#+\-.!<>|&]/g, "\\$&").replace(/[\r\n]+/g, " ");
export function taskSummary(task: DurableTask) {
  const status = task.checking ? "checking" : task.status;
  const parts = [plain(task.label) + " — " + status];
  if (task.status === "scheduled") parts.push("Next due " + taskTime(task.nextAt));
  if (task.lastResult?.type === "reminder") parts.push("Due recorded " + taskTime(task.lastResult.at));
  if (task.lastResult?.type === "github-watch")
    parts.push("Last verified " + taskTime(task.lastResult.at) + ": " + task.lastResult.stars + " stars, " + task.lastResult.openIssues + " open issues/PRs");
  if (task.error) parts.push("Last check failed: " + plain(task.error));
  return parts.join(" · ");
}

type Client = {
  list(signal?: AbortSignal): Promise<unknown>;
  create(input: TaskInput, signal?: AbortSignal): Promise<unknown>;
  change(task: DurableTask, action: TaskAction, signal?: AbortSignal): Promise<unknown>;
};
type Decision = { title: string; description: string; confirmLabel: string; destructive?: boolean };
export type AutomationChatContext = {
  client: Client;
  pending: Map<string, TaskInput>;
  approve: (decision: Decision) => Promise<boolean>;
  progress: (text: string) => void;
  receive: (tasks: DurableTask[]) => void;
  signal: AbortSignal;
  now?: () => number;
  uuid?: () => string;
};

function matches(task: DurableTask, input: TaskInput) {
  return task.id === input.id && task.kind === input.kind &&
    (input.kind === "reminder"
      ? task.label === input.label && task.dueAt === input.dueAt
      : task.repo === input.repo && task.intervalHours === input.intervalHours);
}

/** Read current records, require explicit approval for writes, then verify returned state. */
export async function runAutomationChat(intent: AutomationIntent, ctx: AutomationChatContext): Promise<string> {
  if (intent.kind === "help") return (intent.reason ? intent.reason + "\n\n" : "") + AUTOMATION_HELP;
  const now = ctx.now ?? Date.now;
  const signal = ctx.signal;
  ctx.progress("Checking your saved automation records…");
  signal.throwIfAborted();
  const tasks = checkedList(await ctx.client.list(signal));
  signal.throwIfAborted();
  ctx.receive(tasks);
  if (intent.kind === "list") return tasks.length
    ? tasks.map(t => "- " + taskSummary(t)).join("\n\n") + "\n\nThese statuses come from the Worker, not a model. A due reminder is not proof of notification delivery."
    : "No durable automations are saved. " + AUTOMATION_HELP;

  if (intent.kind === "change") {
    const targets = tasks.filter(t => t.label.toLowerCase() === intent.target.toLowerCase() || t.id === intent.target);
    if (targets.length !== 1) return targets.length
      ? "More than one automation uses that label. Manage the specific record in Automation Centre."
      : "No exact matching automation. Say Show automations to check its label.";
    const task = targets[0];
    const expected = { pause: "paused", resume: "scheduled", cancel: "cancelled" }[intent.action];
    if (task.status === expected) return "Already " + expected + ": " + plain(task.label) + ".";
    if (task.status === "completed" || task.status === "cancelled" ||
        (intent.action === "resume" && task.status !== "paused") ||
        (intent.action === "pause" && task.status !== "scheduled")) return "This automation cannot make that transition.";
    ctx.progress("Waiting for your approval…");
    if (!await ctx.approve({
      title: intent.action[0].toUpperCase() + intent.action.slice(1) + " this automation?",
      description: task.label + " · Only this saved task will change. The last verified result is retained.",
      confirmLabel: intent.action === "cancel" ? "Cancel task" : intent.action === "pause" ? "Pause task" : "Resume task",
      destructive: intent.action === "cancel",
    })) return "No automation change was sent.";
    signal.throwIfAborted();
    ctx.progress("Updating the approved automation…");
    try {
      const updated = await ctx.client.change(task, intent.action, signal);
      signal.throwIfAborted();
      if (!isDurableTask(updated) || updated.id !== task.id || updated.kind !== task.kind ||
          updated.label !== task.label || updated.repo !== task.repo || updated.dueAt !== task.dueAt ||
          updated.intervalHours !== task.intervalHours || updated.status !== expected)
        throw Error("Unexpected task status.");
      ctx.receive(tasks.map(t => t.id === updated.id ? updated : t));
      return "Verified: " + taskSummary(updated);
    } catch {
      return "I couldn't verify the change. It may have reached the Worker. Say Show automations before trying again.";
    }
  }

  let input = ctx.pending.get(intent.key);
  if (input) {
    const existing = tasks.find(t => t.id === input!.id);
    if (existing) {
      if (!matches(existing, input)) throw Error("The saved task does not match the previous request.");
      ctx.pending.delete(intent.key);
      return "The previous request did reach the Worker. Verified: " + taskSummary(existing);
    }
  }
  const draft = input ?? intent.draft;
  const duplicates = tasks.filter(t => (t.status === "scheduled" || t.status === "paused") &&
    (draft.kind === "reminder" ? t.kind === "reminder" && t.label.toLowerCase() === draft.label.toLowerCase()
      : t.kind === "github-watch" && t.repo?.toLowerCase() === draft.repo.toLowerCase()));
  if (duplicates.length)
    return "There is already an active automation with that label or repository. Check it before creating another:\n\n"
      + duplicates.map(t => "- " + taskSummary(t)).join("\n");
  if (tasks.length >= MAX_TASKS) return "Your Worker has reached its five retained tasks limit. Remove a finished or cancelled task in Automation Centre first.";
  input = parseTaskInput({ ...draft, id: input?.id ?? (ctx.uuid ?? (() => crypto.randomUUID()))() }, now());
  if (input.kind === "reminder" && input.dueAt < now() + MINUTE) {
    ctx.pending.delete(intent.key);
    return "That reminder time has passed or is too close. Choose a new time at least one minute ahead.";
  }
  ctx.progress("Waiting for your approval…");
  if (!await ctx.approve(input.kind === "reminder" ? {
    title: "Schedule this private reminder?",
    description: input.label + " · " + taskTime(input.dueAt) + " (your local time). Saved to your configured Worker; no closed-tab notification delivery.",
    confirmLabel: "Schedule reminder",
  } : {
    title: "Start this public GitHub watch?",
    description: input.repo + " · every " + input.intervalHours + " hours. The Worker checks only public GitHub metadata. No repository writes, keys or AI calls.",
    confirmLabel: "Schedule watch",
  })) return "No automation was created.";
  signal.throwIfAborted();
  if (input.kind === "reminder" && input.dueAt < now() + MINUTE)
    return "Approval arrived too close to the requested time. No new request was sent; choose a later time.";
  if (ctx.pending.size >= 20 && !ctx.pending.has(intent.key))
    return "Too many unverified requests in this session. Check Automation Centre before creating another.";
  ctx.pending.set(intent.key, input);
  ctx.progress("Saving and verifying the approved automation…");
  try {
    const created = await ctx.client.create(input, signal);
    signal.throwIfAborted();
    if (!isDurableTask(created) || !matches(created, input)) throw Error("Unexpected saved task.");
    ctx.receive([...tasks.filter(t => t.id !== created.id), created]);
    ctx.pending.delete(intent.key);
    return "Verified saved automation: " + taskSummary(created) + "\n\n"
      + (created.kind === "reminder" ? "The Worker records due status. Check Activities or Automation Centre; no off-app notification is promised." : "Watch results will appear in Activities or Automation Centre after a verified check.");
  } catch {
    return "I couldn't verify whether the Worker saved the automation. Say Show automations, or repeat this exact request to reconcile using the same task ID. I will not send an automatic retry.";
  }
}
