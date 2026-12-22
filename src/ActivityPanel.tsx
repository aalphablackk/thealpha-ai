import { Activity, CheckCircle2, Clock, ListTodo } from "lucide-react";
import { done, dateKey, type Item } from "./model";

/** Read-only view of real workspace records and current foreground activity. */
export default function ActivityPanel({ items, current, history, close }: {
  items: Item[];
  current: string;
  history: string;
  close: () => void;
}) {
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
      <h3>Recent workspace records</h3>
      {recent.length ? <ul>{recent.map(item => <li key={item.id}>
        <span>{item.title || "Untitled record"}</span><small>{item.kind} · {item.status}</small>
      </li>)}</ul> : <p>No workspace records yet.</p>}
      <small>Shows your saved records and current session state. Background external actions are not enabled.</small>
    </section>
  );
}
