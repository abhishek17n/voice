"use client";

import { useState, useRef, useCallback } from "react";
import type { NotesKindConfig } from "@/lib/notes-kinds";

type OllamaProvider = "cloud" | "gcp";

interface Props {
  recordingId: string;
  initialHtml: string;
  fillHeight?: boolean;
  hasTranscript?: boolean;
  kindConfig: NotesKindConfig;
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

export default function NotesEditor({
  recordingId,
  initialHtml,
  fillHeight = false,
  hasTranscript = true,
  kindConfig,
}: Props) {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const loadedRef = useRef(false);
  const [saved, setSaved] = useState(true);
  const [saving, setSaving] = useState(false);
  const [provider, setProvider] = useState<OllamaProvider>("cloud");
  const [generating, setGenerating] = useState(false);
  const [generateError, setGenerateError] = useState<string | null>(null);
  const [generateStatus, setGenerateStatus] = useState<string | null>(null);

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

  const save = useCallback(async () => {
    if (!editorRef.current) return;
    setSaving(true);
    try {
      await fetch(`/api/recordings/${recordingId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [kindConfig.dbField]: editorRef.current.innerHTML }),
      });
      setSaved(true);
    } finally {
      setSaving(false);
    }
  }, [recordingId, kindConfig.dbField]);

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
    const html = `<!doctype html><meta charset="utf-8"><title>${kindConfig.label}</title>${editorRef.current.innerHTML}`;
    const blob = new Blob([html], { type: "text/html" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${kindConfig.downloadPrefix}-${recordingId}.html`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function generateNotes() {
    if (generating) return;

    const existing = editorRef.current?.innerText?.trim() ?? "";
    if (existing) {
      const ok = window.confirm(
        `This will replace the current ${kindConfig.label.toLowerCase()} with AI-generated notes. Continue?`
      );
      if (!ok) return;
    }

    setGenerating(true);
    setGenerateError(null);
    setGenerateStatus(`Generating ${kindConfig.label.toLowerCase()}…`);
    try {
      const res = await fetch(
        `/api/recordings/${recordingId}/${kindConfig.generateSlug}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ provider }),
        }
      );
      const data = (await res.json()) as Record<string, unknown> & {
        error?: string;
        chunkCount?: number;
      };
      if (!res.ok) {
        throw new Error(
          data.error || `Failed to generate ${kindConfig.label.toLowerCase()}`
        );
      }
      const html = data[kindConfig.dbField] as string | undefined;
      if (editorRef.current && html != null) {
        editorRef.current.innerHTML = html;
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
        err instanceof Error
          ? err.message
          : `Failed to generate ${kindConfig.label.toLowerCase()}`
      );
    } finally {
      setGenerating(false);
    }
  }

  const toolBtn =
    "min-w-[1.75rem] text-xs font-semibold px-2 py-1.5 rounded-md border border-slate-200 text-slate-600 hover:bg-slate-100 transition-colors";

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
        <label className="sr-only" htmlFor={`ollama-provider-${kindConfig.kind}-${recordingId}`}>
          Ollama provider
        </label>
        <select
          id={`ollama-provider-${kindConfig.kind}-${recordingId}`}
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
          onClick={generateNotes}
          disabled={generating || !hasTranscript}
          title={
            !hasTranscript
              ? "Transcript required before generating"
              : kindConfig.pipelineHint
          }
          className="text-xs font-semibold px-3 py-1.5 rounded-md border border-violet-200 text-violet-700 bg-violet-50 hover:bg-violet-100 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {generating ? "Generating…" : kindConfig.generateButtonLabel}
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

      <div
        ref={setEditorRef}
        contentEditable={!generating}
        suppressContentEditableWarning
        onInput={handleInput}
        onBlur={handleBlur}
        data-placeholder={kindConfig.placeholder}
        className={`study-notes-editor w-full rounded-xl border border-slate-200 p-4 text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-emerald-400 focus:border-transparent bg-white overflow-auto ${
          fillHeight ? "flex-1 min-h-[12rem]" : "min-h-[24rem]"
        } ${generating ? "opacity-60 pointer-events-none" : ""}`}
      />
    </div>
  );
}
