import Link from "next/link";
import { prisma } from "@/lib/db";
import RecordingList from "@/components/RecordingList";
import LogoutButton from "@/components/LogoutButton";
import SettingsPanel from "@/components/SettingsPanel";
import DriveBackupPanel from "@/components/DriveBackupPanel";
import { AppShell } from "@/components/AppShell";

export const dynamic = "force-dynamic";

export default async function Home() {
  const settingsRows = await prisma.setting.findMany({
    where: {
      key: {
        in: ["whisper_model", "whisper_language", "whisper_beam_size"],
      },
    },
  });
  const settingsMap = Object.fromEntries(settingsRows.map((s) => [s.key, s.value]));
  const currentModel = settingsMap.whisper_model ?? "medium";
  const currentLanguage = settingsMap.whisper_language ?? "en";
  const currentBeamSize = settingsMap.whisper_beam_size ?? "5";

  const rows = await prisma.recording.findMany({
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      title: true,
      duration: true,
      status: true,
      createdAt: true,
      transcript: true,
    },
  });

  const recordings = rows.map((r) => ({
    ...r,
    transcript: r.transcript ? r.transcript.slice(0, 220) : null,
  }));

  const readyCount = recordings.filter((r) => r.status === "DONE" || r.transcript).length;
  const processingCount = recordings.filter(
    (r) => r.status === "QUEUED" || r.status === "PROCESSING"
  ).length;
  const totalSeconds = recordings.reduce((acc, r) => acc + (r.duration || 0), 0);
  const hours = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const durationLabel = hours > 0 ? `${hours}h ${mins}m` : `${mins}m`;

  return (
    <AppShell
      title="Library"
      actions={
        <>
          <Link href="/record" className="btn-danger !py-1.5 !px-3 !text-[12px]">
            <span className="relative flex h-1.5 w-1.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white opacity-50" />
              <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-white" />
            </span>
            Record
          </Link>
          <SettingsPanel
            initialModel={currentModel}
            initialLanguage={currentLanguage}
            initialBeamSize={currentBeamSize}
          />
          <DriveBackupPanel />
          <LogoutButton />
        </>
      }
    >
      <div className="relative animate-rise">
        <header className="relative mb-4 flex flex-col gap-3 sm:mb-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h1 className="page-title">
              Your <span className="italic text-bloom-600">recordings</span>
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="chip-neutral">{recordings.length} total</span>
            <span className="chip-ok">{readyCount} ready</span>
            <span className="chip-neutral">{durationLabel}</span>
            {processingCount > 0 && (
              <span className="chip-warn">{processingCount} live</span>
            )}
          </div>
        </header>

        <RecordingList recordings={JSON.parse(JSON.stringify(recordings))} />
      </div>
    </AppShell>
  );
}
