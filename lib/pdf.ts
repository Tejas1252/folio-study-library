import { Buffer } from "node:buffer";
import { summarize, type Book } from "./books";
import { sectionExample } from "./examples";
import type { downloadPhoto } from "./photos";

const plain = (value: string) => value.normalize("NFKD").replace(/\p{M}/gu, "")
  .replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, "-").replace(/[^ -~]/g, "?");
const escape = (value: string) => plain(value).replace(/[\\()]/g, "\\$&");

function wrap(value: string, max: number) {
  const lines: string[] = [];
  let current = "";
  for (const word of plain(value).split(/\s+/).flatMap(word => word.match(new RegExp(`.{1,${max}}`, "g")) ?? [])) {
    if (current && current.length + word.length + 1 > max) {
      lines.push(current);
      current = "";
    }
    current += (current ? " " : "") + word;
  }
  if (current) lines.push(current);
  return lines;
}

const width = 612;
const height = 1008;

export function makePdf(book: Book, images: Awaited<ReturnType<typeof downloadPhoto>>[] = []) {
  const objects = ["", "<< /Type /Catalog /Pages 2 0 R >>", "",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>"];
  const pages: string[] = [];
  book.pages.forEach((page, index) => {
    const pageId = objects.length;
    const streamId = pageId + 1;
    const annotationId = pageId + 2;
    const image = images[index];
    const imageId = pageId + 3;
    const imageCreditId = pageId + 4;
    const scale = image ? Math.min(500 / image.width, 205 / image.height) : 0;
    const imageHeight = image ? image.height * scale : 0;
    const imageWidth = image ? image.width * scale : 0;
    const credits = image ? wrap([image.photo.author, image.photo.license, "Wikimedia Commons"].filter(Boolean).join(" / "), 86) : [];
    const photoReserve = image ? imageHeight + credits.length * 12 + 25 : 0;
    pages.push(`${pageId} 0 R`);
    const line = (text: string, y: number, size = 12, font = "F1", color = "0.13 0.12 0.19") =>
      `BT /${font} ${size} Tf ${color} rg 1 0 0 1 56 ${y} Tm (${escape(text)}) Tj ET\n`;
    const uploaded = !!page.uploadFormat;
    let stream = line(uploaded ? "FOLIO  /  PDF SUMMARY" : "FOLIO  /  STUDY BOOK", height - 62, 9, "F2", "0.36 0.24 0.62");
    const topicLines = wrap(book.topic.toUpperCase(), 68);
    topicLines.forEach((row, i) => { stream += line(row, height - 92 - i * 13, 9, "F2"); });
    let y = height - 127 - (topicLines.length - 1) * 13;
    wrap(page.summaryHeading || page.title, 34).forEach(title => { stream += line(title, y, 23); y -= 25; });
    if (page.summaryHeading) { stream += line(page.title, y, 9, "F2", "0.36 0.24 0.62"); y -= 14; }
    y -= 14;
    const paragraphs = (uploaded ? summarize(page) : page.paragraphs).map(paragraph => wrap(paragraph, 73));
    const lineCount = paragraphs.reduce((total, rows) => total + rows.length, 0);
    const example = sectionExample(page.title);
    const exampleLines = uploaded ? [] : wrap(example.text, 73);
    const exampleHeight = uploaded ? 0 : 24 + exampleLines.length * 14;
    const lineHeight = Math.min(15, (y - 107 - exampleHeight - photoReserve - paragraphs.length * 7) / Math.max(1, lineCount));
    for (const rows of paragraphs) {
      for (const row of rows) {
        stream += line(row, y, Math.min(11, lineHeight * 0.8));
        y -= lineHeight;
      }
      y -= 7;
    }
    if (!uploaded) {
      y -= 8;
      stream += line(example.label, y, 10, "F2", "0.36 0.24 0.62");
      y -= 16;
    }
    for (const row of exampleLines) {
      stream += line(row, y, 11);
      y -= 14;
    }
    let creditTop = 0;
    if (image) {
      y -= 10 + imageHeight;
      stream += `q ${imageWidth.toFixed(2)} 0 0 ${imageHeight.toFixed(2)} 56 ${y.toFixed(2)} cm /Photo Do Q\n`;
      y -= 13;
      creditTop = y + 9;
      for (const credit of credits) {
        stream += line(credit, y, 8, "F2", "0.36 0.24 0.62");
        y -= 12;
      }
    }
    stream += "0.75 0.71 0.85 RG 56 92 m 539 92 l S\n";
    stream += line(uploaded ? "Source: Your uploaded PDF" : `Source: ${page.source} (open cited article)`, 76, 9, "F2", "0.36 0.24 0.62");
    if (!uploaded) stream += line("Adapted from linked sources. See their attribution and licensing terms.", 61, 8);
    stream += line(`${index + 1} / ${book.pages.length}`, 38, 9, "F2");
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >>${image ? ` /XObject << /Photo ${imageId} 0 R >>` : ""} >> /Contents ${streamId} 0 R /Annots [${uploaded ? "" : `${annotationId} 0 R`}${image ? ` ${imageCreditId} 0 R` : ""}] >>`,
      `<< /Length ${stream.length} >>\nstream\n${stream}endstream`,
      uploaded ? "null" : `<< /Type /Annot /Subtype /Link /Rect [56 72 315 87] /Border [0 0 0] /A << /S /URI /URI (${escape(page.url)}) >> >>`,
    );
    if (image) {
      const jpeg = Buffer.from(image.data.buffer, image.data.byteOffset, image.data.byteLength).toString("hex") + ">";
      objects.push(
        `<< /Type /XObject /Subtype /Image /Width ${image.width} /Height ${image.height} /ColorSpace ${image.grayscale ? "/DeviceGray" : "/DeviceRGB"} /BitsPerComponent 8 /Filter [/ASCIIHexDecode /DCTDecode] /Length ${jpeg.length} >>\nstream\n${jpeg}\nendstream`,
        `<< /Type /Annot /Subtype /Link /Rect [56 ${y + 8} 556 ${creditTop}] /Border [0 0 0] /A << /S /URI /URI (${escape(image.photo.creditUrl)}) >> >>`,
      );
    }
  });
  objects[2] = `<< /Type /Pages /Count ${pages.length} /Kids [${pages.join(" ")}] >>`;
  let document = "%PDF-1.4\n";
  const offsets = ["0000000000 65535 f "];
  for (let id = 1; id < objects.length; id++) {
    offsets.push(`${String(document.length).padStart(10, "0")} 00000 n `);
    document += `${id} 0 obj\n${objects[id]}\nendobj\n`;
  }
  const index = document.length;
  document += `xref\n0 ${objects.length}\n${offsets.join("\n")}\ntrailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${index}\n%%EOF\n`;
  return new TextEncoder().encode(document);
}
