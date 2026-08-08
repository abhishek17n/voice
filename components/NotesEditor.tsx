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
      const res = await fetch(`/api/recordings/${recordingId}/${kindConfig.generateSlug}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider }),
      });
      const data = (await res.json()) as Record<string, unknown> & {
        error?: string;
        chunkCount?: number;
      };
      if (!res.ok) {
        throw new Error(data.error || `Failed to generate ${kindConfig.label.toLowerCase()}`);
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
        err instanceof Error ? err.message : `Failed to generate ${kindConfig.label.toLowerCase()}`
      );
    } finally {
      setGenerating(false);
    }
  }

  const saveLabel = generating ? "Generating…" : saving ? "Saving…" : saved ? "Saved" : "Unsaved";

  return (
    <div className={`flex flex-col gap-3 ${fillHeight ? "h-full min-h-0 overflow-y-auto" : ""}`}>
      <div className="flex items-center justify-between shrink-0 flex-wrap gap-2">
        <div className="flex gap-1 flex-wrap">
          <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => exec("bold")} className="tool font-bold" title="Bold">B</button>
          <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => exec("italic")} className="tool italic" title="Italic">I</button>
          <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => exec("underline")} className="tool underline" title="Underline">U</button>
          <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => exec("formatBlock", "H2")} className="tool" title="Heading">H</button>
          <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => exec("formatBlock", "P")} className="tool" title="Paragraph">¶</button>
          <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => exec("insertUnorderedList")} className="tool" title="Bullet list">• List</button>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <span className={`text-[11px] font-medium ${saved && !saving && !generating ? "text-emerald-600" : "text-ink-400"}`}>
            {saveLabel}
          </span>
          <button onClick={copyToClipboard} className="btn-secondary !px-3 !py-1.5 !text-xs">
            Copy
          </button>
          <button onClick={downloadHtml} className="btn-primary !px-3 !py-1.5 !text-xs">
            Download
          </button>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0 flex-wrap rounded-2xl border border-white/70 bg-parchment-50/80 p-2">
        <label className="sr-only" htmlFor={`ollama-provider-${kindConfig.kind}-${recordingId}`}>
          Ollama provider
        </label>
        <select
          id={`ollama-provider-${kindConfig.kind}-${recordingId}`}
          value={provider}
          onChange={(e) => setProvider(e.target.value as OllamaProvider)}
          disabled={generating}
          className="text-xs font-medium border border-ink-200/80 rounded-xl px-2.5 py-1.5 bg-white text-ink-700 focus:outline-none disabled:opacity-50"
        >
          <option value="cloud">Ollama Cloud</option>
          <option value="gcp">Ollama GCP</option>
        </select>
        <button
          type="button"
          onClick={generateNotes}
          disabled={generating || !hasTranscript}
          title={!hasTranscript ? "Transcript required before generating" : kindConfig.pipelineHint}
          className="btn-accent !px-3.5 !py-2 !text-xs"
        >
          {generating ? "Generating…" : kindConfig.generateButtonLabel}
        </button>
        {generateStatus && !generateError && (
          <span className="text-xs text-ink-500">{generateStatus}</span>
        )}
        {generateError && (
          <span className="text-xs text-rose-600 max-w-full sm:max-w-md" role="alert">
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
        className={`study-notes-editor w-full rounded-2xl border border-ink-200/70 p-4 sm:p-5 focus:outline-none focus:border-bloom-400 focus:shadow-[0_0_0_4px_rgba(133,88,245,0.12)] bg-white/95 overflow-auto shadow-soft ${
          fillHeight ? "flex-1 min-h-[12rem]" : "min-h-[24rem]"
        } ${generating ? "opacity-60 pointer-events-none" : ""}`}
      />
    </div>
  );
}
