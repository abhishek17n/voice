"use client";

import { useState } from "react";

const LANGUAGES = [
  { value: "auto", label: "Auto" },
  { value: "en", label: "EN" },
  { value: "hi", label: "HI" },
  { value: "es", label: "ES" },
  { value: "fr", label: "FR" },
  { value: "de", label: "DE" },
  { value: "pt", label: "PT" },
  { value: "zh", label: "ZH" },
  { value: "ja", label: "JA" },
  { value: "ar", label: "AR" },
];

export default function LanguagePicker({ initial }: { initial: string }) {
  const [current, setCurrent] = useState(initial);
  const [saving, setSaving] = useState(false);

  async function onChange(e: React.ChangeEvent<HTMLSelectElement>) {
    const value = e.target.value;
    setSaving(true);
    await fetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ whisper_language: value }),
    });
    setCurrent(value);
    setSaving(false);
  }

  return (
    <select
      value={current}
      onChange={onChange}
      disabled={saving}
      title="Transcription language"
      className="text-xs font-semibold bg-white/15 text-emerald-100 border-0 rounded-full px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-white/30 cursor-pointer hover:bg-white/25 transition-colors appearance-none"
    >
      {LANGUAGES.map((l) => (
        <option key={l.value} value={l.value} className="text-slate-800 bg-white">
          {l.label}
        </option>
      ))}
    </select>
  );
}
