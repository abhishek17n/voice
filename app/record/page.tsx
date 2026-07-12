import Link from "next/link";
import Recorder from "@/components/Recorder";
import UploadRecording from "@/components/UploadRecording";

export default function RecordPage() {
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
          <h1 className="text-lg font-bold text-white">New Recording</h1>
        </div>
      </header>

      <main className="flex-1 w-full px-4 py-10 flex flex-col items-center gap-6">
        <Recorder />
        <UploadRecording />
      </main>
    </div>
  );
}
