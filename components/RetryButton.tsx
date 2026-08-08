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
    <div className="banner-danger animate-fade-in">
      <svg className="h-4 w-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01M12 3a9 9 0 100 18 9 9 0 000-18z" />
      </svg>
      <p className="flex-1 text-sm">
        Transcription failed. You can still edit the transcript manually.
      </p>
      <button
        onClick={handleRetry}
        disabled={retrying}
        className="btn-secondary shrink-0 !border-rose-200 !bg-white !px-3 !py-1.5 !text-xs !text-rose-700 hover:!bg-rose-50"
      >
        {retrying ? "Retrying…" : "Retry"}
      </button>
    </div>
  );
}
