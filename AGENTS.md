# Folio repository guide

Folio turns a topic into a source-linked study book and an uploaded PDF into a section-by-section summary. It runs independently with React, Vinext, Cloudflare Workers, and D1. Local Ollama rewriting is optional.

## Verify changes

- Run `npm run typecheck`, `npm test`, and `npm run build`.
- For API or UI changes, test the affected flow against a local D1 database. Use a temporary account and synthetic PDF content.
- If database fields change, generate and inspect a Drizzle migration. Leave historical migrations intact.

## Preserve these behaviors

- Scope book, summary, PDF, and progress operations to the signed-in owner.
- Keep book-reading progress separate from summary progress.
- Enforce the requested page count and avoid repeating sources in follow-up volumes.
- Keep uploaded PDF parsing in the browser. Only summaries are stored. Optional AI rewriting sends extracted text to the local Ollama service.
- Keep local databases, uploaded PDFs, session logs, access tokens, and machine certificates out of source control.
