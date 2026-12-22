import { useEffect, useState } from "react";
import {
  collection, doc, getDocsFromServer, limit, onSnapshot, orderBy, query,
  setDoc, waitForPendingWrites, writeBatch,
} from "firebase/firestore";
import type { Backend } from "./firebase";
import {
  DEMO_CHAT_KEY, MAX_ANSWER, MAX_VISIBLE_TURNS, isChatTurn,
  parseDemoHistory, recentTurns, type ChatTurn,
} from "./chatHistory";

/** One turn per document avoids overwriting another device's conversation. */
export function useChatHistory(backend: Backend | null, uid: string) {
  const account = !!backend && uid !== "demo";
  const [saved, setSaved] = useState<ChatTurn[]>(() =>
    account ? [] : parseDemoHistory(localStorage.getItem(DEMO_CHAT_KEY)),
  );
  const [pending, setPending] = useState<ChatTurn[]>([]);
  const [status, setStatus] = useState(account ? "Connecting history…" : "Local history");

  useEffect(() => {
    if (!backend || !account) return;
    const turns = collection(backend.db, "users", uid, "chatTurns");
    return onSnapshot(
      query(turns, orderBy("createdAt", "desc"), limit(MAX_VISIBLE_TURNS)),
      { includeMetadataChanges: true },
      (snapshot) => {
        const next = snapshot.docs.map((item) => item.data()).filter(isChatTurn);
        setSaved(recentTurns(next));
        if (!snapshot.metadata.hasPendingWrites) {
          const ids = new Set(next.map((item) => item.id));
          setPending((current) => current.filter((item) => !ids.has(item.id)));
        }
        setStatus(snapshot.metadata.hasPendingWrites ? "Saving history…" :
          snapshot.metadata.fromCache ? "Offline history" : "History synced");
      },
      () => setStatus("History couldn't sync. You can still use chat."),
    );
  }, [backend, account, uid]);

  const messages = recentTurns(saved, pending);
  async function append(q: string, a: string) {
    const turn = { id: crypto.randomUUID(), q, a: a.slice(0, MAX_ANSWER), createdAt: Date.now() };
    if (!isChatTurn(turn)) throw Error("Invalid conversation turn.");
    if (!backend || !account) {
      const next = recentTurns(messages, [turn]);
      setSaved(next);
      try { localStorage.setItem(DEMO_CHAT_KEY, JSON.stringify(next)); }
      catch { setStatus("History is only available in this session."); }
      return;
    }

    // The reply remains visible even if history storage fails. Do not repeat its tool action.
    setPending((current) => recentTurns(current, [turn]));
    if (!navigator.onLine) {
      setStatus("Offline: latest reply has not synced.");
      return;
    }
    // Do not block a completed reply on a potentially stalled network write.
    void setDoc(doc(backend.db, "users", uid, "chatTurns", turn.id), turn)
      .catch(() => setStatus("Latest reply could not be saved. It remains in this session."));
  }

  async function clear() {
    if (!backend || !account) {
      localStorage.removeItem(DEMO_CHAT_KEY);
      setSaved([]);
      setPending([]);
      return;
    }
    if (!navigator.onLine) throw Error("Reconnect to clear saved account history.");
    // Prevent in-flight writes on this device from resurrecting a cleared turn.
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        waitForPendingWrites(backend.db),
        new Promise<never>((_, reject) => {
          timeout = setTimeout(() => reject(Error("History is still syncing. Try again when connected.")), 5000);
        }),
      ]);
    } finally {
      if (timeout) clearTimeout(timeout);
    }
    const turns = collection(backend.db, "users", uid, "chatTurns");
    // Limit memory and operation size; if interrupted, never report full deletion.
    for (let page = 0; page < 20; page++) {
      const snapshot = await getDocsFromServer(query(turns, limit(100)));
      if (snapshot.empty) {
        setSaved([]);
        setPending([]);
        return;
      }
      const batch = writeBatch(backend.db);
      snapshot.docs.forEach((item) => batch.delete(item.ref));
      await batch.commit();
    }
    throw Error("Some history may remain. Clear again to finish.");
  }
  return { messages, status, append, clear };
}
