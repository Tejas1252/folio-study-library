export type BookPage = {
  title: string;
  paragraphs: string[];
  url: string;
  source: string;
  uploadFormat?: "single" | "chunks";
  summaryHeading?: string;
};

export type Book = {
  id: string;
  topic: string;
  pages: BookPage[];
  created: number;
  read: boolean;
  summarized: boolean;
  completed: number[];
  readingCompleted: number[];
};

type WikiPage = {
  index: number;
  title: string;
  extract?: string;
  fullurl: string;
  pageprops?: { disambiguation?: string };
};

const key = (value: string) => value.toLowerCase().normalize("NFKC").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
export function correctTopic(value: string) {
  return value.replace(/\b(?:psycology|psycholgy|pschology|psyhology|psychlogy|psycholopy)\b/gi, spelling => {
    if (spelling === spelling.toUpperCase()) return "PSYCHOLOGY";
    return /^[A-Z]/.test(spelling) ? "Psychology" : "psychology";
  });
}

export const topicKey = key;
export const splitSentences = (value: string) => [...new Intl.Segmenter("en", { granularity: "sentence" }).segment(value)]
  .map(item => item.segment.trim()).filter(Boolean);

// Keep the opening context, then favor concrete details that can stand on their own.
function selectFacts(content: string[]) {
  const facts = content.map((sentence, index) => {
    const specific = /\b\d[\d,.]*\b|\b(?:first|only|unusual|discovered|experiment|exception|rarely)\b/i.test(sentence);
    const dependent = /^(?:it|they|this|these|those|he|she|such|however|therefore)\b/i.test(sentence);
    const score = (specific ? 3 : 0) + (sentence.length <= 170 ? 2 : 0) - (dependent ? 3 : 0);
    return { sentence, index, score };
  });
  const context = facts.shift();
  if (!context) return [];
  const details = facts.sort((a, b) => b.score - a.score).slice(0, 2).sort((a, b) => a.index - b.index);
  return [context.sentence, ...details.map(fact => fact.sentence)];
}

export function quickFacts(page: BookPage) {
  return selectFacts(page.paragraphs.flatMap(splitSentences));
}

export class ResearchError extends Error {
  constructor(message: string, readonly status: 422 | 503) {
    super(message);
  }
}

class SourceResponseError extends Error {
  constructor(readonly retryable: boolean) { super("Research source returned an error"); }
}

const researchSources = [
  { host: "en.wikipedia.org", name: "Wikipedia", limit: 20 },
  { host: "en.wikibooks.org", name: "Wikibooks", limit: 12 },
  { host: "en.wikiversity.org", name: "Wikiversity", limit: 12 },
];

async function search(host: string, topic: string, limit: number, offset = 0) {
  const url = new URL(`https://${host}/w/api.php`);
  url.search = new URLSearchParams({
    action: "query", generator: "search", gsrsearch: topic, gsrlimit: String(limit), gsroffset: String(offset),
    gsrnamespace: "0", prop: "extracts|info|pageprops", exintro: "1", explaintext: "1",
    inprop: "url", ppprop: "disambiguation", format: "json", formatversion: "2",
  }).toString();
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch(url, {
        headers: { "User-Agent": "FolioResearchLibrary/1.0 (educational reading app)" },
        signal: AbortSignal.timeout(5500),
      });
      if (!response.ok) {
        const retryAfter = response.headers.get("Retry-After");
        throw new SourceResponseError(response.status >= 500 || (response.status === 429 && (!retryAfter || retryAfter === "0")));
      }
      const result = await response.json() as { query?: { pages?: WikiPage[] }; error?: { code: string } };
      if (result.error) throw new SourceResponseError(result.error.code === "maxlag" || result.error.code === "ratelimited");
      return (result.query?.pages ?? []).filter(page =>
        page.extract && page.fullurl && page.pageprops?.disambiguation === undefined,
      ).sort((a, b) => a.index - b.index);
    } catch (failure) {
      if (attempt || (failure instanceof SourceResponseError && !failure.retryable)) throw failure;
      await new Promise(resolve => setTimeout(resolve, 250));
    }
  }
}


