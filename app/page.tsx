import Link from "next/link";
import { prisma } from "@/lib/db";
import RecordingList from "@/components/RecordingList";
import LogoutButton from "@/components/LogoutButton";
import SettingsPanel from "@/components/SettingsPanel";
import DriveBackupPanel from "@/components/DriveBackupPanel";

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
    transcript: r.transcript ? r.transcript.slice(0, 200) : null,
  }));

  return (
    <div className="min-h-screen flex flex-col">
      {/* Header */}
      <header className="bg-gradient-to-r from-emerald-600 via-green-600 to-teal-600 shadow-lg shadow-emerald-200">
        <div className="max-w-2xl mx-auto px-4 py-5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 bg-white/20 rounded-xl flex items-center justify-center">
              <svg className="w-5 h-5 text-white" fill="currentColor" viewBox="0 0 24 24">
                <circle cx="12" cy="12" r="6" />
              </svg>
            </div>
            <h1 className="text-xl font-bold text-white tracking-tight">Voice</h1>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/record"
              className="flex items-center gap-2 bg-white text-emerald-700 text-sm font-semibold px-4 py-2 rounded-full hover:bg-emerald-50 transition-colors shadow-sm"
            >
              <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
              Record
            </Link>
            <SettingsPanel
              initialModel={currentModel}
              initialLanguage={currentLanguage}
              initialBeamSize={currentBeamSize}
            />
            <DriveBackupPanel />
            <LogoutButton />
          </div>
        </div>
      </header>

      {/* Body */}
      <main className="flex-1 max-w-2xl mx-auto w-full px-4 py-8">
        <RecordingList recordings={JSON.parse(JSON.stringify(recordings))} />
      </main>
    </div>
  );
}
