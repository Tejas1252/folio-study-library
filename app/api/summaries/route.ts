import { getUser } from "../../auth";
import { getDb } from "../../../db";
import { books } from "../../../db/schema";
import type { BookPage } from "../../../lib/books";
import { maxSectionPoints, maxSummarySections } from "../../../lib/upload-summary";

const error = (message: string, status: number) => Response.json({ error: message }, { status });

export async function POST(request: Request) {
  const user = await getUser();
  if (!user) return error("Sign in to save a summary.", 401);
  if (!request.headers.get("content-type")?.startsWith("application/json")) return error("Expected JSON.", 415);
  if (Number(request.headers.get("content-length")) > 512_000) return error("This summary is too large to save.", 413);
  const input = await request.json<Record<string, unknown>>().catch(() => null);
  const topic = typeof input?.title === "string" ? input.title.trim() : "";
  const format = input?.format;
  const sections: unknown[] | undefined = Array.isArray(input?.sections) ? input.sections : undefined;
  if (!topic || topic.length > 100 || (format !== "single" && format !== "chunks") || !sections?.length || sections.length > maxSummarySections) {
    return error("Add a PDF and choose a summary format.", 400);
  }
  const pages: BookPage[] = [];
  for (const section of sections) {
    if (!section || typeof section !== "object" || !("title" in section) || !("paragraphs" in section) ||
        typeof section.title !== "string" || !/^Source pages? \d+(?:–\d+)?$/.test(section.title) ||
        !Array.isArray(section.paragraphs) || !section.paragraphs.length || section.paragraphs.length > maxSectionPoints ||
        section.paragraphs.some(paragraph => typeof paragraph !== "string" || !paragraph.trim() || paragraph.length > 900)) {
      return error("One of the summary sections is invalid.", 400);
    }
    const summaryHeading = "summaryHeading" in section && typeof section.summaryHeading === "string"
      ? section.summaryHeading.trim().slice(0, 85) : undefined;
    pages.push({ title: section.title, summaryHeading, paragraphs: section.paragraphs, url: "", source: "Uploaded PDF", uploadFormat: format });
  }
  const id = crypto.randomUUID();
  const [stored] = await getDb().insert(books).values({
    id, owner: user.userId, topic, topicKey: "upload:" + id, pages, summarized: true, created: Date.now(),
  }).returning();
  const { owner: _owner, topicKey: _key, removed: _removed, ...book } = stored;
  return Response.json(book, { status: 201 });
}
