export type CapabilityContext = { modelName?: string };

// This catalogue describes implemented capabilities, not future roadmap items.
export function capabilityAnswer({ modelName }: CapabilityContext = {}) {
  const learning = modelName
    ? `Your chosen AI model (**${modelName}**) can explain concepts, brainstorm, draft text and help with code. Cloud use requires consent and an available provider.`
    : "Choose a configured cloud or on-device AI model in AI model settings for explanations, brainstorming, writing and code help. Built-in workspace commands work without a model.";
  const answer = [
    "Here’s what I can help you with right now:",
    "## Learn & create",
    "- " + learning,
    "- Try: “Explain how neural networks work” or “Help me plan a Python project”.",
    "## Stay organized",
    "- Manage task lists, mark tasks complete, summarize your day and set timers that ring until you stop them.",
    "- Try: “Add task review my project” or “Set a timer for 10 minutes”.",
    "- With your signed-in owner-only Worker, try “Remind me tomorrow at 9am to review my project”, “Watch public GitHub repo octocat/Hello-World every 24 hours”, or “Show automations”. Review and approve writes. Activities shows verified status; no closed-tab notification delivery.",
    "## Memory & research",
    "- Save explicit private facts, edit or delete them in Settings, and recall them without sending them to an AI provider.",
    "- Try: “Remember my preferred language is Python”, “What is my preferred language?” or “Check GitHub repo owner/repository”. Public profiles, repository metadata, branch listing, merge-candidate triage and bounded branch-specific repository review, README excerpts, Wikipedia references and Crossref paper metadata come directly from the source with your approval. Try “Check my GitHub” followed by your profile URL, “Audit public repo owner/repository”, “Show branches”, “What can we merge?”, “Compare branch feature/name”, “Review branch main”, “Read GitHub README owner/repository”, “Search Wikipedia for machine learning” or “Find research papers on edge computing”.",
    "- Try: “Call me Alpha”, “What are we working on now?” or “What did we discuss about publishing?” to recall private saved records without calling a model. Follow a work overview with “What about WriteMuse?” or ask “Show my applications” and then “And interviews?”. Try “Mark project WriteMuse as in progress” to review and confirm an actual private workspace status update (not an external action).",
    "## Career & study",
    "- Search supported public job boards using your saved preferences, show matches, and save study topics, notes and project records.",
    "- Try: “Find jobs”, “Show my matches” or “Add topic calculus”.",
    "## Voice and chat",
    "- Talk in a foreground call with mute, interrupt and end-call controls. Start voice call, type whenever you like, or share a spoken answer into chat when you ask.",
    "- Local wake detection and hands-free interruption depend on your browser and microphone.",
    "## Local files",
    "- Choose one folder in Settings → Connected tools. Use /local list, /local find README, or /local read README.md to inspect supported text files privately and read-only. No upload, writing or execution.",
    "## Browser companion",
    "- Pair your optional local isolated browser to open an approved website and preview it privately. Try “Open website https://github.com/”. The separate browser supports manual takeover, not autonomous site writes.",
    "## Still in development",
    "I cannot independently operate external websites or account pages, send messages, submit job applications or execute code yet.",
  ].join("\n\n");
  const speechAnswer = "I can help you stay organized with tasks, timers and daily summaries, search supported job boards, look up public GitHub profiles and repositories, README excerpts and scholarly references, and remember facts you explicitly save. "
    + (modelName ? `With ${modelName} selected, I can also explain ideas, help with code, and brainstorm.` : "Connect a model in settings for explanations, code help and brainstorming.")
    + " You can talk with me in a call or type a message anytime. I can open a read-only approved website with your paired local browser. Independent site writes and code execution are still in development. What would you like to do?";
  return { answer, speechAnswer };
}
