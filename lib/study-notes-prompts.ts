/**
 * Editable study-notes prompts (LLM steps only).
 *
 * Chunking is NOT an LLM step — see lib/chunk-transcript.ts
 * (sentence-aware sliding window with overlap).
 *
 * Placeholders for notes / summarize:
 *   {{transcript}}    – full transcript
 *   {{chunk}}         – one window of transcript text
 *   {{chunk_title}}   – label for the current chunk
 *   {{chunk_notes}}   – HTML notes from all chunks combined
 *   {{chunk_index}}   – 1-based index
 *   {{chunk_count}}   – total chunks
 */

export const PROMPT_SETTING_KEYS = {
  system: "study_notes_prompt_system",
  notes: "study_notes_prompt_notes",
  summarize: "study_notes_prompt_summarize",
} as const;

export type StudyNotesPromptKey = keyof typeof PROMPT_SETTING_KEYS;

export interface StudyNotesPrompts {
  system: string;
  notes: string;
  summarize: string;
}

/** Human-readable description of the fixed (non-LLM) chunking step. */
export const CHUNKING_METHOD_DESCRIPTION = `Chunking (code, not LLM): sentence-aware sliding window with overlap.
No ML, no embeddings — clean logic that keeps context across chunk boundaries by overlapping whole trailing sentences into the next window.
Defaults: ~2200 characters per chunk, ~400 characters of sentence overlap.`;

export const DEFAULT_STUDY_NOTES_PROMPTS: StudyNotesPrompts = {
  system: `You are an expert tutor and study-guide author for lectures and conversations.

Rules:
- Be accurate to the source material; do not invent facts, names, numbers, or claims.
- Prefer depth over shallow paraphrase: explain why things matter, not only what was said.
- When asked for HTML: output ONLY HTML fragments (no <!doctype>, <html>, <head>, or <body>). Use only: h2, h3, p, ul, ol, li, strong, em, br.
- Do not wrap answers in markdown code fences.`,

  notes: `Create deep, structured study notes for this transcript window (chunk {{chunk_index}} of {{chunk_count}}).

Chunk label: {{chunk_title}}

Focus on DEPTH, not a shallow summary. Cover as many of the following as the content supports:

1. Core ideas — what is being claimed or taught
2. Explanations & reasoning — why it works / why it matters (cause → effect, assumptions)
3. Implications & connections — consequences, trade-offs, links to other ideas in this chunk
4. Concrete examples — examples given or clearly implied by the speaker
5. Key terms / definitions — short glossary bullets for this chunk only
6. Recall questions — 3–6 questions a student should be able to answer after studying this chunk (mix factual + conceptual)

Be precise and faithful to the chunk. If the window is partial, note uncertainty rather than inventing context.

Output ONLY HTML fragments (h2, h3, p, ul, ol, li, strong, em, br).
Start with <h2>Chunk {{chunk_index}}: …</h2> using a short descriptive title derived from the content.

Chunk text:
{{chunk}}`,

  summarize: `Synthesize the following per-chunk study notes into ONE polished master study guide for the full lecture/conversation.

Goals:
- Single coherent narrative with proper flow (not a dump of chunks)
- Cross-references between related ideas (e.g. “see also …”, links across themes)
- A glossary of important terms
- Practice questions (mix short-answer and conceptual) covering the whole material
- Clear section hierarchy suitable for revision

Suggested structure (adapt if content is short):
1. Overview / learning objectives
2. Thematic sections (merged, de-duplicated, well ordered)
3. Cross-cutting insights & connections
4. Glossary
5. Practice questions (with brief answer hints if natural)
6. Final takeaways

Do not invent material that is not supported by the per-chunk notes. Remove redundancy from overlapping windows. Do not label sections as “Chunk 1/2/…” in the master guide.

Output ONLY HTML fragments (h2, h3, p, ul, ol, li, strong, em, br). Start with <h2>Master study guide</h2>.

Per-chunk study notes:
{{chunk_notes}}`,
};

export function applyPromptTemplate(
  template: string,
  vars: Record<string, string>
): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key: string) =>
    key in vars ? vars[key] : `{{${key}}}`
  );
}

export function promptsFromSettingsMap(
  map: Record<string, string | undefined>
): StudyNotesPrompts {
  return {
    system:
      map[PROMPT_SETTING_KEYS.system]?.trim() ||
      DEFAULT_STUDY_NOTES_PROMPTS.system,
    notes:
      map[PROMPT_SETTING_KEYS.notes]?.trim() ||
      DEFAULT_STUDY_NOTES_PROMPTS.notes,
    summarize:
      map[PROMPT_SETTING_KEYS.summarize]?.trim() ||
      DEFAULT_STUDY_NOTES_PROMPTS.summarize,
  };
}

const MAX_PROMPT_LEN = 20_000;

export function validatePromptsPatch(
  body: Record<string, unknown>
): { ok: true; patch: Partial<StudyNotesPrompts> } | { ok: false; error: string } {
  const patch: Partial<StudyNotesPrompts> = {};
  for (const key of Object.keys(DEFAULT_STUDY_NOTES_PROMPTS) as StudyNotesPromptKey[]) {
    if (body[key] === undefined) continue;
    if (typeof body[key] !== "string") {
      return { ok: false, error: `${key} must be a string` };
    }
    const value = body[key] as string;
    if (value.length > MAX_PROMPT_LEN) {
      return { ok: false, error: `${key} is too long (max ${MAX_PROMPT_LEN})` };
    }
    if (!value.trim()) {
      return { ok: false, error: `${key} cannot be empty` };
    }
    patch[key] = value;
  }
  return { ok: true, patch };
}

/** Assemble master guide + individual chunk notes into one editable HTML document. */
export function assembleStudyNotesDocument(args: {
  masterHtml: string;
  chunkNotes: Array<{ index: number; title: string; html: string }>;
}): string {
  const { masterHtml, chunkNotes } = args;
  const chunkSections = chunkNotes
    .map(
      (c) =>
        `<article data-role="chunk-notes" data-chunk-index="${c.index}" data-chunk-title="${escapeAttr(
          c.title
        )}">
${c.html}
</article>`
    )
    .join("\n");

  return `<div data-role="study-notes-bundle" data-format="sliding-window-v1">
<section data-role="master-study-guide">
${masterHtml}
</section>
<section data-role="per-chunk-notes">
<h2>Per-chunk notes</h2>
<p><em>Individual windows for review, edit, or regeneration. Overlapping context may repeat across adjacent chunks.</em></p>
${chunkSections}
</section>
</div>`;
}

function escapeAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}
