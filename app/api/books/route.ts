import { and, desc, eq, notLike, sql } from "drizzle-orm";
import { getUser } from "../../auth";
import { getDb } from "../../../db";
import { books } from "../../../db/schema";
import { correctTopic, ResearchError, research, topicKey } from "../../../lib/books";
import { makePdf } from "../../../lib/pdf";
import { needsUnicodeSummary, renderSummaryPrint } from "../../../lib/summary-print";
import { downloadPhoto, sectionPhotos } from "../../../lib/photos";

export const dynamic = "force-dynamic";
const error = (message: string, status: number) => Response.json({ error: message }, { status });
const hideOwner = ({ owner: _owner, topicKey: _key, removed: _removed, ...book }: typeof books.$inferSelect) => book;

export async function GET(request: Request) {
  const user = await getUser();
  if (!user) return error("Sign in to open your library.", 401);
  const db = getDb();
  const params = new URL(request.url).searchParams;
  const photoBook = params.get("photo");
  const id = photoBook ?? params.get("pdf");
  if (!id) {
    const records = await db.select().from(books).where(and(eq(books.owner, user.userId), eq(books.removed, false))).orderBy(desc(books.created));
    return Response.json(records.map(hideOwner), { headers: { "Cache-Control": "private, no-store" } });
  }
  const [book] = await db.select().from(books).where(and(eq(books.owner, user.userId), eq(books.id, id), eq(books.removed, false)));
  if (!book) return error("Book not found.", 404);
  if (photoBook) {
    const index = Number(params.get("section"));
    const page = Number.isInteger(index) ? book.pages[index] : undefined;
    if (!page || page.uploadFormat) return error("Section not found.", 404);
    const photos = await sectionPhotos([page]);
    return Response.json(photos.get(page.url) ?? null, { headers: { "Cache-Control": "private, max-age=3600" } });
  }
  const uploaded = book.pages[0]?.uploadFormat;
  const chunk = params.get("chunk");
  const section = chunk === null ? undefined : book.pages[Number(chunk)];
  if (chunk !== null && (chunk === "" || uploaded !== "chunks" || !section)) return error("Section not found.", 404);
  const pdfBook = section ? { ...book, pages: [section] } : book;
  if (uploaded && needsUnicodeSummary(pdfBook)) {
    return new Response(renderSummaryPrint(pdfBook), { headers: {
      "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'",
    } });
  }
  const photos = uploaded ? new Map() : await sectionPhotos(book.pages);
  const images = await Promise.all(pdfBook.pages.map(page => {
    const photo = photos.get(page.url);
    return photo ? downloadPhoto(photo) : undefined;
  }));
  const name = book.topic.replace(/[^a-z0-9 -]/gi, "").trim() || "folio-book";
  const suffix = uploaded ? (section ? ` - Summary section ${Number(chunk) + 1}` : " - Summary") : "";
  return new Response(makePdf(pdfBook, images), { headers: {
    "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${name}${suffix}.pdf"`, "Cache-Control": "private, no-store",
  } });
}

export async function POST(request: Request) {
  const user = await getUser();
  if (!user) return error("Sign in to create a book.", 401);
  if (!request.headers.get("content-type")?.startsWith("application/json")) return error("Expected JSON.", 415);
  const input = await request.json<Record<string, unknown>>().catch(() => null);
  const topic = typeof input?.topic === "string" ? correctTopic(input.topic.trim().replace(/\s+/g, " ")) : "";
  const normalized = topicKey(topic);
  const count = input?.count;
  const volumes = input?.volumes ?? 1;
  if (topic.length < 3 || topic.length > 100 || !normalized || typeof count !== "number" || !Number.isInteger(count) || count < 1 || count > 12) {
    return error("Enter a topic of 3–100 characters and choose 1–12 pages.", 400);
  }
  if (typeof volumes !== "number" || !Number.isInteger(volumes) || volumes < 1 || volumes > 3 || count * volumes > 24) {
    return error("Choose up to 3 books and 24 total pages per request.", 400);
  }
  const db = getDb();
  const researchLibrary = and(eq(books.owner, user.userId), notLike(books.topicKey, "upload:%"));
  const existing = await db.select().from(books).where(researchLibrary);
  const firstVolume = existing.filter(book => book.topicKey === normalized || book.topicKey.startsWith(normalized + ":")).length + 1;
  let pages;
  try {
    pages = await research(topic, count * volumes, existing.flatMap(book => book.pages));
  } catch (failure) {
    if (failure instanceof ResearchError) return error(failure.message, failure.status);
    console.warn("Folio research failed", failure);
    return error("Research could not finish. Please try the same topic again.", 503);
  }
  const created = Date.now();
  const editions = Array.from({ length: volumes }, (_, index) => {
    const volume = firstVolume + index;
    return {
      id: crypto.randomUUID(), owner: user.userId,
      topic: volume === 1 ? topic : `${topic} — Vol. ${volume}`,
      topicKey: volume === 1 ? normalized : `${normalized}:${volume}`,
      pages: pages.slice(index * count, (index + 1) * count), created,
      removed: false, read: false, summarized: false, completed: [], readingCompleted: [],
    };
  });
  // The library count guards the entire insert so overlapping requests cannot reuse passages.
  const rows = sql.join(editions.map(book =>
    sql`(${book.id}, ${book.topic}, ${book.topicKey}, ${JSON.stringify(book.pages)})`), sql`, `);
  const stored = await db.all<{ id: string }>(sql`
    WITH editions(id, topic, topic_key, pages) AS (VALUES ${rows})
    INSERT INTO books (id, owner, topic, topicKey, pages, created)
    SELECT id, ${user.userId}, topic, topic_key, pages, ${created}
    FROM editions
    WHERE (SELECT count(*) FROM books WHERE ${researchLibrary}) = ${existing.length}
    RETURNING id
  `);
  if (!stored.length) return error("Your library changed during research. Try creating the books again.", 409);
  return Response.json(editions.map(hideOwner), { status: 201 });
}

export async function PATCH(request: Request) {
  const user = await getUser();
  if (!user) return error("Sign in to update your progress.", 401);
  if (!request.headers.get("content-type")?.startsWith("application/json")) return error("Expected JSON.", 415);
  const input = await request.json<Record<string, unknown>>().catch(() => null);
  if (typeof input?.id !== "string") return error("Choose a book first.", 400);
  const db = getDb();
  const target = and(eq(books.owner, user.userId), eq(books.id, input.id), eq(books.removed, false));
  const [book] = await db.select().from(books).where(target);
  if (!book) return error("Book not found.", 404);
  if (input.removeSummary === true && book.pages[0]?.uploadFormat) {
    await db.delete(books).where(target);
    return Response.json({ removed: true });
  }
  const index = input.index;
  const reading = input.progress === "reading";
  let updates: Parameters<ReturnType<typeof db.update<typeof books>>["set"]>[0];
  if (input.remove === true) updates = { removed: true };
  else if (input.removeSummary === true) updates = { summarized: false, completed: [] };
  else if (typeof input.read === "boolean") updates = { read: input.read };
  else if (input.summarized === true) updates = { summarized: true };
  else if ((reading || (input.progress === undefined && book.summarized)) && typeof index === "number" && Number.isInteger(index) && index >= 0 && index < book.pages.length && typeof input.done === "boolean") {
    const column = sql.identifier(reading ? books.readingCompleted.name : books.completed.name);
    const completed = input.done
      ? sql`CASE WHEN EXISTS (SELECT 1 FROM json_each(${column}) WHERE value = ${index}) THEN ${column} ELSE json_insert(${column}, '$[#]', ${index}) END`
      : sql`(SELECT json_group_array(value) FROM json_each(${column}) WHERE value != ${index})`;
    updates = reading ? { readingCompleted: completed } : { completed };
  } else return error("Choose a valid progress change.", 400);
  const progressTarget = typeof index === "number" && !reading
    ? and(target, eq(books.summarized, true)) : target;
  const [updated] = await db.update(books).set(updates).where(progressTarget).returning();
  if (!updated) return error("Book not found.", 404);
  return Response.json(input.remove === true ? { removed: true } : hideOwner(updated));
}
