"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function RetryButton({ recordingId }: { recordingId: string }) {
  const [retrying, setRetrying] = useState(false);
  const router = useRouter();

  async function handleRetry() {
    setRetrying(true);
    try {
      const res = await fetch(`/api/recordings/${recordingId}/retry`, { method: "POST" });
      if (!res.ok) throw new Error("retry failed");
      router.refresh();
    } catch {
      setRetrying(false);
    }
  }

  return (
    <div className="flex items-center gap-3 px-1">
      <p className="text-sm text-red-400">
        Transcription failed. You can still edit the transcript manually.
      </p>
      <button
        onClick={handleRetry}
        disabled={retrying}
        className="text-sm font-medium text-emerald-600 hover:text-emerald-700 transition-colors disabled:opacity-50 flex-shrink-0"
      >
        {retrying ? "Retrying…" : "Retry"}
      </button>
    </div>
  );
}
