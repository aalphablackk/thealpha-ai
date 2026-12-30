import { useState } from "react";
import { makeMemory, type MemoryFact } from "./memory";
import type { useMemory } from "./useMemory";

export default function MemoryPanel({
  memory,
  disabled,
  confirmDelete,
}: {
  memory: ReturnType<typeof useMemory>;
  disabled: boolean;
  confirmDelete: (fact: MemoryFact, trigger: HTMLElement) => Promise<boolean>;
}) {
  const [name, setName] = useState(""),
    [value, setValue] = useState("");
  const [editing, setEditing] = useState<MemoryFact | undefined>();
  const [working, setWorking] = useState(false),
    [status, setStatus] = useState("");
  function reset() {
    setName("");
    setValue("");
    setEditing(undefined);
  }
  async function save(event: React.FormEvent) {
    event.preventDefault();
    setWorking(true);
    setStatus("");
    try {
      await memory.save(makeMemory(name, value, editing));
      reset();
      setStatus("Memory saved.");
    } catch (error) {
      setStatus((error as Error).message);
    } finally {
      setWorking(false);
    }
  }
  async function remove(fact: MemoryFact, element: HTMLElement) {
    if (!(await confirmDelete(fact, element))) return;
    setWorking(true);
    setStatus("");
    try {
      await memory.remove(fact.id);
      if (editing?.id === fact.id) reset();
      setStatus("Memory deleted.");
    } catch (error) {
      setStatus((error as Error).message);
    } finally {
      setWorking(false);
    }
  }
  function exportFacts() {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(memory.facts, null, 2)], {
        type: "application/json",
      }),
    );
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "alpha-private-memory.json";
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const locked = disabled || working || !memory.ready;
  return (
    <section className="memory-panel" aria-label="Private memory">
      <h3>Private memory</h3>
      <small>
        Only facts you choose to save. Try “Call me Alpha” or “Please remember my preferred language is Python.” Never added to cloud-model context.
        Signed-in facts sync to your own Firebase account; demo facts stay in
        this browser.
      </small>
      <label>
        <input
          type="checkbox"
          checked={memory.enabled}
          disabled={disabled || working}
          onChange={(e) => {
            try {
              memory.toggle(e.currentTarget.checked);
              setStatus("");
            } catch {
              setStatus("Could not change memory preference.");
            }
          }}
        />{" "}
        Use private memory on this device
      </label>
      <small role="status">
        {memory.status}. {memory.facts.length} saved.
      </small>
      <form onSubmit={save} className="memory-form">
        <label>
          Fact name
          <input
            aria-label="Memory name"
            value={name}
            maxLength={80}
            required
            disabled={locked || !memory.enabled}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Preferred language"
          />
        </label>
        <label>
          Fact
          <textarea
            aria-label="Memory value"
            value={value}
            maxLength={600}
            required
            disabled={locked || !memory.enabled}
            onChange={(e) => setValue(e.target.value)}
            placeholder="e.g. Python"
          />
        </label>
        <button className="secondary" disabled={locked || !memory.enabled}>
          {editing ? "Update memory" : "Save memory"}
        </button>
        {editing && (
          <button type="button" className="link" onClick={reset}>
            Cancel edit
          </button>
        )}
      </form>
      {memory.facts.length > 0 && (
        <ul className="memory-list">
          {memory.facts.map((fact) => (
            <li key={fact.id}>
              <strong>{fact.name}</strong>
              <p>{fact.value}</p>
              <small>
                Entered by you · {new Date(fact.updatedAt).toLocaleDateString()}
              </small>
              <div className="tools">
                <button
                  type="button"
                  className="link"
                  disabled={locked || !memory.enabled}
                  onClick={() => {
                    setEditing(fact);
                    setName(fact.name);
                    setValue(fact.value);
                  }}
                >
                  Edit
                </button>
                <button
                  type="button"
                  className="link"
                  disabled={locked}
                  onClick={(e) => void remove(fact, e.currentTarget)}
                >
                  Delete
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <button
        className="secondary"
        type="button"
        disabled={locked || !memory.facts.length}
        onClick={exportFacts}
      >
        Export memory JSON
      </button>
      {status && <p role="status">{status}</p>}
    </section>
  );
}
