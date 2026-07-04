"use client";

import { useState, useCallback } from "react";

interface Props {
  recordingId: string;
  initialText: string;
}

export default function TranscriptEditor({ recordingId, initialText }: Props) {
  const [text, setText] = useState(initialText);
  const [saved, setSaved] = useState(true);
  const [saving, setSaving] = useState(false);

  const save = useCallback(
    async (value: string) => {
      setSaving(true);
      try {
        await fetch(`/api/recordings/${recordingId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ transcript: value }),
        });
        setSaved(true);
      } finally {
        setSaving(false);
      }
    },
    [recordingId]
  );

  function handleChange(e: React.ChangeEvent<HTMLTextAreaElement>) {
    setText(e.target.value);
    setSaved(false);
  }

  function handleBlur() {
    if (!saved) save(text);
  }

  function copyToClipboard() {
    navigator.clipboard.writeText(text);
  }

  function downloadTxt() {
    const blob = new Blob([text], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `transcript-${recordingId}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <span className="text-xs text-gray-400">
          {saving ? "Saving…" : saved ? "Saved" : "Unsaved changes"}
        </span>
        <div className="flex gap-2">
          <button
            onClick={copyToClipboard}
            className="text-xs px-3 py-1.5 rounded-md border border-gray-200 hover:bg-gray-50 transition-colors"
          >
            Copy
          </button>
          <button
            onClick={downloadTxt}
            className="text-xs px-3 py-1.5 rounded-md border border-gray-200 hover:bg-gray-50 transition-colors"
          >
            Download .txt
          </button>
        </div>
      </div>

      <textarea
        value={text}
        onChange={handleChange}
        onBlur={handleBlur}
        rows={16}
        placeholder="Transcript will appear here…"
        className="w-full rounded-xl border border-gray-200 p-4 text-sm leading-relaxed resize-none focus:outline-none focus:ring-2 focus:ring-gray-900 bg-white"
      />
    </div>
  );
}
