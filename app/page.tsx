import Link from "next/link";
import { prisma } from "@/lib/db";
import RecordingList from "@/components/RecordingList";

export const dynamic = "force-dynamic";

export default async function Home() {
  const recordings = await prisma.recording.findMany({
    orderBy: { createdAt: "desc" },
  });

  return (
    <main className="max-w-2xl mx-auto px-4 py-8">
      <div className="flex items-center justify-between mb-8">
        <h1 className="text-2xl font-bold tracking-tight">Letterly</h1>
        <Link
          href="/record"
          className="flex items-center gap-2 bg-gray-900 text-white text-sm font-medium px-4 py-2 rounded-full hover:bg-gray-700 transition-colors"
        >
          <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
            <circle cx="12" cy="12" r="6" />
          </svg>
          Record
        </Link>
      </div>

      <RecordingList recordings={JSON.parse(JSON.stringify(recordings))} />
    </main>
  );
}
