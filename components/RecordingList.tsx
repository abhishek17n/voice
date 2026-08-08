"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

interface Recording {
  id: string;
  title: string;
  duration: number;
  transcript: string | null;
  status: string;
  createdAt: string;
}

function fmt(s: number) {
  const m = Math.floor(s / 60);
  const sec = (s % 60).toString().padStart(2, "0");
  return `${m}:${sec}`;
}

function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function fmtTime(iso: string) {
  return new Date(iso).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
}

function monthKey(iso: string) {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function monthLabel(key: string) {
  const now = new Date();
  const currentKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  if (key === currentKey) return "This month";
  const [year, month] = key.split("-");
  const d = new Date(Number(year), Number(month) - 1);
  return d.toLocaleDateString(undefined, { month: "long", year: "numeric" });
}

function groupByMonth(recordings: Recording[]): [string, Recording[]][] {
  const map = new Map<string, Recording[]>();
  for (const r of recordings) {
    const key = monthKey(r.createdAt);
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push(r);
  }
  return Array.from(map.entries());
}

function StatusBadge({ status }: { status: string }) {
  if (status === "QUEUED") return <span className="chip-warn">Queued</span>;
  if (status === "PROCESSING") return <span className="chip-warn">Transcribing</span>;
  if (status === "FAILED") return <span className="chip-danger">Failed</span>;
  if (status === "DONE") return <span className="chip-ok">Ready</span>;
  return null;
}

function RecordingRow({
  r,
  onDelete,
  deleting,
}: {
  r: Recording;
  onDelete: (id: string, e: React.MouseEvent) => void;
  deleting: string | null;
}) {
  return (
    <li>
      <Link href={`/transcript/${r.id}`} className="group list-row">
        <div className="flex items-start gap-4">
          <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px] bg-gradient-to-br from-ink-900 to-ink-700 text-white shadow-soft transition-transform duration-300 group-hover:scale-105">
            <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" aria-hidden>
              <path
                d="M8 10.5v3M11 8v8M14 9.5v5M17 11v2"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="truncate text-[14.5px] font-semibold tracking-tight text-ink-900 group-hover:text-bloom-700 transition-colors">
                    {r.title || fmtDate(r.createdAt)}
                  </h3>
                  <StatusBadge status={r.status} />
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-1.5 text-[12px] text-ink-400">
                  <span className="font-mono text-[11.5px] font-medium tabular-nums text-ink-600">
                    {fmt(r.duration)}
                  </span>
                  <span className="text-ink-300">·</span>
                  <span>
                    {fmtDate(r.createdAt)} · {fmtTime(r.createdAt)}
                  </span>
                </div>
              </div>

              <button
                onClick={(e) => onDelete(r.id, e)}
                disabled={deleting === r.id}
                className="shrink-0 rounded-full p-1.5 text-ink-300 opacity-0 transition-all hover:bg-rose-50 hover:text-rose-600 group-hover:opacity-100 focus:opacity-100"
                aria-label="Delete recording"
              >
                {deleting === r.id ? (
                  <svg className="h-3.5 w-3.5 animate-spin" viewBox="0 0 24 24" fill="none">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                  </svg>
                ) : (
                  <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                    />
                  </svg>
                )}
              </button>
            </div>

            {r.transcript ? (
              <p className="mt-2.5 line-clamp-2 text-[13.5px] leading-relaxed text-ink-500">
                {r.transcript}
              </p>
            ) : (
              <p className="mt-2.5 font-display text-[14px] italic text-ink-300">
                Waiting for transcript…
              </p>
            )}
          </div>
        </div>
      </Link>
    </li>
  );
}

export default function RecordingList({ recordings }: { recordings: Recording[] }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Recording[]>(recordings);
  const [searching, setSearching] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const router = useRouter();

  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setResults(recordings);
      return;
    }
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch(`/api/recordings?q=${encodeURIComponent(q)}`);
        setResults(await res.json());
      } finally {
        setSearching(false);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [query, recordings]);

  async function deleteRecording(id: string, e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    setDeleting(id);
    await fetch(`/api/recordings/${id}`, { method: "DELETE" });
    router.refresh();
    setDeleting(null);
  }

  const isSearching = query.trim().length > 0;

  return (
    <div className="flex flex-col gap-4">
      <div className="relative">
        <svg
          className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={1.8}
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35M11 18a7 7 0 100-14 7 7 0 000 14z" />
        </svg>
        <input
          type="search"
          placeholder="Search titles and transcripts…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="field !rounded-full !py-3 !pl-11 !text-[14px] shadow-soft"
        />
        {searching && (
          <span className="absolute right-4 top-1/2 -translate-y-1/2 text-[11px] font-medium text-bloom-600">
            Searching…
          </span>
        )}
      </div>

      {results.length === 0 && (
        <div className="card relative overflow-hidden px-6 py-16 text-center shadow-float">
          <div className="hero-orb left-1/2 top-0 h-40 w-40 -translate-x-1/2 bg-bloom-300/25" />
          <div className="relative">
            <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-[18px] bg-gradient-to-br from-bloom-400 to-bloom-700 text-white shadow-glow">
              <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" aria-hidden>
                <path
                  d="M8 10.5v3M11 8v8M14 9.5v5M17 11v2"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </svg>
            </div>
            <h3 className="font-display text-[2rem] tracking-display text-ink-900">
              {query ? "Nothing matched" : "Silence, for now"}
            </h3>
            <p className="mx-auto mt-2 max-w-xs text-[14px] leading-relaxed text-ink-500">
              {query
                ? "Try another phrase, or clear the search."
                : "Your first recording will land here — soft light, clear transcript, notes ready."}
            </p>
            {!query && (
              <Link href="/record" className="btn-danger mt-7 inline-flex">
                Start recording
              </Link>
            )}
          </div>
        </div>
      )}

      {results.length > 0 && isSearching && (
        <ul className="list-shell">
          {results.map((r) => (
            <RecordingRow key={r.id} r={r} onDelete={deleteRecording} deleting={deleting} />
          ))}
        </ul>
      )}

      {results.length > 0 && !isSearching && (
        <div className="flex flex-col gap-8">
          {groupByMonth(results).map(([key, group]) => (
            <section key={key}>
              <div className="mb-3 flex items-center gap-2.5 px-1">
                <h2 className="font-display text-[15px] italic tracking-tight text-ink-500">
                  {monthLabel(key)}
                </h2>
                <span className="chip-neutral">{group.length}</span>
              </div>
              <ul className="list-shell">
                {group.map((r) => (
                  <RecordingRow key={r.id} r={r} onDelete={deleteRecording} deleting={deleting} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
