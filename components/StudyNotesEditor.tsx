"use client";

import { useState, useRef, useCallback, useEffect } from "react";
import {
  CHUNKING_METHOD_DESCRIPTION,
  DEFAULT_STUDY_NOTES_PROMPTS,
  type StudyNotesPrompts,
} from "@/lib/study-notes-prompts";

type OllamaProvider = "cloud" | "gcp";

interface Props {
  recordingId: string;
  initialHtml: string;
  fillHeight?: boolean;
  hasTranscript?: boolean;
}

function looksLikeHtml(value: string): boolean {
  return /<[a-z][\s\S]*>/i.test(value);
}

/** Legacy plain-text notes (pre-rich-text) render as escaped text with line breaks. */
function toDisplayHtml(value: string): string {
  if (!value) return "";
  if (looksLikeHtml(value)) return value;
  const div = document.createElement("div");
  div.textContent = value;
  return div.innerHTML.split("\n").join("<br>");
}

const PROMPT_FIELDS: {
  key: keyof StudyNotesPrompts;
  label: string;
  hint: string;
}[] = [
  {
    key: "system",
    label: "System prompt",
    hint: "Shared instructions for all LLM steps",
  },
  {
    key: "notes",
    label: "Per-chunk notes prompt",
    hint: "Used for each transcript window. Placeholders: {{chunk}}, {{chunk_title}}, {{chunk_index}}, {{chunk_count}}",
  },
  {
    key: "summarize",
    label: "Master study guide prompt",
    hint: "Used to merge all chunk notes. Placeholder: {{chunk_notes}}",
  },
];

