"use client";

import { useRef, useState, useEffect } from "react";
import { useRouter } from "next/navigation";

type RecorderState = "idle" | "recording" | "processing";

export default function Recorder() {
  const [state, setState] = useState<RecorderState>("idle");
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startTimeRef = useRef<number>(0);
  const router = useRouter();

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  function formatTime(s: number) {
    const m = Math.floor(s / 60).toString().padStart(2, "0");
    const sec = (s % 60).toString().padStart(2, "0");
    return `${m}:${sec}`;
  }

  async function startRecording() {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream, { mimeType: "audio/webm" });
      mediaRecorderRef.current = mr;
      chunksRef.current = [];

      mr.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };

      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const duration = Math.round((Date.now() - startTimeRef.current) / 1000);
        const blob = new Blob(chunksRef.current, { type: "audio/webm" });
        setState("processing");
        await upload(blob, duration);
      };

      startTimeRef.current = Date.now();
      mr.start(250);
      setState("recording");
      setSeconds(0);
      timerRef.current = setInterval(() => setSeconds((s) => s + 1), 1000);
    } catch {
      setError("Microphone access denied.");
    }
  }

  function stopRecording() {
    if (timerRef.current) clearInterval(timerRef.current);
    mediaRecorderRef.current?.stop();
  }

  async function upload(blob: Blob, duration: number) {
    const form = new FormData();
    form.append("audio", blob, "recording.webm");
    form.append("duration", String(duration));

    try {
      const res = await fetch("/api/transcribe", { method: "POST", body: form });
      if (!res.ok) throw new Error("Upload failed");
      const data = await res.json();
      router.push(`/transcript/${data.id}`);
    } catch {
      setError("Transcription failed. Please try again.");
      setState("idle");
    }
  }

  return (
    <div className="flex flex-col items-center gap-6">
      {state === "recording" && (
        <div className="text-4xl font-mono font-semibold text-red-500 tabular-nums">
          {formatTime(seconds)}
        </div>
      )}

      {state === "processing" && (
        <p className="text-gray-500 animate-pulse">Transcribing…</p>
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

      {state === "processing" && (
        <div className="w-20 h-20 rounded-full bg-gray-200 flex items-center justify-center">
          <svg className="animate-spin h-8 w-8 text-gray-400" viewBox="0 0 24 24" fill="none">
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
