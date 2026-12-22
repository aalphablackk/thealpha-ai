import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";

type Confirmation = {
  title: string;
  description: string;
  confirmLabel: string;
  destructive?: boolean;
  focusFallback?: HTMLElement | null;
};
type Pending = Confirmation & {
  origin: HTMLElement | null;
  resolve: (accepted: boolean) => void;
};

// HTMLDialogElement is styled by the app, not window.confirm. A modal prevents
// background interaction, defaults focus to Cancel, and traps keyboard focus.
function ConfirmationDialog({
  request,
  settle,
}: {
  request: Pending;
  settle: (accepted: boolean) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const accept = useRef<HTMLButtonElement>(null);
  const label = useId(),
    details = useId();
  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    try {
      el.showModal();
      cancel.current?.focus();
    } catch {
      // Fail closed rather than trying to imitate a modal on an unsupported browser.
      settle(false);
      return;
    }
    return () => {
      if (el.open) el.close();
      setTimeout(() => {
        // The originating form may disappear when the approved action succeeds.
        const target = request.origin?.isConnected
          ? request.origin
          : request.focusFallback;
        if (target?.isConnected) target.focus();
      }, 0);
    };
  }, [request]);
  return createPortal(
    <dialog
      ref={dialog}
      className="confirmation-dialog"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby={label}
      aria-describedby={details}
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        settle(false);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          settle(false);
        } else if (event.key === "Tab") {
          // Keep the two action buttons keyboard-accessible, even on clients
          // where the native focus-cycle implementation is inconsistent.
          event.preventDefault();
          event.stopPropagation();
          const current = document.activeElement;
          const next =
            current === cancel.current ? accept.current : cancel.current;
          next?.focus();
        }
      }}
    >
      <h2 id={label}>{request.title}</h2>
      <p id={details}>{request.description}</p>
      <div className="confirmation-actions">
        <button
          ref={cancel}
          type="button"
          className="secondary"
          onClick={() => settle(false)}
        >
          Cancel
        </button>
        <button
          ref={accept}
          type="button"
          className={
            request.destructive ? "danger confirmation-danger" : "primary"
          }
          onClick={() => settle(true)}
        >
          {request.confirmLabel}
        </button>
      </div>
    </dialog>,
    document.body,
  );
}

/** Resolve one explicit decision. Concurrent/withdrawn requests fail closed. */
export function useConfirmation() {
  const pending = useRef<Pending | null>(null);
  const [request, show] = useState<Pending | null>(null);

  function ask(options: Confirmation, trigger?: HTMLElement): Promise<boolean> {
    if (pending.current) return Promise.resolve(false);
    return new Promise((resolve) => {
      const active = document.activeElement;
      const next = {
        ...options,
        origin: trigger ?? (active instanceof HTMLElement ? active : null),
        resolve,
      };
      pending.current = next;
      show(next);
    });
  }
  function settle(accepted: boolean) {
    const next = pending.current;
    if (!next) return;
    pending.current = null;
    show(null);
    next.resolve(accepted);
  }
  useEffect(
    () => () => {
      // A route change/unmount is a cancellation, never implicit consent.
      const next = pending.current;
      pending.current = null;
      next?.resolve(false);
    },
    [],
  );
  return {
    ask,
    dialog: request ? (
      <ConfirmationDialog request={request} settle={settle} />
    ) : null,
  };
}
