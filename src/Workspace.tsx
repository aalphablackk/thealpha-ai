import { useEffect, useState, useRef } from "react";
import { type User, sendEmailVerification } from "firebase/auth";
import {
  collection,
  doc,
  onSnapshot,
  writeBatch,
  deleteDoc,
  runTransaction,
} from "firebase/firestore";
import {
  LayoutDashboard,
  GraduationCap,
  FlaskConical,
  Workflow,
  BriefcaseBusiness,
  ChartNoAxesCombined,
  LogOut,
  Menu,
  X,
  Plus,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Search,
  Pencil,
  Play,
  Copy,
  ArrowUpRight,
  Download,
  Clock3,
  AudioLines,
  Settings2,
  BookOpen,
  CheckCircle2,
  Flag,
  MessageCircle,
  ChevronDown,
} from "lucide-react";
import { type Backend } from "./firebase";
import {
  dateKey,
  move,
  week,
  type Item,
  areas,
  kinds,
  descriptions,
  blank,
  ordered,
  done,
  validate,
  activity,
  workflow,
  safeLink,
  prompts,
  statuses,
} from "./model";
import { fetchProject } from "./github";
import Editor from "./Editor";
import CareerPanel from "./career/CareerPanel";
import AutomationPanel from "./automation/AutomationPanel";
import { useCareer } from "./career/useCareer";
import { describe } from "./career/search";
import type { Intent } from "./conversation";
import Assistant from "./Assistant";
import { projectStatusChange } from "./personalConversation";
import WorkspaceBackupPanel from "./WorkspaceBackupPanel";
import { freshWorkspaceCopies, parseStoredWorkspaceRecords, stageFreshWorkspaceCopies } from "./workspaceBackup";
const icons = [
  LayoutDashboard,
  GraduationCap,
  FlaskConical,
  Workflow,
  BriefcaseBusiness,
  ChartNoAxesCombined,
];
const demoKey = "alpha.demo.v1";
const label = (day: string) =>
  new Date(day + "T12:00").toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
