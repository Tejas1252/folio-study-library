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

async function search(host: string, topic: string, limit: number, offset = 0) {
  const url = new URL(`https://${host}/w/api.php`);
  url.search = new URLSearchParams({
    action: "query", generator: "search", gsrsearch: topic, gsrlimit: String(limit), gsroffset: String(offset),
    gsrnamespace: "0", prop: "extracts|info|pageprops", exintro: "1", explaintext: "1",
    inprop: "url", ppprop: "disambiguation", format: "json", formatversion: "2",
  }).toString();
  const response = await fetch(url, { headers: { "User-Agent": "FolioResearchLibrary/1.0 (educational reading app)" }, signal: AbortSignal.timeout(12000) });
  if (!response.ok) throw new Error(`Research source returned HTTP ${response.status}`);
  const result = await response.json() as { query?: { pages?: WikiPage[] }; error?: { code: string } };
  if (result.error) throw new Error(`Research API returned ${result.error.code}`);
  return (result.query?.pages ?? []).filter(page => page.extract && !page.pageprops).sort((a,b) => a.index - b.index);
}

export async function research(topic: string, count: number, existing: BookPage[]) {
  const results = await Promise.allSettled([
    search("en.wikipedia.org", topic, 20),
    search("en.wikibooks.org", topic, 12),
  ]);
  if (results.every(result => result.status === "rejected")) {
    console.warn("Folio could not reach its research sources", results.filter(result => result.status === "rejected").map(result => result.reason));
    throw new Error("Research sources are temporarily unavailable. Try again in a moment.");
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
        pages.push({ title: item.title, paragraphs, url: item.fullurl, source: new URL(item.fullurl).hostname.includes("wikibooks") ? "Wikibooks" : "Wikipedia" });
      }
    }
  }
  collect(sourceLists);
  if (pages.length < count) {
    const additional = await Promise.allSettled([
      search("en.wikipedia.org", topic, 20, 20),
      search("en.wikibooks.org", topic, 12, 12),
    ]);
    collect(additional.map(result => result.status === "fulfilled" ? result.value : []));
  }
  if (!sourceLists.some(list => list.length) && !pages.length) {
    throw new Error(`No usable articles found for “${topic}”. Check the spelling or choose a broader topic.`);
  }
  if (pages.length < count) throw new Error(`Found ${pages.length} distinct sections with enough unused text. Try a broader topic or request fewer pages.`);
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

export function summarize(page: BookPage) {
  return page.uploadFormat ? page.paragraphs : quickFacts(page).map(simplifySentence);
}
