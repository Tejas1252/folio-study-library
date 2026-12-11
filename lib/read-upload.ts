/// <reference types="vite/client" />

import { hasBrokenPdfText } from "./books";
import { getDocument, GlobalWorkerOptions } from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { maxPdfBytes, maxPdfPages, sourceSections, summarizeUploadedPages, usesMarathi, type SummaryFormat } from "./upload-summary";

GlobalWorkerOptions.workerSrc = workerUrl;

export async function readUploadedPdf(
  file: File, format: SummaryFormat, model: string | null, language: "auto" | "mr",
  progress: (done: number, total: number) => void, writing: (done: number, total: number) => void, scanning: (done: number, total: number) => void,
) {
  if (file.size > maxPdfBytes) throw new Error("Choose a PDF smaller than 25 MB.");
  const header = await file.slice(0, 1024).text();
  if (!header.includes("%PDF-")) throw new Error("Choose a valid PDF file.");
  const task = getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  let shutdown: Promise<void> | undefined;
  task.onPassword = () => { shutdown = task.destroy(); };
  try {
    const pdf = await task.promise;
    if (pdf.numPages > maxPdfPages) throw new Error(`Choose a PDF with ${maxPdfPages} pages or fewer.`);
    const pages: string[] = [];
    let characters = 0;
    for (let number = 1; number <= pdf.numPages; number++) {
      const page = await pdf.getPage(number);
      const content = await page.getTextContent();
      const text = content.items.map(item => "str" in item ? item.str + (item.hasEOL ? "\n" : " ") : "").join("").trim();
      page.cleanup();
      characters += text.length;
      if (characters > 2_000_000) throw new Error("This PDF has too much text. Split it into smaller PDFs and try again.");
      pages.push(text);
      progress(number, pdf.numPages);
    }
    const marathi = language === "mr" || usesMarathi(pages);
    let recovered = 0;
    let ocrUnavailable = false;
    if (marathi) {
      try {
        const { recoverMarathiPages } = await import("./marathi-ocr");
        recovered = await recoverMarathiPages(pdf, pages, scanning);
      } catch {
        ocrUnavailable = true;
      }
    }
    if (!pages.some(Boolean)) throw new Error("No readable text was found. If this is a Marathi scan, choose Marathi or try a clearer copy.");
    const sections = model ? await rewritePages(pages, format, model, writing, marathi) : summarizeUploadedPages(pages, format, marathi);
    const damaged = pages.filter(hasBrokenPdfText).length;
    if (!sections.length && damaged) throw new Error("The PDF contains unreadable characters. Try another copy or an OCR version with selectable Marathi text.");
    if (!sections.length) throw new Error("Folio could not find enough complete sentences to summarize. Try a text-based edition with a simpler layout.");
    return { sections, damaged, recovered, ocrUnavailable, skipped: pages.filter(page => !page).length };
  } catch (failure) {
    if (shutdown) throw new Error("Unlock the password-protected PDF before uploading it.");
    throw failure;
  } finally {
    await (shutdown ?? task.destroy());
  }
}

async function rewritePages(pages: string[], format: SummaryFormat, model: string, progress: (done: number, total: number) => void, marathi: boolean) {
  const sources = sourceSections(pages, marathi);
  const sections = [];
  for (const { title, text } of sources) {
    progress(sections.length + 1, sources.length);
    const response = await fetch("/api/summaries/rewrite", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, model }),
    });
    if (!response.ok) throw new Error(`${title}: ${(await response.json<{ error: string }>()).error}`);
    const result = await response.json<{ heading: string; paragraphs: string[] }>();
    sections.push({ title, paragraphs: result.paragraphs, summaryHeading: result.heading, url: "", source: "Uploaded PDF", uploadFormat: format });
  }
  return sections;
}
