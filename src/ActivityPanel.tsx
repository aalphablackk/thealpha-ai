import { Activity, CheckCircle2, Clock, ListTodo, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { checkedList, taskTime } from "./automation/chat";
import type { DurableTask } from "./automation/tasks";
import type { automationClient } from "./automation/client";
import { done, dateKey, type Item } from "./model";

/** Read-only view of real workspace records and current foreground activity. */
export default function ActivityPanel({ items, current, history, close, automation, privateMode }: {
  items: Item[];
  current: string;
  history: string;
  close: () => void;
  automation?: ReturnType<typeof automationClient> | null;
  privateMode?: boolean;
}) {
  const [tasks, setTasks] = useState<DurableTask[] | null>(null);
  const [checked, setChecked] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [version, refresh] = useState(0);
  useEffect(() => {
    if (!automation) { setTasks(null); setChecked(null); setLoading(false); setError(""); return; }
    const control = new AbortController();
    let reading = false;
    async function load() {
      if (reading || control.signal.aborted || !automation) return;
      reading = true; setLoading(true); setError("");
      try {
        const next = checkedList(await automation.list(control.signal));
        if (!control.signal.aborted) { setTasks(next); setChecked(Date.now()); }
      } catch {
        if (!control.signal.aborted) setError("Could not verify current Worker status. Last successful results may be out of date.");
      } finally {
        reading = false;
        if (!control.signal.aborted) setLoading(false);
      }
    }
    void load();
    const timer = window.setInterval(() => { if (!document.hidden) void load(); }, 60000);
    return () => { control.abort(); window.clearInterval(timer); };
  }, [automation, version]);
  const today = items.filter(item => item.area === 0 && item.date === dateKey());
  const complete = today.filter(done).length;
  const recent = [...items].sort((a, b) => b.updated - a.updated).slice(0, 4);
  return (
    <section id="alpha-activities" className="activity-panel" aria-label="Activities">
      <div className="activity-heading">
        <div><Activity aria-hidden="true"/><h2>Activities</h2></div>
        <button className="link" onClick={close}>Back to chat</button>
      </div>
      <div className="activity-live" role="status"><Clock aria-hidden="true"/><div><strong>{current}</strong><small>{history}</small></div></div>
      <div className="activity-metrics">
        <span><ListTodo aria-hidden="true"/><strong>{today.length - complete}</strong> Open today</span>
        <span><CheckCircle2 aria-hidden="true"/><strong>{complete}</strong> Completed today</span>
      </div>
      <div className="activity-section-heading">
        <h3>Durable automations</h3>
        {automation && <button className="link" type="button" disabled={loading}
          onClick={() => refresh(v => v + 1)}><RefreshCw size={14} aria-hidden="true"/> Refresh status</button>}
      </div>
      {privateMode ? <p>Private mode blocks Worker requests.</p>
        : !automation ? <p>Sign in and configure the owner-only Worker to see durable schedules here.</p>
        : <>
          {error && <p role="alert" className="error">{error}</p>}
          {loading && <p role="status">Checking your saved automations…</p>}
          {checked !== null && <small>Last verified: {taskTime(checked)}</small>}
          {tasks?.length === 0 && <p>No saved automations.</p>}
          {!!tasks?.length && <ul>{tasks.map(task => <li key={task.id}>
            <span>{task.label}</span><small>{task.checking ? "Checking" : task.status}</small>
            {task.status === "scheduled" && <small>Next due: {taskTime(task.nextAt)}</small>}
            {task.lastResult?.type === "reminder" && <small>Due recorded: {taskTime(task.lastResult.at)}</small>}
            {task.lastResult?.type === "github-watch" && <small>Last check: {taskTime(task.lastResult.at)} · {task.lastResult.stars} stars · {task.lastResult.openIssues} open issues/PRs</small>}
            {task.error && <small>Last check failed: {task.error}</small>}
          </li>)}</ul>}
          <small>Reminders record due status. No off-app notifications are delivered. Manage or remove schedules in Automation Centre, or ask in chat.</small>
        </>}
      <h3>Recent workspace records</h3>
      {recent.length ? <ul>{recent.map(item => <li key={item.id}>
        <span>{item.title || "Untitled record"}</span><small>{item.kind} · {item.status}</small>
      </li>)}</ul> : <p>No workspace records yet.</p>}
      <small>Shows saved workspace records and the current foreground state. The optional Worker can run public metadata watches and record reminder due status; no external messages or autonomous writes.</small>
    </section>
  );
}
