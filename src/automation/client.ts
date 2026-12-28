import type { DurableTask, TaskAction, TaskInput } from "./tasks.ts";

export function automationOrigin(value: string | undefined): string {
  if (!value) return "";
  try {
    const url = new URL(value);
    if (url.protocol === "https:" && url.origin === value.replace(/\/$/, "")) return url.origin;
  } catch { /* never attach auth to an unvalidated URL */ }
  return "";
}

export function automationClient(
  origin: string, getToken: () => Promise<string>, send = fetch,
) {
  if (!origin || automationOrigin(origin) !== origin) throw Error("Automation service is not configured.");
  async function request<T>(path: string, method = "GET", body?: unknown, cancellation?: AbortSignal): Promise<T> {
    const signal = cancellation ? AbortSignal.any([cancellation, AbortSignal.timeout(15000)]) : AbortSignal.timeout(15000);
    signal.throwIfAborted();
    const token = await getToken();
    signal.throwIfAborted();
    const response = await send(origin + "/automation/tasks" + path, {
      method, redirect: "error", credentials: "omit", cache: "no-store",
      signal,
      headers: { Authorization: "Bearer " + token, ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!response.ok) {
      if (response.status === 403) throw Error("Durable automation is not enabled for this account.");
      if (response.status === 401) throw Error("Sign in again to use durable automation.");
      if (response.status === 409) throw Error("Task has changed or the task limit was reached. Refresh before retrying.");
      if (response.status === 400) throw Error("Check the task fields and schedule.");
      throw Error("The automation service is unavailable. Saved tasks may still run.");
    }
    return await response.json() as T;
  }
  return {
    list: (signal?: AbortSignal) => request<DurableTask[]>("", "GET", undefined, signal),
    create: (input: TaskInput, signal?: AbortSignal) => request<DurableTask>("", "POST", input, signal),
    change: (task: DurableTask, action: TaskAction, signal?: AbortSignal) =>
      request<DurableTask>("/" + encodeURIComponent(task.id), "PUT", { action }, signal),
    remove: (task: DurableTask) =>
      request<{ removed: boolean }>("/" + encodeURIComponent(task.id), "DELETE"),
  };
}
