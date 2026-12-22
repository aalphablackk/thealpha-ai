// The Web Speech API provides voice names, language and URI, not gender.
// Prefer an explicitly "female"-labelled English voice, never guess by name.
export type NamedVoice = {
  voiceURI: string;
  name: string;
  lang: string;
  default?: boolean;
};
export function preferredVoice<T extends NamedVoice>(
  voices: T[],
  selectedURI: string,
  language = "en-GB",
): T | undefined {
  const saved = voices.find((v) => v.voiceURI === selectedURI);
  if (saved) return saved;
  const english = voices.filter((v) => v.lang.toLowerCase().startsWith("en"));
  const labelled = english.filter((v) => /\bfemale\b/i.test(v.name));
  return (
    labelled.find((v) => v.lang === language) ??
    labelled[0] ??
    english.find((v) => v.default) ??
    english.find((v) => v.lang === language) ??
    english[0] ??
    voices.find((v) => v.default) ??
    voices[0]
  );
}
