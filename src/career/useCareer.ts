import { getApp } from "firebase/app";
import { useEffect, useRef, useState } from "react";
import type { User } from "firebase/auth";
import {
  fetchBoards,
  nextRun,
  parseProfile,
  rank,
  type Feed,
  type Profile,
  type Schedule,
} from "./search";

const endpoint = import.meta.env.VITE_CAREER_WORKER_URL?.trim();
function serviceOrigin() {
  if (!endpoint) return "";
  try {
    const url = new URL(endpoint);
    if (url.protocol === "https:" && url.origin === endpoint.replace(/\/$/, ""))
      return url.origin;
  } catch {
    /* never attach credentials to an invalid URL */
  }
  return "";
}
const origin = serviceOrigin();
async function request<T>(
  user: User,
  path: string,
  method = "GET",
  profile?: Profile,
): Promise<T> {
  if (!origin) throw Error("Missing search service.");
  const response = await fetch(origin + path, {
    method,
    redirect: "error",
    credentials: "omit",
    cache: "no-store",
    signal: AbortSignal.timeout(25000),
    headers: {
      Authorization: "Bearer " + (await user.getIdToken()),
      ...(profile ? { "Content-Type": "application/json" } : {}),
    },
    body: profile ? JSON.stringify(profile) : undefined,
  });
  if (!response.ok)
    throw Error(
      "Could not sync career search. Check your sign-in and service connection.",
    );
  return response.json();
}

export function useCareer(user: User | null) {
  const canBackground = !!(user && origin);
  const storage = user ? sessionStorage : localStorage;
  const key = user
    ? "career." + getApp().options.projectId + "." + user.uid
    : "career.demo";
  const [state, setState] = useState<Schedule | null>(() => {
    try {
      const stored = JSON.parse(storage.getItem(key) || "null");
      return stored
        ? { ...stored, profile: parseProfile(stored.profile) }
        : null;
    } catch {
      return null;
    }
  });
  const [background, setBackground] = useState(false);
  const [ready, setReady] = useState(!canBackground);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const locked = useRef(false);
  const active = useRef(true);
  const lastSync = useRef(0);
  const cache = useRef<Feed | null>(null);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  function update(next: Schedule | null, cloud: boolean) {
    if (!active.current) return;
    setState(next);
    setBackground(cloud);
    try {
      if (next && !cloud) storage.setItem(key, JSON.stringify(next));
      else storage.removeItem(key);
    } catch {
      setError(
        "Browser storage unavailable. Local changes may only last until reload.",
      );
    }
  }
  async function run<T>(work: () => Promise<T>) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError("");
    try {
      return await work();
    } catch (e) {
      setError((e as Error).message);
      return undefined;
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  async function sync() {
    if (!user || !canBackground) return;
    await run(async () => {
      lastSync.current = Date.now();
      const remote = await request<Schedule | null>(user, "/me");
      // A focus refresh must not discard a newer manual search from this session.
      if (
        remote &&
        background &&
        state?.latest &&
        state.latest.at > (remote.latest?.at ?? 0) &&
        JSON.stringify(remote.profile) === JSON.stringify(state.profile)
      ) {
        update(
          { ...remote, latest: state.latest, previous: state.previous },
          true,
        );
      } else if (remote || background) update(remote, !!remote);
      setReady(true);
    });
  }
  async function find(current: Schedule, cloud: boolean, scheduled = false) {
    let feed = cache.current;
    try {
      if (!feed || feed.fetchedAt <= Date.now() - 30 * 60000) {
        try {
          feed =
            user && canBackground
              ? await request<Feed>(user, "/feed")
              : await fetchBoards();
        } catch (e) {
          if (!canBackground) throw e;
          feed = await fetchBoards();
          setError(
            "Search service unreachable. Showing direct job board results.",
          );
        }
        cache.current = feed;
      }
      const now = Date.now();
      const latest = rank(feed, current.profile, now);
      update(
        {
          ...current,
          previous: current.latest,
          latest,
          next: cloud ? current.next : nextRun(current.profile, now),
          error: cloud ? current.error : null,
        },
        cloud,
      );
      return latest;
    } catch (e) {
      if (scheduled)
        update(
          {
            ...current,
            next: Date.now() + 30 * 60000,
            error: "Missed a search. Retrying in 30 minutes.",
          },
          false,
        );
      throw e;
    }
  }
  function search(scheduled = false) {
    if (!state || !ready) return;
    return run(() => find(state, background, scheduled));
  }
  function save(draft: Profile, cloud: boolean) {
    return run(async () => {
      const profile = parseProfile(draft);
      if (cloud && (!canBackground || (!profile.morning && !profile.evening)))
        throw Error("Choose a time and connect the search service first.");
      let next: Schedule = {
        profile,
        next: nextRun(profile, Date.now()),
        latest: null,
        previous: null,
        error: null,
      };
      if (user && cloud)
        next = await request<Schedule>(user, "/me", "PUT", profile);
      else if (user && background) await request(user, "/me", "DELETE");
      update(next, cloud);
      try {
        await find(next, cloud);
      } catch (e) {
        setError("Preferences saved. " + (e as Error).message);
      }
      return true;
    });
  }
  function clear() {
    return run(async () => {
      if (user && background) await request(user, "/me", "DELETE");
      update(null, false);
      return true;
    });
  }
  // Check elapsed wall time on wake as browsers can suspend hidden tabs.
  useEffect(() => {
    const tick = () => {
      const now = Date.now();
      if (locked.current) return;
      if (!ready) {
        if (now - lastSync.current >= 60000) void sync();
        return;
      }
      if (!state?.next || now < state.next) return;
      if (!background) void search(true);
      else if (now - lastSync.current >= 60000) void sync();
    };
    const focus = () => {
      if (canBackground && Date.now() - lastSync.current > 60000) void sync();
      else tick();
    };
    tick();
    const id = setInterval(tick, 30000);
    window.addEventListener("focus", focus);
    return () => {
      clearInterval(id);
      window.removeEventListener("focus", focus);
    };
  }, [state, ready, background, user]);
  function leave() {
    active.current = false;
    if (user)
      try {
        storage.removeItem(key);
      } catch {
        /* Storage restrictions should never prevent sign-out. */
      }
  }
  return {
    leave,
    state,
    canBackground,
    background,
    ready,
    busy,
    error,
    save,
    clear,
    search,
    sync,
    invalidEndpoint: !!endpoint && !origin,
    localScope: user ? "this tab" : "this browser",
  };
}
