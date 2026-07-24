"use client";

import { useState } from "react";
import TranscriptEditor from "@/components/TranscriptEditor";
import StudyNotesEditor from "@/components/StudyNotesEditor";

type Tab = "transcript" | "notes" | "split";

const TABS: { id: Tab; label: string }[] = [
  { id: "transcript", label: "Transcript" },
  { id: "notes", label: "Study notes" },
  { id: "split", label: "Side by side" },
];

export default function NotesTabs({
  recordingId,
  transcript,
  studyNotes,
}: {
  recordingId: string;
  transcript: string;
  studyNotes: string;
}) {
  const [tab, setTab] = useState<Tab>("split");
  const hasTranscript = Boolean(transcript?.trim());

  return (
    <div className="flex flex-col gap-3 flex-1 min-h-[70vh] lg:min-h-[calc(100vh-16rem)]">
      <div
        role="tablist"
        aria-label="Transcript and study notes"
        className="flex items-center gap-1 bg-white/80 border border-emerald-50 rounded-full p-1 shadow-sm shadow-emerald-50 w-fit max-w-full overflow-x-auto shrink-0"
      >
        {TABS.map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              role="tab"
              type="button"
              aria-selected={active}
              onClick={() => setTab(t.id)}
              className={`text-xs font-semibold px-4 py-2 rounded-full whitespace-nowrap transition-all ${
                active
                  ? "bg-emerald-600 text-white shadow-sm"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {tab === "split" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 flex-1 min-h-0">
          <section className="bg-white rounded-2xl border border-emerald-50 shadow-sm shadow-emerald-50 p-5 flex flex-col min-h-[50vh] lg:min-h-0 overflow-hidden">
            <p className="text-sm font-semibold text-slate-700 mb-3 shrink-0">Transcript</p>
            <div className="flex-1 min-h-0 flex flex-col">
              <TranscriptEditor recordingId={recordingId} initialText={transcript} fillHeight />
            </div>
          </section>
          <section className="bg-white rounded-2xl border border-emerald-50 shadow-sm shadow-emerald-50 p-5 flex flex-col min-h-[50vh] lg:min-h-0 overflow-auto">
            <p className="text-sm font-semibold text-slate-700 mb-3 shrink-0">Study notes</p>
            <div className="flex-1 min-h-0 flex flex-col">
              <StudyNotesEditor
                recordingId={recordingId}
                initialHtml={studyNotes}
                fillHeight
                hasTranscript={hasTranscript}
              />
            </div>
          </section>
        </div>
      )}

      {tab === "transcript" && (
        <section
          role="tabpanel"
          className="bg-white rounded-2xl border border-emerald-50 shadow-sm shadow-emerald-50 p-5 flex flex-col flex-1 min-h-[50vh] overflow-hidden"
        >
          <p className="text-sm font-semibold text-slate-700 mb-3 shrink-0">Transcript</p>
          <div className="flex-1 min-h-0 flex flex-col">
            <TranscriptEditor recordingId={recordingId} initialText={transcript} fillHeight />
          </div>
        </section>
      )}

      {tab === "notes" && (
        <section
          role="tabpanel"
          className="bg-white rounded-2xl border border-emerald-50 shadow-sm shadow-emerald-50 p-5 flex flex-col flex-1 min-h-[50vh] overflow-auto"
        >
          <p className="text-sm font-semibold text-slate-700 mb-3 shrink-0">Study notes</p>
          <div className="flex-1 min-h-0 flex flex-col">
            <StudyNotesEditor
              recordingId={recordingId}
              initialHtml={studyNotes}
              fillHeight
              hasTranscript={hasTranscript}
            />
          </div>
        </section>
      )}
    </div>
  );
}
