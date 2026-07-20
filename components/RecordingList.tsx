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
  if (key === currentKey) return "This Month";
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

function RecordingCard({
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
      <Link href={`/transcript/${r.id}`}>
        <div className="bg-white rounded-xl border border-slate-100 p-4 hover:border-emerald-200 hover:shadow-md hover:shadow-emerald-50 transition-all cursor-pointer border-l-4 border-l-emerald-400">
          <div className="flex items-start justify-between gap-2">
            <div className="flex-1 min-w-0">
              <p className="font-medium text-sm truncate">
                {r.title || fmtDate(r.createdAt)}
              </p>
              <p className="text-xs text-gray-400 mt-0.5">
                {fmt(r.duration)} · {fmtDate(r.createdAt)} at {fmtTime(r.createdAt)}
                {r.status === "QUEUED" && (
                  <span className="ml-2 text-amber-500">Queued…</span>
                )}
                {r.status === "PROCESSING" && (
                  <span className="ml-2 text-amber-500">Transcribing…</span>
                )}
                {r.status === "FAILED" && (
                  <span className="ml-2 text-red-400">Failed</span>
                )}
              </p>
              {r.transcript && (
                <p className="text-xs text-gray-500 mt-2 line-clamp-2 leading-relaxed">
                  {r.transcript}
                </p>
              )}
            </div>

            <button
              onClick={(e) => onDelete(r.id, e)}
              disabled={deleting === r.id}
              className="p-1.5 rounded-lg hover:bg-red-50 text-slate-300 hover:text-red-400 transition-colors flex-shrink-0"
              aria-label="Delete"
            >
              {deleting === r.id ? (
                <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                </svg>
              ) : (
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                </svg>
              )}
            </button>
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
        <input
          type="search"
          placeholder="Search recordings…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400 focus:border-transparent bg-white shadow-sm"
        />
        {searching && (
          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-emerald-400">
            Searching…
          </span>
        )}
      </div>

      {results.length === 0 && (
        <p className="text-center text-gray-400 py-12 text-sm">
          {query ? "No results." : "No recordings yet. Tap the mic to start."}
        </p>
      )}

      {isSearching ? (
        <ul className="flex flex-col gap-3">
          {results.map((r) => (
            <RecordingCard key={r.id} r={r} onDelete={deleteRecording} deleting={deleting} />
          ))}
        </ul>
      ) : (
        <div className="flex flex-col gap-6">
          {groupByMonth(results).map(([key, group]) => (
            <div key={key}>
              <h2 className="text-xs font-semibold uppercase tracking-widest text-emerald-400 mb-3 px-1 flex items-center gap-2 before:content-[''] before:block before:w-2 before:h-2 before:rounded-full before:bg-emerald-300">
                {monthLabel(key)}
              </h2>
              <ul className="flex flex-col gap-3">
                {group.map((r) => (
                  <RecordingCard key={r.id} r={r} onDelete={deleteRecording} deleting={deleting} />
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
