import { useEffect, useRef, useState } from "react";
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  setDoc,
  deleteDoc,
} from "firebase/firestore";
import type { Backend } from "./firebase";
import {
  isMemoryFact,
  MAX_MEMORIES,
  parseMemory,
  type MemoryFact,
} from "./memory";

const demoKey = "alpha.demo.memory.v1";
export function useMemory(backend: Backend | null, uid: string) {
  const account = !!backend && uid !== "demo";
  const [enabled, setEnabled] = useState(
    () => localStorage.getItem("memory.enabled." + uid) !== "off",
  );
  const [facts, setFacts] = useState<MemoryFact[]>(() =>
    account ? [] : parseMemory(localStorage.getItem(demoKey)),
  );
  const [status, setStatus] = useState(
    account ? "Connecting memory…" : "Local demo memory",
  );
  const [ready, setReady] = useState(!account);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  useEffect(() => {
    if (!backend || !account) return;
    return onSnapshot(
      query(
        collection(backend.db, "users", uid, "memory"),
        limit(MAX_MEMORIES + 1),
      ),
      { includeMetadataChanges: true },
      (snapshot) => {
        if (!active.current) return;
        const list = snapshot.docs.map((d) => d.data()).filter(isMemoryFact);
        setFacts(list);
        setReady(
          !snapshot.metadata.fromCache && !snapshot.metadata.hasPendingWrites,
        );
        setStatus(
          snapshot.metadata.hasPendingWrites
            ? "Saving memory…"
            : snapshot.metadata.fromCache
              ? "Memory offline"
              : "Memory synced",
        );
      },
      () => {
        if (active.current) {
          setFacts([]);
          setReady(false);
          setStatus("Memory unavailable. Check Firebase rules and connection.");
        }
      },
    );
  }, [backend, account, uid]);

  function toggle(value: boolean) {
    localStorage.setItem("memory.enabled." + uid, value ? "on" : "off");
    setEnabled(value);
  }
  function saveDemo(next: MemoryFact[]) {
    // Never claim durable save if browser storage fails.
    localStorage.setItem(demoKey, JSON.stringify(next));
    setFacts(next);
  }
  async function save(fact: MemoryFact) {
    if (!enabled)
      throw Error("Memory is disabled. Enable it in AI model settings first.");
    if (!isMemoryFact(fact)) throw Error("Invalid memory.");
    if (!facts.some((f) => f.id === fact.id) && facts.length >= MAX_MEMORIES)
      throw Error("Memory is full. Edit or delete an existing fact.");
    if (!account || !backend) {
      saveDemo([...facts.filter((f) => f.id !== fact.id), fact]);
      return;
    }
    if (!ready || !navigator.onLine)
      throw Error("Reconnect and wait for memory sync before saving.");
    await setDoc(doc(backend.db, "users", uid, "memory", fact.id), fact);
  }
  async function remove(id: string) {
    if (!account || !backend) {
      saveDemo(facts.filter((f) => f.id !== id));
      return;
    }
    if (!ready || !navigator.onLine)
      throw Error("Reconnect and wait for memory sync before deleting.");
    await deleteDoc(doc(backend.db, "users", uid, "memory", id));
  }
  return { facts, enabled, ready, status, toggle, save, remove };
}