function demo() {
  const today = dateKey();
  if (localStorage.getItem(demoKey))
    return JSON.parse(localStorage.getItem(demoKey)!) as Item[];
  return [
    ["Plan the project release", "09:00", "09:30", "High"],
    ["Practise TypeScript", "11:00", "12:00", "Medium"],
    ["Review open bugs", "", "", "High"],
    ["Update my portfolio", "", "", "Low"],
  ].map(([title, start, finish, priority], i) => ({
    ...blank(0, today, start ? "Time block" : "Task"),
    title,
    start,
    finish,
    priority,
    ...(i === 0 ? { status: "Done", completed: today } : {}),
  }));
}
function download(filename: string, data: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([data], { type: "text/plain" }));
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}
export default function Workspace({
  backend,
  user,
  exit,
}: {
  backend: Backend | null;
  user: User | null;
  exit: () => void;
}) {
  const [items, set] = useState<Item[]>(() => (user ? [] : demo())),
    [area, choose] = useState(0),
    [chatHome, setChatHome] = useState(true),
    [toolsOpen, setToolsOpen] = useState(false),
    [edit, open] = useState<Item | null>(null),
    [menu, nav] = useState(false),
    [query, search] = useState(""),
    [filter, kind] = useState("All"),
    [day, go] = useState(dateKey()),
    [all, showAll] = useState(false);
  const [draft, compose] = useState(""),
    [msg, notice] = useState(""),
    [error, problem] = useState(""),
    [state, sync] = useState(user ? "Connecting" : "Demo"),
    [account, profile] = useState(false),
    [repo, path] = useState(""),
    [loading, wait] = useState(false);
  const [now, tick] = useState(() => new Date()),
    [run, setRun] = useState<Item | null>(null);
  const [modalNotice, setModalNotice] = useState<{
    text: string;
    error: boolean;
  } | null>(null);
  const modal = useRef<HTMLDialogElement>(null),
    today = dateKey(now);
  const selected = area === 0 || area === 5 ? day : today;
  const previousToday = useRef(today);
  useEffect(() => {
    if (day === previousToday.current && day !== today) go(today);
    previousToday.current = today;
  }, [today, day]);
  const career = useCareer(user);
  async function careerReply(intent: Intent) {
    choose(4);
    if (!career.ready || career.busy)
      return "I'm checking your search. Please try again shortly.";
    if (!career.state)
      return "Choose a role or a skill in Career Hub, then select Save & search.";
    const report =
      intent === "search" ? await career.search() : career.state.latest;
    if (!report)
      return intent === "search"
        ? "I couldn't refresh your search. Check Career Hub for details."
        : "Say “find jobs” to check for opportunities.";
    const first = report.matches[0];
    if (intent === "why" && first)
      return (
        first.title +
        " at " +
        first.company +
        " matched " +
        first.reasons.join(", ") +
        ". The listed location is " +
        first.place +
        ". Check eligibility on " +
        first.source +
        "."
      );
    return (
      describe(report) +
      (report.unavailable.length
        ? " I couldn't check " + report.unavailable.join(", ") + "."
        : "")
    );
  }
  const name = user?.displayName || user?.email?.split("@")[0] || "Explorer";
  useEffect(() => {
    const t = setInterval(() => tick(new Date()), 30000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (!backend || !user) return;
    return onSnapshot(
      collection(backend.db, "users", user.uid, "items"),
      { includeMetadataChanges: true },
      (snapshot) => {
        set(snapshot.docs.map((d) => d.data() as Item));
        sync(
          snapshot.metadata.hasPendingWrites
            ? "Saving…"
            : snapshot.metadata.fromCache
              ? "Offline"
              : "Synced",
        );
      },
      () => {
        problem(
          "Unable to read your records. Check your connection and Firestore rules, then reload.",
        );
        sync("Sync error");
      },
    );
  }, [backend, user]);
  useEffect(() => {
    if (msg) {
      const t = setTimeout(() => notice(""), 4800);
      return () => clearTimeout(t);
    }
  }, [msg]);
  useEffect(() => {
    setModalNotice(null);
    if (run || account) {
      if (!modal.current?.open) modal.current?.showModal();
    } else if (modal.current?.open) modal.current.close();
  }, [run, account]);
  const dayItems = ordered(items.filter((i) => i.area === 0 && i.date === day));
  const days = week(day),
    bars = activity(items, day),
    progress = dayItems.filter(done).length,
    weeklyTotal = bars.reduce((s, b) => s + b.count, 0);
  const stat =
    area === 0
      ? dayItems
      : items.filter(
          (v) => v.area === area && (area !== 5 || days.includes(v.date)),
        );
  const records = (
    area === 0
      ? ordered(items)
      : [...items].sort((a, b) => b.updated - a.updated)
  ).filter(
    (i) =>
      i.area === area &&
      (all ||
        (area === 0
          ? i.date === day
          : area === 5
            ? days.includes(i.date)
            : true)) &&
      (filter === "All" || i.kind === filter) &&
      [i.title, i.group, i.notes, i.status, i.plan]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  async function write(records: Item[]) {
    const saved = records.map((v) => {
      const err = validate(v);
      if (err) throw Error(err);
      return {
        ...v,
        updated: Date.now(),
        completed: done(v) ? v.completed || dateKey() : "",
      };
    });
    if (backend && user) {
      if (!navigator.onLine)
        throw Error("Reconnect before saving. Your draft is still open.");
      const batch = writeBatch(backend.db);
      for (const v of saved)
        batch.set(doc(backend.db, "users", user.uid, "items", v.id), v);
      await batch.commit();
    } else {
      const next = [
        ...saved,
        ...items.filter((i) => !saved.some((v) => v.id === i.id)),
      ];
      localStorage.setItem(demoKey, JSON.stringify(next));
      set(next);
    }
  }
  async function setProjectStatus(expected: Item, status: "Open"|"In progress"|"Done") {
    if (backend && user) {
      if (!navigator.onLine || state !== "Synced" || backend.auth.currentUser?.uid !== user.uid)
        throw Error("Wait for your signed-in workspace to sync.");
      const ref=doc(backend.db,"users",user.uid,"items",expected.id);
      await runTransaction(backend.db,async transaction=>{
        const snapshot=await transaction.get(ref);
        if (backend.auth.currentUser?.uid !== user.uid) throw Error("The active account changed.");
        const updated=projectStatusChange(snapshot.exists()?snapshot.data() as Item:undefined,expected,status);
        const err=validate(updated);
        if (err) throw Error(err);
        transaction.update(ref,{status:updated.status,updated:updated.updated,completed:updated.completed});
      });
    } else {
      const raw=localStorage.getItem(demoKey);
      const current=raw===null?items:parseStoredWorkspaceRecords(raw);
      const updated=projectStatusChange(current.find(i=>i.id===expected.id),expected,status);
      const err=validate(updated);
      if (err) throw Error(err);
      const next=current.map(i=>i.id===updated.id?updated:i);
      localStorage.setItem(demoKey,JSON.stringify(next));
      set(next);
    }
  }
  async function restoreWorkspace(incoming: Item[]) {
    wait(true);
    try {
      if (backend && user) {
        if (!navigator.onLine || state !== "Synced")
          throw Error("Wait until the signed-in workspace is synced before restoring.");
        if (backend.auth.currentUser?.uid !== user.uid)
          throw Error("The active account changed. Open the backup again in your account.");
        const copies = freshWorkspaceCopies(incoming, items);
        if (!copies.length) return 0;
        const ref = (id: string) => doc(backend.db, "users", user.uid, "items", id);
        // Read all fresh IDs first, then atomically create only if none already exist.
        await runTransaction(backend.db, transaction => stageFreshWorkspaceCopies(
          copies,
          () => backend.auth.currentUser?.uid === user.uid,
          async id => (await transaction.get(ref(id))).exists(),
          item => transaction.set(ref(item.id), item),
        ));
        return copies.length;
      }
      // Read the latest demo snapshot, not a possibly stale render's state.
      // Invalid stored data must not be overwritten by a backup import.
      const raw = localStorage.getItem(demoKey);
      const current = raw === null ? items : parseStoredWorkspaceRecords(raw);
      const copies = freshWorkspaceCopies(incoming, current);
      if (!copies.length) return 0;
      const next = [...copies, ...current];
      localStorage.setItem(demoKey, JSON.stringify(next));
      set(next);
      return copies.length;
    } finally { wait(false); }
  }
  async function remove(i: Item) {
    if (backend && user && !navigator.onLine)
      throw Error("Reconnect before deleting a record.");
    if (backend && user)
      await deleteDoc(doc(backend.db, "users", user.uid, "items", i.id));
    else {
      const next = items.filter((v) => v.id !== i.id);
      localStorage.setItem(demoKey, JSON.stringify(next));
      set(next);
    }
  }
  async function perform(fn: () => Promise<void>) {
    try {
      await fn();
    } catch (e) {
      notice((e as Error).message);
    }
  }
  function navigate(n: number) {
    setChatHome(false);
    setToolsOpen(true);
    choose(n);
    search("");
    kind("All");
    nav(false);
    showAll(false);
    go(dateKey());
    window.scrollTo(0, 0);
  }
  function showChat() {
    setChatHome(true);
    nav(false);
    window.scrollTo(0, 0);
  }
  function toAssistant(text: string) {
    compose(text.slice(0, 3200));
    showChat();
    requestAnimationFrame(() => {
      document
        .querySelector<HTMLTextAreaElement>(".ask textarea")
        ?.focus({ preventScroll: true });
    });
  }
  function toggle(i: Item) {
    void perform(() =>
      write([
        {
          ...i,
          status: done(i)
            ? statuses(i.kind)[0]
            : i.kind === "Bug"
              ? "Resolved"
              : "Done",
        },
      ]),
    );
  }
  function add(k = filter === "All" ? kinds[area][0] : filter) {
    open(blank(area, selected, k));
  }
  return (
    <main className="workspace">
      {menu && (
        <button
          aria-label="Close navigation"
          className="scrim"
          onClick={() => nav(false)}
        />
      )}
      <aside className={"sidebar " + (menu ? "open" : "")}>
        <div className="brand">
          <img src="/alpha.svg" alt="" />
          The Alpha Ai
          <button
            className="mobile"
            onClick={() => nav(false)}
            aria-label="Close menu"
          >
            <X />
          </button>
        </div>
        <nav className="chat-navigation" aria-label="Assistant navigation">
          <button
            aria-current={chatHome ? "page" : undefined}
            onClick={showChat}
          >
            <MessageCircle /> Chat
          </button>
          <button
            aria-expanded={toolsOpen}
            onClick={() => setToolsOpen(!toolsOpen)}
          >
            <ChevronDown className={toolsOpen ? "disclosure-open" : ""} />{" "}
            Workspaces
          </button>
          {toolsOpen &&
            areas.map((a, n) => {
              const Icon = icons[n];
              return (
                <button
                  key={a}
                  aria-current={!chatHome && area === n ? "page" : undefined}
                  onClick={() => navigate(n)}
                >
                  <Icon />
                  {a}
                </button>
              );
            })}
        </nav>
        <div className="grow" />
        <button
          className="account"
          onClick={() => {
            profile(true);
            nav(false);
          }}
        >
          <span className="avatar">{name[0].toUpperCase()}</span>
          <span>
            <strong>{name}</strong>
            <small>{user ? state : "Local demo"}</small>
          </span>
          <Settings2 />
        </button>
        <button
          onClick={() => {
            career.leave();
            exit();
          }}
        >
          <LogOut />
          {user ? "Sign out" : "Exit demo"}
        </button>
      </aside>
      <div className={"main " + (chatHome ? "chat-home" : "")}>
        <header>
          <div className="tools">
            <button
              className="mobile"
              onClick={() => nav(true)}
              aria-label="Open menu"
            >
              <Menu />
            </button>
            <div className="eyebrow">
              {chatHome ? "Conversation" : `0${area + 1} / ${areas[area]}`}
            </div>
          </div>
          <div className="tools">
            <span className="today">
              <CalendarDays />
              {label(today)}
            </span>
            <button
              className="mobile"
              aria-label="Open assistant"
              onClick={() => toAssistant(draft)}
            >
              <AudioLines />
            </button>
          </div>
        </header>
        {error && <p className="error">{error}</p>}
        {!chatHome && (
          <div className="row title">
            <div>
              <h1>
                {area === 0
                  ? "Good " +
                    (now.getHours() < 12
                      ? "morning"
                      : now.getHours() < 17
                        ? "afternoon"
                        : "evening") +
                    ", " +
                    name.split(" ")[0]
                  : areas[area]}
              </h1>
              <p>{descriptions[area]}</p>
            </div>
            <button className="primary" onClick={() => add()}>
              <Plus />
              Add {(filter === "All" ? kinds[area][0] : filter).toLowerCase()}
            </button>
          </div>
        )}
        <div className={"layout " + (chatHome ? "chat-layout" : "")}>
          {!chatHome && (
            <section className="content">
              {area === 3 && <AutomationPanel key={user?.uid ?? "demo"} user={user} />}
              {area === 4 && (
                <CareerPanel
                  career={career}
                  items={items}
                  open={open}
                  discuss={toAssistant}
                />
              )}
              {area === 0 && career.state?.latest && (
                <div className="card row careers">
                  <div>
                    <h3>
                      Career Hub · {career.state.latest.matches.length} matches
                    </h3>
                    <small>
                      Last search{" "}
                      {new Date(career.state.latest.at).toLocaleString()}
                    </small>
                  </div>
                  <button className="link" onClick={() => navigate(4)}>
                    View results
                  </button>
                </div>
              )}
              {area === 0 ? (
                <div className="metrics">
                  {(
                    [
                      [
                        progress + "/" + dayItems.length,
                        "Completed",
                        CheckCircle2,
                      ],
                      [
                        dayItems.filter(
                          (i) => i.priority === "High" && !done(i),
                        ).length,
                        "High priority",
                        Flag,
                        MessageCircle,
                        ChevronDown,
                      ],
                      [
                        dayItems.filter((i) => i.start).length,
                        "Time blocks",
                        Clock3,
                      ],
                    ] as const
                  ).map(([num, title, Icon]) => (
                    <div className="card metric" key={title}>
                      <Icon />
                      <strong>{num}</strong>
                      <small>{title}</small>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="card types">
                  <div className="row">
                    <h2>Quick create</h2>
                    <span>
                      {stat.length}{" "}
                      {area === 5
                        ? "this week"
                        : stat.length === 1
                          ? "record"
                          : "records"}
                    </span>
                  </div>
                  <div className="quick">
                    {kinds[area].map((k) => (
                      <button onClick={() => add(k)} key={k}>
                        <Plus />
                        {k}
                      </button>
                    ))}
                  </div>
                  {(area === 2 || area === 3) && (
                    <form
                      className="repo"
                      onSubmit={(e) => {
                        e.preventDefault();
                        wait(true);
                        void perform(async () => {
                          open(await fetchProject(repo));
                          path("");
                        }).finally(() => wait(false));
                      }}
                    >
                      <input
                        aria-label="Public GitHub repository"
                        placeholder="GitHub owner/repository"
                        value={repo}
                        required
                        onChange={(e) => path(e.target.value)}
                      />
                      <button className="secondary" disabled={loading}>
                        {loading ? "Loading…" : "Import project"}
                      </button>
                    </form>
                  )}
                </div>
              )}
              {(area === 0 || area === 5) && (
                <div className="card dates">
                  <div className="row">
                    <h2>
                      {area === 5
                        ? "Week of " + label(days[0])
                        : day === today
                          ? "Today’s plan"
                          : label(day)}
                    </h2>
                    <div className="tools">
                      <button
                        aria-label="Previous week"
                        onClick={() => go(move(day, -7))}
                      >
                        <ChevronLeft />
                      </button>
                      <button
                        onClick={() => {
                          go(today);
                          showAll(false);
                        }}
                      >
                        Today
                      </button>
                      <button
                        aria-label="Next week"
                        onClick={() => go(move(day, 7))}
                      >
                        <ChevronRight />
                      </button>
                    </div>
                  </div>
                  {area === 0 ? (
                    <div className="week">
                      {days.map((d, n) => (
                        <button
                          className={d === day && !all ? "selected" : ""}
                          key={d}
                          onClick={() => {
                            go(d);
                            showAll(false);
                          }}
                        >
                          <small>
                            {"Mon Tue Wed Thu Fri Sat Sun".split(" ")[n]}
                          </small>
                          <b>{Number(d.slice(-2))}</b>
                          <i
                            className={
                              items.some(
                                (v) => v.area === 0 && v.date === d && !done(v),
                              )
                                ? "dot"
                                : ""
                            }
                          />
                        </button>
                      ))}
                    </div>
                  ) : (
                    <>
                      <p>
                        {weeklyTotal} daily{" "}
                        {weeklyTotal === 1 ? "item" : "items"}
                        completed this week
                      </p>
                      <div className="bars">
                        {bars.map((b, i) => (
                          <div key={b.date}>
                            {b.count}
                            <i
                              style={{
                                height:
                                  4 +
                                  (76 * b.count) /
                                    Math.max(1, ...bars.map((b) => b.count)),
                              }}
                            />
                            <small>
                              {"Mon Tue Wed Thu Fri Sat Sun".split(" ")[i]}
                            </small>
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              )}
              <article className="card list">
                <div className="row">
                  <h2>
                    {
                      [
                        "Agenda",
                        "Study library",
                        "Project records",
                        "Workflows and tools",
                        "Career records",
                        "Reviews and goals",
                      ][area]
                    }{" "}
                    <small>{records.length}</small>
                  </h2>
                  {(area === 0 || area === 5) && (
                    <button className="link" onClick={() => showAll(!all)}>
                      {all ? "Selected period" : "All dates"}
                    </button>
                  )}
                </div>
                <div className="filters">
                  <div>
                    <Search />
                    <input
                      aria-label="Search records"
                      value={query}
                      placeholder="Search records"
                      onChange={(e) => search(e.target.value)}
                    />
                  </div>
                  <select
                    aria-label="Filter type"
                    value={filter}
                    onChange={(e) => kind(e.target.value)}
                  >
                    <option value="All">All types</option>
                    {kinds[area].map((k) => (
                      <option key={k}>{k}</option>
                    ))}
                  </select>
                </div>
                {!records.length && (
                  <div className="empty">
                    <BookOpen />
                    <h3>
                      {query || filter !== "All"
                        ? "No matching records"
                        : "Nothing here yet"}
                    </h3>
                    <button
                      className="link"
                      onClick={() => {
                        if (query || filter !== "All") {
                          search("");
                          kind("All");
                        } else add();
                      }}
                    >
                      {query || filter !== "All"
                        ? "Reset filters"
                        : "Create your first " + kinds[area][0].toLowerCase()}
                    </button>
                  </div>
                )}
                {records.map((v) => (
                  <div key={v.id} className="record">
                    <div className="line">
                      {statuses(v.kind).includes("Done") || v.kind === "Bug" ? (
                        <button
                          className="checkbox"
                          aria-label={"Complete " + v.title}
                          aria-pressed={done(v)}
                          onClick={() => toggle(v)}
                        >
                          {done(v) && <Check />}
                        </button>
                      ) : null}
                      <button
                        className={"recordName " + (done(v) ? "finished" : "")}
                        onClick={() => open(v)}
                      >
                        <strong>{v.title}</strong>
                        <small>
                          {[
                            v.start && v.start + " – " + v.finish,
                            (all || area !== 0) && label(v.date),
                            area !== 0 && v.kind,
                            v.group,
                            area !== 0 && v.status,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </small>
                      </button>
                      <small className={"badge " + v.priority}>
                        {v.priority}
                      </small>
                      <button
                        aria-label={"Edit " + v.title}
                        onClick={() => open(v)}
                      >
                        <Pencil />
                      </button>
                    </div>
                    {area !== 0 && v.notes && (
                      <p className="excerpt">{v.notes}</p>
                    )}
                    {area === 5 && (
                      <div>
                        <p>
                          {v.actual} of {v.target}{" "}
                          {v.target > 0 &&
                            " · " +
                              Math.round((100 * v.actual) / v.target) +
                              "%"}
                        </p>
                        <p>{v.plan}</p>
                      </div>
                    )}
                    {area !== 0 && (
                      <div className="inline">
                        {v.link && safeLink(v.link) && (
                          <a target="_blank" rel="noreferrer" href={v.link}>
                            Open link <ArrowUpRight />
                          </a>
                        )}
                        {v.kind === "Task workflow" && (
                          <button onClick={() => setRun(v)}>
                            <Play />
                            Run workflow
                          </button>
                        )}
                        {v.kind === "Script" && (
                          <button
                            onClick={() =>
                              perform(async () => {
                                await navigator.clipboard.writeText(v.notes);
                                notice("Script copied.");
                              })
                            }
                          >
                            <Copy />
                            Copy
                          </button>
                        )}
                        {["CV", "Script", "Note", "Weekly review"].includes(
                          v.kind,
                        ) && (
                          <button
                            onClick={() =>
                              download(
                                v.kind + ".txt",
                                [v.title, v.notes, v.plan]
                                  .filter(Boolean)
                                  .join("\n\n"),
                              )
                            }
                          >
                            <Download />
                            Text
                          </button>
                        )}
                        <button
                          onClick={() =>
                            toAssistant(
                              v.kind === "AI workflow"
                                ? v.notes
                                : prompts[v.area] +
                                    "\n" +
                                    [
                                      v.title,
                                      v.notes,
                                      v.plan,
                                      v.target ? v.actual + "/" + v.target : "",
                                    ]
                                      .filter(Boolean)
                                      .join("\n"),
                            )
                          }
                        >
                          <AudioLines />
                          Ask Alpha
                        </button>
                        <button
                          onClick={() =>
                            open({
                              ...blank(0),
                              title: v.title,
                              group: v.group,
                              link: v.link,
                              priority: v.priority,
                            })
                          }
                        >
                          Plan task
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </article>
            </section>
          )}
          <Assistant
            backend={backend}
            chatHome={chatHome}
            careerReply={careerReply}
            {...{ area, items, write, setProjectStatus, draft, compose }}
            uid={user?.uid || "demo"}
            newItem={open}
          />
        </div>
      </div>
      {edit && (
        <Editor
          item={edit}
          existing={items.some((i) => i.id === edit.id)}
          close={() => open(null)}
          save={async (v) => {
            await write([v]);
            if (v.area !== area) navigate(v.area);
            search("");
            kind("All");
            if (v.area === 0 || v.area === 5) {
              go(v.date);
              showAll(false);
            }
            notice("Saved " + v.kind.toLowerCase() + ".");
          }}
          remove={async () => {
            await remove(edit);
            notice("Record deleted.");
          }}
        />
      )}
      <dialog
        ref={modal}
        aria-labelledby="workspace-dialog-title"
        onCancel={(event) => {
          event.preventDefault();
          if (loading) return;
          setRun(null);
          profile(false);
        }}
      >
        <div className="row">
          <h2 id="workspace-dialog-title">
            {run ? "Create today’s tasks" : "Workspace settings"}
          </h2>
          <button
            aria-label="Close"
            disabled={loading}
            onClick={() => {
              setRun(null);
              profile(false);
            }}
          >
            <X />
          </button>
        </div>
        {run ? (
          <>
            <p>
              Each nonempty line creates one task. Running this again creates
              another set.
            </p>
            <pre>{run.notes}</pre>
            <div className="confirmation-actions">
              <button
                type="button"
                className="secondary"
                disabled={loading}
                onClick={() => setRun(null)}
              >
                Cancel
              </button>
              <button
                disabled={loading}
                className="primary"
                onClick={async () => {
                  wait(true);
                  setModalNotice(null);
                  try {
                    await write(workflow(run, today));
                    setRun(null);
                    navigate(0);
                    notice("Tasks created.");
                  } catch (e) {
                    setModalNotice({ text: (e as Error).message, error: true });
                  } finally {
                    wait(false);
                  }
                }}
              >
                {loading ? "Creating…" : "Create tasks"}
              </button>
            </div>
          </>
        ) : (
          account && (
            <>
              <p>
                {user?.email || "Local demo"} · {state}
              </p>
              {user && !user.emailVerified && (
                <button
                  className="secondary"
                  disabled={loading}
                  onClick={async () => {
                    wait(true);
                    setModalNotice(null);
                    try {
                      await sendEmailVerification(user);
                      setModalNotice({
                        text: "Verification email sent. Check your inbox.",
                        error: false,
                      });
                    } catch {
                      setModalNotice({
                        text: "Could not send verification. Try again later.",
                        error: true,
                      });
                    } finally {
                      wait(false);
                    }
                  }}
                >
                  Send verification email
                </button>
              )}
              <WorkspaceBackupPanel
                items={items}
                disabled={loading || (Boolean(user) && state !== "Synced")}
                destination={user ? "Your signed-in workspace" : "This local demo"}
                download={download}
                restore={restoreWorkspace}
              />
              <p>
                Workspace backups exclude chat history and private memory.
                Timers require an open tab.
              </p>
            </>
          )
        )}
        {modalNotice && (
          <p
            className={modalNotice.error ? "error" : "hint"}
            role={modalNotice.error ? "alert" : "status"}
          >
            {modalNotice.text}
          </p>
        )}
      </dialog>
      {msg && (
        <div role="status" className="toast">
          {msg}
        </div>
      )}
    </main>
  );
}
