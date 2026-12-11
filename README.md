# Folio

Folio is a standalone study-book website. It runs on Cloudflare Workers with a D1 database for accounts, books, and reading progress. You register with a Folio username and password. Research uses the public Wikipedia, Wikibooks, and Wikiversity APIs, and PDF rendering and section summaries run within Folio. The app needs no AI API keys.

## Local development

Use Node.js 22.13 or later.

```sh
npm ci
npm run build
npx wrangler d1 migrations apply DB --config wrangler.jsonc --local --persist-to .wrangler/standalone
npm start
```

Open the loopback URL that Wrangler prints. Local accounts and data are separate from production. The placeholder D1 ID is for this local preview.

## Deploy to Cloudflare Workers

1. Sign in to the Cloudflare account that will own the app with `npx wrangler login`.
2. Run `npx wrangler d1 create folio-library`. Copy the returned D1 database ID into `wrangler.jsonc` in place of the placeholder. If Wrangler asks to edit the config automatically, choose No and update the existing binding.
3. Run `npm run deploy`. It builds Folio, applies pending D1 migrations, and publishes the Worker. Use the resulting HTTPS URL.

Workers and D1 have free plans with usage limits. Previous libraries and accounts from the original hosted prototype do not move into this database automatically.

### Research requests on managed networks

If the local preview runs behind an HTTPS inspection proxy, Node and Wrangler may need the organization's trusted CA certificate in PEM format. Use the certificate supplied by your organization or export it from the system trust store. Start the preview with `NODE_EXTRA_CA_CERTS=/absolute/path/to/trusted-ca.pem npm start`. TLS verification stays enabled.
For a persistent local setup, place the trusted certificate at `.wrangler/local-research-ca.pem`. This path is ignored by Git and used only by `npm start`. An explicit `NODE_EXTRA_CA_CERTS` value takes precedence.

### Higher-quality PDF summaries with local AI

Start Ollama and install the local model with `ollama pull qwen3.5:9b`, then restart `npm start`. Folio detects the installed model and selects **Best quality · local AI** by default in **Summaries**. PDF text stays on your computer, and Folio saves the summary and completion progress. Long books take longer because the model writes each section individually. Set `FOLIO_OLLAMA_MODEL` before starting Folio to select a different installed local model. The Cloudflare deployment supports Quick summary unless a local model runtime is provided separately.

## Reviewer walkthrough

1. Start Folio with the local instructions above and register a new account.
2. Start typing `igno` and select **Pluralistic ignorance**. Choose five pages and create a book. Preview the source links, mark a section complete, and download the PDF.
3. Open **Summaries** and upload a short English PDF with selectable text. Choose one combined PDF or separate section PDFs. Mark a section complete and reload to check that progress is saved.

Run `npm run typecheck`, `npm test`, and `npm run build` to verify the release. See the [Codex evidence pack](docs/CODEX-EVIDENCE.md) for the project lifecycle and the tools used.
