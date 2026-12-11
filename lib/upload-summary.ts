import { hasBrokenPdfText, simplifySentence, splitSentences, type BookPage } from "./books";

export type SummaryFormat = "single" | "chunks";

export const maxPdfBytes = 25 * 1024 * 1024;
export const maxPdfPages = 300;
export const maxSummarySections = 30;
export const maxSectionPoints = 8;
export const marathiLetterCount = (value: string) => (value.match(/\p{Script=Devanagari}/gu) ?? []).length;
const letterCount = (value: string) => (value.match(/[\p{L}\p{M}]/gu) ?? []).length;
export const isMarathiText = (value: string) => marathiLetterCount(value) >= Math.max(5, letterCount(value) * 0.6);
export function usesMarathi(pages: string[]) {
  // Recognize Devanagari prose even when the book contains some English quotations.
  return pages.filter(page => isMarathiText(page)).length >= Math.max(1, pages.filter(Boolean).length * 0.35);
}

export function displaySourceRange(page: BookPage) {
  if (!page.uploadFormat || !isMarathiText(page.paragraphs.join(" "))) return page.title;
  const numbers = page.title.match(/\d+/g) ?? [];
  if (!numbers.length) return page.title;
  const digits = new Intl.NumberFormat("mr", { numberingSystem: "deva" });
  const range = numbers.map(number => digits.format(Number(number))).join("–");
  return `${numbers.length > 1 ? "मूळ पाने" : "मूळ पान"} ${range}`;
}

const pagesPerSection = 10;

const legal = /all rights reserved|copyright act|\bISBN\b|no part of this (?:book|publication|work)|(?:noncommercial|non-commercial) and personal use|retrieval system|without (?:the )?(?:prior|written) permission|\bterms of use\b/i;
const frontHeading = /^(?:copyright|(?:table of )?contents|dedication|acknowledg(?:e)?ments|foreword|preface|about (?:the )?authors?|praise for\b.*|advance praise\b.*)$/i;
const backHeading = /^(?:index|bibliography|references|endnotes|works cited|notes)$/i;
const plainPhrases: [RegExp, string][] = [
  [/\bin order to\b/gi, "to"],
  [/\bdue to the fact that\b/gi, "because"], [/\ba large number of\b/gi, "many"],
  [/\bat the present time\b/gi, "now"], [/\bin the event that\b/gi, "if"],
  [/\bhas the ability to\b/gi, "can"], [/\bmake use of\b/gi, "use"],
];

export function uploadTitle(filename: string) {
  const title = filename.replace(/\.pdf$/i, "").split("{")[0].replace(/_+/g, " ").replace(/\s+/g, " ").trim();
  return (title.length > 100 ? title.slice(0, 98).replace(/\s+\S*$/, "") + "…" : title) || "Uploaded book";
}

function cleanPages(pages: string[]) {
  const lines = pages.map(page => page.normalize("NFKC").replaceAll("\u00ad", "").split(/\r?\n/).map(line => line.trim()).filter(Boolean));
  const edgeCounts = new Map<string, number>();
  for (const page of lines) {
    for (const line of new Set([page[0], page[1], page.at(-2), page.at(-1)])) {
      if (line && line.length < 110 && !/[.!?।॥]$/.test(line)) edgeCounts.set(line, (edgeCounts.get(line) ?? 0) + 1);
    }
  }
  return lines.map((page, index) => {
    const top = page.slice(0, 5);
    const copyrightPage = index < 35 && page.filter(line => legal.test(line)).length >= 2;
    const headings = top.some(line => frontHeading.test(line) || (index > pages.length * .7 && backHeading.test(line)));
    const contentsRows = page.filter(line => /\.{3,}\s*\d+\s*$|(?:^|\s)chapter\s+\d+.+\s\d+$/i.test(line)).length;
    if (copyrightPage || headings || contentsRows >= 3) return [];
    return page.filter(line => !legal.test(line) && !/^\s*(?:\d+|[ivxlcdm]{1,8})\s*$/i.test(line) &&
      (edgeCounts.get(line) ?? 0) < 3 && !/^\s*chapter\s+\d+(?:\s*[:.—–-].*)?$/i.test(line) &&
      !(line.length < 90 && /[A-Z]{3}/.test(line) && line === line.toUpperCase() && !/[.!?।॥]$/.test(line)));
  });
}

function readableSentences(lines: string[]) {
  const prose = lines.join("\n").replace(/([a-z])-\n(?=[a-z])/g, "$1").replace(/\s+/g, " ");
  return prose.split(/(?<=[।॥])\s*/u).flatMap(splitSentences).filter(sentence => !hasBrokenPdfText(sentence));
}