export default function StudyNotesEditor({
  recordingId,
  initialHtml,
  fillHeight = false,
  hasTranscript = true,
}: Props) {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const loadedRef = useRef(false);
  const [saved, setSaved] = useState(true);
  const [saving, setSaving] = useState(false);
  const [provider, setProvider] = useState<OllamaProvider>("cloud");
  const [generating, setGenerating] = useState(false);
  const [generateError, setGenerateError] = useState<string | null>(null);
  const [generateStatus, setGenerateStatus] = useState<string | null>(null);

  const [showPrompts, setShowPrompts] = useState(false);
  const [prompts, setPrompts] = useState<StudyNotesPrompts>(
    DEFAULT_STUDY_NOTES_PROMPTS
  );
  const [defaults, setDefaults] = useState<StudyNotesPrompts>(
    DEFAULT_STUDY_NOTES_PROMPTS
  );
  const [promptsLoaded, setPromptsLoaded] = useState(false);
  const [promptsSaving, setPromptsSaving] = useState(false);
  const [promptsSaved, setPromptsSaved] = useState(true);
  const [promptsError, setPromptsError] = useState<string | null>(null);
  const [chunkingDescription, setChunkingDescription] = useState(
    CHUNKING_METHOD_DESCRIPTION
  );

  const setEditorRef = useCallback(
    (node: HTMLDivElement | null) => {
      editorRef.current = node;
      if (node && !loadedRef.current) {
        node.innerHTML = toDisplayHtml(initialHtml);
        loadedRef.current = true;
      }
    },
    [initialHtml]
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/settings");
        if (!res.ok) return;
        const data = (await res.json()) as {
          study_notes_prompts?: StudyNotesPrompts;
          study_notes_prompts_defaults?: StudyNotesPrompts;
          study_notes_chunking?: string;
        };
        if (cancelled) return;
        if (data.study_notes_prompts_defaults) {
          setDefaults(data.study_notes_prompts_defaults);
        }
        if (data.study_notes_prompts) {
          // Drop legacy LLM-chunk field if present in older clients/DB payloads
          const { system, notes, summarize } = data.study_notes_prompts as StudyNotesPrompts & {
            chunk?: string;
          };
          setPrompts({
            system: system || DEFAULT_STUDY_NOTES_PROMPTS.system,
            notes: notes || DEFAULT_STUDY_NOTES_PROMPTS.notes,
            summarize: summarize || DEFAULT_STUDY_NOTES_PROMPTS.summarize,
          });
        }
        if (data.study_notes_chunking) {
          setChunkingDescription(data.study_notes_chunking);
        }
        setPromptsLoaded(true);
        setPromptsSaved(true);
      } catch {
        if (!cancelled) setPromptsLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const save = useCallback(async () => {
    if (!editorRef.current) return;
    setSaving(true);
    try {
      await fetch(`/api/recordings/${recordingId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ studyNotes: editorRef.current.innerHTML }),
      });
      setSaved(true);
    } finally {
      setSaving(false);
    }
  }, [recordingId]);

  function handleInput() {
    setSaved(false);
  }

  function handleBlur() {
    if (!saved) save();
  }

  function exec(command: string, value?: string) {
    editorRef.current?.focus();
    document.execCommand(command, false, value);
    setSaved(false);
  }

  function copyToClipboard() {
    if (editorRef.current) navigator.clipboard.writeText(editorRef.current.innerText);
  }

  function downloadHtml() {
    if (!editorRef.current) return;
    const html = `<!doctype html><meta charset="utf-8"><title>Study notes</title>${editorRef.current.innerHTML}`;
    const blob = new Blob([html], { type: "text/html" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `study-notes-${recordingId}.html`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function updatePrompt(key: keyof StudyNotesPrompts, value: string) {
    setPrompts((p) => ({ ...p, [key]: value }));
    setPromptsSaved(false);
    setPromptsError(null);
  }

  async function savePrompts() {
    setPromptsSaving(true);
    setPromptsError(null);
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ study_notes_prompts: prompts }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Failed to save prompts");
      setPromptsSaved(true);
    } catch (err) {
      setPromptsError(
        err instanceof Error ? err.message : "Failed to save prompts"
      );
    } finally {
      setPromptsSaving(false);
    }
  }

  async function resetPrompts() {
    const ok = window.confirm(
      "Reset all study-notes prompts to the built-in defaults?"
    );
    if (!ok) return;
    setPromptsSaving(true);
    setPromptsError(null);
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reset_study_notes_prompts: true }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Failed to reset prompts");
      setPrompts(defaults);
      setPromptsSaved(true);
    } catch (err) {
      setPromptsError(
        err instanceof Error ? err.message : "Failed to reset prompts"
      );
    } finally {
      setPromptsSaving(false);
    }
  }

  async function generateStudyNotes() {
    if (generating) return;

    const existing = editorRef.current?.innerText?.trim() ?? "";
    if (existing) {
      const ok = window.confirm(
        "This will replace the current study notes with AI-generated notes. Continue?"
      );
      if (!ok) return;
    }

    setGenerating(true);
    setGenerateError(null);
    setGenerateStatus(
      "Pipeline: sliding-window chunks → deep notes per chunk → master study guide…"
    );
    try {
      // Persist unsaved prompt edits before generate so they stick.
      if (!promptsSaved) {
        await savePrompts();
      }
      const res = await fetch(
        `/api/recordings/${recordingId}/generate-study-notes`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ provider, prompts }),
        }
      );
      const data = (await res.json()) as {
        studyNotes?: string;
        error?: string;
        chunkCount?: number;
      };
      if (!res.ok) {
        throw new Error(data.error || "Failed to generate study notes");
      }
      if (editorRef.current && data.studyNotes != null) {
        editorRef.current.innerHTML = data.studyNotes;
        setSaved(true);
      }
      setGenerateStatus(
        data.chunkCount != null
          ? `Done (${data.chunkCount} semantic chunk${data.chunkCount === 1 ? "" : "s"}).`
          : "Done."
      );
    } catch (err) {
      setGenerateStatus(null);
      setGenerateError(
        err instanceof Error ? err.message : "Failed to generate study notes"
      );
    } finally {
      setGenerating(false);
    }
  }

  const toolBtn =
    "min-w-[1.75rem] text-xs font-semibold px-2 py-1.5 rounded-md border border-slate-200 text-slate-600 hover:bg-slate-100 transition-colors";

  const promptFieldClass =
    "block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 leading-relaxed shadow-sm " +
    "placeholder:text-slate-400 focus:border-violet-400 focus:outline-none focus:ring-2 focus:ring-violet-300 " +
    "resize-y min-h-[6rem]";

  return (
    <div
      className={`flex flex-col gap-3 ${
        fillHeight ? "h-full min-h-0 overflow-y-auto" : ""
      }`}
    >
      <div className="flex items-center justify-between shrink-0 flex-wrap gap-2">
        <div className="flex gap-1">
          <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => exec("bold")} className={`${toolBtn} font-bold`} title="Bold">B</button>
          <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => exec("italic")} className={`${toolBtn} italic`} title="Italic">I</button>
          <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => exec("underline")} className={`${toolBtn} underline`} title="Underline">U</button>
          <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => exec("formatBlock", "H2")} className={toolBtn} title="Heading">H</button>
          <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => exec("formatBlock", "P")} className={toolBtn} title="Paragraph">¶</button>
          <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => exec("insertUnorderedList")} className={toolBtn} title="Bullet list">• List</button>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs text-gray-400">
            {generating
              ? "Generating…"
              : saving
                ? "Saving…"
                : saved
                  ? "Saved"
                  : "Unsaved changes"}
          </span>
          <button
            onClick={copyToClipboard}
            className="text-xs px-3 py-1.5 rounded-md border border-emerald-200 text-emerald-600 hover:bg-emerald-50 transition-colors"
          >
            Copy
          </button>
          <button
            onClick={downloadHtml}
            className="text-xs px-3 py-1.5 rounded-md bg-gradient-to-r from-emerald-600 to-teal-600 text-white hover:from-emerald-700 hover:to-teal-700 transition-all shadow-sm shadow-emerald-200"
          >
            Download
          </button>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0 flex-wrap">
        <label className="sr-only" htmlFor={`ollama-provider-${recordingId}`}>
          Ollama provider
        </label>
        <select
          id={`ollama-provider-${recordingId}`}
          value={provider}
          onChange={(e) => setProvider(e.target.value as OllamaProvider)}
          disabled={generating}
          className="text-xs font-medium border border-slate-200 rounded-md px-2.5 py-1.5 bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-400 disabled:opacity-50"
        >
          <option value="cloud">Ollama Cloud</option>
          <option value="gcp">Ollama GCP</option>
        </select>
        <button
          type="button"
          onClick={generateStudyNotes}
          disabled={generating || !hasTranscript}
          title={
            !hasTranscript
              ? "Transcript required before generating study notes"
              : "Sliding-window chunks → deep per-chunk notes → master study guide"
          }
          className="text-xs font-semibold px-3 py-1.5 rounded-md border border-violet-200 text-violet-700 bg-violet-50 hover:bg-violet-100 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {generating ? "Generating…" : "Generate study notes"}
        </button>
        <button
          type="button"
          onClick={() => setShowPrompts((v) => !v)}
          className={`text-xs font-semibold px-3 py-1.5 rounded-md border transition-colors ${
            showPrompts
              ? "border-violet-300 bg-violet-100 text-violet-800"
              : "border-slate-200 text-slate-600 hover:bg-slate-50"
          }`}
        >
          {showPrompts ? "Hide prompts" : "Edit prompts"}
        </button>
        {generateStatus && !generateError && (
          <span className="text-xs text-slate-500">{generateStatus}</span>
        )}
        {generateError && (
          <span className="text-xs text-red-500 max-w-full sm:max-w-md" role="alert">
            {generateError}
          </span>
        )}
      </div>

      {showPrompts && (
        <div className="shrink-0 rounded-xl border border-slate-200 bg-white p-4 space-y-4 shadow-sm">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <p className="text-sm font-semibold text-slate-800">Edit prompts</p>
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-400">
                {!promptsLoaded
                  ? "Loading…"
                  : promptsSaving
                    ? "Saving…"
                    : promptsSaved
                      ? "Saved"
                      : "Unsaved"}
              </span>
              <button
                type="button"
                onClick={resetPrompts}
                disabled={promptsSaving}
                className="text-xs font-semibold px-3 py-1.5 rounded-md border border-slate-200 text-slate-600 bg-white hover:bg-slate-50 disabled:opacity-50"
              >
                Reset defaults
              </button>
              <button
                type="button"
                onClick={savePrompts}
                disabled={promptsSaving || promptsSaved}
                className="text-xs font-semibold px-3 py-1.5 rounded-md bg-violet-600 text-white hover:bg-violet-700 disabled:opacity-50"
              >
                Save prompts
              </button>
            </div>
          </div>

          <p className="text-xs text-slate-500 leading-relaxed">
            Type freely in the boxes below. Chunking is automatic (sentence window + overlap);
            only these prompts are sent to the model.
          </p>

          <div className="space-y-1">
            <p className="text-sm font-medium text-slate-700">Chunking (info only)</p>
            <p className="text-xs text-slate-500 whitespace-pre-wrap rounded-lg border border-dashed border-slate-200 bg-slate-50 px-3 py-2">
              {chunkingDescription}
            </p>
          </div>

          {PROMPT_FIELDS.map((field) => {
            const id = `prompt-${field.key}-${recordingId}`;
            return (
              <div key={field.key} className="space-y-1.5">
                <label htmlFor={id} className="block text-sm font-medium text-slate-700">
                  {field.label}
                </label>
                <p className="text-xs text-slate-400">{field.hint}</p>
                <textarea
                  id={id}
                  name={field.key}
                  value={prompts[field.key]}
                  onChange={(e) => updatePrompt(field.key, e.target.value)}
                  onInput={(e) =>
                    updatePrompt(field.key, (e.target as HTMLTextAreaElement).value)
                  }
                  readOnly={false}
                  disabled={false}
                  rows={field.key === "system" ? 6 : 10}
                  spellCheck
                  className={promptFieldClass}
                />
              </div>
            );
          })}

          {promptsError && (
            <p className="text-xs text-red-500" role="alert">
              {promptsError}
            </p>
          )}
        </div>
      )}

      <div
        ref={setEditorRef}
        contentEditable={!generating}
        suppressContentEditableWarning
        onInput={handleInput}
        onBlur={handleBlur}
        data-placeholder="Write or paste study notes here… or generate them from the transcript"
        className={`study-notes-editor w-full rounded-xl border border-slate-200 p-4 text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-emerald-400 focus:border-transparent bg-white overflow-auto ${
          fillHeight ? "flex-1 min-h-[12rem]" : "min-h-[24rem]"
        } ${generating ? "opacity-60 pointer-events-none" : ""}`}
      />
    </div>
  );
}
