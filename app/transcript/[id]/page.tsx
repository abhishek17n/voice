import { notFound } from "next/navigation";
import Link from "next/link";
import { prisma } from "@/lib/db";
import AudioPlayer from "@/components/AudioPlayer";
import TranscriptEditor from "@/components/TranscriptEditor";
import TitleEditor from "@/components/TitleEditor";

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
    <main className="max-w-2xl mx-auto px-4 py-8">
      <div className="flex items-center gap-4 mb-8">
        <Link
          href="/"
          className="text-sm text-gray-400 hover:text-gray-700 transition-colors"
        >
          ← Back
        </Link>
      </div>

      <div className="flex flex-col gap-6">
        <div>
          <TitleEditor
            recordingId={recording.id}
            initialTitle={recording.title}
            fallback={new Date(recording.createdAt).toLocaleDateString(
              undefined,
              { month: "long", day: "numeric", year: "numeric" }
            )}
          />
          <p className="text-sm text-gray-400 mt-1">{fmt(recording.duration)}</p>
        </div>

        <AudioPlayer recordingId={recording.id} />

        {recording.status === "PROCESSING" && (
          <p className="text-sm text-amber-500 animate-pulse">
            Transcription in progress…
          </p>
        )}
        {recording.status === "FAILED" && (
          <p className="text-sm text-red-400">
            Transcription failed. You can still edit the transcript manually.
          </p>
        )}

        <TranscriptEditor
          recordingId={recording.id}
          initialText={recording.transcript ?? ""}
        />
      </div>
    </main>
  );
}