function standaloneSentences(lines: string[], marathi: boolean) {
  return readableSentences(lines).filter(sentence => {
    const words = sentence.match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
    return words.length >= (marathi ? 4 : 7) && words.length <= 75 && (!marathi || isMarathiText(sentence)) &&
      /^[“"'(]*[\p{L}\p{N}]/u.test(sentence) && /[.!?।॥][”"'’)]*$/u.test(sentence) &&
      !/\b(?:no|fig|chap|vol|pp|ed)\.$/i.test(sentence) &&
      !/\b(?:and|or|the|were|was)[.?!][”"')]*$/i.test(sentence) &&
      !/^(?:and|or|but|also|it|he|she|they|this|these|those|such|however|we|I)\b|\b(?:figure|table|page)\s+\d/i.test(sentence) &&
      !legal.test(sentence);
  });
}

const stop = new Set("about after again against almost among and another because before being between both could does during each first from have into more most only other over same should some than that their them then there these they this those through under used very what when where which while will with would your".split(" "));
const terms = (sentence: string) => new Set((sentence.toLowerCase().match(/[\p{L}\p{M}]{4,}/gu) ?? []).filter(word => !stop.has(word)));

function keyPoints(lines: string[][], marathi: boolean) {
  const seen = new Set<string>();
  const candidates = lines.flatMap(page => standaloneSentences(page, marathi)).filter(sentence => {
    const key = sentence.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()
      .replace(/\b(lesson|chapter|section|page|activity) \d+\b/g, "$1");
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const frequency = new Map<string, number>();
  const scored = candidates.map((sentence, index) => {
    const words = terms(sentence);
    for (const word of words) frequency.set(word, (frequency.get(word) ?? 0) + 1);
    return { sentence, index, words };
  });
  const selected: typeof scored = [];
  const used = new Set<string>();
  for (let index = 0; index < Math.min(scored.length, maxSectionPoints); index++) {
    const score = (candidate: typeof scored[number]) => {
      let importance = 0;
      for (const word of candidate.words) importance += Math.min(4, (frequency.get(word) ?? 1) - 1) - (used.has(word) ? 2 : 0);
      const distance = selected.length
        ? Math.min(...selected.map(other => Math.abs(candidate.index - other.index))) / Math.max(1, scored.length - 1)
        : 0;
      return importance / Math.sqrt(candidate.words.size || 1) + 4 * distance
        + (/\b(?:because|means|leads? to|found|can cause|for example|shows?|warns?|instead)\b/i.test(candidate.sentence) ? 2 : 0)
        + (candidate.sentence.length <= 175 ? 1 : 0)
        - (/\b(?:I|my|we|our)\b/.test(candidate.sentence) ? 3 : 0);
    };
    const next = scored.filter(candidate => !selected.includes(candidate) && !selected.some(other => {
      const common = [...candidate.words].filter(word => other.words.has(word)).length;
      return common >= 4 && common / Math.max(candidate.words.size, other.words.size) >= 0.72;
    })).map(candidate => ({ candidate, score: score(candidate) })).sort((a, b) => b.score - a.score)[0]?.candidate;
    if (!next) break;
    selected.push(next);
    for (const word of next.words) used.add(word);
  }
  const english = /\b(?:the|and|with|from|that|are|they|their|when|which|of|to|it)\b/i.test(candidates.join(" ")) &&
    !/[^\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]/u.test(candidates.join(" "));
  return selected.sort((a, b) => a.index - b.index).map(({ sentence }) => {
    if (marathi || !english) return sentence;
    for (const [phrase, simpler] of plainPhrases) {
      sentence = sentence.replace(phrase, match => /^[A-Z]/.test(match) ? simpler[0].toUpperCase() + simpler.slice(1) : simpler);
    }
    return simplifySentence(sentence);
  });
}

export function uploadedSections(pages: string[]) {
  const content = cleanPages(pages);
  const sections: { title: string; included: string[][] }[] = [];
  for (let start = 0; start < pages.length; start += pagesPerSection) {
    const end = Math.min(start + pagesPerSection, pages.length);
    const included = content.slice(start, end);
    const first = start + included.findIndex(lines => lines.length) + 1;
    const last = start + included.findLastIndex(lines => lines.length) + 1;
    if (last <= start) continue;
    sections.push({
      title: first === last ? `Source page ${first}` : `Source pages ${first}–${last}`,
      included,
    });
  }
  return sections;
}

export function summarizeUploadedPages(pages: string[], format: SummaryFormat, marathi = usesMarathi(pages)): BookPage[] {
  return uploadedSections(pages).flatMap(({ title, included }) => {
    const paragraphs = keyPoints(included, marathi);
    return paragraphs.length ? [{ title, paragraphs, url: "", source: "Uploaded PDF", uploadFormat: format }] : [];
  });
}

export function sourceSections(pages: string[], marathi = usesMarathi(pages)) {
  return uploadedSections(pages).map(({ title, included }) => ({
    title,
    text: included.map(lines => readableSentences(lines).filter(sentence => !marathi || isMarathiText(sentence)).join(" ")).filter(Boolean).join("\n\n"),
  })).filter(section => section.text.split(/\s+/).length >= 12);
}
