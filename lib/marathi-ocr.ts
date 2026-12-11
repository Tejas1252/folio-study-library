/// <reference types="vite/client" />

import { createWorker } from "tesseract.js";
import workerPath from "tesseract.js/dist/worker.min.js?url";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { hasBrokenPdfText } from "./books";
import { marathiLetterCount } from "./upload-summary";

export async function recoverMarathiPages(pdf: PDFDocumentProxy, pages: string[], progress: (done: number, total: number) => void) {
  const candidates = pages.map((text, index) => ({ text, index }))
    .filter(({ text }) => marathiLetterCount(text) < 80 || hasBrokenPdfText(text));
  if (!candidates.length) return 0;
  progress(0, candidates.length);
  const worker = await createWorker(["mar", "eng"], 1, { workerPath, workerBlobURL: false });
  let recovered = 0;
  try {
    for (let i = 0; i < candidates.length; i++) {
      const { index, text } = candidates[i];
      const page = await pdf.getPage(index + 1);
      const natural = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: Math.min(2.5, 2200 / Math.max(natural.width, natural.height)) });
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      try {
        await page.render({ canvas, viewport }).promise;
        const { data } = await worker.recognize(canvas);
        const recognized = data.text.trim();
        const letters = marathiLetterCount(recognized);
        if (data.confidence >= 58 && letters >= 45 &&
            (hasBrokenPdfText(text) || letters > marathiLetterCount(text))) {
          pages[index] = recognized;
          recovered++;
        }
      } catch {
        // Keep the original extraction if one page cannot be rendered or recognized.
      } finally {
        page.cleanup();
        canvas.width = canvas.height = 0;
      }
      progress(i + 1, candidates.length);
    }
  } finally {
    await worker.terminate();
  }
  return recovered;
}
