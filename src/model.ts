export const areas = [
  "Daily Dashboard",
  "Learning Hub",
  "Project Laboratory",
  "Automation Centre",
  "Career Hub",
  "Performance Tracker",
];
export const kinds = [
  ["Task", "Time block"],
  ["Topic", "Exercise", "Note", "Concept"],
  ["Project", "Specification", "Milestone", "Bug"],
  ["Task workflow", "Script", "API integration", "AI workflow"],
  ["Job application", "Freelance opportunity", "CV", "Portfolio"],
  ["Weekly review", "Outcome", "Improvement plan"],
];
export const starters = [
  "Plan my day",
  "Explain a concept",
  "Review a bug",
  "Draft a workflow",
  "Improve my CV",
  "Review my week",
];
export const prompts = [
  "Help me prioritise my tasks and schedule realistic time blocks.",
  "Teach me this topic, then give me one exercise and an answer key.",
  "Review the project requirements, identify risks and suggest a reproducible bug test.",
  "Design a step-by-step workflow. Identify the inputs, API calls and failure handling.",
  "Review my experience against this role and suggest a truthful CV revision.",
  "Compare my outcomes to my targets and suggest one concrete improvement for next week.",
];
export const descriptions = [
  "Arrange your priorities and protect time for focused work.",
  "Collect concepts, practise skills and keep study notes.",
  "Keep specifications, milestones and bugs beside their repositories.",
  "Turn repeatable work into task lists, scripts and AI prompts.",
  "Track opportunities and keep your CV and portfolio ready.",
  "Measure outcomes, reflect on the week and decide what to change.",
];
export type Item = {
  id: string;
  area: number;
  kind: string;
  title: string;
  date: string;
  start: string;
  finish: string;
  notes: string;
  priority: string;
  status: string;
  link: string;
  group: string;
  actual: number;
  target: number;
  plan: string;
  updated: number;
  completed: string;
};
export const dateKey = (d = new Date()) =>
  [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
export const move = (day: string, by: number) => {
  const d = new Date(day + "T12:00:00");
  d.setDate(d.getDate() + by);
  return dateKey(d);
};
export function week(day: string) {
  const offset = (new Date(day + "T12:00:00").getDay() + 6) % 7;
  return Array.from({ length: 7 }, (_, i) => move(day, i - offset));
}
export const statuses = (kind: string) =>
  ["Job application", "Freelance opportunity"].includes(kind)
    ? ["Saved", "Applied", "Interview", "Offer", "Closed"]
    : kind === "Bug"
      ? ["Open", "In progress", "Resolved"]
      : kind.includes("workflow") ||
          kind === "Script" ||
          kind === "API integration"
        ? ["Draft", "Ready", "Archived"]
        : ["Open", "In progress", "Done"];
export const done = (v: Item) =>
  ["Resolved", "Done", "Offer", "Closed", "Archived"].includes(v.status);
export const blank = (
  area: number,
  date = dateKey(),
  kind = kinds[area][0],
): Item => ({
  id: crypto.randomUUID(),
  area,
  kind,
  title: "",
  date,
  start: "",
  finish: "",
  notes: "",
  priority: "Medium",
  status: statuses(kind)[0],
  link: "",
  group: "",
  actual: 0,
  target: 0,
  plan: "",
  updated: Date.now(),
  completed: "",
});
export const safeLink = (s: string) => {
  try {
    const u = new URL(s);
    return (
      s.startsWith("https://") &&
      u.protocol === "https:" &&
      !u.username &&
      !u.password
    );
  } catch {
    return false;
  }
};
export const hasKey = (s: string) =>
  /(?:gsk_|sk-fish-|sk-or-v1-|gh[pousr]_|github_pat_|sk-proj[-_]|sk-svcacct[-_]|AIza)[a-z0-9_-]{10,}|\bsk-[a-z0-9_-]{20,}/i.test(s);
export function validate(i: Item) {
  if (!i.title.trim() || i.title.length > 240)
    return "Enter a title of up to 240 characters.";
  if (!kinds[i.area]?.includes(i.kind) || !statuses(i.kind).includes(i.status))
    return "Check the type and status.";
  if (
    !i.date ||
    !/^\d{4}-\d\d-\d\d$/.test(i.date) ||
    move(i.date, 0) !== i.date
  )
    return "Choose a valid date.";
  if (i.link && !safeLink(i.link))
    return "Use an HTTPS link without credentials.";
  if (!priority.includes(i.priority)) return "Choose a priority.";
  if (
    [i.start, i.finish].some((t) => t && !/^([01]\d|2[0-3]):[0-5]\d$/.test(t))
  )
    return "Use a valid 24-hour time.";
  if (i.kind === "Time block" && (!i.start || !i.finish))
    return "Set a start and end time.";
  if ((i.start || i.finish) && (!i.start || !i.finish || i.start >= i.finish))
    return "Set both times with the end after the start.";
  if (
    i.notes.length > 24000 ||
    i.plan.length > 3000 ||
    i.link.length > 1200 ||
    i.group.length > 200
  )
    return "Shorten the details before saving.";
  if (hasKey(JSON.stringify(i)))
    return "Remove credentials before saving this record.";
  if (i.kind === "Task workflow" && !i.notes.trim())
    return "Add one task per line.";
  if (i.kind === "AI workflow" && !i.notes.trim()) return "Enter a prompt.";
  return "";
}
export function workflow(item: Item, date: string) {
  const names = item.notes
    .split(/\r?\n/)
    .map((x) => x.trim())
    .filter(Boolean);
  if (!names.length || names.length > 40 || names.some((x) => x.length > 240))
    throw Error("Use 1–40 task lines, up to 240 characters each.");
  return names.map((title) => ({
    ...blank(0, date),
    title,
    group: item.title.slice(0, 200),
    priority: item.priority,
  }));
}
export const priority = ["High", "Medium", "Low"];
export const ordered = (items: Item[]) =>
  [...items].sort(
    (a, b) =>
      Number(done(a)) - Number(done(b)) ||
      priority.indexOf(a.priority) - priority.indexOf(b.priority) ||
      (a.start || "99").localeCompare(b.start || "99") ||
      b.updated - a.updated,
  );
export const activity = (items: Item[], day: string) =>
  week(day).map((date) => ({
    date,
    count: items.filter((x) => x.completed === date && x.area === 0 && done(x))
      .length,
  }));
export function summary(items: Item[], area: number, today: string) {
  const list =
    area === 0
      ? ordered(items.filter((v) => v.area === 0 && v.date === today))
      : items.filter((i) => i.area === area);
  if (!list.length)
    return "No records here yet. Use the add button to create your first entry.";
  const label = area === 0 ? "Today" : areas[area];
  return (
    label +
    " · " +
    list.length +
    (list.length === 1 ? " record\n" : " records\n") +
    list
      .slice(0, 20)
      .map((i) =>
        [
          i.start,
          i.title,
          i.status,
          i.area === 0 ? i.priority : i.kind,
          i.target ? i.actual + "/" + i.target : "",
        ]
          .filter(Boolean)
          .join(" · "),
      )
      .join("\n")
  );
}
