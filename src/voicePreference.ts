// The Web Speech API provides voice names, language and URI, not gender.
// Microsoft documents these named English voices; match exact exposed names
// (including Microsoft's common locale suffix), not arbitrary names.
const microsoftFemale = /^(?:Microsoft )?(?:Jenny|Aria|Sonia)(?: Online)?(?: \(Natural\))?(?: - English \((?:United Kingdom|United States)\))?$/i;
const microsoftStandard = /^Microsoft (?:Hazel|Susan|Zira)(?: Desktop)?(?: - English \((?:United Kingdom|United States|Great Britain)\))?$/i;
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
  const natural = english.filter((v) => /^Microsoft /i.test(v.name) && microsoftFemale.test(v.name) && (/Sonia/i.test(v.name) ? v.lang.toLowerCase() === "en-gb" : v.lang.toLowerCase() === "en-us"));
  const labelled = english.filter((v) => /\bfemale\b/i.test(v.name) || microsoftStandard.test(v.name));
  const sameLanguage = (v: T) => v.lang.toLowerCase() === language.toLowerCase();
  return (
    natural.find(sameLanguage) ??
    labelled.find(sameLanguage) ??
    natural[0] ??
    labelled[0] ??
    english.find((v) => v.default) ??
    english.find((v) => v.lang === language) ??
    english[0] ??
    voices.find((v) => v.default) ??
    voices[0]
  );
}
