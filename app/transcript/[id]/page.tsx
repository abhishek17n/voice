import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import AudioPlayer from "@/components/AudioPlayer";
import NotesTabs from "@/components/NotesTabs";
import TitleEditor from "@/components/TitleEditor";
import TranscriptPoller from "@/components/TranscriptPoller";
import RetryButton from "@/components/RetryButton";
import SettingsPanel from "@/components/SettingsPanel";
import { AppShell, BackLink } from "@/components/AppShell";

export const dynamic = "force-dynamic";

function fmt(s: number) {
  const m = Math.floor(s / 60);
  const sec = (s % 60).toString().padStart(2, "0");
  return `${m}:${sec}`;
}

export default async function TranscriptPage({
  params,
}: {
  params: { id: string };
}) {
  const recording = await prisma.recording.findUnique({
    where: { id: params.id },
  });

  if (!recording) notFound();

  const settingsRows = await prisma.setting.findMany({
    where: {
      key: { in: ["whisper_model", "whisper_language", "whisper_beam_size"] },
    },
  });
  const settingsMap = Object.fromEntries(settingsRows.map((s) => [s.key, s.value]));

  const statusChip =
    recording.status === "QUEUED" || recording.status === "PROCESSING"
      ? "chip-warn"
      : recording.status === "FAILED"
        ? "chip-danger"
        : "chip-ok";

  const statusLabel =
    recording.status === "QUEUED"
      ? "Queued"
      : recording.status === "PROCESSING"
        ? "Transcribing"
        : recording.status === "FAILED"
          ? "Failed"
          : "Ready";

  return (
    <AppShell
      wide
      title="Recording"
      actions={
        <>
          <BackLink />
          <span className="chip-neutral tabular-nums">{fmt(recording.duration)}</span>
          <span className={statusChip}>{statusLabel}</span>
          <SettingsPanel
            initialModel={settingsMap.whisper_model ?? "medium"}
            initialLanguage={settingsMap.whisper_language ?? "en"}
            initialBeamSize={settingsMap.whisper_beam_size ?? "5"}
          />
        </>
      }
    >
      <div className="relative flex min-h-0 flex-1 flex-col gap-3 animate-rise pb-[4.5rem]">
        <div className="card shrink-0 overflow-hidden">
          <div className="relative px-4 py-3 sm:px-5 sm:py-3.5">
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-br from-bloom-50/40 via-transparent to-rec-soft/20" />
            <div className="relative flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <TitleEditor
                recordingId={recording.id}
                initialTitle={recording.title}
                fallback={new Date(recording.createdAt).toLocaleString(undefined, {
                  month: "long",
                  day: "numeric",
                  year: "numeric",
                  hour: "numeric",
                  minute: "2-digit",
                })}
              />
              <p className="text-[11.5px] text-ink-400">
                {new Date(recording.createdAt).toLocaleString(undefined, {
                  weekday: "short",
                  month: "short",
                  day: "numeric",
                  hour: "numeric",
                  minute: "2-digit",
                })}
              </p>
            </div>
          </div>
        </div>

        {(recording.status === "QUEUED" || recording.status === "PROCESSING") && (
          <TranscriptPoller />
        )}
        {recording.status === "QUEUED" && (
          <div className="banner-warn shrink-0 !py-2 !text-[13px]">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-400 opacity-70" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-amber-500" />
            </span>
            Queued for transcription — safe to leave.
          </div>
        )}
        {recording.status === "PROCESSING" && (
          <div className="banner-info shrink-0 !py-2 !text-[13px]">
            <svg className="h-3.5 w-3.5 animate-spin shrink-0" viewBox="0 0 24 24" fill="none">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
            </svg>
            Transcribing…
          </div>
        )}
        {recording.status === "FAILED" && (
          <div className="shrink-0">
            <RetryButton recordingId={recording.id} />
          </div>
        )}

        <NotesTabs
          recordingId={recording.id}
          transcript={recording.transcript ?? ""}
          studyNotes={recording.studyNotes ?? ""}
          meetingNotes={recording.meetingNotes ?? ""}
          keyPoints={recording.keyPoints ?? ""}
          structuredNotes={recording.structuredNotes ?? ""}
          detailedSummary={recording.detailedSummary ?? ""}
          shortSummary={recording.shortSummary ?? ""}
        />
      </div>

      {/* Sticky bottom audio dock */}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-40 lg:pl-[240px]">
        <div className="pointer-events-auto mx-auto w-full max-w-[1520px] px-3 pb-3 sm:px-5 lg:px-6">
          <div className="card border border-white/70 px-3 py-2.5 shadow-float sm:px-4 sm:py-3 backdrop-blur-xl bg-white/90">
            <AudioPlayer recordingId={recording.id} />
          </div>
        </div>
      </div>
    </AppShell>
  );
}
