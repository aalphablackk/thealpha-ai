import { RealtimeVoice } from "./RealtimeVoice.tsx";
import { useEffect, useLayoutEffect, useMemo, useState, useRef } from "react";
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
  Activity,
  MessageSquare,
  ArrowDown,
} from "lucide-react";
import {
  careerIntent,
  shouldSpeak,
  type Mode,
  type Intent,
} from "./conversation";
import Core from "./Core";
import ActivityPanel from "./ActivityPanel";
import MarkdownReply from "./MarkdownReply";
import AssistantSettings from "./AssistantSettings";
import InvitationsPanel from "./InvitationsPanel";
import {isNearLatest, latestScrollTop} from "./conversationScroll";
import type { Backend } from "./firebase";
import { useChatHistory } from "./useChatHistory";
import { useMemory } from "./useMemory";
import MemoryPanel from "./MemoryPanel";
import BrowserCompanionPanel from "./BrowserCompanionPanel";
import LocalFilesPanel from "./LocalFilesPanel";
import {createLocalFiles, localFileIntent, LOCAL_FILE_HELP} from "./localFiles";
import { browserIntent, browserDestination, createCompanionClient, type BrowserPreview } from "./browserCompanion";
import { makeMemory, memoryIntent, matchingFacts } from "./memory";
import { createPublicConversation } from "./publicConversation";
import { createLocalConversation, personalIntent, personalAnswer, projectStatusTarget, type PersonalIntent } from "./personalConversation";
import { createToolRegistry, formatResearch } from "./toolRegistry";
import { githubResearch } from "./githubResearch";
import { githubProfileResearch } from "./githubProfileResearch";
import { githubBranches } from "./githubBranches";
import { githubAuditResearch } from "./githubAuditResearch";
import { githubMergeReview } from "./githubMergeReview";
import { emptyGitHubContext, rememberGithubResult, resolveGithubFollowup } from "./githubContext";
import { githubReadmeResearch } from "./githubReadmeResearch";
import { paperResearch } from "./paperResearch";
import { referenceResearch } from "./referenceResearch";
import { createVoiceTurn, SILENCE_MS } from "./voiceTurn";
import {acquireProcessedInput,supportsRecognitionTrack,voiceInputError} from "./voiceInput";
import { createCallLifecycle } from "./callLifecycle";
import {
  callShareIntent,
  isEndCallIntent,
  retainCallTurn,
} from "./callConversation";
import { preferredVoice } from "./voicePreference";
import { resolveProvider, needsDetailedAnswer, approvedFreeProviderIds, hasRememberedFreeRouting, rememberFreeRouting } from "./providerPreference";
import { continuationMessages, mergeContinuation, type PartialReply } from "./continuation";
import { MAX_ANSWER } from "./chatHistory";
import { requestWithFallback } from "./providerFallback";
import { createInterruptionSession } from "./voiceActivity";
import { recentTurns, type ChatTurn } from "./chatHistory";
import { useConfirmation } from "./useConfirmation";
import { speechChunks, markdownSpeechText } from "./speechChunks";
import { createSpeechPlayback } from "./speechPlayback";
import { startWakeListener, installWakePack, WakeSetupError, type WakeLanguage, type RecognitionConstructor } from "./wakeWord";
import {
  askProvider,
  getProviders, getProviderDiagnostics, type ProviderDiagnostics, getModelAccess, type ModelRole,
  getPaidBudget,
  type PaidBudgetStatus,
  type ProviderOption,
} from "./modelClient";
import { createTimerAlert } from "./timerAlert";
import { automationClient, automationOrigin } from "./automation/client";
import { automationIntent, AUTOMATION_HELP, runAutomationChat } from "./automation/chat";
import type { TaskInput } from "./automation/tasks";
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
  setProjectStatus,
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
  setProjectStatus: (expected: Item, status: "Open"|"In progress"|"Done") => Promise<void>;
  draft: string;
  compose: (v: string) => void;
  uid: string;
  careerReply: (intent: Intent) => Promise<string>;
  newItem: (i: Item) => void;
}) {
  const confirmation = useConfirmation();
  const settingsButton = useRef<HTMLButtonElement>(null);
  const startCallButton = useRef<HTMLButtonElement>(null);
  const callSurface = useRef<HTMLElement>(null);
  const previousCall = useRef(false);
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
  const [activities, setActivities] = useState(false);
  const automationService = useMemo(() => {
    const origin = automationOrigin(import.meta.env.VITE_CAREER_WORKER_URL?.trim(), import.meta.env.VITE_VERCEL_PROXY === "true");
    if (!backend || uid === "demo" || !origin) return null;
    return automationClient(origin, async () => {
      const owner = backend.auth.currentUser;
      if (!owner || owner.uid !== uid) throw Error("Sign in again to use durable automation.");
      const token = await owner.getIdToken();
      if (backend.auth.currentUser?.uid !== uid) throw Error("The signed-in account changed.");
      return token;
    });
  }, [backend, uid]);
  const pendingSchedules = useRef(new Map<string, TaskInput>());
  const [providers, setProviders] = useState<ProviderOption[]>([]);
  const [modelRole,setModelRole] = useState<ModelRole>("none");
  const [providerDiagnostics, setProviderDiagnostics] = useState<ProviderDiagnostics | null>(null);
  const [providerStatus, setProviderStatus] = useState(
    "Checking configured providers…",
  );
  // Never restore a paid selection when opening a new app session.
  const [providerChoice, setProviderChoice] = useState(() => {
    const choice = localStorage.getItem("provider." + uid);
    return choice === "openai" ? "auto" : choice ?? "auto";
  });
  const [paidBudget,setPaidBudget] = useState<PaidBudgetStatus | null>(null);
  const [paidBudgetUnavailable,setPaidBudgetUnavailable] = useState(false);
  const paidCallApproved = useRef(false);
  const [routingMode,setRoutingMode] = useState(() => localStorage.getItem("routing."+uid)==="priority"?"priority":"smart");
  const provider = resolveProvider(providerChoice, providers);
  const fallbackIds = approvedFreeProviderIds(providers);
  const providerName = (id:string) => providers.find(p => p.id === id)?.name ?? id;
  const fallbackNames = fallbackIds.map(providerName).join(", ");
  const consented = useRef(new Set<string>());
  const memory = useMemory(backend, uid);
  const [privateMode, setPrivateMode] = useState(false);
  const [localFiles] = useState(() => createLocalFiles());
  const [, refreshLocalFiles] = useState(0);
  useEffect(() => () => localFiles.disconnect(), [localFiles]);
  const [companion] = useState(() => createCompanionClient());
  const [browserState, setBrowserState] = useState<BrowserPreview | null>(null);
  useEffect(() => () => { void companion.disconnect().catch(() => {}); }, [companion]);
  // Private turns and failed lookups use ordinary chat bubbles, but never enter
  // saved history or a provider request. Only the Settings panel edits memory.
  const [sessionTurns, setSessionTurns] = useState<ChatTurn[]>([]);
  function disconnectLocalFiles() {
    localFiles.disconnect();
    setSessionTurns(turns => turns.filter(turn => !localFileIntent(turn.q.replace(/^private:\s*/i, ""))));
    refreshLocalFiles(version => version + 1);
  }
  const [researchProgress, setResearchProgress] = useState<ChatTurn | null>(null);
  function addSessionTurn(q: string, a: string) {
    const turn = { id: crypto.randomUUID(), q, a: a.slice(0, MAX_ANSWER), createdAt: Date.now() };
    setSessionTurns(current => recentTurns(current, [turn]));
  }
  const [publicContext] = useState(createPublicConversation);
  const [publicCallContext] = useState(createPublicConversation);
  const [privateLocalContext] = useState(createLocalConversation);
  const [privateLocalCallContext] = useState(createLocalConversation);
  const memoryRevision = JSON.stringify([memory.enabled, memory.ready, memory.facts]);
  useEffect(() => {
    privateLocalContext.clear();
    privateLocalCallContext.clear();
  }, [memoryRevision, privateLocalContext, privateLocalCallContext]);
  const [allowPublicCallContext,setAllowPublicCallContext] = useState(()=>localStorage.getItem("public-call-context."+uid)==="yes");
  function setCallContext(enabled:boolean) {
    setAllowPublicCallContext(enabled);
    publicCallContext.clear();
    if(enabled)localStorage.setItem("public-call-context."+uid,"yes");
    else localStorage.removeItem("public-call-context."+uid);
  }
  async function reviewCallContext() {
    const live=callLife.isActive(), wasMuted=callMuted;
    if(live){callLife.pause();stopVoiceInput();stopBarge();}
    try {
      if(allowPublicCallContext){setCallContext(false);return;}
      const approved=await confirmation.ask({title:"Remember conversational context for cloud voice calls?",
        description:"Only for non-sensitive questions. Reuse up to six completed cloud question/answer pairs within each call, so follow-up questions make sense. No saved memories, chat history, local lookups or past calls. Remember this permission on this device for this account; revoke it here or in Settings → Privacy.",
        confirmLabel:"Enable voice conversation context",focusFallback:settingsButton.current});
      if(approved&&mounted.current&&!inFlight.current)setCallContext(true);
    } finally {if(live&&callLife.isActive()&&!wasMuted&&!typingPause.current&&!voiceRecovery)callLife.resume();}
  }
  const githubContext = useRef(emptyGitHubContext());
  const personalContext = useRef<PersonalIntent|null>(null);
  const [registry] = useState(() => createToolRegistry([githubReadmeResearch(), githubProfileResearch(), githubBranches(), githubMergeReview(), githubAuditResearch(), githubResearch(), referenceResearch(), paperResearch()]));
  const [toolVersion, updateTools] = useState(0);
  useEffect(() => () => registry.close(), [registry]);

  const [fallbackEnabled, setFallbackEnabled] = useState(() => hasRememberedFreeRouting(localStorage, uid));
  function setFreeRoutingApproval(enabled: boolean) {
    setFallbackEnabled(enabled);
    rememberFreeRouting(localStorage, uid, enabled);
    publicContext.clear(); publicCallContext.clear();
  }
  async function approveAutomaticRouting(trigger?:HTMLElement) {
    return confirmation.ask({
      title: "Enable automatic free-provider routing?",
      description: "Remember this choice on this device for your account. Auto mode may send your non-sensitive public question and up to six approved public session turns to any configured free Groq, Gemini, Cloudflare or OpenRouter model. If a provider fails before output, it can try the next free provider without asking again. A requested continuation can share its unfinished public text. Private mode, saved memory, local files and prior private calls remain excluded; public call context is a separate opt-in. Confirm your provider accounts stay free-only. Paid OpenAI is never automatic. Disable this permission in AI & models at any time.",
      confirmLabel: "Enable automatic routing",
      focusFallback: settingsButton.current,
    }, trigger);
  }
  function selectProvider(choice: string) {
    publicContext.clear(); publicCallContext.clear();
    setProviderChoice(choice);
    localStorage.setItem("provider." + uid, choice === "openai" ? "auto" : choice);
    paidCallApproved.current = false;
  }
  async function approveProvider(id:string, trigger?: HTMLElement) {
    const selected = providers.find(p => p.id === id);
    return confirmation.ask({
      title: id === "openai" ? "Connect paid OpenAI for this session?" : "Connect " + (selected?.name ?? "cloud provider") + "?",
      description: (id === "openai" ? "This is a paid API, separate from ChatGPT Plus. Alpha uses a conservative estimated USD monthly budget and never chooses OpenAI automatically. Billing may differ from Alpha estimates; check your OpenAI account. Paid selection lasts this app session. Voice uses browser speech recognition and playback, not native OpenAI audio. " : "") + "Only send non-sensitive public questions. Your current question and up to six earlier completed public cloud chat turns from this session may be sent. Saved memory, saved history and prior private calls are excluded. Public call context is a separate opt-in. Use Private mode or prefix private: for confidential or personal requests. Provider privacy and billing terms apply."
        + (id === "cloudflare" ? " Confirm your account remains on Workers Free; Alpha cannot verify your plan." : id === "openrouter" ? " Only free routes are allowed. The router may send content to an upstream model provider under its privacy terms." : ""),
      confirmLabel: id === "openai" ? "Allow paid OpenAI" : "Connect provider",
      focusFallback: settingsButton.current,
    }, trigger);
  }
  const [cloud, setCloud] = useState<AbortController | null>(null);
  const [partial, setPartial] = useState<PartialReply | null>(null);
  const [call, setCall] = useState(false);
  const [callMuted, setCallMuted] = useState(false);
  const [voiceRecovery,setVoiceRecovery]=useState("");
  const retryDefaultMic=useRef(false);
  const [typingPaused, setTypingPaused] = useState(false);
  const typingPause = useRef(false);
  const [handsFree, setHandsFree] = useState(false);
  const [callStarting, setCallStarting] = useState(false);
  const [bargeStatus, setBargeStatus] = useState("");
  const [filteredInput,setFilteredInput] = useState(()=>localStorage.getItem("noise-reduction."+uid)!=="off");
  const [inputStatus,setInputStatus] = useState("");
  const [inputLevel,setInputLevel] = useState<number|null>(null);
  const voiceInputControl=useRef<AbortController|null>(null);
  const [bargeLevel, setBargeLevel] = useState<{
    rms: number;
    threshold: number;
  } | null>(null);
  const bargeControl = useRef<AbortController | null>(null);
  const setupControl = useRef<AbortController | null>(null);
  const bargeSession = useRef<ReturnType<
    typeof createInterruptionSession
  > | null>(null);
  const bargeTask = useRef<Promise<boolean> | null>(null);
  const callTurns = useRef<ChatTurn[]>([]);
  const sharedCallTurns = useRef(new Set<string>());
  const lastCallAnswer = useRef<{ id: string; a: string } | null>(null);
  const currentQuestion = useRef("");
  const keepCallAfterCancel = useRef(false);
  const interruptedQuestion = useRef("");
  const [wake, setWake] = useState(false);
  const [wakeStatus, setWakeStatus] = useState("");
  const [wakePack, setWakePack] = useState<WakeLanguage | undefined>();
  const [wakeInstalling, setWakeInstalling] = useState(false);
  const speechGeneration = useRef(0);
  const playback=useRef<ReturnType<typeof createSpeechPlayback>|null>(null);
  const modelRequest = useRef<AbortController | null>(null);
  const restartAfterInterrupt = useRef(false);
  const wakeRequest = useRef<AbortController | null>(null);
  const localCall = useRef<WakeLanguage | undefined>(undefined);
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
          publicCallContext.clear();
          privateLocalCallContext.clear();
          callTurns.current = [];
          sharedCallTurns.current.clear();
          lastCallAnswer.current = null;
          interruptedQuestion.current = "";
          typingPause.current = false;
          setTypingPaused(false);
          setHandsFree(false);
          setCallStarting(false);
          setVoiceRecovery("");retryDefaultMic.current=false;
          setBargeStatus("");
          setBargeLevel(null);
          setupControl.current?.abort();
          setupControl.current = null;
          bargeControl.current?.abort();
          bargeControl.current = null;
          bargeTask.current = null;
          bargeSession.current?.close();
          bargeSession.current = null;
        }
      },
    );
  const callLife = callLifeRef.current;
  useEffect(() => {
    if (call && !previousCall.current) callSurface.current?.focus();
    else if (
      !call &&
      previousCall.current &&
      document.activeElement === document.body
    )
      startCallButton.current?.focus();
    previousCall.current = call;
  }, [call]);
  const {
    messages,
    status: historyStatus,
    append,
    clear,
  } = useChatHistory(backend, uid);
  const transcript = useRef<HTMLDivElement>(null);
  const previousTranscript = useRef<HTMLDivElement | null>(null);
  const followLatest = useRef(true);
  const rememberedTop = useRef(0);
  const [showLatest, setShowLatest] = useState(false);
  const visibleMessages = recentTurns(messages, sessionTurns);
  const hasTranscript = !!visibleMessages.length || !!partial || !!researchProgress;
  function trackTranscriptScroll() {
    const pane = transcript.current;
    if (!chatHome || !pane) return;
    rememberedTop.current = pane.scrollTop;
    followLatest.current = isNearLatest(pane);
    setShowLatest(!followLatest.current);
  }
  function jumpToLatest() {
    const pane = transcript.current;
    if (!pane) return;
    followLatest.current = true;
    // Instant jump avoids motion and guarantees the newest streamed text
    // remains pinned even while the model is writing.
    pane.focus({preventScroll:true});
    pane.scrollTop = latestScrollTop(pane);
    rememberedTop.current = pane.scrollTop;
    setShowLatest(false);
  }
  useLayoutEffect(() => {
    if (!chatHome || !hasTranscript) {
      followLatest.current = true;
      rememberedTop.current = 0;
      previousTranscript.current = null;
      setShowLatest(false);
      return;
    }
    const pane = transcript.current;
    if (!pane) {
      // Settings and Activities temporarily replace the message pane.
      previousTranscript.current = null;
      return;
    }
    if (followLatest.current) pane.scrollTop = latestScrollTop(pane);
    else if (previousTranscript.current !== pane) pane.scrollTop = rememberedTop.current;
    previousTranscript.current = pane;
    // An incoming reply must not pull someone away from earlier messages.
    trackTranscriptScroll();
  }, [visibleMessages.length, visibleMessages.at(-1)?.id, chatHome, partial?.a, researchProgress?.a, hasTranscript, settings, activities]);
  useEffect(() => {
    const pane = transcript.current;
    if (!chatHome || !pane || typeof ResizeObserver === "undefined") return;
    // Composer growth, call controls or a resized window can change the
    // viewport height. Follow only if the reader was already near the end.
    const observer = new ResizeObserver(() => {
      if (followLatest.current) pane.scrollTop = latestScrollTop(pane);
      if (transcript.current === pane) trackTranscriptScroll();
    });
    observer.observe(pane);
    return () => observer.disconnect();
  }, [chatHome, hasTranscript, settings, activities]);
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
    if (current) setWakeStatus("Wake detection is off. Enable it again when ready.");
  }
  function stopBarge() {
    bargeControl.current?.abort();
    bargeControl.current = null;
    bargeTask.current = null;
    setBargeLevel(null);
  }
  function disableHandsFree(message: string) {
    stopBarge();
    setupControl.current?.abort();
    setupControl.current = null;
    bargeSession.current?.close();
    bargeSession.current = null;
    setHandsFree(false);
    setCallStarting(false);
    setBargeStatus(message);
  }
  function stopVoiceInput() {
    const control=voiceInputControl.current;
    voiceInputControl.current=null;
    control?.abort();
    const turn=voiceTurn.current;
    voiceTurn.current=null;
    turn?.cancel();
    setInputLevel(null);
    setInputStatus("");
    listen(false);
  }
  function stop(preserveDetector = false) {
    if (!preserveDetector) stopBarge();
    speechGeneration.current++;
    playback.current?.cancel();playback.current=null;
    window.speechSynthesis?.cancel();
    speaking(false);
    stopVoiceInput();
  }
  function endCall(message = "Call ended. Your microphone is off.") {
    callLife.end();
    paidCallApproved.current = false;
    setCallMuted(false);
    interruptedQuestion.current = "";
    restartAfterInterrupt.current = false;
    keepCallAfterCancel.current = false;
    stopWake();
    stop();
    modelRequest.current?.abort();
    tip(message);
  }
  async function refreshPaidBudget() {
    try {
      const next = await getPaidBudget(backend);
      if (mounted.current) { setPaidBudget(next); setPaidBudgetUnavailable(false); }
    } catch {
      if (mounted.current) { setPaidBudget(null); setPaidBudgetUnavailable(true); }
    }
  }
  async function refreshProviders() {
    setProviderStatus("Checking configured providers…");
    setProviderDiagnostics(null);
    void getModelAccess(backend).then(role=>{if(mounted.current)setModelRole(role);}).catch(()=>{if(mounted.current)setModelRole("none");});
    try {
      const next = await getProviders(backend);
      if (!mounted.current) return;
      setProviders(next);
      void getProviderDiagnostics(backend).then(value => {
        if (mounted.current) setProviderDiagnostics(value);
      }).catch(() => {});
      if (next.some(p=>p.id==="openai")) void refreshPaidBudget();
      else {setPaidBudget(null);setPaidBudgetUnavailable(false);}
      consented.current.clear();
      paidCallApproved.current = false;
      publicContext.clear();publicCallContext.clear();
      setProviderStatus(
        next.length
          ? "Automatic uses configured free providers only. Remember automatic routing once."+ (next.some(p=>p.paid) ? " Paid OpenAI requires manual selection." : "")
          : "No cloud provider configured. Local models and commands still work.",
      );
    } catch (e) {
      if (mounted.current) {setProviders([]);setProviderStatus((e as Error).message);}
    }
  }
  function dismissAlarm() {
    timerAlert.current.stop();
    setAlarm(false);
    setAlarmSound(false);
    tip("Timer alarm stopped.");
  }
  function say(answer: string, followUp = false, privateVoice = false) {
    stop(followUp && !!bargeControl.current);
    const generation = speechGeneration.current;
    if (
      !window.speechSynthesis ||
      typeof SpeechSynthesisUtterance === "undefined"
    ) {
      tip("Speech is unavailable on this device.");
      if (followUp) callLife.end();
      return;
    }
    const chunks = speechChunks(markdownSpeechText(answer));
    const synth=window.speechSynthesis;
    const current=()=>generation===speechGeneration.current&&mounted.current;
    const run=()=>{
      if(!current())return;
      const player=createSpeechPlayback({
        chunks,create:text=>new SpeechSynthesisUtterance(text),
        voice:preferredVoice(voices,voiceURI),
        speak:u=>synth.speak(u as SpeechSynthesisUtterance),cancel:()=>synth.cancel(),
        resume:()=>synth.resume?.(),
        completed(){if(!current())return;playback.current=null;speaking(false);if(followUp)callLife.next();},
        failed(message){
          if(!current())return;
          playback.current=null;speaking(false);stopBarge();
          if(followUp&&callLife.isActive()){
            callLife.pause();setVoiceRecovery(message+" Use Resume listening or type a message. Your last completed answer can be viewed in the call.");
          } else tip(message+" Your answer is available in text.");
        },
      });
      playback.current=player;player.start();
    };
    speaking(true);
    if (followUp && handsFree && !typingPause.current && !callMuted)
      void ensureBarge().then(run);
    else run();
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
  function ensureBarge(): Promise<boolean> {
    if (
      !callLife.isActive() ||
      !bargeSession.current ||
      !handsFree ||
      callMuted ||
      typingPause.current ||
      document.hidden
    )
      return Promise.resolve(false);
    if (bargeTask.current) return bargeTask.current;
    const session = bargeSession.current;
    const control = new AbortController();
    bargeControl.current = control;
    setBargeStatus("Arming local interruption microphone and measuring background noise…");
    let lastMeter = 0;
    // Camera/audio permission latency should not hold the assistant's reply.
    const task = new Promise<boolean>((resolve) => {
      const timeout = setTimeout(() => {
        if (bargeControl.current === control) {
          disableHandsFree(
            "Interruption microphone took too long. Manual interrupt is available.",
          );
        }
        resolve(false);
      }, 1500);
      control.signal.addEventListener(
        "abort",
        () => {
          clearTimeout(timeout);
          resolve(false);
        },
        { once: true },
      );
      void session
        .listen(
          control.signal,
          () => {
            if (
              control.signal.aborted ||
              bargeControl.current !== control ||
              !callLife.isActive() ||
              document.hidden ||
              typingPause.current
            )
              return;
            stopBarge();
            setBargeStatus("Interruption heard. Listening to your next words…");
            interruptLatest.current();
          },
          (rms, threshold) => {
            const now = performance.now();
            if (bargeControl.current === control && now - lastMeter >= 220) {
              lastMeter = now;
              setBargeLevel({ rms, threshold });
            }
          },
        )
        .then(() => {
          clearTimeout(timeout);
          if (control.signal.aborted || bargeControl.current !== control) {
            resolve(false);
            return;
          }
          setBargeStatus("Hands-free listening · speak to interrupt.");
          resolve(true);
        })
        .catch((error) => {
          clearTimeout(timeout);
          if (!control.signal.aborted && bargeControl.current === control)
            disableHandsFree(
              (error as Error).message + " Manual interrupt is available.",
            );
          resolve(false);
        });
    });
    bargeTask.current = task;
    return task;
  }
  useEffect(() => {
    if (
      call &&
      handsFree &&
      !callMuted &&
      !typingPaused &&
      !callStarting &&
      !draft.trim() &&
      (talk || cloud)
    ) {
      void ensureBarge();
    } else {
      stopBarge();
      if (call && handsFree && !callStarting)
        setBargeStatus(
          callMuted || typingPaused
            ? "Interruption microphone paused."
            : "Hands-free ready for Alpha’s next reply.",
        );
    }
  }, [
    call,
    handsFree,
    callMuted,
    typingPaused,
    callStarting,
    draft,
    talk,
    cloud,
  ]);
  useEffect(() => {
    mounted.current = true;
    void refreshProviders();
    const hidden = () => {
      if (
        document.hidden &&
        (callLife.isActive() || wakeRequest.current || voiceTurn.current || voiceInputControl.current)
      )
        {
          const wasWake = !!wakeRequest.current;
          endCall("Call ended because this page is no longer visible.");
          if (wasWake) setWakeStatus("Wake detection stopped because the page is no longer visible. Enable it again when ready.");
        }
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
    if (!chatHome && (callLife.isActive() || wakeRequest.current || voiceInputControl.current)) endCall();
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
      privateLocalContext.clear(); privateLocalCallContext.clear();
      setEngine(e);
      consented.current.clear();
      paidCallApproved.current = false;
      publicContext.clear();publicCallContext.clear();
      setFreeRoutingApproval(false);
      selectProvider("");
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
    if (callStarting) {
      tip("Wait for call microphone setup, or end the call.");
      return;
    }
    stopWake();
    setActivities(false);
    if (chatHome) show(false);
    const beganInCall = callLife.isActive();
    const privateVoice = beganInCall && spoken;
    if (beganInCall && isEndCallIntent(original)) {
      endCall();
      if (!privateVoice && draftLatest.current.trim() === original) compose("");
      return;
    }
    const sharing = beganInCall ? callShareIntent(original) : null;
    const requested = sharing?.kind === "current" ? sharing.question : original;
    const localOnly = privateMode || /^private:\s*/i.test(requested);
    const q = requested.replace(/^private:\s*/i, "").trim();
    const previousPersonal = beganInCall ? null : personalContext.current;
    personalContext.current = null;
    if (!q) {tip("Type a question after private:.");return;}
    if (!privateVoice && beganInCall && (typingPause.current||voiceRecovery)) {
      setVoiceRecovery("");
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
    setPartial(null);
    let a = "";
    let spokenAnswer: string | undefined;
    let received = "";
    let receivedProvider = "";
    let preservePartial = false;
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
      // Explicit file commands are handled before any model, memory or network route.
      const fileCommand = localFileIntent(q);
      if (fileCommand) {
        let answer = LOCAL_FILE_HELP;
        try {
          if (privateVoice) answer = "Type local file commands to view private results safely.";
          else if (fileCommand.kind === "disconnect") {
            disconnectLocalFiles();
            answer = "Local folder disconnected. Local file results were cleared from this conversation.";
          } else if (fileCommand.kind !== "help") {
            const control = new AbortController();
            modelRequest.current = control;
            setCloud(control);
            const result = await localFiles.run(fileCommand, control.signal);
            // Display untrusted file contents only as literal code, never links or instructions.
            const longest = Math.max(2, ...(result.match(/`+/g) ?? []).map(run => run.length));
            const fence = "`".repeat(longest + 1);
            answer = fence + "\n" + result + "\n" + fence;
          }
        } catch (error) {
          answer = error instanceof Error ? error.message : "Local file request failed.";
        }
        if (mounted.current && !privateVoice) {
          addSessionTurn(q, answer);
          if (draftLatest.current.trim() === original) compose("");
        }
        if (callLife.isActive()) say("Local files remain private; check the chat for the result.", true, true);
        complete = true;
        return;
      }
      // Memory commands are explicit and never enter model payloads or saved chat.
      const remembered = memoryIntent(q);
      if (remembered) {
        let reply: string;
        let saved = false;
        try {
          if (!memory.enabled || !memory.ready) throw Error("Private memory is disabled or unavailable. Check Settings → Manage memory.");
          if (remembered.kind === "save") {
            const existing = matchingFacts(memory.facts, remembered.name)[0];
            await memory.save(makeMemory(remembered.name, remembered.value, existing));
            saved = true;
            privateLocalContext.clear(); privateLocalCallContext.clear();
            reply = remembered.name === "Preferred name"
              ? "Saved to private memory. I’ll call you " + remembered.value + "."
              : "Saved to private memory: " + remembered.name;
          } else if (remembered.kind === "forget") {
            const facts = matchingFacts(memory.facts, remembered.name);
            if (facts.length !== 1) reply = facts.length ? "More than one saved fact matches. Choose the specific entry in Settings → Memory." : "No matching saved memory to delete.";
            else if (privateVoice) reply = "Type that request so you can review the memory deletion.";
            else {
              const fact = facts[0];
              const accepted = await confirmation.ask({
                title:"Forget this saved fact?",
                description:"Delete “" + fact.name + "” from private memory. Separate chat history and workspace records are not deleted.",
                confirmLabel:"Forget fact", destructive:true, focusFallback:settingsButton.current,
              });
              if (!accepted || !mounted.current || (beganInCall && !callLife.isActive())) reply = "Memory kept.";
              else {
                await memory.remove(fact.id);
                privateLocalContext.clear(); privateLocalCallContext.clear();
                reply = "Forgot the saved fact: " + fact.name;
              }
            }
          } else {
            const facts = remembered.kind === "list" ? memory.facts : matchingFacts(memory.facts, remembered.name);
            reply = facts.length ? facts.map(f => f.name + ": " + f.value).join("\n\n") : "No matching saved memory yet.";
          }
        } catch (error) {
          reply = (error as Error).message;
        }
        if (!mounted.current) return;
        if (!privateVoice || sharing?.kind === "current") addSessionTurn(q, reply);
        if (draftLatest.current.trim() === original) compose("");
        complete = true;
        if (callLife.isActive()) say(saved ? "I've saved that in private memory." : remembered.kind === "save" ? "I couldn't save that. Check Manage memory in Settings." : "Type that question to see your saved facts or check Manage memory in Settings.", true, true);
        return;
      }
      if (/^(?:(?:please|can you|could you|would you)\s+)?(?:remember|forget)\b/i.test(q)) {
        throw Error("For private memory, say Remember my name is …, Remember topic: …, or use the private memory editor in Settings to edit or delete facts.");
      }
      // Personal lookups use only records already visible to this account.
      // Their results are session-only, and never enter provider history.
      const personal = personalIntent(q, previousPersonal);
      if (personal) {
        let answer: string;
        if (personal.kind==="project-status") {
          try {
            if (privateVoice) throw Error("Type this request to privately review and confirm the exact project change.");
            const target=projectStatusTarget(items,personal.name);
            if (target.status===personal.status) answer="The saved project is already marked "+personal.status+". No change made.";
            else {
              const accepted=await confirmation.ask({title:"Update this saved project?",description:target.title+" · "+target.status+" → "+personal.status+". This changes your private workspace record only, not any external repository or task execution.",confirmLabel:"Update project",focusFallback:settingsButton.current});
              if (!accepted || !mounted.current || (beganInCall && !callLife.isActive())) answer="Project kept unchanged.";
              else {
                await setProjectStatus(target,personal.status);
                answer="Saved project status: "+target.title+" → "+personal.status+". No external repository or background work changed.";
              }
            }
          } catch(error) {
            answer="Could not confirm the project update. "+(error instanceof Error?error.message:"Check the current saved record.");
          }
        } else {
          answer = personalAnswer(personal, items, messages);
          if (!beganInCall) personalContext.current=personal;
        }
        if (!privateVoice || sharing?.kind === "current") addSessionTurn(q, answer);
        if (draftLatest.current.trim() === original) compose("");
        if (callLife.isActive()) {
          if (privateVoice) lastCallAnswer.current = { id: crypto.randomUUID(), a: answer.slice(0, MAX_ANSWER) };
          say("Your private lookup is ready. Type the request or say send that in chat to review it.", true, true);
        }
        complete = true;
        return;
      }
      // Local greeting personalization. Never attach the name to cloud context.
      if (!privateVoice && /^(?:hello|hi|hey|good morning|good afternoon|good evening)[!.?]*$/i.test(q) && memory.enabled && memory.ready) {
        const preferred = matchingFacts(memory.facts, "Preferred name")[0] ?? matchingFacts(memory.facts, "name")[0];
        if (preferred) {
          const greeting = "Hi " + preferred.value + ". What’s on your mind?";
          addSessionTurn(q, greeting);
          if (callLife.isActive() || shouldSpeak(mode, spoken)) say("Hello. What’s on your mind?", spoken, true);
          if (draftLatest.current.trim() === original) compose("");
          complete = true;
          return;
        }
      }
      // Explicit durable scheduling commands stay out of model requests and
      // saved chat. The owner must see and approve the exact task before any write.
      const automation = automationIntent(q);
      if (automation) {
        let answer = "";
        const progress = (a: string) => {
          if (mounted.current && !privateVoice)
            setResearchProgress({ id: "automation-progress", q, a, createdAt: Date.now() });
        };
        try {
          if (automation.kind === "help") answer =
            (automation.reason ? automation.reason + "\n\n" : "") + AUTOMATION_HELP;
          else if (localOnly) answer = "Private mode blocks requests to the Worker. Disable it only for an explicitly approved non-sensitive schedule or status check.";
          else if (privateVoice) answer = "Type this automation request so you can review the exact schedule and permissions.";
          else if (!automationService) answer = "Durable automation requires a signed-in account and your configured owner-only Worker. You can still use local tasks and timers in demo mode. No remote schedule was created.";
          else {
            const control = new AbortController();
            modelRequest.current = control;
            setCloud(control);
            answer = await runAutomationChat(automation, {
              client: automationService, pending: pendingSchedules.current,
              approve: async decision => {
                const accepted = await confirmation.ask({ ...decision, focusFallback: settingsButton.current });
                return accepted && mounted.current && !control.signal.aborted &&
                  (!beganInCall || callLife.isActive());
              },
              progress, receive: () => {}, signal: control.signal,
            });
          }
        } catch (error) {
          answer = modelRequest.current?.signal.aborted
            ? "Automation request stopped. Say Show automations to check the actual saved state."
            : "I couldn't verify your automations. " + (error instanceof Error ? error.message : "The Worker could not be reached.");
        } finally {
          if (mounted.current) setResearchProgress(null);
        }
        if (mounted.current) {
          if (!privateVoice) addSessionTurn(q, answer);
          if (draftLatest.current.trim() === original) compose("");
          if (callLife.isActive()) say(privateVoice ? "Type that automation request to review it safely." : "I've displayed the automation status in chat.", true, privateVoice);
        }
        complete = true;
        return;
      }
      // Explicit browser commands are local, session-only and never model input.
      const browserUrl = browserIntent(q);
      if (browserUrl !== null) {
        let answer = "";
        try {
          if (localOnly) throw Error("Private mode blocks external navigation.");
          if (privateVoice) throw Error("Type this request so you can review the exact destination.");
          if (!companion.active()) throw Error("Pair your own browser companion in Settings first.");
          const destination = browserDestination(browserUrl);
          const allowed = await confirmation.ask({
            title: "Open this site in the isolated browser?",
            description: destination + " · Read-only navigation in your paired local companion. No automatic account or website actions.",
            confirmLabel: "Open website", focusFallback: settingsButton.current,
          });
          if (!allowed || !mounted.current) answer = "Website not opened.";
          else {
            const control = new AbortController();
            modelRequest.current = control; setCloud(control);
            setResearchProgress({id:"browser-progress", q, a:"Opening the approved page in your dedicated browser…", createdAt:Date.now()});
            const result = await companion.open(destination, control.signal);
            if (control.signal.aborted || !mounted.current) throw Error("Browser navigation cancelled.");
            setBrowserState(result);
            answer = result.state === "open" ? "Opened the approved website in the dedicated browser. Check Settings → Browser companion for its verified status and optional private preview." : "The companion did not confirm an open page.";
          }
        } catch (error) {
          answer = error instanceof Error ? error.message : "Local browser action failed.";
        } finally {
          if (mounted.current) setResearchProgress(null);
        }
        if (mounted.current) {
          if (!privateVoice) addSessionTurn(q, answer);
          if (draftLatest.current.trim() === original) compose("");
          if (callLife.isActive()) say(answer,true,true);
        }
        complete = true;
        return;
      }
      // Research requests get a visible lifecycle inside the conversation,
      // including permission, errors and cancellation. Never silently generate
      // a model answer pretending that a failed lookup succeeded.
      let tool: ReturnType<typeof registry.match> = null;
      if (!localOnly) {
        try {
          const resolved = resolveGithubFollowup(q, githubContext.current, messages.map(turn => turn.q));
          tool = registry.match(resolved || q);
        }
        catch (error) {
          if (!privateVoice) addSessionTurn(q, (error as Error).message);
          else if (callLife.isActive()) say((error as Error).message, true, true);
          if (!privateVoice && draftLatest.current.trim()===original) compose("");
          complete = true;
          return;
        }
      }
      if (tool) {
        const progress = (a: string) => {
          if (!privateVoice) setResearchProgress({id: "research-progress", q, a, createdAt: Date.now()});
        };
        const reportFailure = (a: string) => {
          if (!mounted.current) return;
          if (!privateVoice) addSessionTurn(q, a);
          else if (callLife.isActive()) say(a, true, true);
        };
        try {
          if (!registry.isApproved(tool.id)) {
            progress("Waiting for your permission to check " + tool.destination + "…");
            const allowed = await confirmation.ask({
              title: "Allow " + tool.description.toLowerCase() + "?",
              description: "Send only " + tool.input + " to " + tool.destination + " for a public read-only lookup. Only use non-sensitive queries. No credentials, memory or conversation history. You can revoke permission in Settings.",
              confirmLabel: "Allow lookup", focusFallback: settingsButton.current,
            });
            if (!allowed || !mounted.current || (beganInCall && !callLife.isActive())) {
              reportFailure("Lookup not sent. You can ask again when you're ready.");
              complete = true;
              return;
            }
            registry.approve(tool.id);updateTools(n=>n+1);
          }
          const control = new AbortController();
          modelRequest.current = control;setCloud(control);
          progress("Checking " + tool.destination + "…");
          const evidence = await registry.run(tool.id, tool.input, control.signal);
          if (control.signal.aborted || !mounted.current) throw Error("Lookup cancelled.");
          if (!privateVoice) githubContext.current = rememberGithubResult(githubContext.current, tool.id, tool.input, evidence);
          a = formatResearch(evidence);
          if (!privateVoice) {
            await append(q, a);
            if (draftLatest.current.trim() === original) compose("");
          } else {
            lastCallAnswer.current = {id:crypto.randomUUID(),a};
          }
          complete = true;
          if (callLife.isActive()) say("I checked the public source and have results with links.",true,privateVoice);
        } catch (error) {
          const reason = modelRequest.current?.signal.aborted ? "Lookup cancelled." :
            (error instanceof Error ? error.message : "The source could not be reached.");
          reportFailure("I couldn't complete the lookup. " + reason + " No result was verified. Send the question again to retry.");
          complete = true;
        } finally {
          if (mounted.current) setResearchProgress(null);
        }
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
        { modelName: provider ? providers.find(p => p.id === provider)?.name : engine ? "On-device AI" : undefined },
      );
      const add = q.match(
        /^add (topic|note|exercise|concept|project|milestone|bug|script|job application|freelance opportunity|outcome|weekly review|improvement plan)[: ]+(.+)$/i,
      );
      const intent = careerIntent(q);
      if (!localOnly && intent && (intent !== "why" || area === 4))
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
        a = result.answer.trim();
        spokenAnswer = result.speechAnswer;
      } else if (/^summari[sz]e( this)?( workspace| section)?[.!]?$/i.test(q))
        a = summary(items, area, today);
      else if (localOnly) {
        if (!engine) throw Error("This request stays on your device. Enable an on-device model in Settings, or use private memory commands.");
        const context = beganInCall ? privateLocalCallContext : privateLocalContext;
        a = await engine.ask(context.buildPrompt(q, memory.enabled && memory.ready ? memory.facts : []));
        if (!mounted.current || (beganInCall && !callLife.isActive())) return;
        context.record(q, a);
        if (privateVoice) lastCallAnswer.current = { id: crypto.randomUUID(), a: a.slice(0, MAX_ANSWER) };
        if (!privateVoice || sharing?.kind === "current") addSessionTurn(q, a);
        if (draftLatest.current.trim() === original) compose("");
        complete = true;
        if (callLife.isActive()) say(privateVoice && sharing?.kind !== "current" ? "Your private answer is ready on this device. Say send that in chat to review it." : "I've displayed your private answer.", true, true);
        return;
      }
      else if (provider) {
        const conversation = beganInCall && allowPublicCallContext ? publicCallContext : publicContext;
        const detailed = providerChoice==="auto" && routingMode==="smart" && needsDetailedAnswer(q,beganInCall&&!allowPublicCallContext?"":conversation.lastQuestion());
        const selected = resolveProvider(providerChoice,providers,detailed);
        const automaticFree = providerChoice === "auto" && fallbackIds.includes(selected);
        let automaticApproved = automaticFree && fallbackEnabled;
        if (automaticFree && !automaticApproved) {
          if (!await approveAutomaticRouting() || !mounted.current || (beganInCall && !callLife.isActive())) {
            tip("Cloud request not sent.");
            return;
          }
          setFreeRoutingApproval(true);
          automaticApproved = true;
        } else if (!automaticFree && !consented.current.has(selected)) {
          if (!await approveProvider(selected) || !mounted.current || (beganInCall && !callLife.isActive())) {
            tip("Cloud request not sent.");
            return;
          }
          consented.current.add(selected);
        }
        // Automatic approval is scoped to known free providers in the current
        // provider list. It never grants paid or manual-provider consent.
        const approvedForRequest = automaticApproved ? new Set(fallbackIds) : consented.current;
        if (selected === "openai" && beganInCall && !paidCallApproved.current) {
          const allowed = await confirmation.ask({
            title:"Allow paid OpenAI text replies in this call?",
            description:"Your non-sensitive spoken questions are transcribed by browser speech services. Alpha sends text to OpenAI and reads responses through browser playback. Each cloud turn consumes the separate API budget. No native OpenAI audio is used. Ending the call cancels this permission.",
            confirmLabel:"Allow this paid call", focusFallback:settingsButton.current,
          });
          if (!allowed || !mounted.current || !callLife.isActive()) { tip("Paid call request not sent."); return; }
          paidCallApproved.current = true;
        }
        const request = new AbortController();
        modelRequest.current = request;
        setCloud(request);
        if (!privateVoice) setPartial({ q, a: "",provider:selected });
        const payload = beganInCall && allowPublicCallContext ? publicCallContext.payload(q,false) : publicContext.payload(q, beganInCall);
        const result = await requestWithFallback({
          automatic: automaticFree, enabled: automaticApproved, primary: selected, detailed,
          configured: providers, consented: approvedForRequest, signal: request.signal,
          ask: (id, onText) => {
            receivedProvider=id;
            return askProvider(backend,id,payload,onText,request.signal,id==="openai" && providerChoice==="openai" && consented.current.has(id),beganInCall);
          },
          onText: (text) => {
            if (!privateVoice && mounted.current && !request.signal.aborted) {
              received = text;
              setPartial({ q, a: text, provider:receivedProvider });
            }
          },
          onFallback: (previous, next) => tip(providerName(previous) + " temporarily unavailable. Trying approved " + providerName(next) + "…"),
        });
        a = result.answer.trim();
        if (mounted.current) tip("Reply from " + providerName(result.provider) + (result.usedFallback ? " (automatic fallback)." : detailed ? " (automatic detailed routing)." : "."));
        if (request.signal.aborted || !mounted.current)
          throw Error("Reply cancelled.");
        if(beganInCall && allowPublicCallContext)publicCallContext.record(q,a,false);
        else publicContext.record(q, a, beganInCall);
      } else if (engine) {
        const context = beganInCall ? privateLocalCallContext : privateLocalContext;
        a = await engine.ask(context.buildPrompt(q,[]));
        context.record(q,a);
      } else {
        show(true);
        callLife.end();
        tip(
          "Choose a configured cloud provider or enable an on-device model, then send again.",
        );
        return;
      }
      if (!mounted.current) return;
      if (localOnly) {
        if (!privateVoice || sharing?.kind === "current") addSessionTurn(q, a);
        if (draftLatest.current.trim() === original) compose("");
        complete = true;
        if (callLife.isActive()) say("I've handled that locally.",true,true);
        return;
      }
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
        say(spokenAnswer || a, callLife.isActive(), privateVoice);
      show(false);
    } catch (e) {
      // Failed public replies remain visible, but never become completed/saved turns.
      preservePartial = !!received.trim() && !privateVoice && !modelRequest.current?.signal.aborted;
      if (mounted.current && preservePartial) setPartial({ q, a: received, provider:receivedProvider, failed: true });
      if (mounted.current)
        tip(
          modelRequest.current?.signal.aborted
            ? privateVoice
              ? "Spoken reply cancelled."
              : "Reply cancelled. Your draft is available."
            : (e as Error).message,
        );
      if (!restartAfterInterrupt.current && !keepCallAfterCancel.current) {
        if(beganInCall&&callLife.isActive()){
          callLife.pause();setVoiceRecovery("The reply could not be completed. "+(e instanceof Error?e.message:"Try again.")+" Resume listening or type.");
          keepCallAfterCancel.current=true;
        } else callLife.end();
      }
    } finally {
      if (receivedProvider==="openai") void refreshPaidBudget();
      modelRequest.current = null;
      currentQuestion.current = "";
      inFlight.current = false;
      if (mounted.current) {
        setCloud(null);
        if (!preservePartial) setPartial(null);
        wait(false);
        if (restartAfterInterrupt.current) {
          restartAfterInterrupt.current = false;
          if (callLife.isActive()) callLife.next(85);
        } else if (keepCallAfterCancel.current) {
          keepCallAfterCancel.current = false;
        } else if (!complete && beganInCall) callLife.end();
      }
    }
  }
  function continuationProvider(previous:PartialReply) {
    return providerChoice==="auto" && previous.provider && fallbackIds.includes(previous.provider)
      ? previous.provider : provider;
  }
  async function continueReply(previous:PartialReply) {
    if (!previous.failed || busy || inFlight.current) return;
    if (privateMode) {tip("Disable Private mode before continuing a public cloud reply.");return;}
    const target=continuationProvider(previous);
    if (!target) { tip("Choose a cloud provider in AI model settings to continue."); return; }
    let payload;
    try { payload=continuationMessages(previous.q,previous.a); }
    catch(error) { tip((error as Error).message);return; }
    inFlight.current=true;
    wait(true);
    let combined=previous.a;
    let latestProvider=previous.provider;
    let completed=false;
    try {
      if (callLife.isActive()) endCall();
      stopWake();
      stop();
      // Automatic public continuation follows the remembered free routing
      // permission. Manual cross-provider and all paid continuations still ask.
      const automaticContinuation = providerChoice === "auto" && fallbackEnabled && fallbackIds.includes(target);
      if (!automaticContinuation && (target==="openai" || target!==previous.provider || !consented.current.has(target))) {
        const allowed=await confirmation.ask({
          title:"Continue with "+providerName(target)+"?",
          description:"Alpha will send your original question and up to 3,200 characters of the unfinished answer to "+providerName(target)+". The provider may have different data and billing terms. No other provider will receive this continuation." + (target==="openai" ? " This consumes your paid OpenAI API budget." : " Confirm that your selected account remains free-only."),
          confirmLabel:"Continue response",focusFallback:settingsButton.current,
        });
        if(!allowed||!mounted.current)return;
        consented.current.add(target);
      }
      const control=new AbortController();
      currentQuestion.current=previous.q;
      modelRequest.current=control;
      setCloud(control);
      setPartial({...previous,failed:false});
      tip("Continuing with "+providerName(target)+"…");
      const answer=await askProvider(backend,target,payload,raw=>{
        if(control.signal.aborted||!mounted.current)return;
        combined=mergeContinuation(previous.a,raw,true);
        if(combined!==previous.a)latestProvider=target;
        setPartial({...previous,a:combined,provider:latestProvider,failed:false});
      },control.signal,target==="openai" && providerChoice==="openai" && consented.current.has(target));
      if(control.signal.aborted||!mounted.current)throw Error("Continuation cancelled.");
      combined=mergeContinuation(previous.a,answer);
      if(combined===previous.a)throw Error("The model repeated the previous text. Try again or choose a different approved provider.");
      await append(previous.q,combined);
      publicContext.record(previous.q,combined,false);
      completed=true;
      if(draftLatest.current.trim()===previous.q)compose("");
      tip("Response completed by "+providerName(target)+".");
    } catch(error) {
      if(mounted.current)tip(modelRequest.current?.signal.aborted
        ? "Continuation cancelled. Your incomplete answer is still here."
        : (error as Error).message);
    } finally {
      if(target==="openai") void refreshPaidBudget();
      modelRequest.current=null;
      currentQuestion.current="";
      inFlight.current=false;
      if(mounted.current) {
        setCloud(null);wait(false);
        setPartial(completed?null:{...previous,a:combined,provider:latestProvider,failed:true});
      }
    }
  }
  const askLatest = useRef(ask);
  askLatest.current = ask;
  async function clearChat(trigger?: HTMLElement) {
    if (busy || inFlight.current) return;
    // Do not let a pending voice response submit underneath a confirmation.
    if (callLife.isActive() || wakeRequest.current || voiceTurn.current || voiceInputControl.current || talk)
      endCall();
    const accepted = await confirmation.ask(
      {
        title: "Clear conversation history?",
        description:
          "Your saved conversation turns will be deleted and the loaded AI model disconnected. Any private memory, notes or workspace records you saved separately will remain.",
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
      setSessionTurns([]);
      privateLocalContext.clear(); privateLocalCallContext.clear();
      setResearchProgress(null);
      setPartial(null);
      llm.current?.close();
      llm.current = null;
      setEngine(null);
      selectProvider("");
      consented.current.clear();
      paidCallApproved.current = false;
      publicContext.clear();publicCallContext.clear();
      githubContext.current = emptyGitHubContext();
      personalContext.current=null;
      setCallContext(false);
      setFreeRoutingApproval(false);
      expand(false);
      tip("Conversation history cleared and model unloaded.");
    } catch (err) {
      tip((err as Error).message);
    } finally {
      wait(false);
    }
  }
  async function startListening() {
    if (busy || inFlight.current || document.hidden || voiceTurn.current || voiceInputControl.current)
      return;
    stopBarge();
    const w=window as Win;
    const R=w.SpeechRecognition || w.webkitSpeechRecognition;
    if(!R){
      const message="Speech input is unavailable in this browser. Try a supported Chrome/Edge browser or type below.";
      if(callLife.isActive()){callLife.pause();setVoiceRecovery(message);}else tip(message);
      return;
    }
    const privateTurn=callLife.isActive();
    const defaultMic=retryDefaultMic.current;retryDefaultMic.current=false;setVoiceRecovery("");
    const control=new AbortController();
    voiceInputControl.current=control;
    listen(true);
    timerAlert.current.prime();
    setInputLevel(null);
    const setupTimeout=setTimeout(()=>{
      if(voiceInputControl.current===control){
        stopVoiceInput();const message="Microphone permission or setup took too long. Check your browser permissions and try again.";if(privateTurn){callLife.pause();setVoiceRecovery(message);}else tip(message);
      }
    },15000);
    control.signal.addEventListener("abort",()=>clearTimeout(setupTimeout),{once:true});
    let capture:Awaited<ReturnType<typeof acquireProcessedInput>>=null;
    let status="Browser default microphone. Noise suppression is not confirmed; try a headset or Windows microphone settings.";
    try {
      if(!defaultMic && filteredInput && supportsRecognitionTrack(navigator.userAgent) && typeof navigator.mediaDevices?.getUserMedia==="function"){
        setInputStatus("Preparing noise-reduced microphone…");
        try {
          capture=await acquireProcessedInput(control.signal,rms=>{
            if(voiceInputControl.current===control&&!control.signal.aborted)setInputLevel(rms);
          });
          if(capture)status=capture.description;
        } catch(error) {
          // A denied or missing mic is not a reason to retry a different mic.
          const name=(error as Error).name;
          if(name==="NotAllowedError"||name==="NotFoundError"||name==="NotReadableError"||name==="SecurityError")throw error;
          status="Noise-reduced input could not be set up. Using browser default microphone; processing is not confirmed.";
        }
      } else if(defaultMic||!filteredInput)status="Using browser default microphone. Noise reduction is not confirmed.";
      else status="This browser does not have confirmed speech-track support. Using browser default microphone.";
      if(control.signal.aborted||!mounted.current||document.hidden||voiceInputControl.current!==control||(privateTurn&&!callLife.isActive())){
        capture?.release();
        return;
      }
      const recognition=new R();
      if(privateTurn&&localCall.current){
        if(!("processLocally" in recognition))throw Error("Local speech recognition unavailable.");
        recognition.processLocally=true;
      }
      setInputStatus(status);
      let reportedEnd=false;
      const turn=createVoiceTurn(recognition,{
        started(){if(voiceInputControl.current===control) setInputStatus(status);},
        draft(text){
          if(privateTurn)return;
          spokenDraft.current=text;compose(text);
        },
        ended(outcome){
          if(voiceInputControl.current!==control)return;
          reportedEnd=true;
          voiceInputControl.current=null;
          voiceTurn.current=null;
          control.abort();
          setInputLevel(null);setInputStatus("");listen(false);
          if(outcome==="submitted"||outcome==="cancelled")return;
          if(privateTurn){
            callLife.pause();
            setVoiceRecovery(outcome==="incomplete"?"Speech was incomplete. Nothing was sent. Resume listening or type a question.":outcome==="empty"?"No speech was recognized. Resume listening when ready, or type below.":"Recognition stopped. Resume listening or use the default microphone.");
          } else if(outcome==="incomplete")tip("Recognition was incomplete. Edit or send your draft.");
          else if(outcome==="empty")tip(voiceInputError("no-speech"));
        },
        submit(text){tip("");void askLatest.current(text,true);},
        error(code){
          if(mounted.current&&reportedEnd){const message=voiceInputError(code);if(privateTurn&&callLife.isActive())setVoiceRecovery(message);else tip(message);}
        },
      },SILENCE_MS,localCall.current&&privateTurn?localCall.current:"en-GB");
      voiceTurn.current=turn;
      tip(privateTurn?"Call is listening. Pause to send; End call stops the microphone.":"Listening… pause to send automatically. Tap Stop to cancel.");
      turn.start(capture?.track,()=>{
        capture?.release();capture=null;
        setInputLevel(null);
        status="Browser rejected the filtered speech track. Using default microphone; processing is not confirmed.";
        setInputStatus(status);
      });
    } catch(error){
      capture?.release();
      if(voiceInputControl.current===control){
        stopVoiceInput();const message=voiceInputError((error as Error).name);if(privateTurn&&callLife.isActive()){callLife.pause();setVoiceRecovery(message);}else tip(message);
      }
    } finally {clearTimeout(setupTimeout);}
  }
  listenLatest.current = startListening;
  async function setupHandsFree() {
    const control = new AbortController();
    setupControl.current?.abort();
    setupControl.current = control;
    setCallStarting(true);
    setHandsFree(true);
    setBargeStatus("Checking microphone permission and echo cancellation…");
    const timeout=setTimeout(()=>{
      if(setupControl.current===control){
        disableHandsFree("Hands-free setup timed out. Using manual interruption.");
        if(callLife.isActive())callLife.next(0);
      }
    },7000);
    try {
      bargeSession.current?.close();
      const session = createInterruptionSession();
      bargeSession.current = session;
      await session.prepare(control.signal);
      if (!control.signal.aborted && callLife.isActive()) {
        setBargeStatus(
          "Hands-free ready · echo cancellation confirmed. Headphones recommended.",
        );
      }
    } catch (error) {
      if (!control.signal.aborted && callLife.isActive()) {
        bargeSession.current?.close();
        bargeSession.current = null;
        setHandsFree(false);
        setBargeStatus(
          (error as Error).message + " Manual interrupt is available.",
        );
      }
    } finally {
      clearTimeout(timeout);
      if (setupControl.current === control) {
        setupControl.current = null;
        setCallStarting(false);
        if (callLife.isActive()) callLife.next(0);
      }
    }
  }
  function beginCall(fromWake?: WakeLanguage) {
    paidCallApproved.current = false;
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
    window.speechSynthesis?.resume?.();
    setVoiceRecovery("");
    setCallMuted(false);
    typingPause.current = false;
    setTypingPaused(false);
    publicCallContext.clear();
    privateLocalCallContext.clear();
    callTurns.current = [];
    sharedCallTurns.current.clear();
    lastCallAnswer.current = null;
    localCall.current = fromWake;
    setActivities(false);
    show(false);
    timerAlert.current.prime();
    // Start call is the one-time opt-in. Check microphone once, then rearm
    // automatically for each response without asking or requiring a click.
    callLife.start(false);
    void setupHandsFree();
  }
  function resumeVoice(defaultMic=false) {
    if(!callLife.isActive()||busy||talk||callMuted||typingPause.current)return;
    retryDefaultMic.current=defaultMic;
    setVoiceRecovery("");
    window.speechSynthesis?.resume?.();
    callLife.resume(false);
    void startListening();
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
    if (callLife.isActive()) callLife.next(85);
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
        if (callStarting)
          disableHandsFree(
            "Interruption setup paused while typing. Enable it when ready.",
          );
        stopBarge();
        stopVoiceInput();
        tip(
          "Microphone paused while typing. Send or clear your message to resume.",
        );
      } else if (!value.trim() && typingPause.current) {
        typingPause.current = false;
        setTypingPaused(false);
        if (!callMuted) callLife.resume(!busy && !talk);
      }
    } else if (voiceTurn.current || voiceInputControl.current) stop();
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
      setVoiceRecovery("");
      typingPause.current = false;
      setTypingPaused(false);
      callLife.resume();
    } else {
      callLife.pause();
      if (callStarting)
        disableHandsFree("Interruption setup paused. Enable it when ready.");
      stopBarge();
      setCallMuted(true);
      stopVoiceInput();
      tip("Call muted. Resume when ready.");
    }
  }
  function toggle() {
    if (wakeRequest.current) stopWake();
    if (call) {
      if (callStarting) return;
      if (callMuted || mic) {
        muteCall();
        return;
      }
      if (talk || cloud) {
        interrupt();
        return;
      }
      if (!busy && !typingPause.current) callLife.next(0);
      return;
    }
    if (mic) {
      endCall("Voice input stopped. You can edit or send the draft.");
      return;
    }
    if (cloud || talk) {
      interrupt();
      return;
    }
    if (!busy && !inFlight.current) startListening();
  }
  async function toggleWake() {
    if (wakeRequest.current) {
      stopWake();
      setWakeStatus("Wake phrase disabled.");
      return;
    }
    if (busy || mic || talk || call || draft.trim() || document.hidden || wakeInstalling) {
      setWakeStatus("Finish the current action and clear your draft before enabling wake detection.");
      return;
    }
    const w = window as Win, R = w.SpeechRecognition || w.webkitSpeechRecognition;
    setWakePack(undefined);
    if (!R) {
      setWakeStatus("This browser does not support on-device wake recognition. Use Start voice call instead.");
      return;
    }
    const control = new AbortController();
    wakeRequest.current = control;
    setWake(true);
    setWakeStatus("Checking installed on-device English speech packs…");
    try {
      await startWakeListener(R, control.signal,
        (lang) => {
          if (control.signal.aborted || document.hidden || !mounted.current) return;
          stopWake();
          setWakeStatus("Wake phrase heard. Starting local speech call.");
          beginCall(lang);
        },
        (reason) => {
          if (control.signal.aborted || !mounted.current) return;
          stopWake();
          setWakeStatus(reason);
        },
        (lang) => {
          if (!control.signal.aborted && mounted.current)
            setWakeStatus("Local wake listening active (" + lang + "). Say “Hi, TheAlpha”. Visible page only.");
        },
      );
      if (!control.signal.aborted && mounted.current && wakeRequest.current === control)
        setWakeStatus(previous => previous.startsWith("Local wake listening active") ? previous : "Starting local wake listening. Allow microphone permission if prompted.");
    } catch (error) {
      if (control.signal.aborted || !mounted.current) return;
      stopWake();
      setWakePack(error instanceof WakeSetupError ? error.installLanguage : undefined);
      setWakeStatus(error instanceof WakeSetupError ? error.message : "Could not check local speech support. Check browser permissions and use Start voice call if needed.");
    }
  }
  async function installLocalWakePack() {
    const w = window as Win, R = w.SpeechRecognition || w.webkitSpeechRecognition;
    const lang = wakePack;
    if (!R || !lang || wakeInstalling || document.hidden) return;
    const accepted = await confirmation.ask({
      title: "Install local speech language pack?",
      description: "Your browser may download language data. Download size depends on the browser; Wi-Fi is recommended. This does not enable the microphone.",
      confirmLabel: "Install pack",
      focusFallback: startCallButton.current,
    });
    if (!accepted || !mounted.current || document.hidden) return;
    setWakeInstalling(true);
    setWakeStatus("Installing the browser’s local language pack…");
    try {
      await installWakePack(R, lang);
      if (!mounted.current) return;
      setWakePack(undefined);
      setWakeStatus("Local language pack installed. Click Enable wake phrase to allow listening.");
    } catch (error) {
      if (mounted.current)
        setWakeStatus(error instanceof WakeSetupError ? error.message : "The browser could not install its local language pack.");
    } finally {
      if (mounted.current) setWakeInstalling(false);
    }
  }
  const last = visibleMessages.at(-1);
  const callStatus = callStarting
    ? "Connecting microphone"
    : callMuted
      ? "Microphone muted"
      : typingPaused
        ? "Typing · microphone paused"
        : voiceRecovery ? "Listening paused"
        : mic
          ? "Listening"
          : talk
            ? "Speaking"
            : busy
              ? "Working"
              : "Ready";
  const activityNow = call ? "Voice call · " + callStatus
    : wake ? "Local wake listening"
      : researchProgress ? researchProgress.a : busy ? "Preparing a response"
        : mic ? "Listening to voice input"
          : talk ? "Speaking a response"
            : alarm ? "Timer alarm awaiting acknowledgement"
              : end > 0 ? "Timer running · " + duration(end - now)
                : "No active work";
  const replyControl = (
    <label className="replyMode">
      Replies
      <select value={mode} disabled={busy || call} onChange={(e) => {
        stopWake();
        stop();
        const next = e.target.value as Mode;
        setMode(next);
        localStorage.setItem("reply." + uid, next);
      }}>
        <option value="auto">Match input</option>
        <option value="text">Text only</option>
        <option value="voice">Always speak</option>
      </select>
    </label>
  );
  return (
    <aside
      id="assistant"
      className={
        "assistant card " +
        (chatHome ? "conversation" : "") +
        (call ? " active-call" : "")
      }
    >
      <div className="row">
        <strong>Alpha assistant</strong>
        <div className="tools chat-actions">
          {chatHome ? <>
            {!call && <RealtimeVoice eligible={!busy&&!mic&&!talk&&!wake&&!privateMode&&!draft.trim()} onOpen={()=>{stopWake();stop();show(false);setActivities(false);}}/>}
            {!call && <button
              ref={startCallButton}
              type="button"
              className="icon-control call-launch"
              title="Start voice call"
              aria-label="Start voice call"
              disabled={busy || mic || talk || !!draft.trim()}
              onClick={() => {setActivities(false); beginCall();}}
            ><Phone aria-hidden="true"/></button>}
            {!call && <button
              type="button"
              className="icon-control"
              title={wake ? "Disable wake phrase" : "Enable wake phrase"}
              aria-label={wake ? "Disable wake phrase" : "Enable wake phrase"}
              disabled={!wake && (busy || mic || talk || !!draft.trim() || wakeInstalling)}
              aria-pressed={wake}
              onClick={() => void toggleWake()}
            ><AudioLines aria-hidden="true"/></button>}
            <button type="button" className="icon-control" title="Activities" aria-label="Activities"
              aria-expanded={activities} aria-controls="alpha-activities"
              onClick={() => {show(false);setActivities(!activities);}}
            ><Activity aria-hidden="true"/>{busy && <span className="activity-indicator" aria-hidden="true"/>}</button>
          </> : <button title="Conversation history" aria-label="Conversation history" disabled={busy} onClick={() => expand(!history)}><History aria-hidden="true"/></button>}
          <button
            ref={settingsButton}
            className={chatHome ? "icon-control" : ""}
            title="AI model settings"
            aria-label="AI model settings"
            onClick={() => {
              if (call || wake) endCall();
              setActivities(false);
              show(!settings);
            }}
          >
            <Settings2 />
          </button>
        </div>
      </div>
      {chatHome && !["Local history", "History synced"].includes(historyStatus) && (
        <small className="history-status" role="status">{historyStatus}</small>
      )}
      {chatHome && call && (
        <section
          ref={callSurface}
          tabIndex={-1}
          className="call-surface"
          aria-label="Active voice call"
        >
          <div className="call-core" aria-hidden="true">
            <Core active={mic || talk || busy} />
          </div>
          <div className="call-details">
            <div className="call-heading">
              <strong role="status">{callStatus}</strong>
              <small>Voice call · not saved unless shared · {allowPublicCallContext&&!privateMode?"Follow-up context on":"Follow-up context off"}</small>
            </div>
            <div className="call-controls">
              <button
                type="button"
                className="icon-control"
                aria-pressed={callMuted}
                title={callMuted ? "Resume microphone" : "Mute microphone"}
                aria-label={callMuted ? "Resume microphone" : "Mute microphone"}
                onClick={muteCall}
              >{callMuted ? <MicOff aria-hidden="true"/> : <Mic aria-hidden="true"/>}</button>
              <button
                type="button"
                className="icon-control call-end"
                title="End call" aria-label="End call"
                onClick={() => endCall()}
              ><PhoneOff aria-hidden="true"/></button>
              {!callMuted && !typingPaused && (talk || cloud) && (
                <button type="button" className="icon-control" onClick={interrupt}
                  title="Interrupt and speak" aria-label="Interrupt and speak">
                  <Mic aria-hidden="true"/>
                </button>
              )}
              <button
                type="button"
                className="icon-control"
                title={handsFree ? "Disable hands-free interruption" : "Enable hands-free interruption"}
                aria-label={handsFree ? "Disable hands-free interruption" : "Enable hands-free interruption"}
                aria-pressed={handsFree}
                disabled={callStarting || (!handsFree && (busy || talk))}
                onClick={() => {
                  if (handsFree)
                    disableHandsFree(
                      "Hands-free off. Use Interrupt and speak.",
                    );
                  else {
                    stopVoiceInput();
                    void setupHandsFree();
                  }
                }}
              >
                <AudioLines aria-hidden="true"/>
              </button>
              {lastCallAnswer.current && (
                <button
                  type="button"
                  className="icon-control"
                  title="Share latest answer in chat" aria-label="Share latest answer in chat"
                  disabled={busy || !!draft.trim()}
                  onClick={() => void ask("send that in chat", true)}
                ><MessageSquare aria-hidden="true"/></button>
              )}
            </div>
            {!privateMode && <button type="button" className="link" disabled={busy||talk||callStarting} onClick={()=>void reviewCallContext()}>{allowPublicCallContext?"Turn off cloud call context":"Enable voice conversation context"}</button>}
            {voiceRecovery && <div className="recognition-input" role="status">
              <small>{voiceRecovery}</small>
              <div className="call-controls">
                <button type="button" className="secondary" onClick={()=>resumeVoice()}>Resume listening</button>
                <button type="button" className="secondary" onClick={()=>resumeVoice(true)}>Retry with default microphone</button>
              </div>
            </div>}
            {lastCallAnswer.current && <details className="call-last-answer"><summary>View latest answer (private)</summary><p>{lastCallAnswer.current.a}</p></details>}
            {mic && inputStatus && <div className="recognition-input">
              <small role="status">{inputStatus}</small>
              {inputLevel!==null && <div className="voice-level">
                <meter min={0} max={0.12} value={Math.min(inputLevel,0.12)} aria-label="Speech recognition microphone level"/>
                <small>Input signal {(inputLevel*100).toFixed(1)}% · {inputLevel<0.004?"quiet input":"signal present"}</small>
              </div>}
            </div>}
            <small className="barge-status" role="status">
              {bargeStatus || "Checking call controls…"}
            </small>
            {bargeLevel && (
              <div className="voice-level">
                <meter
                  min={0}
                  max={0.12}
                  value={Math.min(bargeLevel.rms, 0.12)}
                  aria-label="Local microphone input level"
                />
                <small>
                  Input {(bargeLevel.rms * 100).toFixed(1)}% · threshold{" "}
                  {(bargeLevel.threshold * 100).toFixed(1)}%
                </small>
              </div>
            )}
            <small className="call-guidance">
              Say “cut the call” to end or “send that in chat” to share.
              Headphones help prevent speaker echo.
            </small>
          </div>
        </section>
      )}
      {!call && mic && inputStatus && <div className="recognition-input">
        <small role="status">{inputStatus}</small>
        {inputLevel!==null && <div className="voice-level">
          <meter min={0} max={0.12} value={Math.min(inputLevel,0.12)} aria-label="Speech recognition microphone level"/>
          <small>Input signal {(inputLevel*100).toFixed(1)}%</small>
        </div>}
      </div>}
      {chatHome && !call && (wakeStatus || wakePack) && (
        <div className="call-controls idle-call-controls">
          {wakePack && !wake && (
            <button type="button" className="secondary" disabled={wakeInstalling || busy || mic || talk} onClick={() => void installLocalWakePack()}>
              {wakeInstalling ? "Installing pack…" : "Install local language pack"}
            </button>
          )}
          {wakeStatus && <small className="wake-status" role="status">{wakeStatus}</small>}
        </div>
      )}
      {chatHome && !hasTranscript && !call && !wake && !activities && !settings && (
        <small className="call-disclosure">
          Voice calls use browser speech. Wake detection is local and off until enabled.
        </small>
      )}
      {!chatHome && !call && !settings && replyControl}
      {!chatHome && !call && !activities && !settings && (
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
      {!call && !activities && !settings && (
        <span className="state" role="status">
          {wake
            ? "Local wake listener"
            : mic
              ? "Listening"
              : talk
                ? "Speaking"
                : busy
                  ? "Working"
                  : provider
                    ? providers.find((p) => p.id === provider)?.name ||
                      "Cloud AI"
                    : engine
                      ? "On-device AI"
                      : "Local commands"}
        </span>
      )}
      {settings && (
        <AssistantSettings
          onClose={() => { show(false); settingsButton.current?.focus(); }}
          modelName={provider ? providerName(provider) : engine ? "On-device AI" : "Local commands"}
          privateMode={privateMode}
          panels={{
            invitations: modelRole==="owner" ? <InvitationsPanel backend={backend}/> : undefined,
            models: <>
              <div className="settings-card">
          <h4>Cloud provider</h4>
          <label>
            Cloud provider
            <select
              aria-label="Cloud provider"
              disabled={busy}
              value={providerChoice === "auto" || providers.some(p => p.id === providerChoice) ? providerChoice : ""}
              onChange={async (e) => {
                const trigger = e.currentTarget;
                const next = trigger.value;
                if (next && next !== "auto") {
                  if (!await approveProvider(next, trigger) || !mounted.current || inFlight.current) return;
                  consented.current.add(next);
                } else consented.current.clear();
                if (!next) setFreeRoutingApproval(false);
                if (next && engine) {
                  engine.close();
                  setEngine(null);
                  llm.current = null;
                }
                selectProvider(next);
                if (next && next !== "auto") {
                  show(false);
                  tip(
                    "Cloud provider selected. Send your question when ready.",
                  );
                }
              }}
            >
              <option value="auto">Automatic (free providers only)</option>
              <option value="">None (local only)</option>
              {providers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} · {p.model}
                </option>
              ))}
            </select>
          </label>
          <small role="status">{providerStatus}</small>
          <small>{providers.length ? "Connected: " + providers.map(p => p.name).join(", ") : "No provider connection verified yet."}</small>
          {modelRole==="owner" && <small>For Vercel keys, enable ALPHA_VERCEL_FREE_PROVIDERS and set both the key and model ID. Never paste keys here.</small>}
          {providerDiagnostics && <details className="provider-diagnostics">
            <summary>Why is a provider missing?</summary>
            <p>Vercel free-provider mode: <strong>{providerDiagnostics.directEnabled ? "Enabled" : "Disabled (Worker providers only)"}</strong></p>
            {providerDiagnostics.diagnostics.map(row => <div key={row.id}>
              <strong>{row.id === "groq" ? "Groq" : row.id === "gemini" ? "Gemini" : "OpenRouter"}</strong>
              <small>Vercel key: {row.keyPresent ? "Found" : "Missing"} · Model ID: {row.modelPresent ? "Found" : "Missing"} · Worker: {row.workerConfigured ? "Configured" : "Not configured"}</small>
              <small>{!providerDiagnostics.directEnabled ? "Vercel keys ignored until free-provider mode is enabled." : !row.validPair ? "Missing or invalid key/model configuration." : "Vercel pair detected; actual provider availability still requires a request."}</small>
            </div>)}
          </details>}
          {providers.some(p=>p.id==="openai") && <div className="paid-budget">
            <strong>Optional OpenAI API · estimated monthly usage</strong>
            {paidBudget ? <>
              <small>UTC month {paidBudget.month}: ${(paidBudget.reportedMicro/1e6).toFixed(4)} reported estimate
                {" + "}${(paidBudget.reservedMicro/1e6).toFixed(4)} reserved / ${(paidBudget.limitMicro/1e6).toFixed(2)} limit.
                {" "}Available estimate: ${(Math.max(0,paidBudget.limitMicro-paidBudget.reportedMicro-paidBudget.reservedMicro)/1e6).toFixed(4)}.</small>
              <small>{paidBudget.inputTokens.toLocaleString()} input / {paidBudget.outputTokens.toLocaleString()} output tokens reported;
                {" "}{paidBudget.settled} of {paidBudget.requests} paid requests reconciled. Missing usage stays reserved.</small>
            </> : <small>{paidBudgetUnavailable ? "Budget unavailable. Paid requests fail closed." : "Checking budget…"}</small>}
            <button type="button" className="link" disabled={busy} onClick={()=>void refreshPaidBudget()}>Refresh paid usage</button>
            <small>Separate paid API, no automatic fallback. Estimates exclude other API projects or devices and are not a platform hard cap. Native OpenAI audio requires a separate experimental local-only opt-in. Billable tools are not enabled.</small>
          </div>}
          {providerChoice==="auto" && <label>
            Automatic routing
            <select aria-label="Automatic routing" value={routingMode} disabled={busy}
              onChange={event=>{
                const mode=event.target.value==="priority"?"priority":"smart";
                setRoutingMode(mode);localStorage.setItem("routing."+uid,mode);
                consented.current.clear();publicContext.clear();publicCallContext.clear();
              }}>
              <option value="smart">Smart (Gemini detailed, Groq quick)</option>
              <option value="priority">Groq first for every question</option>
            </select>
          </label>}
          {providerChoice === "auto" && (
            <label>
              <input type="checkbox" checked={fallbackEnabled} disabled={busy || !fallbackIds.length}
                aria-label="Remember automatic free routing"
                onChange={async (event) => {
                  if (!event.currentTarget.checked) {
                    setFreeRoutingApproval(false);
                    consented.current.clear();
                    return;
                  }
                  const trigger = event.currentTarget;
                  const accepted = await approveAutomaticRouting(trigger);
                  if (!accepted || !mounted.current || inFlight.current) return;
                  setFreeRoutingApproval(true);
                }} />
              <span className="free-routing-copy">
                Remember automatic free routing on this device
                <small>{fallbackEnabled ? "Enabled. Auto mode switches free providers without additional prompts." : "Confirm once to enable automatic switching for public chat."}</small>
                {fallbackNames && <small>Available: {fallbackNames}</small>}
              </span>
            </label>
          )}
          <button
            type="button"
            className="link"
            disabled={busy}
            onClick={() => void refreshProviders()}
          >
            Check providers again
          </button>
          <small>
            API keys and model IDs stay in .env.local or Worker secrets,
            never in chat or browser storage. The app limits requests; provider
            free limits and billing settings still apply. OpenAI paid usage requires a separate operator opt-in and manual selection.
          </small>
              </div>
              <div className="settings-card">
          <h4>On-device AI</h4>
          {engine ? (
            <button
              className="secondary"
              disabled={busy}
              onClick={() => {
                engine.close();
                privateLocalContext.clear(); privateLocalCallContext.clear();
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
              </div>
            </>,
            voice: <>
              <div className="settings-card">
                <h4>How Alpha replies</h4>
                {replyControl}
          <h4>Microphone input</h4>
          <label>
            <input type="checkbox" aria-label="Noise-reduced microphone" checked={filteredInput}
              disabled={call||mic||busy||wake}
              onChange={event=>{
                const enabled=event.currentTarget.checked;
                setFilteredInput(enabled);
                localStorage.setItem("noise-reduction."+uid,enabled?"on":"off");
              }}/>
            Noise-reduced microphone (supported desktop Chromium browsers)
          </label>
          <small>Uses browser noise suppression, echo cancellation and gain control for recognition when speech-track input is supported. Processing is device-dependent. If speech stops working, switch off and retry with default microphone. Wake remains local-only.</small>
          <h4>Speaking voice</h4>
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
                Automatic (prefer documented female English voice)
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
            Browser voice availability varies by device; if no known female option is installed, choose and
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
              </div>
              <details className="settings-card">
                <summary>Voice, interruption and wake detection</summary>
          <p>
            Speech may use the browser's online service. Call mode automatically
            listens after each spoken reply. Voice turns stay private in this
            call unless you ask to share an answer in chat. Call start
            automatically checks local interruption support. Speak to interrupt
            while its indicator is active; manual Interrupt and speak remains
            available. Use headphones and browser echo cancellation. Wake mode
            is optional, local only, and requires an installed on-device English
            (UK or US) language pack. It never activates in the background.
          </p>
              </details>
            </>,
            privacy: <div className="settings-card">
          <h4>Data sharing</h4>
          <label><input type="checkbox" checked={privateMode} disabled={busy}
            onChange={e=>{setPrivateMode(e.currentTarget.checked);publicContext.clear();publicCallContext.clear();privateLocalContext.clear();privateLocalCallContext.clear();githubContext.current = emptyGitHubContext();personalContext.current=null;setPartial(null);}}/>
            Private mode (on-device model only)</label>
          <small>Private requests are not sent to cloud models or research tools. For confidential information, type it; browser speech services are separate and may process your audio remotely. You can also prefix any question with private:. Cloud providers are for non-sensitive public questions only. Prior private calls and saved memory never enter cloud context.</small>
          <label><input type="checkbox" checked={allowPublicCallContext} disabled={busy||privateMode}
            onChange={async e=>{
              await reviewCallContext();
            }}/> Remember context for non-sensitive cloud calls (this device)</label>
          <small>Off until you approve. Each call starts with empty cloud context; private calls and local memory stay separate.</small>
            </div>,
            memory: <div className="settings-card">
          <details className="memory-settings">
            <summary>Manage memory ({memory.facts.length} saved)</summary>
          <MemoryPanel memory={memory} disabled={busy} confirmDelete={(fact,trigger)=>confirmation.ask({
            title:"Delete this memory?",description:"Remove "+fact.name+" from your saved memory. This does not delete any separately saved notes or chat history.",
            confirmLabel:"Delete memory",destructive:true,focusFallback:settingsButton.current,
          },trigger)}/>
          </details>
            </div>,
            tools: <div className="settings-card">
          <h4>Read-only tools</h4>
          <div data-tool-version={toolVersion}>{registry.manifests().map(tool=><div key={tool.id} className="settings-tool-row">
            <div><strong>{tool.description}</strong><small>{tool.destination} · {registry.isApproved(tool.id)?"Allowed this session":"Ask before use"}</small></div>
            {registry.isApproved(tool.id)&&<button type="button" className="link" onClick={()=>{registry.revoke(tool.id);updateTools(n=>n+1);}}>Revoke</button>}
          </div>)}</div>
          <LocalFilesPanel files={localFiles} update={() => refreshLocalFiles(version => version + 1)}
            disconnect={disconnectLocalFiles} disabled={busy}/>
          <BrowserCompanionPanel client={companion} current={browserState} update={setBrowserState}
            disabled={busy || privateMode} requestApproval={(action, destination) => confirmation.ask({
              title: action === "open" ? "Open this site in the isolated browser?" : action === "preview" ? "Show a private screenshot?" : "Hand the browser to you?",
              description: destination + (action === "open" ? " · Read-only navigation. No automatic account actions." : action === "preview" ? " · Screen content stays in this session and is not sent to a model." : " · You control the separate window. Alpha cannot capture it or automatically resume."),
              confirmLabel: action === "open" ? "Open website" : action === "preview" ? "Show screenshot" : "Take control",
              focusFallback: settingsButton.current,
            })}/>
            </div>,
            history: <div className="settings-card">
              <h4>Conversation history</h4>
              <p>Clear your saved conversation only. Your separately saved notes, tasks and private memory are not deleted.</p>
          {chatHome && <button type="button" className="secondary" title="Clear conversation" aria-label="Clear conversation"
            disabled={busy} onClick={(e) => void clearChat(e.currentTarget)}><Trash2 aria-hidden="true"/> Clear conversation</button>}
            </div>,
          }}
        />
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
      {chatHome && activities && <ActivityPanel items={items} current={activityNow} history={historyStatus} automation={privateMode ? null : automationService} privateMode={privateMode} close={() => setActivities(false)}/>}
      {!settings && !activities &&
        (last || partial || researchProgress ? (
          <div
            className="answers"
            ref={transcript}
            onScroll={trackTranscriptScroll}
            role="log"
            aria-label="Conversation history"
            tabIndex={0}
            aria-live="polite"
          >
            {(chatHome
              ? visibleMessages
              : history
                ? visibleMessages.slice().reverse()
                : last
                  ? [last]
                  : []
            ).map((m) => (
              <section key={m.id}>
                <b className="user-message">{m.q}</b>
                <MarkdownReply text={m.a} />
                {sessionTurns.some(turn => turn.id === m.id) ? (
                  <small className="session-turn-note">Only in this session · not saved to chat history</small>
                ) : <>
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
                </>}
              </section>
            ))}
            {researchProgress && (
              <section className="research-progress" role="status" aria-label="Research progress">
                <b className="user-message">{researchProgress.q}</b>
                <MarkdownReply text={researchProgress.a} />
              </section>
            )}
            {partial && (
              <section
                className="streaming-reply"
                aria-label={partial.failed ? "Incomplete reply" : "Generating reply"}
              >
                <b className="user-message">{partial.q}</b>
                <MarkdownReply text={partial.a || "Thinking…"} streaming={!partial.failed} />
                {partial.failed ? <>
                  <small role="status">Incomplete reply · not saved to history.</small>
                  {continuationProvider(partial) && partial.a.length<MAX_ANSWER && <button className="secondary" type="button" disabled={busy} onClick={()=>void continueReply(partial)}>Continue response</button>}
                  {continuationProvider(partial) && <small>Continue with {providerName(continuationProvider(partial))}. No automatic provider switching.</small>}
                  <button className="secondary" type="button" disabled={busy} onClick={() => void ask(partial.q)}>Retry reply</button>
                </> : <small role="status">Generating reply…</small>}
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
          <div className={chatHome ? "conversation-empty" : ""}>
            <h2>
              {call ? "Voice call active" : "What are we working on today?"}
            </h2>
            <p>
              {call
                ? "Your spoken turns stay private. Type a message anytime or ask Alpha to write an answer in chat."
                : "Ask a question, plan your day or explore an idea. Type below, or use the microphone."}
            </p>
            {chatHome && !call && <div className="chat-starters" aria-label="Things Alpha can do">
              <button type="button" onClick={()=>compose("Check my GitHub")}>Check my GitHub</button>
              <button type="button" onClick={()=>compose("Find jobs")}>Find jobs</button>
              <button type="button" onClick={()=>compose("What can you do?")}>Explore capabilities</button>
            </div>}
          </div>
        ))}
      {chatHome && hasTranscript && !settings && !activities && showLatest && (
        <div className="latest-message-row">
          <button type="button" className="secondary latest-message" aria-label="Jump to latest message"
            title="Jump to latest message" onClick={jumpToLatest}>
            <ArrowDown aria-hidden="true" /> Latest
          </button>
        </div>
      )}
      {privateMode && !settings && <small className="private-mode-indicator">Private mode · cloud and research disabled</small>}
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
              ? call
                ? "Mute call microphone"
                : "Stop microphone"
              : talk
                ? "Interrupt and speak"
                : "Microphone"
          }
          disabled={callStarting || (busy && !cloud)}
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
            disabled={!draft.trim() || busy || callStarting}
          >
            <Send />
          </button>
        )}
      </form>
      {(!chatHome || (!hasTranscript && !settings && !activities && !call)) && <div className="quick">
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
      </div>}
      {confirmation.dialog}
    </aside>
  );
}
