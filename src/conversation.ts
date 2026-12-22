export type Mode = "auto" | "voice" | "text";
export function shouldSpeak(mode: Mode, spoken: boolean) {
  return mode === "voice" || (mode === "auto" && spoken);
}
export function careerIntent(value: string) {
  const q = value
    .trim()
    .toLowerCase()
    .replace(/^(hey )?(the )?alpha( ai)?[,.! ]*/, "")
    .replace(/^(can you |could you )?(please )?/, "")
    .replace(/[.?!]+$/, "")
    .trim();
  if (
    /^(find|search( for)?|check( for)?|look for|refresh|fetch|get)( me)? (some |my |new |personalized |relevant |latest )*(career opportunities|jobs|job matches|opportunities|vacancies|roles)( for me| now| today)?$/.test(
      q,
    )
  )
    return "search";
  if (
    /^(show|read|list|what are)( me)? (my |the |latest )*(jobs|matches|job matches|opportunities|career opportunities|career digest)$/.test(
      q,
    )
  )
    return "latest";
  if (
    /^(why (did |does )?(the |this )?(first |top )?(one|job|role|match)( match( me)?)?|tell me (more )?about (the )?(first|top) (one|job|role|match))$/.test(
      q,
    )
  )
    return "why";
  return null;
}
export type Intent = NonNullable<ReturnType<typeof careerIntent>>;
