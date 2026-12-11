import { summarize, type Book } from "./books";

import { displaySourceRange } from "./upload-summary";

const escapeHtml = (text: string) => text.replace(/[&<>"']/g, character =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character] ?? character);

export function needsUnicodeSummary(book: Pick<Book, "topic" | "pages">) {
  return [book.topic, ...book.pages.flatMap(page => [page.summaryHeading ?? "", ...page.paragraphs])]
    .some(text => [...text].some(character => character.codePointAt(0)! > 127 && /[\p{L}\p{M}]/u.test(character)));
}

export function renderSummaryPrint(book: Pick<Book, "topic" | "pages">) {
  const title = escapeHtml(book.topic);
  const sections = book.pages.map(page => `<section dir="auto">
    <p class="range">${escapeHtml(displaySourceRange(page))}</p>
    ${page.summaryHeading ? `<h2>${escapeHtml(page.summaryHeading)}</h2>` : ""}
    <ul>${summarize(page).map(text => `<li>${escapeHtml(text)}</li>`).join("")}</ul>
  </section>`).join("");
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title>
  <style>
    @page{size:legal;margin:20mm}
    body{font:16px/1.65 "Noto Sans Devanagari","Devanagari Sangam MN",system-ui,sans-serif;max-width:800px;margin:2rem auto;padding:0 1rem;color:#20182c}
    section{margin:1.5rem 0}h2{line-height:1.3}.range{font-size:14px;color:#564269}li+li{margin-top:.6rem}
    button{font:inherit;padding:.4rem 1rem;cursor:pointer}
    @media print{button{display:none}body{margin:0;padding:0}section+section{break-before:page}li{break-inside:avoid}}
  </style></head><body><button type="button" onclick="window.print()">Print / Save as PDF</button><h1 dir="auto">${title}</h1>${sections}</body></html>`;
}
