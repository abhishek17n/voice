import { notFound } from "next/navigation";
import Link from "next/link";
import { prisma } from "@/lib/db";
import AudioPlayer from "@/components/AudioPlayer";
import NotesTabs from "@/components/NotesTabs";
import TitleEditor from "@/components/TitleEditor";
import TranscriptPoller from "@/components/TranscriptPoller";
import RetryButton from "@/components/RetryButton";
import SettingsPanel from "@/components/SettingsPanel";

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

  return (
    <div className="min-h-screen flex flex-col">
      <header className="bg-gradient-to-r from-emerald-600 via-green-600 to-teal-600 shadow-lg shadow-emerald-200 shrink-0">
        <div className="max-w-[1600px] mx-auto px-4 py-4 flex items-center gap-4">
          <Link
            href="/"
            className="text-emerald-200 hover:text-white transition-colors text-sm font-medium"
          >
            ← Back
          </Link>
          <span className="text-emerald-300 text-sm">{fmt(recording.duration)}</span>
          <div className="ml-auto">
            <SettingsPanel
              initialModel={settingsMap.whisper_model ?? "medium"}
              initialLanguage={settingsMap.whisper_language ?? "en"}
              initialBeamSize={settingsMap.whisper_beam_size ?? "5"}
            />
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[1600px] mx-auto w-full px-4 py-6 flex flex-col gap-4 min-h-0">
        <div className="bg-white rounded-2xl border border-emerald-50 shadow-sm shadow-emerald-50 p-5 shrink-0">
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
          <div className="mt-4 pt-4 border-t border-slate-100">
            <AudioPlayer recordingId={recording.id} />
          </div>
        </div>

        {(recording.status === "QUEUED" || recording.status === "PROCESSING") && (
          <TranscriptPoller />
        )}
        {recording.status === "QUEUED" && (
          <p className="text-sm text-amber-500 animate-pulse px-1 shrink-0">
            Queued for server transcription… safe to close this tab.
          </p>
        )}
        {recording.status === "PROCESSING" && (
          <p className="text-sm text-amber-500 animate-pulse px-1 shrink-0">
            Transcribing on the server…
          </p>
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
      </main>
    </div>
  );
}
