import assert from "node:assert/strict";
import test from "node:test";
import { correctTopic, quickFacts, type Book } from "../lib/books";
import { makePdf } from "../lib/pdf";
import { summarizeUploadedPages, uploadTitle } from "../lib/upload-summary";

test("corrects a common psychology typo while preserving user-entered casing", () => {
  assert.equal(correctTopic("human psycology"), "human psychology");
  assert.equal(correctTopic("Human Psycology"), "Human Psychology");
  assert.equal(correctTopic("Other topics"), "Other topics");
});

test("summaries skip common front matter and reassemble wrapped sentences", () => {
  const source = [
    "Copyright\nAll rights reserved.\nNo part of this work may be reproduced.",
    "Contents\nChapter 1 Remembering things .......... 4",
    "Students retrieve information more easily when they practice recalling it,\nespecially when reviews are spread across several days.",
  ];
  const sections = summarizeUploadedPages(source, "single");
  assert.equal(sections.length, 1);
  assert.equal(sections[0].title, "Source page 3");
  assert.deepEqual(sections[0].paragraphs, [
    "Students retrieve information more easily when they practice recalling it, especially when reviews are spread across several days.",
  ]);
  assert.equal(uploadTitle("Memory_Notes{Author.pdf"), "Memory Notes");
});

test("quick read stays concise and PDF exports preserve section counts", () => {
  const section = {
    title: "Working memory", source: "Wikipedia", url: "https://en.wikipedia.org/wiki/Working_memory",
    paragraphs: ["Working memory holds information briefly.", "It changes during childhood.", "The first experiment used separate tasks.", "The results depended on the task."],
  };
  assert.equal(quickFacts(section).length, 3);
  const book: Book = {
    id: "demo", topic: "Memory", created: 0, pages: [section, section],
    read: false, summarized: false, completed: [], readingCompleted: [],
  };
  const document = new TextDecoder().decode(makePdf(book));
  assert.match(document, /^%PDF-1\.4/);
  assert.match(document, /\/Count 2\b/);
  assert.match(document, /\/MediaBox \[0 0 612 1008\]/);
});

test("uploaded Marathi summaries keep complete Devanagari sentences", async () => {
  const text = "नियमित सराव केल्याने नवीन माहिती अधिक काळ लक्षात राहते। शिकलेली माहिती आठवण्याचा प्रयत्न केल्याने स्मरणशक्ती अधिक मजबूत होते।";
  const sections = summarizeUploadedPages([text], "single");
  assert.equal(sections.length, 1);
  assert.deepEqual(sections[0].paragraphs, text.split(/(?<=।)\s+/u));
  const { needsUnicodeSummary, renderSummaryPrint } = await import("../lib/summary-print");
  const book = { topic: "स्मरणशक्ती", pages: sections };
  assert.ok(needsUnicodeSummary(book));
  assert.match(renderSummaryPrint(book), /नियमित सराव केल्याने/);
});

test("research retries a temporary source failure and keeps the requested page count", async (context) => {
  const { research } = await import("../lib/books");
  let attempts = 0;
  context.mock.method(globalThis, "fetch", async (address: URL) => {
    if (address.hostname !== "en.wikipedia.org") return Response.json({ query: { pages: [] } });
    if (++attempts === 1) return new Response(null, { status: 503 });
    return Response.json({ query: { pages: [{
      title: "Astronomy", index: 1, fullurl: "https://en.wikipedia.org/wiki/Astronomy",
      extract: "Astronomy studies objects and events that occur outside Earth's atmosphere. Astronomers compare observations from different telescopes to learn more about distant stars.",
    }] } });
  });
  const sections = await research("Astronomy", 1, []);
  assert.equal(attempts, 2);
  assert.equal(sections.length, 1);
  assert.equal(sections[0].title, "Astronomy");
});

test("PDF summaries omit broken glyphs and retain readable Marathi", async () => {
  const { summarize } = await import("../lib/books");
  const text = "नियमित सराव केल्याने नवीन माहिती अधिक काळ लक्षात राहते।";
  const broken = "शिकलेली माहिती आठवण्याचा प्रयत्न \uFFFD\uE000 केल्याने स्मरणशक्ती वाढते।";
  const [section] = summarizeUploadedPages([text + " " + broken], "single");
  assert.deepEqual(section.paragraphs, [text]);
  assert.deepEqual(summarize({ ...section, paragraphs: [broken, text] }), [text]);
});

test("Marathi notes exclude English quotes and can include more than five distinct ideas", async () => {
  const { displaySourceRange } = await import("../lib/upload-summary");
  const content = [
    "दररोज वाचन केल्याने शब्दसंग्रह वाढतो।",
    "नवीन कौशल्य शिकताना लहान उद्दिष्टे ठेवा।",
    "पुरेशी झोप घेतल्याने शरीराला विश्रांती मिळते।",
    "मित्रांशी बोलल्याने अडचणी समजून घेता येतात।",
    "पाणी पिण्याची सवय आरोग्यासाठी उपयुक्त आहे।",
    "नियमित व्यायामामुळे शरीर मजबूत आणि लवचिक राहते।",
    "कामाच्या मध्ये थोडा वेळ विश्रांती घ्या।",
    "बागेत फिरल्याने मनाला शांत वाटू शकते।",
    "An English quotation is included in the original Marathi book.",
  ];
  const [section] = summarizeUploadedPages([content.join(" ")], "single");
  assert.equal(section.paragraphs.length, 8);
  assert.ok(section.paragraphs.every(line => !/[A-Za-z]/.test(line)));
  assert.equal(displaySourceRange(section), "मूळ पान १");
});

test("summary language distinguishes Marathi and Hindi and excludes mixed Marathi lines", async () => {
  const { detectSummaryLanguage, isSummaryLanguage } = await import("../lib/summary-language");
  const marathi = "नियमित सराव केल्याने नवीन माहिती अधिक काळ लक्षात राहते। शिकलेली माहिती आठवण्याचा प्रयत्न केल्याने स्मरणशक्ती अधिक मजबूत होते।";
  assert.equal(detectSummaryLanguage([marathi]), "mar");
  assert.equal(detectSummaryLanguage(["यह एक परीक्षण है जिसमें हम हिंदी भाषा में जानकारी प्राप्त करने का प्रयास करते हैं।"]), "hin");
  assert.equal(isSummaryLanguage("नियमित सराव केल्याने memory अधिक मजबूत होते।", "mar"), false);
  assert.equal(isSummaryLanguage(marathi, "mar"), true);
});
