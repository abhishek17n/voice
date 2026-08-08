"use client";

import { useRef, useState, useEffect } from "react";
import { useRouter } from "next/navigation";

const FLUSH_INTERVAL_MS = 30_000;
const LIVE_TRANSCRIBE_INTERVAL_MS = 15_000;
const MIN_LIVE_TRANSCRIBE_WINDOW_SECONDS = 5;

type State = "idle" | "recording" | "stopping";

function getSupportedMimeType(): string {
  const types = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"];
  return types.find((t) => MediaRecorder.isTypeSupported(t)) ?? "";
}

function Waveform() {
  const delays = [0, 0.12, 0.24, 0.08, 0.18, 0.3, 0.05, 0.2, 0.14];
  return (
    <div className="flex h-11 items-end justify-center gap-[3px]" aria-hidden>
      {delays.map((d, i) => (
        <span
          key={i}
          className="wave-bar h-full"
          style={{ animationDelay: `${d}s`, opacity: 0.55 + (i % 3) * 0.12 }}
        />
      ))}
    </div>
  );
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
      // retry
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

      try {
        wakeLockRef.current = await navigator.wakeLock.request("screen");
      } catch {
        // optional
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
          const res = await fetch(`/api/upload/${uploadIdRef.current}/complete`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ duration }),
          });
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
    <div className="w-full flex flex-col items-center gap-4">
      <div
        className={`card relative w-full max-w-sm overflow-hidden px-6 py-8 shadow-float ${
          state === "recording" ? "ring-1 ring-rec/20" : ""
        }`}
      >
        {state === "recording" && (
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-rec-soft/80 via-transparent to-transparent" />
        )}
        <div className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-bloom-300/15 blur-2xl" />

        <div className="relative flex flex-col items-center gap-5">
          {state === "recording" && (
            <div className="text-center">
              <div className="font-mono text-[2.65rem] font-medium tabular-nums tracking-tight text-rec">
                {formatTime(seconds)}
              </div>
              <p className="mt-1 text-[10px] font-semibold uppercase tracking-[0.22em] text-rec/75">
                Recording
              </p>
            </div>
          )}

          {state === "stopping" && (
            <p className="text-[13.5px] font-medium text-ink-500 animate-pulse">Finishing upload…</p>
          )}

          <div className="relative flex h-28 w-28 items-center justify-center">
            {state === "recording" && (
              <>
                <span className="absolute inset-0 rounded-full bg-rec/15 animate-pulse-ring" />
                <span
                  className="absolute inset-0 rounded-full bg-rec/10 animate-pulse-ring"
                  style={{ animationDelay: "0.6s" }}
                />
              </>
            )}

            {state === "idle" && (
              <button
                onClick={startRecording}
                className="relative z-10 flex h-[5.5rem] w-[5.5rem] items-center justify-center rounded-full text-white transition-transform hover:scale-[1.04] active:scale-95"
                style={{
                  background: "linear-gradient(145deg, #e85d6d 0%, #d94a5b 50%, #c23a4c 100%)",
                  boxShadow:
                    "0 1px 0 rgba(255,255,255,0.25) inset, 0 16px 40px rgba(217,74,91,0.38)",
                }}
                aria-label="Start recording"
              >
                <span className="h-6 w-6 rounded-full bg-white shadow-sm" />
              </button>
            )}

            {state === "recording" && (
              <button
                onClick={stopRecording}
                className="relative z-10 flex h-[5.5rem] w-[5.5rem] items-center justify-center rounded-full text-white transition-transform hover:scale-[1.04] active:scale-95"
                style={{
                  background: "linear-gradient(145deg, #e85d6d 0%, #d94a5b 50%, #c23a4c 100%)",
                  boxShadow:
                    "0 1px 0 rgba(255,255,255,0.25) inset, 0 16px 40px rgba(217,74,91,0.42)",
                }}
                aria-label="Stop recording"
              >
                <span className="h-6 w-6 rounded-md bg-white shadow-sm" />
              </button>
            )}

            {state === "stopping" && (
              <div className="flex h-[5.5rem] w-[5.5rem] items-center justify-center rounded-full bg-bloom-50 ring-1 ring-bloom-100">
                <svg className="h-8 w-8 animate-spin text-bloom-600" viewBox="0 0 24 24" fill="none">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                </svg>
              </div>
            )}
          </div>

          {state === "recording" && <Waveform />}

          {state === "idle" && (
            <>
              <p className="font-display text-[17px] italic text-ink-500">Tap to begin</p>
              <label className="flex w-full cursor-pointer items-start gap-3 rounded-2xl border border-white/70 bg-parchment-50/80 px-4 py-3.5 text-left transition-all hover:border-bloom-200 hover:bg-white">
                <input
                  type="checkbox"
                  checked={liveTranscribe}
                  onChange={(e) => setLiveTranscribe(e.target.checked)}
                  className="mt-0.5 h-3.5 w-3.5 rounded border-ink-300 text-bloom-600 focus:ring-bloom-400"
                />
                <span className="text-[13px] leading-snug">
                  <span className="font-semibold text-ink-800">Live transcribe</span>
                  <span className="mt-0.5 block text-ink-400">Words appear as you speak</span>
                </span>
              </label>
            </>
          )}

          {error && (
            <div className="banner-danger w-full !py-2 !text-xs" role="alert">
              {error}
            </div>
          )}
        </div>
      </div>

      {state === "recording" && liveTranscribeEnabledRef.current && (
        <div className="card w-full min-h-[48vh] p-6 sm:p-8 shadow-float animate-rise">
          <div className="mb-4 flex items-center gap-2">
            <span className="chip-danger">Live</span>
            <span className="text-[12px] text-ink-400">Streaming partial transcript</span>
          </div>
          <div className="font-display text-[1.45rem] leading-relaxed tracking-tight text-ink-800 sm:text-[1.7rem]">
            {liveTranscript || <span className="italic text-ink-300">Listening…</span>}
          </div>
        </div>
      )}
    </div>
  );
}
