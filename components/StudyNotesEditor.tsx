"use client";

import { useState, useRef, useCallback } from "react";

interface Props {
  recordingId: string;
  initialHtml: string;
  fillHeight?: boolean;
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

export default function StudyNotesEditor({
  recordingId,
  initialHtml,
  fillHeight = false,
}: Props) {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const loadedRef = useRef(false);
  const [saved, setSaved] = useState(true);
  const [saving, setSaving] = useState(false);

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

  const toolBtn =
    "min-w-[1.75rem] text-xs font-semibold px-2 py-1.5 rounded-md border border-slate-200 text-slate-600 hover:bg-slate-100 transition-colors";

  return (
    <div className={`flex flex-col gap-3 ${fillHeight ? "h-full min-h-0" : ""}`}>
      <div className="flex items-center justify-between shrink-0 flex-wrap gap-2">
        <div className="flex gap-1">
          <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => exec("bold")} className={`${toolBtn} font-bold`} title="Bold">B</button>
          <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => exec("italic")} className={`${toolBtn} italic`} title="Italic">I</button>
          <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => exec("underline")} className={`${toolBtn} underline`} title="Underline">U</button>
          <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => exec("formatBlock", "H2")} className={toolBtn} title="Heading">H</button>
          <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => exec("formatBlock", "P")} className={toolBtn} title="Paragraph">¶</button>
          <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => exec("insertUnorderedList")} className={toolBtn} title="Bullet list">• List</button>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-gray-400">
            {saving ? "Saving…" : saved ? "Saved" : "Unsaved changes"}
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

      <div
        ref={setEditorRef}
        contentEditable
        suppressContentEditableWarning
        onInput={handleInput}
        onBlur={handleBlur}
        data-placeholder="Write or paste study notes here…"
        className={`study-notes-editor w-full rounded-xl border border-slate-200 p-4 text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-emerald-400 focus:border-transparent bg-white overflow-auto ${
          fillHeight ? "flex-1 min-h-[20rem]" : "min-h-[24rem]"
        }`}
      />
    </div>
  );
}
