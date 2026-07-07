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

      const { uploadId } = await fetch("/api/upload", { method: "POST" }).then(
        (r) => r.json()
      );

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
    <div className="flex flex-col items-center gap-2">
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
        className="text-sm font-medium text-emerald-600 hover:text-emerald-700 transition-colors disabled:opacity-50"
      >
        {uploading ? "Uploading…" : "Upload an MP3 instead"}
      </button>
      {error && <p className="text-sm text-red-500">{error}</p>}
    </div>
  );
}
