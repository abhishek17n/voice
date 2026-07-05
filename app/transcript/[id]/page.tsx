import { notFound } from "next/navigation";
import Link from "next/link";
import { prisma } from "@/lib/db";
import AudioPlayer from "@/components/AudioPlayer";
import TranscriptEditor from "@/components/TranscriptEditor";
import TitleEditor from "@/components/TitleEditor";
import TranscriptPoller from "@/components/TranscriptPoller";
import RetryButton from "@/components/RetryButton";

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

  return (
    <div className="min-h-screen flex flex-col">
      <header className="bg-gradient-to-r from-emerald-600 via-green-600 to-teal-600 shadow-lg shadow-emerald-200">
        <div className="max-w-2xl mx-auto px-4 py-5 flex items-center gap-4">
          <Link
            href="/"
            className="text-emerald-200 hover:text-white transition-colors text-sm font-medium"
          >
            ← Back
          </Link>
          <span className="text-emerald-300 text-sm">{fmt(recording.duration)}</span>
        </div>
      </header>

      <main className="flex-1 max-w-2xl mx-auto w-full px-4 py-8">
        <div className="flex flex-col gap-6">
          <div className="bg-white rounded-2xl border border-emerald-50 shadow-sm shadow-emerald-50 p-5">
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

          {recording.status === "PROCESSING" && (
            <>
              <TranscriptPoller />
              <p className="text-sm text-amber-500 animate-pulse px-1">
                Transcription in progress… page will update automatically.
              </p>
            </>
          )}
          {recording.status === "FAILED" && (
            <RetryButton recordingId={recording.id} />
          )}

          <div className="bg-white rounded-2xl border border-emerald-50 shadow-sm shadow-emerald-50 p-5">
            <TranscriptEditor
              recordingId={recording.id}
              initialText={recording.transcript ?? ""}
            />
          </div>
        </div>
      </main>
    </div>
  );
}
