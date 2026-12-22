// Keep browser speech utterances short. Some voices stall on long utterances.
export function speechChunks(text: string, max = 350): string[] {
  const result: string[] = [];
  let remaining = text.replace(/\s+/g, " ").trim();
  while (remaining) {
    if (remaining.length <= max) { result.push(remaining); break; }
    const limit = remaining.slice(0,max);
    const punctuation = Math.max(limit.lastIndexOf(". "),limit.lastIndexOf("! "),limit.lastIndexOf("? "));
    const space = limit.lastIndexOf(" ");
    const cut = punctuation >= max/3 ? punctuation+1 : space >= max/3 ? space : max;
    result.push(remaining.slice(0,cut).trim());
    remaining = remaining.slice(cut).trim();
  }
  return result;
}

/** Speak the content, rather than Markdown's decorative delimiters. */
export function markdownSpeechText(text: string): string {
  return text
    .replace(/^\s*~~~.*$|^\s*`{3}.*$/gm, "")
    .replace(/^\s*#{1,6}\s+/gm, "")
    .replace(/^\s*[-*_]{3,}\s*$/gm, "")
    .replace(/^\s*\|?(?:\s*:?-{3,}:?\s*\|)+\s*:?-{0,}:?\s*\|?\s*$/gm, "")
    .replace(/^\s*[-+*]\s+/gm, "")
    .replace(/!?\[([^\]]*)\]\([^)]+\)/g, "$1")
    .replace(/(\*\*|__|~~)(.+?)\1/g, "$2")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/^\s*>\s?/gm, "")
    .replace(/^\s*\|(.+)\|\s*$/gm, (_, row: string) => row.split("|").map(cell => cell.trim()).join(", "))
    .trim();
}
