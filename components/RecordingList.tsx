"use client";

import { useState } from "react";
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

export default function RecordingList({
  recordings,
}: {
  recordings: Recording[];
}) {
  const [query, setQuery] = useState("");
  const [deleting, setDeleting] = useState<string | null>(null);
  const router = useRouter();

  const filtered = recordings.filter((r) => {
    const q = query.toLowerCase();
    return (
      r.title.toLowerCase().includes(q) ||
      (r.transcript ?? "").toLowerCase().includes(q)
    );
  });

  async function deleteRecording(id: string, e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    setDeleting(id);
    await fetch(`/api/recordings/${id}`, { method: "DELETE" });
    router.refresh();
    setDeleting(null);
  }

  return (
    <div className="flex flex-col gap-4">
      <input
        type="search"
        placeholder="Search recordings…"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        className="w-full rounded-xl border border-gray-200 px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-gray-900 bg-white"
      />

      {filtered.length === 0 && (
        <p className="text-center text-gray-400 py-12 text-sm">
          {query ? "No results." : "No recordings yet. Tap the mic to start."}
        </p>
      )}

      <ul className="flex flex-col gap-3">
        {filtered.map((r) => (
          <li key={r.id}>
            <Link href={`/transcript/${r.id}`}>
              <div className="bg-white rounded-xl border border-gray-200 p-4 hover:border-gray-300 transition-colors cursor-pointer">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-sm truncate">
                      {r.title || fmtDate(r.createdAt)}
                    </p>
                    <p className="text-xs text-gray-400 mt-0.5">
                      {fmt(r.duration)} · {fmtDate(r.createdAt)}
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
                    onClick={(e) => deleteRecording(r.id, e)}
                    disabled={deleting === r.id}
                    className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-400 hover:text-red-400 transition-colors flex-shrink-0"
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
        ))}
      </ul>
    </div>
  );
}
