"use client";

import { useState, useCallback, useEffect } from "react";

interface Props {
  recordingId: string;
  initialText: string;
  fillHeight?: boolean;
}

export default function TranscriptEditor({
  recordingId,
  initialText,
  fillHeight = false,
}: Props) {
  const [text, setText] = useState(initialText);
  const [saved, setSaved] = useState(true);
  const [saving, setSaving] = useState(false);

  // Sync incoming partial transcript updates while user hasn't made local edits
  useEffect(() => {
    if (saved) setText(initialText);
  }, [initialText]);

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
    <div className={`flex flex-col gap-3 ${fillHeight ? "h-full min-h-0" : ""}`}>
      <div className="flex items-center justify-between shrink-0">
        <span className="text-xs text-gray-400">
          {saving ? "Saving…" : saved ? "Saved" : "Unsaved changes"}
        </span>
        <div className="flex gap-2">
          <button
            onClick={copyToClipboard}
            className="text-xs px-3 py-1.5 rounded-md border border-emerald-200 text-emerald-600 hover:bg-emerald-50 transition-colors"
          >
            Copy
          </button>
          <button
            onClick={downloadTxt}
            className="text-xs px-3 py-1.5 rounded-md bg-gradient-to-r from-emerald-600 to-teal-600 text-white hover:from-emerald-700 hover:to-teal-700 transition-all shadow-sm shadow-emerald-200"
          >
            Download .txt
          </button>
        </div>
      </div>

      <textarea
        value={text}
        onChange={handleChange}
        onBlur={handleBlur}
        rows={fillHeight ? undefined : 16}
        placeholder="Transcript will appear here…"
        className={`w-full rounded-xl border border-slate-200 p-4 text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-emerald-400 focus:border-transparent bg-white ${
          fillHeight
            ? "flex-1 min-h-[20rem] resize-none"
            : "resize-none"
        }`}
      />
    </div>
  );
}
