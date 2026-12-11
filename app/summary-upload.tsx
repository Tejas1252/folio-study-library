"use client";

import { useEffect, useState, type FormEvent } from "react";
import { FileUp } from "lucide-react";
import { summaryLanguages } from "../lib/summary-language";
import type { Book } from "../lib/books";
import { maxPdfBytes, maxPdfPages, uploadTitle, type SummaryFormat } from "../lib/upload-summary";

export default function SummaryUpload({ onSaved, disabled }: { onSaved: (book: Book, skipped: number, damaged: number, recovered: number, ocrUnavailable: boolean) => void; disabled: boolean }) {
  const [language, setLanguage] = useState("auto");
  const [format, setFormat] = useState<SummaryFormat>("single");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [localModel, setLocalModel] = useState<string | null>();
  const [quality, setQuality] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/summaries/rewrite", { signal: controller.signal })
      .then(async response => response.ok ? (await response.json<{ model: string | null }>()).model : null)
      .then(available => { if (!controller.signal.aborted) setLocalModel(available); })
      .catch(() => { if (!controller.signal.aborted) setLocalModel(null); });
    return () => controller.abort();
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || disabled || localModel === undefined) return;
    const form = event.currentTarget;
    const file = new FormData(form).get("pdf");
    if (!(file instanceof File) || !file.size) {
      setError("Choose a PDF to summarize.");
      return;
    }
    if (file.size > maxPdfBytes) {
      setError("Choose a PDF smaller than 25 MB.");
      return;
    }
    setError("");
    setStatus("Opening PDF…");
    setBusy(true);
    try {
      const { readUploadedPdf } = await import("../lib/read-upload");
      const { sections, skipped, damaged, recovered, ocrUnavailable } = await readUploadedPdf(
        file, format, quality ? localModel : null, language,
        (done, total) => setStatus(`Reading page ${done} of ${total}…`),
        (done, total) => setStatus(`Writing section ${done} of ${total} with local AI…`),
        (done, total) => setStatus(done ? `Recovering Marathi text · ${done} of ${total} pages…` : "Preparing Marathi text recognition…"),
      );
      setStatus("Saving summary…");
      const response = await fetch("/api/summaries", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: uploadTitle(file.name), format, sections }),
      });
      if (!response.ok) throw new Error((await response.json<{ error: string }>()).error);
      const saved = await response.json<Book>();
      form.reset();
      setFormat("single");
      onSaved(saved, skipped, damaged, recovered, ocrUnavailable);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not summarize this PDF.");
    } finally {
      setStatus("");
      setBusy(false);
    }
  }

  return <form className="summary-upload" onSubmit={submit}>
    <h3>Summarize a PDF</h3>
    <p>Choose a PDF with selectable text, up to {maxPdfPages} pages and 25 MB. Folio keeps the source language and saves the summary. The local AI mode processes text on this computer.</p>
    <fieldset disabled={busy || disabled || localModel === undefined}>
      <label className="summary-file">PDF file<input type="file" name="pdf" accept="application/pdf,.pdf" required /></label>
      <fieldset className="summary-format">
        <legend>How would you like the result?</legend>
        <label><input type="radio" name="format" value="single" checked={format === "single"} onChange={() => setFormat("single")} /> One combined PDF</label>
        <label><input type="radio" name="format" value="chunks" checked={format === "chunks"} onChange={() => setFormat("chunks")} /> Separate section PDFs</label>
      </fieldset>
      <label className="summary-quality">Summary language
        <select value={language} onChange={event => setLanguage(event.target.value)}>
          <option value="auto">Use the book’s language</option>
          <option value="mar">मराठी (Marathi) · recover scanned text</option>
          {summaryLanguages.filter(code => code !== "mar").map(code => <option key={code} value={code}>{new Intl.DisplayNames(["en"], { type: "language" }).of(code)}</option>)}
        </select>
      </label>
      {localModel && <label className="summary-quality">Summary quality
        <select value={quality ? "local" : "quick"} onChange={event => setQuality(event.target.value === "local")}>
          <option value="local">Best quality · local AI</option>
          <option value="quick">Quick summary · key sentences</option>
        </select>
      </label>}
      <button type="submit" className="primary"><FileUp size={17}/>{busy ? "Summarizing…" : "Summarize PDF"}</button>
    </fieldset>
    {localModel === null && <p>Quick summary is available. Best quality requires the local Ollama model.</p>}
    {status && <p role="status">{status}</p>}
    {error && <p className="error" role="alert">{error}</p>}
  </form>;
}
