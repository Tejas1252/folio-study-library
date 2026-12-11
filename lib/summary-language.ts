import { franc, francAll } from "franc";

export const summaryLanguages = ["eng", "mar", "hin", "nep", "spa", "por", "fra", "deu", "ita", "nld", "rus", "ukr", "ara", "fas", "cmn", "jpn", "kor", "ben", "tam", "tel", "guj", "kan"];

export function detectSummaryLanguage(pages: string[]) {
  const stride = Math.max(1, Math.floor(pages.length / 20));
  const sample = pages.filter((_, index) => index % stride === 0)
    .map(text => text.slice(0, 1800).replace(/[\uFFFD\p{Co}]/gu, " ")).join(" ");
  const language = franc(sample);
  return language === "und" ? undefined : language;
}

export function isSummaryLanguage(text: string, language?: string) {
  if (!language) return true;
  if (language === "mar" && (/\p{Script=Latin}/u.test(text) || !/\p{Script=Devanagari}/u.test(text))) return false;
  if (language === "eng" && !/\p{Script=Latin}/u.test(text)) return false;
  const letters = (text.match(/\p{L}/gu) ?? []).length;
  if (letters < 22) return language === "mar" || franc(text, { only: [language, ...summaryLanguages], minLength: 6 }) === language;
  const rankings = francAll(text, { only: [language, ...summaryLanguages] });
  if (rankings[0]?.[0] === language) return true;
  const same = rankings.find(([code]) => code === language);
  // Marathi uses a script guard above. Only discard longer Devanagari passages
  // when language identification strongly favors another language.
  return language === "mar" && !!same && (letters < 75 || same[1] >= 0.86);
}
