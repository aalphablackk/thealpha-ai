import { useRef, useState } from "react";
import { Download } from "lucide-react";
import { areas, type Item } from "./model";
import { createWorkspaceBackup, parseWorkspaceBackup, planWorkspaceRestore, MAX_BACKUP_BYTES } from "./workspaceBackup";

export default function WorkspaceBackupPanel({ items, disabled, destination, download, restore }: {
  items: Item[];
  disabled: boolean;
  destination: "Your signed-in workspace" | "This local demo";
  download: (filename: string, text: string) => void;
  restore: (records: Item[]) => Promise<number>;
}) {
  const [incoming, setIncoming] = useState<Item[] | null>(null);
  const [approved, setApproved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState(false);
  const [notice, setNotice] = useState("");
  const [failed, setFailed] = useState(false);
  const generation = useRef(0);
  const plan = incoming ? planWorkspaceRestore(incoming, items) : null;
  const working = busy || reading || disabled;
  function message(text: string, error = false) { setNotice(text); setFailed(error); }
  return <section aria-label="Workspace backup and restoration">
    <h3>Private workspace backup</h3>
    <p>Export or restore records from all six sections. This file may contain private notes. It excludes account credentials, chat history, memory, model and scheduler settings. Never share a backup without reviewing it privately.</p>
    <button type="button" className="primary" disabled={working} onClick={() => {
      try { download("alpha-workspace-backup.json", createWorkspaceBackup(items)); message("Backup prepared for local download."); }
      catch (error) { message(error instanceof Error ? error.message : "Backup could not be prepared.", true); }
    }}><Download /> Export records</button>
    <details>
      <summary>Restore a backup safely</summary>
      <p>Choose a JSON backup up to 2 MiB (200 records). Preview first, then copy only records not already present. Existing records are never overwritten.</p>
      <label>Backup JSON file<input type="file" accept=".json,application/json" disabled={working} onChange={async event => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = "";
        const current = ++generation.current;
        setIncoming(null); setApproved(false); message("");
        if (!file) return;
        if (file.size > MAX_BACKUP_BYTES) { message("Backup exceeds the 2 MiB size limit.", true); return; }
        setReading(true);
        try {
          const result = parseWorkspaceBackup(await file.text());
          if (current === generation.current) setIncoming(result);
        } catch (error) {
          if (current === generation.current) message(error instanceof Error ? error.message : "Backup file could not be read.", true);
        } finally { if (current === generation.current) setReading(false); }
      }} /></label>
      {reading && <p role="status">Reading backup on this device…</p>}
      {incoming && plan && <>
        <p role="status">{incoming.length} records validated · {plan.additions.length} new copies · {plan.skipped} identical records skipped.</p>
        <p>Destination: <strong>{destination}</strong></p>
        {plan.additions.length > 0 && <>
          <ul>{areas.map((area, index) => {
            const count = plan.additions.filter(item => item.area === index).length;
            return count > 0 && <li key={area}>{area}: {count}</li>;
          })}</ul>
          <details><summary>Review record titles</summary><ul>{plan.additions.map(item => <li key={item.id}>{item.title}</li>)}</ul></details>
          <label><input type="checkbox" checked={approved} onChange={event => setApproved(event.target.checked)} disabled={working} /> I understand this will add copies to {destination.toLowerCase()}.</label>
          <button type="button" className="primary" disabled={working || !approved} onClick={async () => {
            setBusy(true); setApproved(false);
            try {
              const count = await restore(incoming);
              setIncoming(null); message(count + " workspace record" + (count === 1 ? " copied." : "s copied.") + " Existing records were preserved.");
            } catch (error) { message(error instanceof Error ? error.message : "Restore could not be completed.", true); }
            finally { setBusy(false); }
          }}>{busy ? "Copying…" : "Copy new records"}</button>
        </>}
        <button type="button" className="secondary" disabled={working} onClick={() => { generation.current++; setIncoming(null); setApproved(false); message("Preview discarded. No records changed."); }}>Discard preview</button>
      </>}
    </details>
    {notice && <p className={failed ? "error" : "hint"} role={failed ? "alert" : "status"}>{notice}</p>}
  </section>;
}
