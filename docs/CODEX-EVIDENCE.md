# Folio Codex evidence pack

Folio is a study library for people who want short, source-linked reading on a topic or an easier way to review a PDF they already have. It combines book generation, PDF downloads, and section-level reading progress. Its standalone runtime uses no ChatGPT account or API.

## Lifecycle

| Stage | Work and evidence |
| --- | --- |
| **Understand** | The original request called for topic-to-book generation, exact PDF page counts, reading history, and plain-language summaries. Follow-up feedback identified a need for a standalone app, multiple volumes, psychology suggestions, and user-provided PDF summaries. |
| **Plan** | The standalone design used React and Vinext, with D1 for account data. Research and PDF generation stayed server-side. PDF extraction moved to the browser, and optional AI rewriting used a local Ollama model. This separated the app runtime from ChatGPT while keeping account history across sessions. |
| **Build** | Implemented username and password accounts, topic autocomplete, duplicate-aware volumes, a paginated reader, photo attribution, PDF export, and both combined and section-by-section summary downloads. |
| **Test** | Checked five-page book generation against live Wikimedia sources, including a misspelled topic. Browser checks covered upload, both summary downloads, and completion persistence after reload. The release includes repeatable tests for topic correction, summary cleanup, and PDF page structure. |
| **Review** | Reviewed the app with screenshots and real user feedback. Reproduced an upload summary that included copyright text and split sentences, corrected PDF extraction and selection, and added local AI rewriting for clearer notes. Verified separate removal and progress behavior for uploaded and generated summaries. |
| **Document** | The README explains setup, model requirements, and review steps. `AGENTS.md` records the invariants Codex should preserve. |
| **Ship** | The runnable release uses a fresh local D1 database with checked-in migrations. The original private prototype was superseded by the independent app. Reviewers can use the release without a hosted account. |
| **Automate** | The GitHub Actions workflow runs a clean install, type checking, tests, and a production build on pushes and pull requests. The verification commands can also run locally. |

## Models and capabilities

- The available Codex session metadata records **GPT-6.2 Sol** with **low** reasoning effort. The same recorded configuration was used for implementation and iteration. No comparative model or reasoning-effort benchmark was run.
- Codex used the terminal for source changes, migrations, builds, and local API checks. It used browser automation to verify interactions, and rendered exported PDFs to inspect page layout and credits.
- The in-app rewrite mode is separate from Codex. It was browser-tested with the installed **Llama 3.2** model through Ollama. The preview can prefer **Qwen 3.5 9B** when installed. The rule-based summary mode is available without a model download.

## Reproduce the checks

Run `npm ci`, `npm run typecheck`, `npm test`, and `npm run build`. Follow the [local startup and reviewer walkthrough](../README.md#local-development) to reproduce the main flows. Web research needs internet access. The original uploaded PDF is read in the browser, and the database saves the result and progress.
