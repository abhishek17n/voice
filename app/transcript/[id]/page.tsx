import { notFound } from "next/navigation";
import Link from "next/link";
import { prisma } from "@/lib/db";
import AudioPlayer from "@/components/AudioPlayer";
import TranscriptEditor from "@/components/TranscriptEditor";
import StudyNotesEditor from "@/components/StudyNotesEditor";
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

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 flex-1 min-h-0">
          <section className="bg-white rounded-2xl border border-emerald-50 shadow-sm shadow-emerald-50 p-5 flex flex-col min-h-[50vh] lg:min-h-0 overflow-hidden">
            <p className="text-sm font-semibold text-slate-700 mb-3 shrink-0">Transcript</p>
            <div className="flex-1 min-h-0 flex flex-col">
              <TranscriptEditor
                recordingId={recording.id}
                initialText={recording.transcript ?? ""}
                fillHeight
              />
            </div>
          </section>
          <section className="bg-white rounded-2xl border border-emerald-50 shadow-sm shadow-emerald-50 p-5 flex flex-col min-h-[50vh] lg:min-h-0 overflow-hidden">
            <p className="text-sm font-semibold text-slate-700 mb-3 shrink-0">Study notes</p>
            <div className="flex-1 min-h-0 flex flex-col">
              <StudyNotesEditor
                recordingId={recording.id}
                initialHtml={recording.studyNotes ?? ""}
                fillHeight
              />
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
