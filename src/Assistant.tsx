import { useEffect, useState, useRef } from "react";
import {
  Volume2,
  Mic,
  Send,
  Settings2,
  Square,
  Timer,
  X,
  History,
  Trash2,
} from "lucide-react";
import {
  careerIntent,
  shouldSpeak,
  type Mode,
  type Intent,
} from "./conversation";
import Core from "./Core";
import type { Backend } from "./firebase";
import { useChatHistory } from "./useChatHistory";
import { createVoiceTurn, type Recognition } from "./voiceTurn";
import { createTimerAlert } from "./timerAlert";
import { command, duration } from "./local";
import { type Engine, loadEngine } from "./ai";
import {
  type Item,
  blank,
  done,
  ordered,
  dateKey,
  hasKey,
  summary,
  prompts,
  kinds,
} from "./model";
type Win = Window & {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};
export default function Assistant({
  backend,
  chatHome,
  area,
  items,
  write,
  draft,
  compose,
  uid,
  careerReply,
  newItem,
}: {
  backend: Backend | null;
  chatHome: boolean;
  area: number;
  items: Item[];
  write: (records: Item[]) => Promise<void>;
  draft: string;
  compose: (v: string) => void;
  uid: string;
  careerReply: (intent: Intent) => Promise<string>;
  newItem: (i: Item) => void;
}) {
  const [busy, wait] = useState(false),
    [mic, listen] = useState(false),
    [mode, setMode] = useState<Mode>(() => {
      const saved = localStorage.getItem("reply." + uid);
      return saved === "voice" || saved === "text" ? saved : "auto";
    }),
    [talk, speaking] = useState(false);
  const [engine, setEngine] = useState<Engine | null>(null),
    [settings, show] = useState(false),
    [notice, tip] = useState(""),
    [history, expand] = useState(false);
  const { messages, status: historyStatus, append, clear } = useChatHistory(backend, uid);
  const transcript = useRef<HTMLDivElement>(null);
  useEffect(() => { if (chatHome && transcript.current) transcript.current.scrollTop = transcript.current.scrollHeight; }, [messages.length, messages.at(-1)?.id, chatHome]);
  const [now, time] = useState(Date.now()),
    [end, setEnd] = useState(() =>
      Number(localStorage.getItem("timer." + uid) || 0),
    );
  const [alarm, setAlarm] = useState(false);
  const [alarmSound, setAlarmSound] = useState(false);
  const spokenDraft = useRef("");
  const voiceTurn = useRef<ReturnType<typeof createVoiceTurn> | null>(null),
    timerAlert = useRef(createTimerAlert()),
    lastAlert = useRef(0),
    inFlight = useRef(false),
    llm = useRef<Engine | null>(null),
    mounted = useRef(true);
  function stop() {
    window.speechSynthesis?.cancel();
    speaking(false);
    const turn = voiceTurn.current;
    voiceTurn.current = null;
    turn?.cancel();
    listen(false);
  }
  function dismissAlarm() {
    timerAlert.current.stop();
    setAlarm(false);
    setAlarmSound(false);
    tip("Timer alarm stopped.");
  }
  function say(answer: string) {
    stop();
    if (
      !window.speechSynthesis ||
      typeof SpeechSynthesisUtterance === "undefined"
    ) {
      tip("Speech is unavailable on this device.");
      return;
    }
    const u = new SpeechSynthesisUtterance(answer.slice(0, 1200));
    u.onend = () => speaking(false);
    u.onerror = (e) => {
      speaking(false);
      if (e.error !== "canceled" && e.error !== "interrupted")
        tip("Speech unavailable. Your answer is shown in text.");
    };
    speaking(true);
    try {
      speechSynthesis.speak(u);
    } catch {
      speaking(false);
      tip("Use the text reply. Speech could not start.");
    }
  }
  useEffect(
    () => () => {
      mounted.current = false;
      stop();
      llm.current?.close();
      timerAlert.current.close();
    },
    [],
  );
  useEffect(() => {
    localStorage.setItem("timer." + uid, String(end));
    if (!end) return;
    const tick = setInterval(() => {
      time(Date.now());
      if (Date.now() >= end && lastAlert.current !== end) {
        lastAlert.current = end;
        setEnd(0);
        setAlarm(true);
        setAlarmSound(timerAlert.current.play());
        tip("");
      }
    }, 500);
    return () => clearInterval(tick);
  }, [end, uid]);
  useEffect(() => {
    if (!end && !alarm) return;
    // Restored timers need a fresh gesture if the browser suspended audio.
    const prime = () => timerAlert.current.prime();
    window.addEventListener("pointerdown", prime);
    window.addEventListener("keydown", prime);
    return () => {
      window.removeEventListener("pointerdown", prime);
      window.removeEventListener("keydown", prime);
    };
  }, [end, alarm]);
  async function enable(native: boolean) {
    wait(true);
    tip("Preparing model…");
    try {
      const e = await loadEngine(native, tip);
      if (!mounted.current) {
        e.close();
        return;
      }
      llm.current = e;
      setEngine(e);
      show(false);
      tip("On-device AI is ready.");
    } catch (err) {
      tip((err as Error).message + " Local commands still work.");
    } finally {
      wait(false);
    }
  }
  async function ask(value: string, spoken = false) {
    const q = value.trim();
    if (!q || busy || inFlight.current) return;
    if (hasKey(q)) {
      tip("Remove credentials before asking.");
      return;
    }
    timerAlert.current.prime();
    inFlight.current = true;
    stop();
    tip("");
    wait(true);
    let a = "";
    try {
      const today = dateKey(),
        tasks = ordered(items.filter((i) => i.area === 0 && i.date === today));
      const result = command(
        q,
        tasks.map((i) => ({ name: i.title, done: done(i) })),
        end,
        new Date(),
        alarm,
      );
      const add = q.match(
        /^add (topic|note|exercise|concept|project|milestone|bug|script|job application|freelance opportunity|outcome|weekly review|improvement plan)[: ]+(.+)$/i,
      );
      const intent = careerIntent(q);
      if (intent && (intent !== "why" || area === 4))
        a = await careerReply(intent);
      else if (add) {
        const area = kinds.findIndex((ks) =>
          ks.some((k) => k.toLowerCase() === add[1].toLowerCase()),
        );
        const kind = kinds[area].find(
          (k) => k.toLowerCase() === add[1].toLowerCase(),
        )!;
        await write([{ ...blank(area, today, kind), title: add[2] }]);
        a = "Saved " + kind.toLowerCase() + ": " + add[2];
      } else if (result) {
        if (result.end !== undefined) {
          time(Date.now());
          setEnd(result.end);
          if (result.end === 0 && alarm) dismissAlarm();
        }
        if (result.tasks) {
          const updates = result.tasks.flatMap((t, i) =>
            !tasks[i]
              ? [{ ...blank(0), title: t.name }]
              : t.done !== done(tasks[i])
                ? [{ ...tasks[i], status: "Done" }]
                : [],
          );
          if (updates.length) await write(updates);
        }
        a = result.answer;
      } else if (/^summari[sz]e( this)?( workspace| section)?[.!]?$/i.test(q))
        a = summary(items, area, today);
      else if (engine) {
        const previous = messages
          .slice(-2)
          .map((m) => m.q + "\n" + m.a)
          .join("\n")
          .slice(-850);
        a = await engine.ask(
          (previous ? "Earlier messages:\n" + previous + "\n" : "") +
            "Current request: " +
            q.slice(0, 3200),
        );
      } else {
        show(true);
        tip("Enable a free local model for this question, then send it again.");
        return;
      }
      if (intent && window.matchMedia?.("(max-width: 850px)").matches) {
        document
          .querySelector("#assistant")
          ?.scrollIntoView({ block: "start" });
      }
      await append(q, a);
      compose("");
      expand(false);
      spokenDraft.current = "";
      if (mounted.current && shouldSpeak(mode, spoken)) say(a);
      show(false);
    } catch (e) {
      tip((e as Error).message);
    } finally {
      inFlight.current = false;
      wait(false);
    }
  }
  const askLatest = useRef(ask);
  askLatest.current = ask;
  async function clearChat() {
    if (busy || !window.confirm("Clear all saved conversation history?")) return;
    stop();
    wait(true);
    try {
      await clear();
      llm.current?.close();
      llm.current = null;
      setEngine(null);
      expand(false);
      tip("Conversation history cleared and model unloaded.");
    } catch (err) {
      tip((err as Error).message);
    } finally {
      wait(false);
    }
  }
  function toggle() {
    if (mic) {
      stop();
      tip("Voice input stopped. You can edit or send the draft.");
      return;
    }
    if (busy || inFlight.current) return;
    if (talk) stop(); // Allow a new microphone turn to interrupt spoken playback.
    const w = window as Win;
    const R = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!R) {
      tip("Speech input unavailable. Type below instead.");
      return;
    }
    timerAlert.current.prime();
    try {
      const turn = createVoiceTurn(new R(), {
        draft(text) {
          spokenDraft.current = text;
          compose(text);
        },
        ended() {
          voiceTurn.current = null;
          listen(false);
          tip("Voice input ended. Edit or send the draft if needed.");
        },
        submit(text) {
          tip("");
          void askLatest.current(text, true);
        },
        error() {
          tip("Voice input interrupted. Check your microphone or edit the draft.");
        },
      });
      voiceTurn.current = turn;
      listen(true);
      tip("Listening… pause to send automatically. Tap Stop to cancel.");
      turn.start();
    } catch {
      listen(false);
      tip("Microphone unavailable.");
    }
  }
  const last = messages.at(-1);
  return (
    <aside id="assistant" className={"assistant card " + (chatHome ? "conversation" : "")}>
      <div className="row">
        <strong>Alpha assistant</strong>
        <div className="tools">
          <button
            title={chatHome ? "Clear conversation" : "Conversation history"}
            aria-label={chatHome ? "Clear conversation" : "Conversation history"}
            disabled={busy}
            onClick={() => chatHome ? void clearChat() : expand(!history)}
          >
            {chatHome ? <Trash2 /> : <History />}
          </button>
          <button
            title="On-device AI"
            aria-label="On-device AI"
            onClick={() => show(!settings)}
          >
            <Settings2 />
          </button>
        </div>
      </div>
      {chatHome && <small className="history-status" role="status">{historyStatus}</small>}
      <label className="replyMode">
        Replies
        <select
          value={mode}
          disabled={busy}
          onChange={(e) => {
            stop();
            const next = e.target.value as Mode;
            setMode(next);
            localStorage.setItem("reply." + uid, next);
          }}
        >
          <option value="auto">Match input</option>
          <option value="text">Text only</option>
          <option value="voice">Always speak</option>
        </select>
      </label>
      {(chatHome || !settings) && (
        <button
          className={"orb " + (last ? "small" : "")}
          disabled={busy}
          onClick={toggle}
          aria-label={mic ? "Stop voice input" : talk ? "Interrupt and speak" : "Voice input"}
        >
          <Core active={mic || talk || busy} />
        </button>
      )}
      <button className="state" onClick={() => show(!settings)}>
        {mic
          ? "Listening"
          : talk
            ? "Speaking"
            : busy
              ? "Working"
              : engine
                ? "On-device AI"
                : "Local commands"}
      </button>
      {settings && (
        <section className="setup">
          <h3>Free on-device AI</h3>
          {engine ? (
            <button
              className="secondary"
              disabled={busy}
              onClick={() => {
                engine.close();
                setEngine(null);
                llm.current = null;
                tip("");
              }}
            >
              Unload model
            </button>
          ) : (
            <>
              <p>
                Use your browser’s model or download Qwen 2.5 (1.5B) for WebGPU.
                Both options may use over 1 GB of data and storage. No API key
                required.
              </p>
              <button
                className="primary full"
                disabled={busy}
                onClick={() => enable(true)}
              >
                Use browser AI
              </button>
              <button
                className="secondary full"
                disabled={busy}
                onClick={() => enable(false)}
              >
                Load Qwen locally
              </button>
            </>
          )}
          <p>
            Speech may use your browser’s online service. Pause after speaking to send automatically. Tap Stop to cancel; typing remains available.
          </p>
          <button className="link" onClick={() => show(false)}>
            Back to chat
          </button>
        </section>
      )}
      {notice && (
        <p className="hint" role="status">
          {notice}
        </p>
      )}
      {alarm && (
        <div className="timer-alarm" role="alert">
          <Timer />
          <div><strong>Time’s up!</strong><small>{alarmSound ? "Alarm rings until you stop it." : "Sound is unavailable. Acknowledge the timer."}</small></div>
          <button type="button" className="primary" onClick={dismissAlarm}>Stop alarm</button>
        </div>
      )}
      {end > 0 && (
        <div className="countdown">
          <Timer />
          {duration(end - now)}
          <button aria-label="Stop timer" onClick={() => setEnd(0)}>
            <X />
          </button>
        </div>
      )}
      {!settings &&
        (last ? (
          <div className="answers" ref={transcript} role="log" aria-label="Conversation history" tabIndex={0} aria-live="polite">
            {(chatHome ? messages : history ? messages.slice().reverse() : [last]).map((m) => (
              <section key={m.id}>
                <b className="user-message">{m.q}</b>
                <p className="alpha-message">{m.a}</p>
                <button
                  className="link"
                  disabled={busy}
                  onClick={() => (talk ? stop() : say(m.a))}
                >
                  <Volume2 />
                  {talk ? "Stop" : "Read aloud"}
                </button>
                <button
                  className="link"
                  onClick={() =>
                    newItem({
                      ...blank(1, dateKey(), "Note"),
                      title: m.q.slice(0, 140),
                      notes: m.a.slice(0, 24000),
                    })
                  }
                >
                  Save as note
                </button>
              </section>
            ))}
            {history && !chatHome && (
              <button
                className="link"
                disabled={busy}
                onClick={() => void clearChat()}
              >
                Clear conversation history
              </button>
            )}
          </div>
        ) : (
          <>
            <h2>What are we working on today?</h2>
            <p>
              Ask a question, plan your day or explore an idea. Speak and pause to send, or type below.
            </p>
          </>
        ))}
      <form
        className="ask"
        onSubmit={(e) => {
          e.preventDefault();
          ask(draft, draft.trim() === spokenDraft.current);
        }}
      >
        <button
          type="button"
          aria-label={mic ? "Stop microphone" : talk ? "Interrupt and speak" : "Microphone"}
          disabled={busy}
          onClick={toggle}
        >
          {mic || talk ? <Square /> : <Mic />}
        </button>
        <textarea
          rows={draft.length > 60 ? 4 : 1}
          aria-label="Ask Alpha"
          maxLength={3200}
          disabled={busy}
          value={draft}
          placeholder="Ask Alpha…"
          onChange={(e) => {
            if (voiceTurn.current) stop();
            spokenDraft.current = "";
            compose(e.target.value);
          }}
          onKeyDown={(e) => {
            if (
              e.key === "Enter" &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing
            ) {
              e.preventDefault();
              ask(draft, draft.trim() === spokenDraft.current);
            }
          }}
        />
        <button
          className="primary"
          aria-label="Send"
          disabled={!draft.trim() || busy}
        >
          <Send />
        </button>
      </form>
      <div className="quick">
        <button
          disabled={busy}
          onClick={() =>
            ask(area === 0 ? "Daily briefing" : "Summarise this section")
          }
        >
          {area === 0 ? "Daily briefing" : "Summarise"}
        </button>
        <button
          disabled={busy}
          onClick={() => ask(alarm ? "stop alarm" : end ? "cancel timer" : "start a 25 minute timer")}
        >
          {alarm ? "Stop alarm" : end ? "Cancel timer" : "Focus 25 min"}
        </button>
        <button
          disabled={busy}
          onClick={() =>
            compose(
              prompts[area] +
                "\n" +
                summary(items, area, dateKey()).slice(0, 2200),
            )
          }
        >
          Draft prompt
        </button>
      </div>
    </aside>
  );
}
