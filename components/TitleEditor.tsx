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
        className="text-xl font-semibold w-full border-b border-gray-300 focus:outline-none focus:border-gray-900 bg-transparent pb-0.5"
        placeholder={fallback}
      />
    );
  }

  return (
    <button
      onClick={() => setEditing(true)}
      className="text-xl font-semibold text-left hover:text-gray-600 transition-colors group flex items-center gap-2"
    >
      {title || fallback}
      <svg
        className="w-4 h-4 text-gray-300 group-hover:text-gray-400 flex-shrink-0"
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
        strokeWidth={2}
      >
        <path strokeLinecap="round" strokeLinejoin="round" d="M15.232 5.232l3.536 3.536M9 13l6-6 3 3-6 6H9v-3z" />
      </svg>
    </button>
  );
}
