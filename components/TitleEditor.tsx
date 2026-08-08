"use client";

import { useState } from "react";

interface Props {
  recordingId: string;
  initialTitle: string;
  fallback: string;
}

export default function TitleEditor({ recordingId, initialTitle, fallback }: Props) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(initialTitle);

  async function save() {
    setEditing(false);
    await fetch(`/api/recordings/${recordingId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title }),
    });
  }

  if (editing) {
    return (
      <input
        autoFocus
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => e.key === "Enter" && save()}
        className="w-full min-w-0 border-b border-bloom-400 bg-transparent pb-0.5 font-display text-[1.35rem] tracking-display text-ink-900 focus:outline-none sm:text-[1.5rem]"
        placeholder={fallback}
      />
    );
  }

  return (
    <button
      onClick={() => setEditing(true)}
      className="group flex max-w-full items-center gap-1.5 text-left font-display text-[1.35rem] tracking-display text-ink-900 transition-colors hover:text-bloom-700 sm:text-[1.5rem]"
    >
      <span className="min-w-0">{title || fallback}</span>
      <svg
        className="h-4 w-4 shrink-0 text-ink-300 transition-colors group-hover:text-bloom-500"
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
        strokeWidth={1.8}
      >
        <path strokeLinecap="round" strokeLinejoin="round" d="M15.232 5.232l3.536 3.536M9 13l6-6 3 3-6 6H9v-3z" />
      </svg>
    </button>
  );
}
