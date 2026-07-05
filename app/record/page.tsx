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

      <main className="flex-1 max-w-2xl mx-auto w-full px-4 flex flex-col items-center justify-center">
        <div className="bg-white rounded-3xl shadow-xl shadow-emerald-100 border border-emerald-50 p-12 flex flex-col items-center gap-6 w-full max-w-sm">
          <p className="text-slate-400 text-sm">Tap to start recording</p>
          <Recorder />
          <UploadRecording />
        </div>
      </main>
    </div>
  );
}
