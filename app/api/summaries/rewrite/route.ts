import { env } from "cloudflare:workers";
import { getUser } from "../../../auth";
import { installedModel, rewriteSection } from "../../../../lib/local-summary";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getUser();
  const model = user && env.FOLIO_OLLAMA_MODEL ? await installedModel(env.FOLIO_OLLAMA_MODEL) : undefined;
  return Response.json({ model: model ?? null }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request) {
  if (!await getUser()) return Response.json({ error: "Sign in to write a summary." }, { status: 401 });
  const preferred = env.FOLIO_OLLAMA_MODEL;
  if (!preferred) return Response.json({ error: "The local AI model is unavailable." }, { status: 503 });
  if (!request.headers.get("content-type")?.startsWith("application/json")) return Response.json({ error: "Expected JSON." }, { status: 415 });
  if (Number(request.headers.get("content-length")) > 600_000) return Response.json({ error: "This section is too large for the local model." }, { status: 413 });
  const input = await request.json<Record<string, unknown>>().catch(() => null);
  const text = input?.text;
  if (typeof text !== "string" || !text.trim() || text.length > 110_000) {
    return Response.json({ error: "This section has too much text for the local model. Try a smaller PDF." }, { status: 400 });
  }
  const model = typeof input?.model === "string" ? await installedModel(preferred, input.model) : undefined;
  if (!model) return Response.json({ error: "The selected local model is unavailable. Reopen Summaries to choose a current model." }, { status: 503 });
  try {
    const language = typeof input?.language === "string" && /^[a-z]{3}$/.test(input.language) ? input.language : undefined;
    return Response.json(await rewriteSection(model, text, request.signal, language));
  } catch (failure) {
    console.warn("Folio local summary failed", failure);
    return Response.json({ error: "The local model could not write a grounded summary for this section. Try again or choose Quick summary." }, { status: 502 });
  }
}
