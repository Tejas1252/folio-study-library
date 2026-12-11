import { correctTopic } from "../../../lib/books";

export async function GET(request: Request) {
  const query = new URL(request.url).searchParams.get("q")?.trim() ?? "";
  if (query.length < 3 || query.length > 100) return Response.json([]);
  const titles = new URL("https://en.wikipedia.org/w/api.php");
  titles.search = new URLSearchParams({
    action: "opensearch", search: correctTopic(query), namespace: "0",
    profile: "fuzzy-subphrases", redirects: "resolve", limit: "8", format: "json",
  }).toString();
  try {
    const response = await fetch(titles, {
      headers: { "User-Agent": "FolioResearchLibrary/1.0 (educational reading app)" },
      signal: AbortSignal.timeout(3500),
    });
    if (!response.ok) return Response.json([]);
    const result: unknown = await response.json();
    const matches: unknown[] = Array.isArray(result) && Array.isArray(result[1]) ? result[1] : [];
    const names = matches.filter((name): name is string => typeof name === "string" && name.length >= 3 && name.length <= 100);
    return Response.json(names.slice(0, 6), { headers: { "Cache-Control": "public, max-age=300" } });
  } catch {
    return Response.json([]);
  }
}
