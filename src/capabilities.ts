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
    "## Career & study",
    "- Search supported public job boards using your saved preferences, show matches, and save study topics, notes and project records.",
    "- Try: “Find jobs”, “Show my matches” or “Add topic calculus”.",
    "## Voice and chat",
    "- Talk in a foreground call with mute, interrupt and end-call controls. Start voice call, type whenever you like, or share a spoken answer into chat when you ask.",
    "- Local wake detection and hands-free interruption depend on your browser and microphone.",
    "## Still in development",
    "I cannot independently operate external websites, send messages, submit job applications or execute code yet.",
  ].join("\n\n");
  const speechAnswer = "I can help you stay organized with tasks, timers and daily summaries, search supported job boards, and keep track of study notes and projects. "
    + (modelName ? `With ${modelName} selected, I can also explain ideas, help with code, and brainstorm.` : "Connect a model in settings for explanations, code help and brainstorming.")
    + " You can talk with me in a call or type a message anytime. Independent browser actions and code execution are still in development. What would you like to do?";
  return { answer, speechAnswer };
}