export async function research(topic: string, count: number, existing: BookPage[]) {
  const fetchBatch = (offset: number) => Promise.allSettled(researchSources.map(
    ({ host, limit }) => search(host, topic, limit, limit * offset),
  ));
  const results = await fetchBatch(0);
  if (results.every(result => result.status === "rejected")) {
    console.warn("Folio could not reach its research sources", results.filter(result => result.status === "rejected").map(result => result.reason));
    throw new ResearchError("The research sources are temporarily unavailable. Your topic is still filled in. Try again in a moment.", 503);
  }
  const used = new Set(existing.flatMap(page => page.paragraphs.flatMap(splitSentences)).map(key));
  const sourceLists = results.map(result => result.status === "fulfilled" ? result.value : []);
  const pages: BookPage[] = [];
  const usedUrls = new Set(existing.map(page => page.url));
  function collect(lists: WikiPage[][]) {
    for (let i = 0; i < Math.max(...lists.map(list => list.length)) && pages.length < count; i++) {
      for (const list of lists) {
        const item = list[i];
        if (!item || pages.length === count || usedUrls.has(item.fullurl)) continue;
        const fresh = new Map<string, string>();
        for (const sentence of splitSentences(item.extract!.replace(/\s+/g, " "))) {
          const id = key(sentence);
          if (sentence.length >= 45 && sentence.length <= 360 && !used.has(id)) fresh.set(id, sentence);
          if (fresh.size === 16) break;
        }
        if (fresh.size < 2) continue;
        const paragraphs = selectFacts([...fresh.values()]);
        for (const sentence of paragraphs) used.add(key(sentence));
        usedUrls.add(item.fullurl);
        pages.push({ title: item.title, paragraphs, url: item.fullurl, source: researchSources.find(source => source.host === new URL(item.fullurl).hostname)?.name ?? "Open learning resource" });
      }
    }
  }
  collect(sourceLists);
  for (let offset = 1; offset <= 2 && pages.length < count; offset++) {
    const additional = await fetchBatch(offset);
    const lists = additional.map(result => result.status === "fulfilled" ? result.value : []);
    collect(lists);
    if (lists.every(list => !list.length)) break;
  }
  if (!pages.length) {
    throw new ResearchError(`No fresh, usable sections found for “${topic}”. Try a related topic from the suggestions.`, 422);
  }
  if (pages.length < count) {
    throw new ResearchError(`Folio found ${pages.length} fresh sections for “${topic}”. Request ${pages.length} total pages or fewer, or try a broader topic.`, 422);
  }
  return pages;
}

const simplerWords: Record<string, string> = {
  approximately: "about", additionally: "also", subsequently: "later",
  numerous: "many", primarily: "mainly", typically: "usually", frequently: "often",
  prior: "earlier", various: "several", comprises: "includes", encompass: "include",
  individuals: "people", utilizes: "uses", utilize: "use", methodology: "method",
  demonstrates: "shows", indicates: "suggests", fundamental: "basic",
  commence: "start", obtain: "get", retain: "keep",
  sufficient: "enough", requires: "needs", nevertheless: "still",
  terminology: "terms", considerable: "large",
};
export function simplifySentence(sentence: string) {
  return sentence.replace(/\b[a-z]+\b/gi, word => {
    const substitute = simplerWords[word.toLowerCase()];
    return substitute && /^[A-Z]/.test(word) ? substitute[0].toUpperCase() + substitute.slice(1) : substitute ?? word;
  });
}

export const hasBrokenPdfText = (text: string) =>
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\uFFFD\p{Co}]|[\u25A0-\u25AF\u2580-\u259F]{2,}/u.test(text);

export function summarize(page: BookPage) {
  return page.uploadFormat ? page.paragraphs.filter(text => !hasBrokenPdfText(text)) : quickFacts(page).map(simplifySentence);
}
