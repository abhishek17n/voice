"use client";

import { useRef, useState, useEffect } from "react";
import { useRouter } from "next/navigation";

const FLUSH_INTERVAL_MS = 30_000;

type State = "idle" | "recording" | "stopping";

function getSupportedMimeType(): string {
  const types = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4",
  ];
  return types.find((t) => MediaRecorder.isTypeSupported(t)) ?? "";
}

export default function Recorder() {
  const [state, setState] = useState<State>("idle");
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const uploadIdRef = useRef<string | null>(null);
  const isFlushingRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const flushTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startTimeRef = useRef<number>(0);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const mimeTypeRef = useRef<string>("");
  const router = useRouter();

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (flushTimerRef.current) clearInterval(flushTimerRef.current);
    };
  }, []);

  function formatTime(s: number) {
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60).toString().padStart(2, "0");
    const sec = (s % 60).toString().padStart(2, "0");
    return h > 0 ? `${h}:${m}:${sec}` : `${m}:${sec}`;
  }

  async function flush() {
    if (isFlushingRef.current || chunksRef.current.length === 0) return;
    isFlushingRef.current = true;
    const batch = chunksRef.current.splice(0);
    try {
      const form = new FormData();
      form.append("chunk", new Blob(batch, { type: mimeTypeRef.current }));
      const res = await fetch(`/api/upload/${uploadIdRef.current}`, {
        method: "POST",
        body: form,
      });
      if (!res.ok) throw new Error("chunk failed");
    } catch {
      chunksRef.current.unshift(...batch);
    } finally {
      isFlushingRef.current = false;
    }
  }

  async function startRecording() {
    setError(null);
    try {
      const { uploadId } = await fetch("/api/upload", { method: "POST" }).then(
        (r) => r.json()
      );
      uploadIdRef.current = uploadId;
      chunksRef.current = [];

      // Prevent screen lock during recording
      try {
        wakeLockRef.current = await navigator.wakeLock.request("screen");
      } catch {
        // not supported or denied — non-critical
      }

      const mimeType = getSupportedMimeType();
      mimeTypeRef.current = mimeType;
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      mediaRecorderRef.current = mr;

      mr.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };

      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        clearInterval(flushTimerRef.current!);
        clearInterval(timerRef.current!);
        wakeLockRef.current?.release();
        wakeLockRef.current = null;

        const duration = Math.round((Date.now() - startTimeRef.current) / 1000);
        setState("stopping");

        while (isFlushingRef.current) {
          await new Promise((r) => setTimeout(r, 50));
        }
        await flush();

        try {
          const res = await fetch(
            `/api/upload/${uploadIdRef.current}/complete`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ duration }),
            }
          );
          if (!res.ok) throw new Error("complete failed");
          const { id } = await res.json();
          router.push(`/transcript/${id}`);
        } catch {
          setError("Upload failed. Please try again.");
          setState("idle");
        }
      };

      startTimeRef.current = Date.now();
      mr.start(250);
      setState("recording");
      setSeconds(0);
      timerRef.current = setInterval(() => setSeconds((s) => s + 1), 1000);
      flushTimerRef.current = setInterval(flush, FLUSH_INTERVAL_MS);
    } catch {
      setError("Microphone access denied.");
    }
  }

  function stopRecording() {
    mediaRecorderRef.current?.stop();
  }

  return (
    <div className="flex flex-col items-center gap-6">
      {state === "recording" && (
        <div className="text-4xl font-mono font-semibold text-red-500 tabular-nums">
          {formatTime(seconds)}
        </div>
      )}

      {state === "stopping" && (
        <p className="text-slate-500 text-sm animate-pulse">Finishing…</p>
      )}

      {state === "idle" && (
        <button
          onClick={startRecording}
          className="w-20 h-20 rounded-full bg-red-500 hover:bg-red-600 flex items-center justify-center shadow-lg transition-colors"
          aria-label="Start recording"
        >
          <span className="w-6 h-6 rounded-full bg-white" />
        </button>
      )}

      {state === "recording" && (
        <button
          onClick={stopRecording}
          className="w-20 h-20 rounded-full bg-red-500 hover:bg-red-600 flex items-center justify-center shadow-lg transition-colors animate-pulse"
          aria-label="Stop recording"
        >
          <span className="w-6 h-6 rounded bg-white" />
        </button>
      )}

      {state === "stopping" && (
        <div className="w-20 h-20 rounded-full bg-emerald-50 flex items-center justify-center">
          <svg className="animate-spin h-8 w-8 text-emerald-400" viewBox="0 0 24 24" fill="none">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
          </svg>
        </div>
      )}

      {state === "idle" && (
        <p className="text-sm text-gray-400">Tap to record</p>
      )}

      {error && <p className="text-sm text-red-500">{error}</p>}
    </div>
  );
}
