"use client";

import { useState, useRef, useEffect } from "react";

const MODELS = [
  { value: "base", label: "Base" },
  { value: "small", label: "Small" },
  { value: "medium", label: "Medium" },
];

const LANGUAGES = [
  { value: "auto", label: "Auto-detect" },
  { value: "en", label: "English" },
  { value: "hi", label: "Hindi" },
  { value: "es", label: "Spanish" },
  { value: "fr", label: "French" },
  { value: "de", label: "German" },
  { value: "pt", label: "Portuguese" },
  { value: "zh", label: "Chinese" },
  { value: "ja", label: "Japanese" },
  { value: "ar", label: "Arabic" },
];

const BEAM_SIZES = [
  { value: "1", label: "1", hint: "Fastest" },
  { value: "3", label: "3", hint: "Balanced" },
  { value: "5", label: "5", hint: "Thorough" },
];

export default function SettingsPanel({
  initialModel,
  initialLanguage,
  initialBeamSize,
}: {
  initialModel: string;
  initialLanguage: string;
  initialBeamSize: string;
}) {
  const [open, setOpen] = useState(false);
  const [model, setModel] = useState(initialModel);
  const [language, setLanguage] = useState(initialLanguage);
  const [beamSize, setBeamSize] = useState(initialBeamSize);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onClickOutside(e: MouseEvent) {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    if (open) document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, [open]);

  async function saveModel(value: string) {
    setModel(value);
    await fetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ whisper_model: value }),
    });
  }

  async function saveLanguage(e: React.ChangeEvent<HTMLSelectElement>) {
    const value = e.target.value;
    setLanguage(value);
    await fetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ whisper_language: value }),
    });
  }

  async function saveBeamSize(value: string) {
    setBeamSize(value);
    await fetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ whisper_beam_size: value }),
    });
  }

  return (
    <div className="relative" ref={panelRef}>
      <button
        onClick={() => setOpen((o) => !o)}
        title="Transcription settings"
        className={`btn-icon ${open ? "btn-icon-active" : ""}`}
      >
        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
          <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
        </svg>
      </button>

      {open && (
        <div className="dropdown w-72">
          <p className="text-sm font-semibold text-ink-900">Transcription</p>
          <p className="mt-1 mb-4 text-[12px] leading-relaxed text-ink-400">
            Applies to new recordings and retries.
          </p>

          <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-400">Model</p>
          <div className="mb-4 grid grid-cols-3 gap-1">
            {MODELS.map((m) => (
              <button
                key={m.value}
                onClick={() => saveModel(m.value)}
                className={`rounded-xl py-2 text-xs font-semibold transition-all ${
                  model === m.value ? "bg-ink-900 text-white" : "bg-ink-100 text-ink-600 hover:bg-ink-200"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-400">Language</p>
          <select value={language} onChange={saveLanguage} className="field mb-4 !py-2 text-sm">
            {LANGUAGES.map((l) => (
              <option key={l.value} value={l.value}>
                {l.label}
              </option>
            ))}
          </select>

          <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-400">Beam size</p>
          <div className="grid grid-cols-3 gap-1">
            {BEAM_SIZES.map((b) => (
              <button
                key={b.value}
                onClick={() => saveBeamSize(b.value)}
                title={b.hint}
                className={`rounded-xl py-2 text-xs font-semibold transition-all ${
                  beamSize === b.value ? "bg-ink-900 text-white" : "bg-ink-100 text-ink-600 hover:bg-ink-200"
                }`}
              >
                {b.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
