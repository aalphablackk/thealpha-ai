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
