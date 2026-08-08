"use client";

import { useState } from "react";
import TranscriptEditor from "@/components/TranscriptEditor";
import NotesEditor from "@/components/NotesEditor";
import { NOTES_KIND_CONFIGS } from "@/lib/notes-kinds";

type Tab =
  | "transcript"
  | "study"
  | "meeting"
  | "actions"
  | "structured"
  | "detailed"
  | "short"
  | "split";

const TABS: { id: Tab; label: string; short?: string }[] = [
  { id: "split", label: "Side by side", short: "Split" },
  { id: "transcript", label: "Transcript" },
  { id: "study", label: NOTES_KIND_CONFIGS.study.label, short: "Study" },
  { id: "meeting", label: NOTES_KIND_CONFIGS.meeting.label, short: "Minutes" },
  { id: "actions", label: NOTES_KIND_CONFIGS.actions.label, short: "Actions" },
  { id: "structured", label: NOTES_KIND_CONFIGS.structured.label, short: "Structure" },
  { id: "detailed", label: NOTES_KIND_CONFIGS.detailed.label, short: "Detailed" },
  { id: "short", label: NOTES_KIND_CONFIGS.short.label, short: "Short" },
];

function PanelShell({
  title,
  children,
  className = "",
  accent,
}: {
  title: string;
  children: React.ReactNode;
  className?: string;
  accent?: boolean;
}) {
  return (
    <section
      role="tabpanel"
      className={`card flex flex-col overflow-hidden ${className}`}
    >
      <div className="flex items-center justify-between border-b border-ink-100/80 bg-gradient-to-r from-parchment-50/80 to-white/50 px-4 py-3 sm:px-5 shrink-0">
        <h2 className="font-display text-[15px] tracking-tight text-ink-800">{title}</h2>
        {accent && <span className="chip-accent">AI</span>}
      </div>
      <div className="flex min-h-0 flex-1 flex-col p-4 sm:p-5 scroll-thin">{children}</div>
    </section>
  );
}

export default function NotesTabs({
  recordingId,
  transcript,
  studyNotes,
  meetingNotes,
  keyPoints,
  structuredNotes,
  detailedSummary,
  shortSummary,
}: {
  recordingId: string;
  transcript: string;
  studyNotes: string;
  meetingNotes: string;
  keyPoints: string;
  structuredNotes: string;
  detailedSummary: string;
  shortSummary: string;
}) {
  const [tab, setTab] = useState<Tab>("split");
  const hasTranscript = Boolean(transcript?.trim());

  return (
    <div className="flex flex-col gap-2.5 flex-1 min-h-[60vh] lg:min-h-[calc(100vh-11rem)]">
      <div role="tablist" aria-label="Transcript and notes" className="tab-bar shrink-0 w-fit max-w-full">
        {TABS.map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              role="tab"
              type="button"
              aria-selected={active}
              onClick={() => setTab(t.id)}
              className={active ? "tab-on" : "tab-off"}
              title={t.label}
            >
              <span className="sm:hidden">{t.short ?? t.label}</span>
              <span className="hidden sm:inline">{t.label}</span>
            </button>
          );
        })}
      </div>

      {tab === "split" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 flex-1 min-h-0">
          <PanelShell title="Transcript" className="min-h-[50vh] lg:min-h-0">
            <TranscriptEditor recordingId={recordingId} initialText={transcript} fillHeight />
          </PanelShell>
          <PanelShell
            title={NOTES_KIND_CONFIGS.study.label}
            className="min-h-[50vh] lg:min-h-0 overflow-auto"
            accent
          >
            <NotesEditor
              recordingId={recordingId}
              initialHtml={studyNotes}
              fillHeight
              hasTranscript={hasTranscript}
              kindConfig={NOTES_KIND_CONFIGS.study}
            />
          </PanelShell>
        </div>
      )}

      {tab === "transcript" && (
        <PanelShell title="Transcript" className="flex-1 min-h-[50vh]">
          <TranscriptEditor recordingId={recordingId} initialText={transcript} fillHeight />
        </PanelShell>
      )}

      {tab === "study" && (
        <PanelShell title={NOTES_KIND_CONFIGS.study.label} className="flex-1 min-h-[50vh] overflow-auto" accent>
          <NotesEditor recordingId={recordingId} initialHtml={studyNotes} fillHeight hasTranscript={hasTranscript} kindConfig={NOTES_KIND_CONFIGS.study} />
        </PanelShell>
      )}

      {tab === "meeting" && (
        <PanelShell title={NOTES_KIND_CONFIGS.meeting.label} className="flex-1 min-h-[50vh] overflow-auto" accent>
          <NotesEditor recordingId={recordingId} initialHtml={meetingNotes} fillHeight hasTranscript={hasTranscript} kindConfig={NOTES_KIND_CONFIGS.meeting} />
        </PanelShell>
      )}

      {tab === "actions" && (
        <PanelShell title={NOTES_KIND_CONFIGS.actions.label} className="flex-1 min-h-[50vh] overflow-auto" accent>
          <NotesEditor recordingId={recordingId} initialHtml={keyPoints} fillHeight hasTranscript={hasTranscript} kindConfig={NOTES_KIND_CONFIGS.actions} />
        </PanelShell>
      )}

      {tab === "structured" && (
        <PanelShell title={NOTES_KIND_CONFIGS.structured.label} className="flex-1 min-h-[50vh] overflow-auto" accent>
          <NotesEditor recordingId={recordingId} initialHtml={structuredNotes} fillHeight hasTranscript={hasTranscript} kindConfig={NOTES_KIND_CONFIGS.structured} />
        </PanelShell>
      )}

      {tab === "detailed" && (
        <PanelShell title={NOTES_KIND_CONFIGS.detailed.label} className="flex-1 min-h-[50vh] overflow-auto" accent>
          <NotesEditor recordingId={recordingId} initialHtml={detailedSummary} fillHeight hasTranscript={hasTranscript} kindConfig={NOTES_KIND_CONFIGS.detailed} />
        </PanelShell>
      )}

      {tab === "short" && (
        <PanelShell title={NOTES_KIND_CONFIGS.short.label} className="flex-1 min-h-[50vh] overflow-auto" accent>
          <NotesEditor recordingId={recordingId} initialHtml={shortSummary} fillHeight hasTranscript={hasTranscript} kindConfig={NOTES_KIND_CONFIGS.short} />
        </PanelShell>
      )}
    </div>
  );
}
