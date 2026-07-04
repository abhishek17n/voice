import Link from "next/link";
import Recorder from "@/components/Recorder";

export default function RecordPage() {
  return (
    <main className="max-w-2xl mx-auto px-4 py-8">
      <div className="flex items-center gap-4 mb-12">
        <Link
          href="/"
          className="text-sm text-gray-400 hover:text-gray-700 transition-colors"
        >
          ← Back
        </Link>
        <h1 className="text-xl font-semibold">New recording</h1>
      </div>

      <div className="flex flex-col items-center justify-center min-h-[40vh]">
        <Recorder />
      </div>
    </main>
  );
}
