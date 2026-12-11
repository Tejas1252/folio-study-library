"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowDownToLine, BookOpen, Bookmark, Check, ChevronLeft, ChevronRight, Layers3, LibraryBig, Moon, Sun, Sparkles, Trash2, X } from "lucide-react";
import { quickFacts, summarize, type Book } from "../lib/books";

import { sectionExample } from "../lib/examples";
import { needsUnicodeSummary } from "../lib/summary-print";
import { displaySourceRange } from "../lib/upload-summary";
import SummaryUpload from "./summary-upload";
import TopicInput from "./topic-input";
import type { SectionPhoto } from "../lib/photos";

type View = "library" | "summaries";
const discoveryTopics = [
  "False memories", "Octopus intelligence", "The Antikythera mechanism",
  "Bioluminescence", "Ancient Roman concrete", "The origin of writing",
  "Hydrothermal vents", "How solar cells work", "The history of timekeeping",
  "Optical illusions", "The life cycle of stars", "How languages change",
  "The bystander effect", "The Silk Road", "Plate tectonics",
  "Jazz improvisation", "Food fermentation", "The economics of inflation",
  "Solar eclipses", "How electric motors work", "The history of photography",
  "Watercolor painting", "Public transport design", "Coral reefs",
];
const autocompleteTopics = [
  "Human psychology", ...discoveryTopics, "Attention", "Working memory", "Cognitive psychology",
  "Social psychology", "Developmental psychology", "Confirmation bias", "Decision-making",
  "Habit formation", "Procrastination", "Conformity", "Motivation", "Human emotions",
];
const suggestionsKey = "folio.previous-suggestions";

function randomSuggestions() {
  let previous: unknown = [];
  try {
    previous = JSON.parse(localStorage.getItem(suggestionsKey) ?? "[]");
  } catch {
    // Suggestions still work when browser storage is unavailable.
  }
  const excluded = Array.isArray(previous) ? previous.slice(0, 3) : [];
  const pool = discoveryTopics.filter(topic => !excluded.includes(topic));
  const topics = Array.from({ length: 3 }, () =>
    pool.splice(Math.floor(Math.random() * pool.length), 1)[0],
  );
  try {
    localStorage.setItem(suggestionsKey, JSON.stringify(topics));
  } catch {
    // The next visit can still choose a random set.
  }
  return topics;
}
const date = (timestamp: number) => new Date(timestamp).toLocaleDateString("en", { month: "short", day: "numeric", year: "numeric" });
const pdf = (book: Book, chunk?: number) => "/api/books?pdf=" + encodeURIComponent(book.id) + (chunk === undefined ? "" : `&chunk=${chunk}`);

