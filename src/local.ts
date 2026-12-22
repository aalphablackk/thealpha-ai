export type Task = { name: string; done: boolean };
export function duration(value: number) {
  const n = Math.max(0, Math.ceil(value / 1000));
  return [Math.floor(n / 3600), Math.floor(n / 60) % 60, n % 60]
    .slice(n >= 3600 ? 0 : 1)
    .map((x) => String(x).padStart(2, "0"))
    .join(":");
}
export function command(
  input: string,
  tasks: Task[],
  end: number,
  now = new Date(),
  alarmActive = false,
): { answer: string; tasks?: Task[]; end?: number } | null {
  const raw = input
    .replace(/^(?:hey\s+)?\b(?:the )?alpha(?: ai)?\b[,.! ]*/i, "")
    .trim()
    .replace(/^please\s+/i, "");
  const q = raw
    .toLowerCase()
    .replace(/[.?!]+$/, "")
    .trim();
  const day = now.toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  const time = now.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
  const open = tasks
    .map((item, i) => (item.done ? "" : i + 1 + ". " + item.name))
    .filter(Boolean);
  if (
    /^(hello|hi|hey|good morning|good afternoon|good evening|are you there|wake up|who are you|what('|’)s your name)?$/.test(
      q,
    )
  )
    return { answer: "I’m The Alpha Ai. What can I help you with?" };
  if (/^(help|commands|what can you do|show commands)$/.test(q))
    return {
      answer:
        "I can manage tasks, timers, notes and career searches in this workspace. Try “find jobs”, “show my matches”, “daily briefing”, “add task review my project”, “show tasks”, “complete task 1”, “set a timer for 10 minutes”, “add topic calculus” or “summarise this section”. I can also explain, brainstorm and answer general questions with your selected cloud or on-device AI model. Choose or change a configured provider in AI model settings. Start voice call to talk back and forth, with mute, interrupt and end-call controls. I cannot independently operate external websites or perform external actions yet.",
    };
  if (
    /^(?:(?:give me |show me |read )?(?:my |a |the )?(?:daily |morning |today.s )?(?:briefing|overview)|brief me|plan my day)$/.test(
      q,
    )
  ) {
    const intro = "It’s " + time + " on " + day + ". ";
    return {
      answer:
        intro +
        (open.length
          ? "You have " +
            open.length +
            " open task" +
            (open.length === 1 ? "" : "s") +
            ".\n" +
            open.join("\n")
          : "Your task list is clear.") +
        (end > +now ? "\nTimer remaining: " + duration(end - +now) + "." : ""),
    };
  }
  if (
    /^(?:(?:what(?:'s| is)|tell me|show me) (?:the )?)?(?:time(?: is it)?|current time|date|today.s date|day is it)(?: today| now)?$/.test(
      q,
    )
  )
    return { answer: "It’s " + time + " on " + day + "." };
  const add = raw.match(
    /^(?:(?:add|create|new|make)(?: a)? (?:task|to-do)(?: to)?[:\s]+|remind me to\s+|add\s+(?=.+ to my (?:tasks|task list)))(.+)$/i,
  );
  if (add) {
    const name = add[1].replace(/ to my (?:tasks|task list)[.!]?$/i, "").trim();
    if (!name || name.length > 240)
      return { answer: "Use a task name between 1 and 240 characters." };
    return {
      answer:
        "Added “" +
        name +
        "” to your tasks." +
        (raw.toLowerCase().startsWith("remind")
          ? " This is a checklist item without a scheduled alert."
          : ""),
      tasks: [...tasks, { name, done: false }],
    };
  }
  if (
    /^(?:(?:list|show|read|view|what are|what.s on|check)(?: me)? )?(?:my |the )?(?:tasks|task list|to-do list|todos)(?: for today)?$/.test(
      q,
    )
  )
    return {
      answer: open.length
        ? "Open tasks\n" + open.join("\n")
        : "You have no open tasks.",
    };
  const complete = q.match(
    /^(?:complete|finish|check off|mark) (?:task )?(\d+)(?: (?:as )?done)?$/,
  );
  if (complete) {
    const index = Number(complete[1]) - 1;
    return tasks[index]
      ? {
          tasks: tasks.map((task, i) =>
            i === index ? { ...task, done: true } : task,
          ),
          answer: "Completed “" + tasks[index].name + "”.",
        }
      : { answer: "I couldn’t find that task number. Try “show tasks”." };
  }
  if (/^(stop|cancel|clear|dismiss|silence)( the| my)? (timer|alarm)$/.test(q))
    return {
      answer: alarmActive ? "Timer alarm stopped." : end ? "Timer cancelled." : "There’s no timer running.",
      end: 0,
    };
  if (/^(timer|time left|how much time is left|check timer)$/.test(q))
    return {
      answer:
        end > +now
          ? duration(end - +now) + " remaining."
          : "There’s no timer running.",
    };
  const timer = q.match(
    /^(?:(?:start|set)(?: a)? )?(?:timer (?:for )?)?(\d+)\s*[- ]?(s|sec|second|m|min|minute|h|hr|hour)s?(?: timer)?$/,
  );
  if (timer) {
    if (alarmActive) return { answer: "Stop the previous timer alarm first." };
    const secs =
      Number(timer[1]) *
      (timer[2][0] === "h" ? 3600 : timer[2][0] === "m" ? 60 : 1);
    if (!secs || secs > 86400)
      return { answer: "Pick a duration from one second to 24 hours." };
    if (end > +now)
      return {
        answer: "There’s already a timer running. Say “cancel timer” first.",
      };
    return {
      end: +now + secs * 1000,
      answer:
        "Timer started for " +
        duration(secs * 1000) +
        ". Keep this tab open for the alert.",
    };
  }
  return null;
}
