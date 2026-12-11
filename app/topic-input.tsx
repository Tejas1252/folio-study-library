"use client";

import { useEffect, useState, type KeyboardEvent } from "react";
import { correctTopic, topicKey } from "../lib/books";

const aliases: Record<string, string> = {
  "Human psychology": "psychology behavior mind personality how people think",
  "False memories": "remembering things that never happened unreliable memory",
  "Inattentional blindness": "missing something obvious attention basketball gorilla",
  "The bystander effect": "why people do not help in a crowd",
  "The spotlight effect": "feeling like everyone is watching you",
  "Cognitive dissonance": "beliefs conflict with actions",
  "Emotional contagion": "catching other people moods emotions",
  "Retrieval-induced forgetting": "remembering one thing makes you forget another",
  "Affective forecasting": "predicting how you will feel",
  "Conformity": "why people follow the crowd peer pressure",
  "Procrastination": "why people put things off delaying work",
};
const filler = new Set(["a", "an", "the", "of", "is", "why", "does", "do", "how", "what", "to", "and", "in"]);

function closePrefix(query: string, word: string) {
  if (word.startsWith(query)) return true;
  if (query.length < 4 || word.length < query.length - 1) return false;
  // Accept one mistyped, missing, or extra letter in a partial word.
  for (const length of [query.length - 1, query.length, query.length + 1]) {
    if (length > word.length) continue;
    const prefix = word.slice(0, length);
    let a = 0, b = 0, edits = 0;
    while (a < query.length && b < prefix.length && edits <= 1) {
      if (query[a] === prefix[b]) { a++; b++; continue; }
      edits++;
      if (query.length >= prefix.length) a++;
      if (prefix.length >= query.length) b++;
    }
    if (edits + query.length - a + prefix.length - b <= 1) return true;
  }
  return false;
}

function suggest(value: string, topics: readonly string[], defaults: string[]) {
  const query = topicKey(correctTopic(value));
  if (!query) return defaults;
  const words = query.split(" ").filter(word => !filler.has(word));
  if (!words.length) return defaults;
  return topics.map(topic => {
    const name = topicKey(topic);
    const searchable = (name + " " + (aliases[topic] ?? "")).split(" ");
    const matches = words.every(word => searchable.some(candidate => closePrefix(word, candidate)));
    return { topic, score: name.startsWith(query) ? 3 : name.includes(query) ? 2 : matches ? 1 : 0 };
  }).filter(item => item.score > 0).sort((a, b) => b.score - a.score).slice(0, 6).map(item => item.topic);
}

export default function TopicInput({ value, onChange, topics, defaults }: {
  value: string;
  onChange: (value: string) => void;
  topics: readonly string[];
  defaults: string[];
}) {
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(-1);
  const query = value.trim();
  const [remote, setRemote] = useState<{ query: string; topics: string[] }>();
  useEffect(() => {
    if (!open || query.length < 3) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/topics?q=${encodeURIComponent(query)}`, { signal: controller.signal });
        if (response.ok) {
          const titles = await response.json<string[]>();
          if (!controller.signal.aborted) setRemote({ query, topics: titles });
        }
      } catch {
        // The local suggestions remain available when the source is offline.
      }
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [open, query]);
  const local = suggest(value, topics, defaults);
  const matches = remote?.query === query ? remote.topics : [];
  const options = local.concat(matches.filter(name => !local.some(topic => topicKey(topic) === topicKey(name)))).slice(0, 6);
  const expanded = open && options.length > 0;

  function select(topic: string) {
    onChange(topic);
    setOpen(false);
    setHighlight(-1);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Escape" && open) {
      event.preventDefault();
      setOpen(false);
      setHighlight(-1);
    } else if (options.length && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
      event.preventDefault();
      setOpen(true);
      if (!expanded) setHighlight(event.key === "ArrowDown" ? 0 : options.length - 1);
      else {
        const step = event.key === "ArrowDown" ? 1 : -1;
        setHighlight(current => current < 0 ? (step === 1 ? 0 : options.length - 1) : (current + step + options.length) % options.length);
      }
    } else if (event.key === "Enter" && expanded && options[highlight]) {
      event.preventDefault();
      select(options[highlight]);
    }
  }

  return <div className="topic-field">
    <label htmlFor="book-topic">What do you want to learn?</label>
    <input id="book-topic" value={value} placeholder="Try astronomy, cooking, or history" required minLength={3} maxLength={100}
      role="combobox" aria-autocomplete="list" aria-expanded={expanded}
      aria-controls={expanded ? "book-topic-options" : undefined}
      aria-activedescendant={expanded && options[highlight] ? `book-topic-option-${highlight}` : undefined}
      autoComplete="off" onClick={() => setOpen(true)} onFocus={() => { setOpen(true); setHighlight(-1); }}
      onBlur={() => { setOpen(false); setHighlight(-1); }}
      onChange={event => { onChange(event.target.value); setOpen(true); setHighlight(-1); }}
      onKeyDown={onKeyDown}/>
    {expanded && <ul id="book-topic-options" role="listbox" aria-label="Suggested topics" className="topic-options">
      {options.map((topic, index) => <li key={topic} id={`book-topic-option-${index}`} role="option"
        aria-selected={index === highlight} onMouseDown={event => event.preventDefault()} onClick={() => select(topic)}>{topic}</li>)}
    </ul>}
  </div>;
}
