import { useState, useEffect, useRef } from "react";
import { X, Trash2 } from "lucide-react";
import { useConfirmation } from "./useConfirmation";
import { type Item, kinds, statuses, priority, validate } from "./model";
export default function Editor({
  item,
  existing,
  close,
  save,
  remove,
}: {
  item: Item;
  existing: boolean;
  close: () => void;
  save: (i: Item) => Promise<void>;
  remove: () => Promise<void>;
}) {
  const [v, set] = useState(item),
    [error, warn] = useState(""),
    [busy, wait] = useState(false);
  const confirmation = useConfirmation();
  const modal = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    modal.current?.showModal();
  }, []);
  async function act(fn: () => Promise<void>) {
    wait(true);
    warn("");
    try {
      await fn();
      close();
    } catch (e) {
      warn((e as Error).message);
    } finally {
      wait(false);
    }
  }
  const change = (key: keyof Item, value: string | number) =>
    set({ ...v, [key]: value });
  const notes =
    v.kind === "Task workflow"
      ? "Steps · one task per line"
      : v.kind === "Script"
        ? "Script source"
        : v.kind === "AI workflow"
          ? "Prompt"
          : v.kind === "CV"
            ? "CV text"
            : v.kind === "Bug"
              ? "Steps to reproduce and expected behaviour"
              : v.area === 5
                ? "Results and reflection"
                : v.area === 2
                  ? "Specification and notes"
                  : "Details and notes";
  const field = (
    key: keyof Item,
    title: string,
    type = "text",
    length = 200,
  ) => (
    <label>
      {title}
      <input
        value={v[key]}
        type={type}
        maxLength={length}
        step={type === "number" ? "any" : undefined}
        required={key === "title" || key === "date"}
        onChange={(e) =>
          change(
            key,
            type === "number" ? Number(e.target.value) : e.target.value,
          )
        }
      />
    </label>
  );
  return (
    <dialog
      ref={modal}
      aria-labelledby="record-editor-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const problem = validate(v);
          if (problem) warn(problem);
          else void act(() => save({ ...v, title: v.title.trim() }));
        }}
      >
        <div className="row">
          <h2 id="record-editor-title">
            {existing ? "Edit" : "New"} {v.kind.toLowerCase()}
          </h2>
          <button
            type="button"
            disabled={busy}
            aria-label="Close"
            onClick={close}
          >
            <X />
          </button>
        </div>
        <div className="pair">
          <label>
            Type
            <select
              value={v.kind}
              onChange={(e) => {
                const kind = e.target.value;
                set({ ...v, kind, status: statuses(kind)[0] });
              }}
            >
              {kinds[v.area].map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </label>
          <label>
            Status
            <select
              value={v.status}
              onChange={(e) => change("status", e.target.value)}
            >
              {statuses(v.kind).map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </label>
        </div>
        {field(
          "title",
          v.kind === "Job application" ? "Role and company" : "Title",
          "text",
          240,
        )}
        <div className="pair">
          {field(
            "date",
            v.area === 4
              ? "Follow-up date"
              : v.area === 5
                ? "Review date"
                : "Date",
            "date",
          )}
          <label>
            Priority
            <select
              value={v.priority}
              onChange={(e) => change("priority", e.target.value)}
            >
              {priority.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </label>
        </div>
        {v.area === 0 && (
          <div className="pair">
            {field("start", "Start", "time")}
            {field("finish", "End", "time")}
          </div>
        )}
        {v.area === 5 ? (
          <div className="pair">
            {field("target", "Target", "number")}
            {field("actual", "Actual", "number")}
          </div>
        ) : (
          field(
            "group",
            [
              "Project or category",
              "Subject",
              "Project name",
              "Tool or service",
              "Company or client",
            ][v.area],
          )
        )}
        {field(
          "link",
          v.area === 2
            ? "GitHub or project URL"
            : v.area === 3
              ? "API documentation or repository URL"
              : "Reference URL",
          "url",
          1200,
        )}
        <label>
          {notes}
          <textarea
            value={v.notes}
            rows={v.kind === "CV" || v.kind === "Script" ? 9 : 4}
            maxLength={24000}
            onChange={(e) => change("notes", e.target.value)}
          />
        </label>
        {v.area === 5 && (
          <label>
            Improvement plan
            <textarea
              value={v.plan}
              maxLength={3000}
              rows={3}
              onChange={(e) => change("plan", e.target.value)}
            />
          </label>
        )}
        {(v.area === 3 || v.area === 4) && (
          <p className="hint">
            Keep passwords and keys out of your records. Scripts are stored as
            text.
          </p>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="row actions">
          {existing && (
            <button
              type="button"
              disabled={busy}
              className="danger"
              onClick={async (e) => {
                const accepted = await confirmation.ask(
                  {
                    title: "Delete " + v.kind.toLowerCase() + "?",
                    description:
                      "Permanently delete “" +
                      v.title +
                      "” from this workspace? This cannot be undone.",
                    confirmLabel: "Delete record",
                    destructive: true,
                  },
                  e.currentTarget,
                );
                if (accepted) await act(remove);
              }}
            >
              <Trash2 />
              Delete
            </button>
          )}
          <button className="primary" disabled={busy}>
            {busy ? "Saving…" : "Save " + v.kind.toLowerCase()}
          </button>
        </div>
      </form>
      {confirmation.dialog}
    </dialog>
  );
}
