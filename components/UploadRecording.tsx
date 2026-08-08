"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";

const CHUNK_BYTES = 5 * 1024 * 1024;

function readDuration(file: File): Promise<number> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const audio = new Audio();
    audio.preload = "metadata";
    audio.onloadedmetadata = () => {
      URL.revokeObjectURL(url);
      resolve(Math.round(audio.duration) || 0);
    };
    audio.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not read audio duration"));
    };
    audio.src = url;
  });
}

export default function UploadRecording() {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const router = useRouter();

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (!file.name.toLowerCase().endsWith(".mp3")) {
      setError("Only MP3 files are supported");
      return;
    }

    setError(null);
    setUploading(true);
    try {
      const duration = await readDuration(file);
      const title = file.name.replace(/\.mp3$/i, "");

      const { uploadId } = await fetch("/api/upload", { method: "POST" }).then((r) => r.json());

      for (let offset = 0; offset < file.size; offset += CHUNK_BYTES) {
        const chunk = file.slice(offset, offset + CHUNK_BYTES);
        const form = new FormData();
        form.append("chunk", chunk);
        const res = await fetch(`/api/upload/${uploadId}`, {
          method: "POST",
          body: form,
        });
        if (!res.ok) throw new Error("Upload failed");
      }

      const res = await fetch(`/api/upload/${uploadId}/complete`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ duration, title }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Upload failed");
      }
      const { id } = await res.json();
      router.push(`/transcript/${id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed. Please try again.");
      setUploading(false);
    }
  }

  return (
    <div className="flex w-full max-w-sm flex-col items-center gap-2">
      <input
        ref={inputRef}
        type="file"
        accept=".mp3,audio/mpeg"
        className="hidden"
        onChange={handleFile}
        disabled={uploading}
      />
      <button
        onClick={() => inputRef.current?.click()}
        disabled={uploading}
        className="btn-secondary w-full !rounded-2xl !py-3.5"
      >
        {uploading ? (
          <>
            <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
            </svg>
            Uploading…
          </>
        ) : (
          <>
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
            </svg>
            Upload an MP3
          </>
        )}
      </button>
      {error && (
        <div className="banner-danger w-full !py-2 !text-xs" role="alert">
          {error}
        </div>
      )}
    </div>
  );
}