export default function Workspace({ name }: { name: string | null }) {
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState("");
  const authDialog = useRef<HTMLDialogElement>(null);

  function openAuth(mode: "login" | "register") {
    setAuthMode(mode);
    setAuthError("");
    if (!authDialog.current?.open) authDialog.current?.showModal();
  }

  async function authenticate(action: "login" | "register" | "logout", form?: FormData) {
    setAuthBusy(true);
    setAuthError("");
    setError("");
    try {
      const response = await fetch("/api/auth", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, username: form?.get("username"), password: form?.get("password") }),
      });
      if (!response.ok) throw new Error((await response.json<{ error: string }>()).error);
      window.location.reload();
    } catch (failure) {
      const message = failure instanceof Error ? failure.message : "Account request failed.";
      if (action === "logout") setError(message);
      else setAuthError(message);
      setAuthBusy(false);
    }
  }

  const [view, setView] = useState<View>("library");
  const [topic, setTopic] = useState("");
  const [count, setCount] = useState(5);
  const [bookCount, setBookCount] = useState("1");
  const volumes = Number(bookCount);
  const validVolumes = Number.isInteger(volumes) && volumes >= 1 && volumes <= 3;
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [notice, setNotice] = useState("");
  const [uploadNotice, setUploadNotice] = useState<{ id: string; text: string }>();
  const [books, setBooks] = useState<Book[]>([]);
  const [selected, setSelected] = useState<string>();
  const [mode, setMode] = useState<"reader" | "summary">("reader");
  const [page, setPage] = useState(0);
  const [darkReader, setDarkReader] = useState(false);
  const [briefReader, setBriefReader] = useState(true);

  useEffect(() => {
    try {
      setDarkReader(localStorage.getItem("folio.reader-theme") === "dark");
    } catch {
      // Reading still works when browser storage is unavailable.
    }
  }, []);

  function toggleReaderTheme() {
    const dark = !darkReader;
    setDarkReader(dark);
    try {
      localStorage.setItem("folio.reader-theme", dark ? "dark" : "light");
    } catch {
      // Keep the selected theme for the current visit.
    }
  }
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(!!name);
  const [error, setError] = useState("");
  const [dialogError, setDialogError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const removalDialog = useRef<HTMLDialogElement>(null);
  const [removal, setRemoval] = useState<{ book: Book; kind: "book" | "summary" }>();
  const [removalError, setRemovalError] = useState("");

  useEffect(() => {
    if (removal && !removalDialog.current?.open) removalDialog.current?.showModal();
    if (!removal && removalDialog.current?.open) removalDialog.current.close();
  }, [removal]);
  const active = books.find(book => book.id === selected);
  const photoEndpoint = active && mode === "reader"
    ? `/api/books?photo=${encodeURIComponent(active.id)}&section=${page}` : null;
  const [image, setImage] = useState<{ endpoint: string; photo: SectionPhoto }>();
  const photo = image && image.endpoint === photoEndpoint ? image.photo : undefined;

  useEffect(() => {
    if (!photoEndpoint) return;
    const controller = new AbortController();
    fetch(photoEndpoint, { signal: controller.signal })
      .then(async response => {
        const found = response.ok ? await response.json<SectionPhoto | null>() : null;
        if (!controller.signal.aborted) setImage(found ? { endpoint: photoEndpoint, photo: found } : undefined);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [photoEndpoint]);
  const example = active && sectionExample(active.pages[page].title);
  const saved = books.filter(book => view === "library" ? !book.pages[0]?.uploadFormat : book.summarized);

  useEffect(() => {
    function refresh(event?: PageTransitionEvent) {
      if (!event || event.persisted) setSuggestions(randomSuggestions());
    }
    refresh();
    window.addEventListener("pageshow", refresh);
    return () => window.removeEventListener("pageshow", refresh);
  }, []);

  useEffect(() => {
    if (!name) return;
    let ignore = false;
    fetch("/api/books", { cache: "no-store" }).then(async response => {
      if (!response.ok) throw new Error("Your library could not be loaded. Reload the page to try again.");
      const list: Book[] = await response.json();
      if (!ignore) setBooks(list);
    }).catch(reason => { if (!ignore) setError(reason.message); })
      .finally(() => { if (!ignore) setLoading(false); });
    return () => { ignore = true; };
  }, [name]);

  useEffect(() => {
    if (selected && dialog.current && !dialog.current.open) dialog.current.showModal();
    if (!selected && dialog.current?.open) dialog.current.close();
  }, [selected]);

  function open(book: Book, next: "reader" | "summary") {
    setDialogError("");
    setMode(next);
    setPage(0);
    setSelected(book.id);
  }

  async function generate(event: FormEvent) {
    event.preventDefault();
    if (!name || busy || loading || !validVolumes) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const create = () => fetch("/api/books", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ topic, count, volumes }),
      });
      let response = await create();
      // A conflict means the previous request saved nothing, so it is safe to retry once.
      if (response.status === 409) response = await create();
      if (!response.ok) {
        const result = await response.json<{ error?: string }>().catch(() => null);
        throw new Error(result?.error ?? "The server could not finish. Your topic is still filled in. Please try again.");
      }
      const created = await response.json<Book[]>();
      setBooks(current => [...created, ...current]);
      setTopic("");
      setView("library");
      if (created.length === 1) open(created[0], "reader");
      else setNotice(`${created.length} books added to your library.`);
    } catch (failure) {
      setError(failure instanceof TypeError ? "Could not reach Folio. Check your connection and try again." : failure instanceof Error ? failure.message : "Book creation failed. Try again.");
    } finally { setBusy(false); }
  }

  async function update(book: Book, action: { read: boolean } | { summarized: true } | { remove: true } | { removeSummary: true } | { index: number; done: boolean; progress?: "reading" }) {
    setBusy(true);
    setError("");
    setDialogError("");
    const removing = "remove" in action || "removeSummary" in action;
    try {
      const response = await fetch("/api/books", {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: book.id, ...action }),
      });
      if (!response.ok) throw new Error((await response.json<{ error: string }>()).error);
      const data = await response.json<Book | { removed: true }>();
      setBooks(current => "removed" in data
        ? current.filter(item => item.id !== book.id)
        : current.map(item => item.id === book.id ? data : item));
      if (removing) {
        setRemoval(undefined);
        if (selected === book.id) setSelected(undefined);
        setNotice("removeSummary" in action ? `Removed the summary for “${book.topic}”.` : `Removed “${book.topic}” from your library.`);
        return;
      }
      if ("summarized" in action && !("removed" in data)) open(data, "summary");
    } catch (failure) {
      const message = failure instanceof Error ? failure.message : "Progress could not be saved.";
      if (removing) setRemovalError(message);
      else if (selected) setDialogError(message);
      else setError(message);
    } finally { setBusy(false); }
  }

  return <>
    <header className="topbar">
      <div className="top-inner">
        <button className="brand" onClick={() => setView("library")}><span><BookOpen size={22}/></span> Folio<span className="brand-dot">.</span></button>
        <nav aria-label="Workspace">
          <button className={view === "library" ? "current" : ""} aria-pressed={view === "library"} onClick={() => setView("library")}><LibraryBig size={17}/> Library</button>
          <button className={view === "summaries" ? "current" : ""} aria-pressed={view === "summaries"} onClick={() => setView("summaries")}><Layers3 size={17}/> Summaries</button>
        </nav>
        {name ? <div className="account"><span title={name}>{name[0].toUpperCase()}</span><button className="quiet" disabled={authBusy} onClick={() => authenticate("logout")}>Sign out</button></div> : <div className="account"><button className="quiet" onClick={() => openAuth("login")}>Sign in</button><button className="quiet" onClick={() => openAuth("register")}>Register</button></div>}
      </div>
    </header>
    <main className="container">
      {view === "library" && <section className="hero">
        <div className="hero-copy">
          <div className="eyebrow"><Sparkles size={15}/> YOUR RESEARCH WORKSPACE</div>
          <h1>Curiosity looks<br/>good <em>on paper.</em></h1>
          <p>Choose something you want to learn. Folio turns open web sources into a study book you can read here or take with you.</p>
        </div>
        <div className="hero-art" aria-hidden="true">
          <div className="orbit orbit-one"/><div className="orbit orbit-two"/>
          <div className="art-book back"/><div className="art-book front"><span>THE FOLIO LIBRARY</span><BookOpen size={62} strokeWidth={1.15}/><i/><i/><i/></div>
          <Sparkles className="star" size={34} strokeWidth={1.2}/>
        </div>
        <form onSubmit={generate} className="generate">
          <TopicInput value={topic} onChange={setTopic} topics={autocompleteTopics} defaults={suggestions} />
          <label>Pages per book<select value={count} onChange={event => setCount(Number(event.target.value))}>{Array.from({ length: validVolumes ? Math.min(12, Math.floor(24 / volumes)) : 12 }, (_, index) => <option key={index} value={index + 1}>{index + 1} {index === 0 ? "page" : "pages"}</option>)}</select></label>
          <label className="book-count-field">Books<input type="number" inputMode="numeric" min={1} max={3} step={1} required value={bookCount} onChange={event => {
            setBookCount(event.target.value);
            const next = event.target.valueAsNumber;
            if (Number.isInteger(next) && next >= 1 && next <= 3) {
              setCount(current => Math.min(current, Math.floor(24 / next)));
            }
          }} /></label>
          {name ? <button type="submit" className="primary" disabled={busy || loading}><Sparkles size={17}/>{busy && !selected ? "Researching…" : volumes === 1 ? "Create book" : "Create books"}</button> : <button type="button" className="primary" onClick={() => openAuth("login")}><Sparkles size={17}/> Sign in to create</button>}
        </form>
        <div className="examples"><span>Explore a topic</span>{suggestions.map(idea => <button key={idea} onClick={() => { setTopic(idea); document.getElementById("book-topic")?.focus(); }}>{idea}</button>)}<button className="more-ideas" onClick={() => setSuggestions(randomSuggestions())}>More ideas</button></div>
      </section>}
      <section className="collection" aria-labelledby="collection-title">
        <div className="section-heading">
          <div><h2 id="collection-title">{view === "library" ? "Your library" : "Your summaries"}</h2><p>{view === "library" ? "Pick up where you left off or start a new book." : "Review each section and check off what you’ve covered."}</p></div>
          <span className="count">{saved.length} {view === "library" ? saved.length === 1 ? "book" : "books" : saved.length === 1 ? "summary" : "summaries"}</span>
        </div>
        {view === "summaries" && (name ? <SummaryUpload disabled={loading} onSaved={(book, skipped, damaged, recovered, ocrUnavailable) => {
          setBooks(current => [book, ...current]);
          const notice = [
            recovered ? `Recovered Marathi text from ${recovered} ${recovered === 1 ? "page" : "pages"}.` : "",
            ocrUnavailable ? "Marathi text recognition could not start. This summary uses text Folio could already read." : "",
            skipped ? `Skipped ${skipped} ${skipped === 1 ? "page" : "pages"} with no selectable text.` : "",
            damaged ? `Some text on ${damaged} ${damaged === 1 ? "page could" : "pages could"} not be decoded. The summary uses readable text.` : "",
          ].filter(Boolean).join(" ");
          setUploadNotice(notice ? { id: book.id, text: notice } : undefined);
          open(book, "summary");
        }} /> : <button className="quiet" onClick={() => openAuth("login")}>Sign in to summarize a PDF</button>)}
        {error && <p className="error" role="alert">{error}</p>}
        {notice && <p className="library-notice" role="status">{notice}</p>}
        {loading ? <div className="empty" role="status">Loading your library…</div> : saved.length ? <div className="book-grid">
          {saved.map((book, index) => <article className="book-card" key={book.id}>
            <button className={"cover tone-" + (index % 3)} onClick={() => open(book, view === "library" ? "reader" : "summary")} aria-label={"Open " + book.topic}>
              <BookOpen size={32} strokeWidth={1.25}/><span>{book.topic}</span><small>{book.pages.length} {view === "summaries" ? (book.pages.length === 1 ? "SECTION" : "SECTIONS") : (book.pages.length === 1 ? "PAGE" : "PAGES")}</small>
            </button>
            <div className="card-copy">
              <div className="book-meta"><time dateTime={new Date(book.created).toISOString()}>{date(book.created)}</time><span>{view === "library" ? (book.read ? "Read" : "Unread") : book.completed.length + " / " + book.pages.length + " complete"}</span></div>
              <p className="chapter-teaser"><span>First section</span> {book.pages[0].title}</p>
              <div className="card-actions">
                {view === "library" ? <>
                  <button onClick={() => open(book, "reader")}><BookOpen size={16}/> Preview</button>
                  <button disabled={busy} onClick={() => update(book, { read: !book.read })}><Check size={16}/>{book.read ? "Mark unread" : "Mark read"}</button>
                  <button className="remove-book" disabled={busy} onClick={() => {
                    setRemovalError("");
                    setRemoval({ book, kind: "book" });
                  }}><Trash2 size={16}/> Remove book</button>
                </> : <>
                  <button onClick={() => open(book, "summary")}><Layers3 size={16}/> Open summary</button>
                  <button className="remove-book" disabled={busy} onClick={() => {
                    setRemovalError("");
                    setRemoval({ book, kind: "summary" });
                  }}><Trash2 size={16}/> Remove summary</button>
                </>}
              </div>
            </div>
          </article>)}
        </div> : <div className="empty">
          <span className="empty-icon">{view === "library" ? <Bookmark size={22}/> : <Layers3 size={22}/>}</span>
          <h3>{view === "library" ? "Your shelf is empty" : "No summaries yet"}</h3>
          <p>{view === "library" ? "The books you create will show up here." : "Upload a PDF or choose Summarize while reading a book in your library."}</p>
          {view === "summaries" && <button className="quiet" onClick={() => setView("library")}>Go to library</button>}
        </div>}
      </section>
      <footer>Folio <span>Research from Wikipedia, Wikibooks, and Wikiversity</span></footer>
    </main>
    <dialog ref={removalDialog} className="remove-dialog" aria-labelledby="removal-title" aria-describedby="removal-description"
      onClose={() => setRemoval(undefined)} onCancel={event => { if (busy) event.preventDefault(); }}>
      {removal && <>
        <h2 id="removal-title">Remove this {removal.kind}?</h2>
        <p id="removal-description">{removal.kind === "summary"
          ? <>The summary and its section progress for <strong>{removal.book.topic}</strong> will be removed.</>
          : <><strong>{removal.book.topic}</strong> and its reading progress will be removed from your library. Any saved summary will also disappear.</>}</p>
        {removalError && <p className="error" role="alert">{removalError}</p>}
        <div className="remove-dialog-actions">
          <button className="quiet" autoFocus disabled={busy} onClick={() => setRemoval(undefined)}>Cancel</button>
          <button className="quiet confirm-removal" disabled={busy} onClick={() => update(removal.book, removal.kind === "summary" ? { removeSummary: true } : { remove: true })}>
            <Trash2 size={16}/>{busy ? "Removing…" : removal.kind === "summary" ? "Remove summary" : "Remove book"}
          </button>
        </div>
      </>}
    </dialog>
    <dialog ref={authDialog} className="auth-dialog" aria-labelledby="auth-title">
      <div className="dialog-head"><h2 id="auth-title">{authMode === "login" ? "Sign in to Folio" : "Create a Folio account"}</h2><button className="icon-btn" aria-label="Close" onClick={() => authDialog.current?.close()}><X size={22}/></button></div>
      <form key={authMode} className="auth-form" onSubmit={event => { event.preventDefault(); authenticate(authMode, new FormData(event.currentTarget)); }}>
        <label>Username<input name="username" autoComplete="username" required minLength={3} maxLength={32} pattern={String.raw`[a-zA-Z0-9][a-zA-Z0-9_\-]{2,31}`} /></label>
        <label>Password<input name="password" type="password" autoComplete={authMode === "login" ? "current-password" : "new-password"} required minLength={12} maxLength={128} /></label>
        {authMode === "register" && <p>Use at least 12 characters for your password.</p>}
        {authError && <p role="alert" className="error">{authError}</p>}
        <button className="primary" disabled={authBusy}>{authBusy ? "Please wait…" : authMode === "login" ? "Sign in" : "Register"}</button>
        <button type="button" className="quiet" disabled={authBusy} onClick={() => openAuth(authMode === "login" ? "register" : "login")}>{authMode === "login" ? "Create an account" : "Back to sign in"}</button>
      </form>
    </dialog>
    <dialog ref={dialog} onClose={() => setSelected(undefined)} aria-labelledby="dialog-title">
      {active && <>
        <div className="dialog-head"><div><div className="eyebrow">{mode === "reader" ? "BOOK PREVIEW" : "SECTION SUMMARIES"}</div><h2 id="dialog-title">{active.topic}</h2></div><button className="icon-btn" aria-label="Close" onClick={() => setSelected(undefined)}><X size={22}/></button></div>
        {dialogError && <p className="error" role="alert">{dialogError}</p>}
        {mode === "reader" ? <>
          <div className="chapter-toolbar">
            <label className="chapter-picker">Jump to a section
              <select value={page} onChange={event => setPage(Number(event.target.value))}>
                {active.pages.map((section, index) => <option key={section.url} value={index}>{index + 1}. {section.title}{active.readingCompleted.includes(index) ? " (Completed)" : ""}</option>)}
              </select>
            </label>
            <div className="chapter-completion">
              <label className="quiet"><input type="checkbox" checked={active.readingCompleted.includes(page)} disabled={busy}
                onChange={event => update(active, { index: page, done: event.target.checked, progress: "reading" })}/> Mark section as completed</label>
              <span role="status">{active.readingCompleted.length} of {active.pages.length} sections completed</span>
            </div>
          </div>
          <div className="reader-display">
            <button className="quiet" aria-pressed={briefReader} onClick={() => setBriefReader(!briefReader)}>Quick read</button>
            <button className="quiet" aria-pressed={darkReader} onClick={toggleReaderTheme}>{darkReader ? <Sun size={16}/> : <Moon size={16}/>} Dark mode</button>
          </div>
          <div className={darkReader ? "paper paper-dark" : "paper"}>
            <div className="paper-label">FOLIO / STUDY BOOK</div>
            <h3>{active.pages[page].title}</h3>
            {photo && <figure className="section-photo">
              <img src={photo.url} alt={photo.alt} referrerPolicy="no-referrer" onError={() => setImage(undefined)}/>
              <figcaption><a href={photo.creditUrl} target="_blank" rel="noreferrer">{[photo.author, photo.license, "Wikimedia Commons"].filter(Boolean).join(" · ")}</a></figcaption>
            </figure>}
            {briefReader ? <ul className="quick-facts">{quickFacts(active.pages[page]).map((fact, index) => <li key={index}>{fact}</li>)}</ul>
              : active.pages[page].paragraphs.map((paragraph, index) => <p key={index}>{paragraph}</p>)}
            {example && <aside className="section-example"><h4>{example.label}</h4><p>{example.text}</p></aside>}
            <div className="source"><a href={active.pages[page].url} target="_blank" rel="noreferrer">{active.pages[page].source} · Source and attribution</a><span>{page + 1} / {active.pages.length}</span></div>
          </div>
          <div className="reader-controls">
            <div><button className="icon-btn" aria-label="Previous page" disabled={!page} onClick={() => setPage(page - 1)}><ChevronLeft size={20}/></button><span aria-live="polite">Page {page + 1} of {active.pages.length}</span><button className="icon-btn" aria-label="Next page" disabled={page === active.pages.length - 1} onClick={() => setPage(page + 1)}><ChevronRight size={20}/></button></div>
            <div><button className="quiet" disabled={busy} onClick={() => active.summarized ? open(active, "summary") : update(active, { summarized: true })}><Layers3 size={16}/>{active.summarized ? "View summary" : "Summarize"}</button><a className="primary" href={pdf(active)} download><ArrowDownToLine size={16}/> Download PDF</a></div>
          </div>
        </> : <div className="summary">
          {active.pages[0]?.uploadFormat === "single" && <div className="summary-export">
            <a className="primary" href={pdf(active)} download={!needsUnicodeSummary(active)} target={needsUnicodeSummary(active) ? "_blank" : undefined} rel="noopener"><ArrowDownToLine size={16}/> {needsUnicodeSummary(active) ? "Print / Save summary PDF" : "Download summary PDF"}</a>
          </div>}
          {uploadNotice?.id === active.id && <p role="status">{uploadNotice.text}</p>}
          <div className="summary-progress"><span>{active.completed.length} of {active.pages.length} complete</span><progress value={active.completed.length} max={active.pages.length}/></div>
          {active.pages.map((section, index) => <div className="summary-row" key={section.url || section.title}>
            <div><h3>{section.summaryHeading || displaySourceRange(section)}</h3>{section.summaryHeading && <span className="summary-source-range">{displaySourceRange(section)}</span>}{summarize(section).length > 0
              ? <ul dir="auto">{summarize(section).map((line, number) => <li key={number}>{line}</li>)}</ul>
              : <p>This section has unreadable text. Try uploading a clearer or OCR-processed PDF.</p>}</div>
            <div className="summary-section-actions">
              <label><input type="checkbox" checked={active.completed.includes(index)} disabled={busy} onChange={event => update(active, { index, done: event.target.checked })}/> Mark complete</label>
              {section.uploadFormat === "chunks" && <a className="quiet" href={pdf(active, index)} download={!needsUnicodeSummary({ topic: active.topic, pages: [section] })} target={needsUnicodeSummary({ topic: active.topic, pages: [section] }) ? "_blank" : undefined} rel="noopener"><ArrowDownToLine size={16}/> Section PDF</a>}
            </div>
          </div>)}
        </div>}
      </>}
    </dialog>
  </>;
}
