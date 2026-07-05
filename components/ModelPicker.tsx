"use client";

import { useState } from "react";

const MODELS = [
  { value: "base", label: "Base", hint: "Fastest" },
  { value: "small", label: "Small", hint: "Balanced" },
  { value: "medium", label: "Medium", hint: "Most accurate" },
];

export default function ModelPicker({ initial }: { initial: string }) {
  const [current, setCurrent] = useState(initial);
  const [saving, setSaving] = useState(false);

  async function onChange(value: string) {
    setSaving(true);
    await fetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ whisper_model: value }),
    });
    setCurrent(value);
    setSaving(false);
  }

  return (
    <div className="flex items-center gap-1 bg-white/15 rounded-full px-1 py-1">
      {MODELS.map((m) => (
        <button
          key={m.value}
          onClick={() => onChange(m.value)}
          disabled={saving}
          title={m.hint}
          className={`text-xs font-semibold px-3 py-1 rounded-full transition-all ${
            current === m.value
              ? "bg-white text-emerald-700 shadow-sm"
              : "text-emerald-100 hover:text-white"
          }`}
        >
          {m.label}
        </button>
      ))}
    </div>
  );
}
