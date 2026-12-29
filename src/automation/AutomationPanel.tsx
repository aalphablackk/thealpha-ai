import { useRef, useState, useEffect, useMemo } from "react";
import type { User } from "firebase/auth";
import { useConfirmation } from "../useConfirmation";
import { automationClient, automationOrigin } from "./client";
import { parseTaskInput, MINUTE, MAX_TASKS, publicRepo,
  type TaskInput, type DurableTask, type TaskAction, type TaskKind } from "./tasks";

const origin = automationOrigin(import.meta.env.VITE_CAREER_WORKER_URL?.trim(), import.meta.env.VITE_VERCEL_PROXY === "true");

function time(at: number | null) {
  return at === null ? "Not yet" : new Date(at).toLocaleString();
}

export default function AutomationPanel({ user }: { user: User | null }) {
  const client = useMemo(() => user && origin
    ? automationClient(origin, () => user.getIdToken()) : null, [user]);
  const [tasks, setTasks] = useState<DurableTask[]>([]);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [kind, setKind] = useState<TaskKind>("reminder");
  const [label, setLabel] = useState("");
  const [repo, setRepo] = useState("");
  const [due, setDue] = useState("");
  const [interval, setIntervalHours] = useState<6 | 24>(24);
  const locked = useRef(false);
  const active = useRef(false);
  const pending = useRef<{ signature: string; id: string } | null>(null);
  const confirmation = useConfirmation();

  async function run(work: () => Promise<void>) {
    if (!client || locked.current) return;
    locked.current = true;
    setBusy(true); setError("");
    try { await work(); }
    catch (failure) { if (active.current) setError((failure as Error).message); }
    finally {
      locked.current = false;
      if (active.current) setBusy(false);
    }
  }
  async function refresh() {
    if (!client) return;
    await run(async () => {
      const next = await client.list();
      if (active.current) { setTasks(next); setReady(true); }
    });
  }
  useEffect(() => {
    active.current = true;
    void refresh();
    const focus = () => void refresh();
    window.addEventListener("focus", focus);
    const refreshTimer = window.setInterval(refresh, 60000);
    return () => {
      active.current = false;
      window.removeEventListener("focus", focus);
      window.clearInterval(refreshTimer);
    };
  }, [client]);

  async function create(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!client || busy || tasks.length >= MAX_TASKS) return;
    let input: TaskInput;
    try {
      const draft = kind === "reminder"
        ? { kind, label: label.trim(), dueAt: new Date(due).getTime() }
        : { kind, repo: publicRepo(repo), intervalHours: interval };
      const signature = JSON.stringify(draft);
      const retry = pending.current?.signature === signature;
      const id = retry ? pending.current!.id : crypto.randomUUID();
      input = parseTaskInput({ ...draft, id }, Date.now());
      // A completion may be uncertain after a connection failure; the same draft
      // uses the same UUID rather than creating another schedule.
      if (input.kind === "reminder" && input.dueAt < Date.now() + MINUTE && !retry)
        throw Error("Choose a reminder at least one minute ahead.");
      pending.current = { signature, id };
    } catch (failure) {
      setError((failure as Error).message); return;
    }
    const reminder = input.kind === "reminder";
    if (!await confirmation.ask({
      title: reminder ? "Schedule this private reminder?" : "Start this public repository watch?",
      description: input.kind === "reminder"
        ? input.label + " · " + time(input.dueAt) + ". Saved privately by your Worker. Check Automation Centre for the due status; no closed-tab push or audio."
        : input.repo + " · every " + input.intervalHours + " hours. Only the public repo ID is sent to GitHub; no repo writes, credentials or AI.",
      confirmLabel: "Schedule",
    })) return;
    await run(async () => {
      const created = await client.create(input);
      if (!active.current) return;
      setTasks(current => [...current.filter(task => task.id !== created.id), created]);
      pending.current = null;
      setLabel(""); setRepo(""); setDue("");
    });
  }
  async function change(task: DurableTask, action: TaskAction) {
    if (!client) return;
    if (action === "resume" || action === "cancel") {
      const accepted = await confirmation.ask({
        title: action === "cancel" ? "Cancel this durable task?" : "Resume this durable task?",
        description: task.label + (action === "cancel"
          ? " · no more checks; the last result stays until removed."
          : " · resume its approved reminder or public read-only checks."),
        confirmLabel: action === "cancel" ? "Cancel task" : "Resume task",
        destructive: action === "cancel",
      });
      if (!accepted) return;
    }
    await run(async () => {
      const result = await client.change(task, action);
      if (active.current) setTasks(current => current.map(t => t.id === result.id ? result : t));
    });
  }
  async function remove(task: DurableTask) {
    if (!client || !await confirmation.ask({
      title: "Remove this task and its result?",
      description: task.label + " · deletes the schedule and stored outcome from your automation service.",
      confirmLabel: "Remove task", destructive: true,
    })) return;
    await run(async () => {
      await client.remove(task);
      if (active.current) setTasks(current => current.filter(t => t.id !== task.id));
    });
  }

  return <article className="card list" aria-labelledby="durable-tasks-title">
    <div className="row">
      <h2 id="durable-tasks-title">Durable automations</h2>
      {client && <button className="link" type="button" disabled={busy} onClick={() => void refresh()}>Refresh status</button>}
    </div>
    <p className="hint">Private reminders and public GitHub checks use the optional Worker schedule. Results stay here; no off-app notifications, messages or repository writes. Scheduling may be delayed.</p>
    {!client ? <p>Sign in and configure the Worker to enable closed-tab tasks. Local demo does not create remote schedules.</p>
      : <>
        {error && <p role="alert" className="error">{error}</p>}
        {!ready ? <p role="status">{busy ? "Checking your automation service…" : "Could not load tasks. Refresh status to retry."}</p> : <>
          <form onSubmit={create}>
            <label>Automation type
              <select value={kind} onChange={e => { setKind(e.target.value as TaskKind); pending.current = null; }}>
                <option value="reminder">One-shot reminder</option>
                <option value="github-watch">Public GitHub watch</option>
              </select>
            </label>
            {kind === "reminder" ? <>
              <label>Reminder label
                <input value={label} maxLength={120} onChange={e => setLabel(e.target.value)} required placeholder="Review scholarship application" />
              </label>
              <label>Due date and time (your device's local time)
                <input type="datetime-local" value={due} onChange={e => setDue(e.target.value)} required />
              </label>
            </> : <>
              <label>Public owner/repository
                <input value={repo} maxLength={140} onChange={e => setRepo(e.target.value)} required placeholder="octocat/Hello-World" />
              </label>
              <label>Check frequency
                <select value={interval} onChange={e => setIntervalHours(Number(e.target.value) === 6 ? 6 : 24)}>
                  <option value={24}>Every 24 hours</option><option value={6}>Every 6 hours</option>
                </select>
              </label>
            </>}
            <button className="primary" disabled={busy || tasks.length >= MAX_TASKS}>Review schedule</button>
            <p className="hint">{tasks.length} of {MAX_TASKS} retained tasks. Remove an old task to make room.</p>
          </form>
          {!tasks.length && <p>No durable tasks scheduled.</p>}
          {tasks.map(task => <section className="record" key={task.id}>
            <div className="row"><strong>{task.label}</strong><small className="badge">{task.checking ? "Checking" : task.status}</small></div>
            {task.status === "scheduled" && <p>Next due: {time(task.nextAt)}</p>}
            <p>Last attempted: {time(task.lastAttemptAt)}</p>
            {task.lastResult?.type === "reminder" && <p>Reminder due. Recorded by the scheduler at {time(task.lastResult.at)}.</p>}
            {task.lastResult?.type === "github-watch" && <div>
              <p>Last successful check: {time(task.lastResult.at)} · {task.lastResult.stars} stars · {task.lastResult.openIssues} open issues/PRs</p>
              <p>Last push: {task.lastResult.pushedAt ? time(Date.parse(task.lastResult.pushedAt)) : "Not available"}</p>
              <a href={"https://github.com/" + task.lastResult.repo} target="_blank" rel="noreferrer">Open public repository</a>
            </div>}
            {task.error && <p className="error">Last check failed: {task.error} Previous verified results remain listed.</p>}
            <div className="inline">
              {task.status === "scheduled" && <button type="button" disabled={busy} onClick={() => void change(task, "pause")}>Pause</button>}
              {task.status === "paused" && <button type="button" disabled={busy} onClick={() => void change(task, "resume")}>Resume</button>}
              {(task.status === "scheduled" || task.status === "paused") &&
                <button type="button" disabled={busy} onClick={() => void change(task, "cancel")}>Cancel task</button>}
              <button type="button" disabled={busy} onClick={() => void remove(task)}>Remove task</button>
            </div>
          </section>)}
        </>}
      </>}
      {confirmation.dialog}
  </article>;
}
