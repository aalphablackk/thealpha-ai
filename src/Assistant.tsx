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
  Phone,
  PhoneOff,
  MicOff,
  AudioLines,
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
import { createVoiceTurn } from "./voiceTurn";
import { createCallLifecycle } from "./callLifecycle";
import {
  callShareIntent,
  isEndCallIntent,
  retainCallTurn,
} from "./callConversation";
import { preferredVoice } from "./voicePreference";
import { listenForInterruption } from "./voiceActivity";
import { recentTurns, type ChatTurn } from "./chatHistory";
import { useConfirmation } from "./useConfirmation";
import { speechChunks } from "./speechChunks";
import { startWakeListener, type RecognitionConstructor } from "./wakeWord";
import {
  askProvider,
  getProviders,
  modelHistory,
  type ProviderOption,
} from "./modelClient";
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
  SpeechRecognition?: RecognitionConstructor;
  webkitSpeechRecognition?: RecognitionConstructor;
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
  const confirmation = useConfirmation();
  const settingsButton = useRef<HTMLButtonElement>(null);
  const draftLatest = useRef(draft);
  draftLatest.current = draft;
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [voiceURI, setVoiceURI] = useState(
    () => localStorage.getItem("voice." + uid) ?? "",
  );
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
  const [providers, setProviders] = useState<ProviderOption[]>([]);
  const [providerStatus, setProviderStatus] = useState(
    "Checking configured providers…",
  );
  const [provider, setProvider] = useState("");
  const [cloud, setCloud] = useState<AbortController | null>(null);
  const [partial, setPartial] = useState<{ q: string; a: string } | null>(null);
  const [call, setCall] = useState(false);
  const [callMuted, setCallMuted] = useState(false);
  const [typingPaused, setTypingPaused] = useState(false);
  const typingPause = useRef(false);
  const [handsFree, setHandsFree] = useState(false);
  const [bargeStatus, setBargeStatus] = useState("");
  const bargeControl = useRef<AbortController | null>(null);
  const callTurns = useRef<ChatTurn[]>([]);
  const sharedCallTurns = useRef(new Set<string>());
  const lastCallAnswer = useRef<{ id: string; a: string } | null>(null);
  const currentQuestion = useRef("");
  const keepCallAfterCancel = useRef(false);
  const interruptedQuestion = useRef("");
  const [wake, setWake] = useState(false);
  const speechGeneration = useRef(0);
  const modelRequest = useRef<AbortController | null>(null);
  const restartAfterInterrupt = useRef(false);
  const wakeRequest = useRef<AbortController | null>(null);
  const localCall = useRef(false);
  const listenLatest = useRef<() => void>(() => {});
  const callLifeRef = useRef<ReturnType<typeof createCallLifecycle> | null>(
    null,
  );
  if (!callLifeRef.current)
    callLifeRef.current = createCallLifecycle(
      () => listenLatest.current(),
      (active) => {
        setCall(active);
        if (!active) {
          callTurns.current = [];
          sharedCallTurns.current.clear();
          lastCallAnswer.current = null;
          interruptedQuestion.current = "";
          typingPause.current = false;
          setTypingPaused(false);
          setHandsFree(false);
          setBargeStatus("");
          bargeControl.current?.abort();
          bargeControl.current = null;
        }
      },
    );
  const callLife = callLifeRef.current;
  const {
    messages,
    status: historyStatus,
    append,
    clear,
  } = useChatHistory(backend, uid);
  const transcript = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (chatHome && transcript.current)
      transcript.current.scrollTop = transcript.current.scrollHeight;
  }, [messages.length, messages.at(-1)?.id, chatHome, partial?.a]);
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
  function stopWake() {
    const current = wakeRequest.current;
    wakeRequest.current = null;
    current?.abort();
    setWake(false);
  }
  function stopBarge() {
    bargeControl.current?.abort();
    bargeControl.current = null;
  }
  function stop() {
    stopBarge();
    speechGeneration.current++;
    window.speechSynthesis?.cancel();
    speaking(false);
    const turn = voiceTurn.current;
    voiceTurn.current = null;
    turn?.cancel();
    listen(false);
  }
  function endCall(message = "Call ended. Your microphone is off.") {
    callLife.end();
    setCallMuted(false);
    interruptedQuestion.current = "";
    restartAfterInterrupt.current = false;
    keepCallAfterCancel.current = false;
    stopWake();
    stop();
    modelRequest.current?.abort();
    tip(message);
  }
  async function refreshProviders() {
    setProviderStatus("Checking configured providers…");
    try {
      const next = await getProviders(backend);
      if (!mounted.current) return;
      setProviders(next);
      setProvider((old) => (next.some((p) => p.id === old) ? old : ""));
      setProviderStatus(
        next.length
          ? "Choose a provider to enable cloud replies."
          : "No cloud provider configured. Local models and commands still work.",
      );
    } catch (e) {
      if (mounted.current) setProviderStatus((e as Error).message);
    }
  }
  function dismissAlarm() {
    timerAlert.current.stop();
    setAlarm(false);
    setAlarmSound(false);
    tip("Timer alarm stopped.");
  }
  function say(answer: string, followUp = false, privateVoice = false) {
    stop();
    const generation = speechGeneration.current;
    if (
      !window.speechSynthesis ||
      typeof SpeechSynthesisUtterance === "undefined"
    ) {
      tip("Speech is unavailable on this device.");
      if (followUp) callLife.end();
      return;
    }
    const chunks = speechChunks(answer);
    let index = 0;
    function speakNext() {
      if (generation !== speechGeneration.current || !mounted.current) return;
      if (index === chunks.length) {
        speaking(false);
        if (followUp) callLife.next();
        return;
      }
      const u = new SpeechSynthesisUtterance(chunks[index++]);
      const voice = preferredVoice(voices, voiceURI);
      if (voice) {
        u.voice = voice;
        u.lang = voice.lang;
      }
      u.onend = speakNext;
      u.onerror = (e) => {
        if (generation !== speechGeneration.current) return;
        speaking(false);
        if (followUp) callLife.end();
        if (e.error !== "canceled" && e.error !== "interrupted")
          tip(
            privateVoice
              ? "Speech unavailable. Your private call ended; type your question to request a written answer."
              : "Speech unavailable. Your answer is shown in text.",
          );
      };
      try {
        window.speechSynthesis.speak(u);
      } catch {
        speaking(false);
        if (followUp) callLife.end();
        tip(
          privateVoice
            ? "Speech could not start. Type your question to request a written answer."
            : "Use the text reply. Speech could not start.",
        );
      }
    }
    speaking(true);
    speakNext();
  }
  useEffect(() => {
    const synth = window.speechSynthesis;
    if (!synth || typeof synth.getVoices !== "function") return;
    const refresh = () => setVoices(synth.getVoices());
    refresh();
    if (typeof synth.addEventListener === "function")
      synth.addEventListener("voiceschanged", refresh);
    return () => {
      if (typeof synth.removeEventListener === "function")
        synth.removeEventListener("voiceschanged", refresh);
    };
  }, []);
  const interruptLatest = useRef<() => void>(() => {});
  useEffect(() => {
    if (
      !call ||
      !handsFree ||
      callMuted ||
      typingPaused ||
      draft.trim() ||
      !(talk || cloud)
    )
      return;
    const control = new AbortController();
    bargeControl.current = control;
    setBargeStatus("Preparing local interruption detection…");
    void listenForInterruption(control.signal, () => {
      if (
        control.signal.aborted ||
        !callLife.isActive() ||
        document.hidden ||
        typingPause.current
      )
        return;
      bargeControl.current = null;
      setBargeStatus("Voice detected; listening now.");
      interruptLatest.current();
    })
      .then(() => {
        if (!control.signal.aborted && bargeControl.current === control)
          setBargeStatus("Listening for your interruption locally.");
      })
      .catch((e) => {
        if (control.signal.aborted) return;
        setHandsFree(false);
        setBargeStatus(
          (e as Error).message + " Use the manual interrupt button.",
        );
      });
    return () => {
      control.abort();
      if (bargeControl.current === control) bargeControl.current = null;
    };
  }, [call, handsFree, callMuted, typingPaused, draft, talk, cloud]);
  useEffect(() => {
    mounted.current = true;
    void refreshProviders();
    const hidden = () => {
      if (
        document.hidden &&
        (callLife.isActive() || wakeRequest.current || voiceTurn.current)
      )
        endCall("Call ended because this page is no longer visible.");
    };
    document.addEventListener("visibilitychange", hidden);
    return () => {
      mounted.current = false;
      callLife.end();
      stopWake();
      stop();
      modelRequest.current?.abort();
      llm.current?.close();
      timerAlert.current.close();
      document.removeEventListener("visibilitychange", hidden);
    };
  }, []);
  // Leaving the conversation must not leave the microphone open in a workspace.
  useEffect(() => {
    if (!chatHome && (callLife.isActive() || wakeRequest.current)) endCall();
  }, [chatHome]);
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
    stopWake();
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
      setProvider("");
      show(false);
      tip("On-device AI is ready.");
    } catch (err) {
      tip((err as Error).message + " Local commands still work.");
    } finally {
      wait(false);
    }
  }
  async function ask(value: string, spoken = false) {
    const original = value.trim();
    if (!original || busy || inFlight.current) return;
    stopWake();
    const beganInCall = callLife.isActive();
    const privateVoice = beganInCall && spoken;
    if (beganInCall && isEndCallIntent(original)) {
      endCall();
      if (!privateVoice && draftLatest.current.trim() === original) compose("");
      return;
    }
    const sharing = beganInCall ? callShareIntent(original) : null;
    const q = sharing?.kind === "current" ? sharing.question : original;
    if (!privateVoice && beganInCall && typingPause.current) {
      typingPause.current = false;
      setTypingPaused(false);
      if (!callMuted) callLife.resume(false);
    }
    if (hasKey(q)) {
      if (beganInCall) callLife.end();
      tip("Remove credentials before asking.");
      return;
    }
    timerAlert.current.prime();
    inFlight.current = true;
    currentQuestion.current = q;
    stop();
    tip("");
    wait(true);
    let a = "";
    let complete = false;
    try {
      if (sharing?.kind === "last") {
        const last = lastCallAnswer.current;
        let reply = "There isn't a private spoken answer to share yet.";
        if (last) {
          if (sharedCallTurns.current.has(last.id))
            reply = "That answer is already in your chat.";
          else {
            await append("Shared from voice call", last.a);
            sharedCallTurns.current.add(last.id);
            reply = "I’ve added that answer to the chat.";
          }
        }
        complete = true;
        if (!privateVoice && draftLatest.current.trim() === original)
          compose("");
        if (callLife.isActive()) say(reply, true, true);
        return;
      }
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
      else if (provider) {
        const request = new AbortController();
        modelRequest.current = request;
        setCloud(request);
        if (!privateVoice) setPartial({ q, a: "" });
        const interrupted = interruptedQuestion.current;
        const history = beganInCall
          ? recentTurns(messages, callTurns.current)
          : messages;
        const context = interrupted
          ? [
              ...history,
              {
                id: "interrupted",
                q: interrupted,
                a: "[Previous reply interrupted before completion.]",
                createdAt: Date.now(),
              },
            ]
          : history;
        a = await askProvider(
          backend,
          provider,
          modelHistory(context, q),
          (text) => {
            if (!privateVoice && mounted.current && !request.signal.aborted)
              setPartial({ q, a: text });
          },
          request.signal,
        );
        if (request.signal.aborted || !mounted.current)
          throw Error("Reply cancelled.");
      } else if (engine) {
        const previous = (
          beganInCall ? recentTurns(messages, callTurns.current) : messages
        )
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
        callLife.end();
        tip(
          "Choose a configured cloud provider or enable an on-device model, then send again.",
        );
        return;
      }
      if (!mounted.current) return;
      if (intent && window.matchMedia?.("(max-width: 850px)").matches) {
        document
          .querySelector("#assistant")
          ?.scrollIntoView({ block: "start" });
      }
      if (privateVoice) {
        if (callLife.isActive()) {
          const id = crypto.randomUUID();
          callTurns.current = retainCallTurn(
            callTurns.current,
            q,
            a,
            id,
            Date.now(),
          );
          lastCallAnswer.current = { id, a: a.slice(0, 24000) };
          if (sharing?.kind === "current") {
            await append("Shared from voice call", a);
            sharedCallTurns.current.add(id);
          }
        }
      } else {
        await append(
          beganInCall && sharing?.kind === "current" ? original : q,
          a,
        );
        if (beganInCall && callLife.isActive()) {
          const id = crypto.randomUUID();
          lastCallAnswer.current = { id, a: a.slice(0, 24000) };
          sharedCallTurns.current.add(id);
        }
        if (draftLatest.current.trim() === original) compose("");
      }
      expand(false);
      spokenDraft.current = "";
      complete = true;
      interruptedQuestion.current = "";
      if (
        mounted.current &&
        (callLife.isActive() || (!beganInCall && shouldSpeak(mode, spoken)))
      )
        say(a, callLife.isActive(), privateVoice);
      show(false);
    } catch (e) {
      if (mounted.current)
        tip(
          modelRequest.current?.signal.aborted
            ? privateVoice
              ? "Spoken reply cancelled."
              : "Reply cancelled. Your draft is available."
            : (e as Error).message,
        );
      if (!restartAfterInterrupt.current && !keepCallAfterCancel.current)
        callLife.end();
    } finally {
      modelRequest.current = null;
      currentQuestion.current = "";
      inFlight.current = false;
      if (mounted.current) {
        setCloud(null);
        setPartial(null);
        wait(false);
        if (restartAfterInterrupt.current) {
          restartAfterInterrupt.current = false;
          if (callLife.isActive()) callLife.next(130);
        } else if (keepCallAfterCancel.current) {
          keepCallAfterCancel.current = false;
        } else if (!complete && beganInCall) callLife.end();
      }
    }
  }
  const askLatest = useRef(ask);
  askLatest.current = ask;
  async function clearChat(trigger?: HTMLElement) {
    if (busy || inFlight.current) return;
    // Do not let a pending voice response submit underneath a confirmation.
    if (callLife.isActive() || wakeRequest.current || voiceTurn.current || talk)
      endCall();
    const accepted = await confirmation.ask(
      {
        title: "Clear conversation history?",
        description:
          "Your saved conversation turns will be deleted and the loaded AI model disconnected. Any notes or workspace records you saved separately will remain.",
        confirmLabel: "Clear history",
        destructive: true,
        focusFallback: settingsButton.current,
      },
      trigger,
    );
    if (!accepted || !mounted.current || inFlight.current) return;

    wait(true);
    try {
      await clear();
      llm.current?.close();
      llm.current = null;
      setEngine(null);
      setProvider("");
      expand(false);
      tip("Conversation history cleared and model unloaded.");
    } catch (err) {
      tip((err as Error).message);
    } finally {
      wait(false);
    }
  }
  function startListening() {
    if (busy || inFlight.current || document.hidden || voiceTurn.current)
      return;
    const w = window as Win;
    const R = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!R) {
      callLife.end();
      tip("Speech input unavailable. Type below instead.");
      return;
    }
    timerAlert.current.prime();
    try {
      const recognition = new R();
      if (callLife.isActive() && localCall.current) {
        if (!("processLocally" in recognition))
          throw Error("Local speech recognition unavailable.");
        recognition.processLocally = true;
      }
      const privateTurn = callLife.isActive();
      const turn = createVoiceTurn(recognition, {
        draft(text) {
          if (privateTurn) return; // No call transcript in the composer or saved chat.
          spokenDraft.current = text;
          compose(text);
        },
        ended(outcome) {
          voiceTurn.current = null;
          listen(false);
          if (outcome === "submitted" || outcome === "cancelled") return;
          callLife.end();
          tip(
            outcome === "incomplete"
              ? privateTurn
                ? "Recognition was incomplete. Start another call or type a message."
                : "Recognition was incomplete. Edit or send your draft."
              : "Voice input ended. Start again when ready.",
          );
        },
        submit(text) {
          tip("");
          void askLatest.current(text, true);
        },
        error() {
          tip(
            privateTurn
              ? "Voice call ended. Check your microphone and try again."
              : "Voice input interrupted. Check your microphone or edit the draft.",
          );
        },
      });
      voiceTurn.current = turn;
      listen(true);
      tip(
        callLife.isActive()
          ? "Call is listening. Pause to send; End call stops the microphone."
          : "Listening… pause to send automatically. Tap Stop to cancel.",
      );
      turn.start();
    } catch {
      listen(false);
      callLife.end();
      tip("Microphone unavailable.");
    }
  }
  listenLatest.current = startListening;
  function beginCall(fromWake = false) {
    if (
      busy ||
      inFlight.current ||
      document.hidden ||
      draft.trim() ||
      mic ||
      talk
    ) {
      tip(
        "Send or clear your draft and finish the current action before starting a call.",
      );
      return;
    }
    if (
      !window.speechSynthesis ||
      typeof SpeechSynthesisUtterance === "undefined"
    ) {
      tip("Speech output is unavailable. Use text or one-off dictation.");
      return;
    }
    stopWake();
    setCallMuted(false);
    typingPause.current = false;
    setTypingPaused(false);
    callTurns.current = [];
    sharedCallTurns.current.clear();
    lastCallAnswer.current = null;
    localCall.current = fromWake;
    timerAlert.current.prime();
    callLife.start();
  }
  function interrupt() {
    stopBarge();
    if (callLife.isActive() && typingPause.current) {
      tip("Send or clear your typed message to resume the microphone.");
      return;
    }
    if (modelRequest.current) {
      restartAfterInterrupt.current = callLife.isActive();
      if (restartAfterInterrupt.current)
        interruptedQuestion.current = currentQuestion.current;
      modelRequest.current.abort();
      return;
    }
    stop();
    if (callLife.isActive()) callLife.next(130);
    else startListening();
  }
  interruptLatest.current = interrupt;
  function stopReply() {
    if (callLife.isActive()) {
      stopBarge();
      if (typingPause.current || callMuted) keepCallAfterCancel.current = true;
      else restartAfterInterrupt.current = true;
    }
    modelRequest.current?.abort();
  }
  function updateTyped(value: string) {
    if (wakeRequest.current) stopWake();
    if (callLife.isActive()) {
      if (value.trim() && !callMuted && !typingPause.current) {
        typingPause.current = true;
        setTypingPaused(true);
        callLife.pause();
        stopBarge();
        const turn = voiceTurn.current;
        voiceTurn.current = null;
        turn?.cancel();
        listen(false);
        tip(
          "Microphone paused while typing. Send or clear your message to resume.",
        );
      } else if (!value.trim() && typingPause.current) {
        typingPause.current = false;
        setTypingPaused(false);
        if (!callMuted) callLife.resume(!busy && !talk);
      }
    } else if (voiceTurn.current) stop();
    spokenDraft.current = "";
    compose(value);
  }
  function muteCall() {
    if (callMuted) {
      if (busy || talk || draft.trim()) {
        tip(
          "Finish the current reply and send or clear your draft before resuming.",
        );
        return;
      }
      setCallMuted(false);
      typingPause.current = false;
      setTypingPaused(false);
      callLife.resume();
    } else {
      callLife.pause();
      stopBarge();
      setCallMuted(true);
      const turn = voiceTurn.current;
      voiceTurn.current = null;
      turn?.cancel();
      listen(false);
      tip("Call muted. Resume when ready.");
    }
  }
  function toggle() {
    if (wakeRequest.current) stopWake();
    if (call && callMuted) {
      muteCall();
      return;
    }
    if (mic || (call && !talk && !cloud)) {
      endCall("Voice input stopped. You can edit or send the draft.");
      return;
    }
    if (cloud || talk) {
      interrupt();
      return;
    }
    if (busy || inFlight.current) return;
    startListening();
  }
  async function toggleWake() {
    if (wakeRequest.current) {
      stopWake();
      tip("Wake phrase disabled.");
      return;
    }
    if (busy || mic || talk || call || draft.trim() || document.hidden) {
      tip(
        "Finish the current action and clear your draft before enabling the wake phrase.",
      );
      return;
    }
    const w = window as Win,
      R = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!R) {
      tip("On-device wake detection is unavailable in this browser.");
      return;
    }
    const control = new AbortController();
    wakeRequest.current = control;
    setWake(true);
    tip("Checking local wake recognition…");
    try {
      await startWakeListener(
        R,
        control.signal,
        () => {
          if (control.signal.aborted || document.hidden || !mounted.current)
            return;
          stopWake();
          tip("Wake phrase heard. Starting a local speech call…");
          beginCall(true);
        },
        () => {
          if (control.signal.aborted || !mounted.current) return;
          stopWake();
          tip("Wake listening ended. Re-enable it when ready.");
        },
      );
      if (
        !control.signal.aborted &&
        mounted.current &&
        wakeRequest.current === control
      )
        tip("Wake listening is on-device. Say “Hi, TheAlpha” to start a call.");
    } catch (e) {
      if (control.signal.aborted || !mounted.current) return;
      stopWake();
      tip((e as Error).message);
    }
  }
  const last = messages.at(-1);
  return (
    <aside
      id="assistant"
      className={"assistant card " + (chatHome ? "conversation" : "")}
    >
      <div className="row">
        <strong>Alpha assistant</strong>
        <div className="tools">
          <button
            title={chatHome ? "Clear conversation" : "Conversation history"}
            aria-label={
              chatHome ? "Clear conversation" : "Conversation history"
            }
            disabled={busy}
            onClick={(e) =>
              chatHome ? void clearChat(e.currentTarget) : expand(!history)
            }
          >
            {chatHome ? <Trash2 /> : <History />}
          </button>
          <button
            ref={settingsButton}
            title="AI model settings"
            aria-label="AI model settings"
            onClick={() => {
              if (call || wake) endCall();
              show(!settings);
            }}
          >
            <Settings2 />
          </button>
        </div>
      </div>
      {chatHome && (
        <small className="history-status" role="status">
          {historyStatus}
        </small>
      )}
      {chatHome && (
        <div className="call-controls">
          <button
            type="button"
            className={call ? "secondary" : "primary"}
            disabled={!call && (busy || mic || talk || !!draft.trim())}
            onClick={() => (call ? endCall() : beginCall())}
          >
            {call ? <PhoneOff /> : <Phone />}
            {call ? "End call" : "Start voice call"}
          </button>
          {call && (
            <button
              type="button"
              className="secondary"
              aria-pressed={callMuted}
              onClick={muteCall}
            >
              <MicOff />
              {callMuted ? "Resume microphone" : "Mute microphone"}
            </button>
          )}
          {call && !callMuted && !typingPaused && (talk || cloud) && (
            <button type="button" className="secondary" onClick={interrupt}>
              <Mic />
              Interrupt and speak
            </button>
          )}
          {call && (
            <button
              type="button"
              className="secondary"
              aria-pressed={handsFree}
              onClick={() => {
                if (handsFree) {
                  stopBarge();
                  setHandsFree(false);
                  setBargeStatus("");
                } else {
                  setHandsFree(true);
                  setBargeStatus(
                    "Hands-free interruption will listen locally while Alpha answers. Headphones recommended.",
                  );
                }
              }}
            >
              {handsFree
                ? "Disable hands-free interruption"
                : "Enable hands-free interruption"}
            </button>
          )}
          {call && lastCallAnswer.current && (
            <button
              type="button"
              className="secondary"
              disabled={busy || !!draft.trim()}
              onClick={() => void ask("send that in chat", true)}
            >
              Share latest answer in chat
            </button>
          )}
          {call && !handsFree && !bargeStatus && (
            <small>
              Optional speech interruption uses local microphone energy only
              while Alpha answers. Use headphones to reduce self-echo.
            </small>
          )}
          {call && bargeStatus && <small role="status">{bargeStatus}</small>}
          {!call && (
            <button
              type="button"
              className="secondary"
              disabled={!wake && (busy || mic || talk || !!draft.trim())}
              aria-pressed={wake}
              onClick={() => void toggleWake()}
            >
              <AudioLines />
              {wake ? "Disable wake phrase" : "Enable wake phrase"}
            </button>
          )}
          {call && (
            <small role="status">
              Voice call ·{" "}
              {callMuted
                ? "Microphone muted"
                : typingPaused
                  ? "Microphone paused while typing"
                  : "Private voice turns"}{" "}
              · Say “cut the call” to end or “send that in chat” to share an
              answer.
            </small>
          )}
          {wake && (
            <small role="status">
              Local wake listener enabled · Visible page only.
            </small>
          )}
        </div>
      )}
      {chatHome && !call && !wake && (
        <small className="call-disclosure">
          Voice calls use the browser’s speech service; it may process audio
          online. Wake detection requires installed on-device recognition.
        </small>
      )}
      <label className="replyMode">
        Replies
        <select
          value={mode}
          disabled={busy || call}
          onChange={(e) => {
            stopWake();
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
          disabled={busy && !cloud}
          onClick={toggle}
          aria-label={
            mic
              ? "Stop voice input"
              : talk
                ? "Interrupt and speak"
                : "Voice input"
          }
        >
          <Core active={mic || talk || busy} />
        </button>
      )}
      <button
        className="state"
        onClick={() => {
          if (call || wake) endCall();
          show(!settings);
        }}
      >
        {wake
          ? "Local wake listener"
          : mic
            ? "Listening"
            : talk
              ? "Speaking"
              : busy
                ? "Working"
                : provider
                  ? providers.find((p) => p.id === provider)?.name || "Cloud AI"
                  : engine
                    ? "On-device AI"
                    : "Local commands"}
      </button>
      {settings && (
        <section className="setup">
          <h3>Choose an AI model</h3>
          <label>
            Cloud provider
            <select
              aria-label="Cloud provider"
              disabled={busy}
              value={provider}
              onChange={async (e) => {
                const trigger = e.currentTarget;
                const next = trigger.value;
                const selected = providers.find((p) => p.id === next);
                if (next) {
                  const accepted = await confirmation.ask(
                    {
                      title: selected
                        ? "Connect " + selected.name + "?"
                        : "Connect cloud provider?",
                      description:
                        "Your question and up to six recent conversation turns (including private voice-call context during an active call) will be sent to this provider when you use cloud chat. Provider privacy and billing terms apply. Alpha never switches providers automatically.",
                      confirmLabel: "Connect provider",
                      focusFallback: settingsButton.current,
                    },
                    trigger,
                  );
                  if (!accepted || !mounted.current || inFlight.current) return;
                }
                if (next && engine) {
                  engine.close();
                  setEngine(null);
                  llm.current = null;
                }
                setProvider(next);
                if (next) {
                  show(false);
                  tip(
                    "Cloud provider selected. Send your question when ready.",
                  );
                }
              }}
            >
              <option value="">None (local only)</option>
              {providers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} · {p.model}
                </option>
              ))}
            </select>
          </label>
          <small role="status">{providerStatus}</small>
          <button
            type="button"
            className="link"
            disabled={busy}
            onClick={() => void refreshProviders()}
          >
            Check providers again
          </button>
          <small>
            API keys and model IDs are configured in the local server or Worker,
            never in this chat. The app limits requests; provider free limits
            and billing settings still apply.
          </small>
          <h3>Speaking voice</h3>
          <label>
            Browser voice
            <select
              aria-label="Speaking voice"
              value={
                voices.some((v) => v.voiceURI === voiceURI) ? voiceURI : ""
              }
              onChange={(e) => {
                const uri = e.target.value;
                setVoiceURI(uri);
                localStorage.setItem("voice." + uid, uri);
              }}
            >
              <option value="">
                Automatic (prefer explicitly labelled female voice)
              </option>
              {voices.map((v) => (
                <option key={v.voiceURI} value={v.voiceURI}>
                  {v.name} · {v.lang}
                </option>
              ))}
            </select>
          </label>
          <small>
            Current:{" "}
            {preferredVoice(voices, voiceURI)?.name || "Browser default"}.
            Browser voices have no standardized gender metadata; choose and
            preview what you prefer.
          </small>
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={() =>
              say(
                "Hello, I’m The Alpha AI. This is a preview of my speaking voice.",
              )
            }
          >
            Preview voice
          </button>
          <h3>On-device AI</h3>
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
            Speech may use the browser's online service. Call mode automatically
            listens after each spoken reply. Voice turns stay private in this
            call unless you ask to share an answer in chat. Use Interrupt and
            speak manually or opt into experimental local sound detection during
            a call; headphones and browser echo cancellation are required for
            reliable results. Wake mode is optional, local only, and requires an
            installed on-device English (UK) language pack. It never activates
            in the background.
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
          <div>
            <strong>Time’s up!</strong>
            <small>
              {alarmSound
                ? "Alarm rings until you stop it."
                : "Sound is unavailable. Acknowledge the timer."}
            </small>
          </div>
          <button type="button" className="primary" onClick={dismissAlarm}>
            Stop alarm
          </button>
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
        (last || partial ? (
          <div
            className="answers"
            ref={transcript}
            role="log"
            aria-label="Conversation history"
            tabIndex={0}
            aria-live="polite"
          >
            {(chatHome
              ? messages
              : history
                ? messages.slice().reverse()
                : last
                  ? [last]
                  : []
            ).map((m) => (
              <section key={m.id}>
                <b className="user-message">{m.q}</b>
                <p className="alpha-message">{m.a}</p>
                <button
                  className="link"
                  disabled={busy}
                  onClick={() => {
                    if (call || wake) endCall();
                    if (talk) stop();
                    else say(m.a);
                  }}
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
            {partial && (
              <section
                className="streaming-reply"
                aria-label="Generating reply"
              >
                <b className="user-message">{partial.q}</b>
                <p className="alpha-message" aria-live="off">
                  {partial.a || "Thinking…"}
                </p>
                <small role="status">Generating reply…</small>
              </section>
            )}
            {history && !chatHome && (
              <button
                className="link"
                disabled={busy}
                onClick={(e) => void clearChat(e.currentTarget)}
              >
                Clear conversation history
              </button>
            )}
          </div>
        ) : (
          <>
            <h2>What are we working on today?</h2>
            <p>
              Ask a question, plan your day or explore an idea. Speak and pause
              to send, or type below.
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
          aria-label={
            mic
              ? "Stop microphone"
              : talk
                ? "Interrupt and speak"
                : "Microphone"
          }
          disabled={busy && !cloud}
          onClick={toggle}
        >
          {mic || talk ? <Square /> : <Mic />}
        </button>
        <textarea
          rows={draft.length > 60 ? 4 : 1}
          aria-label="Ask Alpha"
          maxLength={3200}
          disabled={busy && !call}
          value={draft}
          placeholder={call ? "Type to Alpha during the call…" : "Ask Alpha…"}
          onChange={(e) => updateTyped(e.target.value)}
          onKeyDown={(e) => {
            if (
              e.key === "Enter" &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing
            ) {
              e.preventDefault();
              if (busy)
                tip(
                  "Your draft is ready. Stop the current reply or wait for it to finish, then send.",
                );
              else ask(draft, draft.trim() === spokenDraft.current);
            }
          }}
        />
        {cloud ? (
          <button
            type="button"
            className="secondary"
            aria-label="Stop reply"
            onClick={stopReply}
          >
            <Square />
          </button>
        ) : (
          <button
            className="primary"
            aria-label="Send"
            disabled={!draft.trim() || busy}
          >
            <Send />
          </button>
        )}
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
          onClick={() =>
            ask(
              alarm
                ? "stop alarm"
                : end
                  ? "cancel timer"
                  : "start a 25 minute timer",
            )
          }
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
      {confirmation.dialog}
    </aside>
  );
}
