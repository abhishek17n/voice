"use client";

import { useRef, useState, useEffect } from "react";
import { useRouter } from "next/navigation";

const FLUSH_INTERVAL_MS = 30_000;
const LIVE_TRANSCRIBE_INTERVAL_MS = 15_000;
const MIN_LIVE_TRANSCRIBE_WINDOW_SECONDS = 5;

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
  const [liveTranscribe, setLiveTranscribe] = useState(false);
  const [liveTranscript, setLiveTranscript] = useState("");

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const uploadIdRef = useRef<string | null>(null);
  const isFlushingRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const flushTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startTimeRef = useRef<number>(0);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const mimeTypeRef = useRef<string>("");
  const secondsRef = useRef(0);
  const liveTranscribeEnabledRef = useRef(false);
  const lastTranscribedSecondsRef = useRef(0);
  const isLiveTranscribingRef = useRef(false);
  const liveTranscribeTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const router = useRouter();

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (flushTimerRef.current) clearInterval(flushTimerRef.current);
      if (liveTranscribeTimerRef.current) clearInterval(liveTranscribeTimerRef.current);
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

  async function runLiveTranscribe() {
    if (isLiveTranscribingRef.current) return;
    isLiveTranscribingRef.current = true;
    try {
      await flush();
      const from = lastTranscribedSecondsRef.current;
      const to = secondsRef.current;
      if (to - from < MIN_LIVE_TRANSCRIBE_WINDOW_SECONDS) return;

      const res = await fetch(`/api/upload/${uploadIdRef.current}/live-transcribe`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ from, to }),
      });
      if (!res.ok) return;
      const { text } = await res.json();
      lastTranscribedSecondsRef.current = to;
      if (text) {
        setLiveTranscript((prev) => (prev ? `${prev} ${text}` : text));
      }
    } catch {
      // leave lastTranscribedSecondsRef unchanged so the next tick retries with a wider window
    } finally {
      isLiveTranscribingRef.current = false;
    }
  }

  async function startRecording() {
    setError(null);
    try {
      liveTranscribeEnabledRef.current = liveTranscribe;
      lastTranscribedSecondsRef.current = 0;
      setLiveTranscript("");
      secondsRef.current = 0;

      const { uploadId } = await fetch("/api/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ live: liveTranscribe }),
      }).then((r) => r.json());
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
        if (liveTranscribeTimerRef.current) clearInterval(liveTranscribeTimerRef.current);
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
      timerRef.current = setInterval(() => {
        secondsRef.current += 1;
        setSeconds(secondsRef.current);
      }, 1000);
      flushTimerRef.current = setInterval(flush, FLUSH_INTERVAL_MS);
      if (liveTranscribeEnabledRef.current) {
        liveTranscribeTimerRef.current = setInterval(runLiveTranscribe, LIVE_TRANSCRIBE_INTERVAL_MS);
      }
    } catch {
      setError("Microphone access denied.");
    }
  }

  function stopRecording() {
    mediaRecorderRef.current?.stop();
  }

  return (
    <div className="w-full flex flex-col items-center gap-6">
      <div className="bg-white rounded-3xl shadow-xl shadow-emerald-100 border border-emerald-50 p-12 flex flex-col items-center gap-6 w-full max-w-sm">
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
          <>
            <p className="text-sm text-gray-400">Tap to record</p>
            <label className="flex items-center gap-2 text-xs text-gray-500">
              <input
                type="checkbox"
                checked={liveTranscribe}
                onChange={(e) => setLiveTranscribe(e.target.checked)}
                className="rounded border-slate-300 text-emerald-500 focus:ring-emerald-400"
              />
              Live transcribe (updates every 15s)
            </label>
          </>
        )}

        {error && <p className="text-sm text-red-500">{error}</p>}
      </div>

      {state === "recording" && liveTranscribeEnabledRef.current && (
        <div className="live-transcript w-full min-h-[75vh] rounded-3xl border border-emerald-100 bg-emerald-50/50 p-8 text-lg text-slate-700 leading-relaxed whitespace-pre-wrap">
          {liveTranscript || "Listening…"}
        </div>
      )}
    </div>
  );
}
