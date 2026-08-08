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

  const saveLabel = saving ? "Saving…" : saved ? "Saved" : "Unsaved";

  return (
    <div className={`flex flex-col gap-3 ${fillHeight ? "h-full min-h-0" : ""}`}>
      <div className="flex items-center justify-between shrink-0">
        <span className={`text-[11px] font-medium ${saved && !saving ? "text-emerald-600" : "text-ink-400"}`}>
          {saveLabel}
        </span>
        <div className="flex gap-2">
          <button onClick={copyToClipboard} className="btn-secondary !px-3 !py-1.5 !text-xs">
            Copy
          </button>
          <button onClick={downloadTxt} className="btn-primary !px-3 !py-1.5 !text-xs">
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
        className={`w-full rounded-2xl border border-ink-200/70 p-4 sm:p-5 text-[14.5px] leading-relaxed text-ink-800 focus:outline-none focus:border-bloom-400 focus:shadow-[0_0_0_4px_rgba(133,88,245,0.12)] bg-white/95 placeholder:text-ink-400 shadow-soft ${
          fillHeight ? "flex-1 min-h-[20rem] resize-none" : "resize-none"
        }`}
      />
    </div>
  );
}
