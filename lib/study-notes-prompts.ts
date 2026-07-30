/**
 * Editable study-notes prompts (LLM steps only) + shared document assembly.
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

/** How the assembled HTML document is labeled and structured. */
export interface NotesDocumentLayout {
  /** data-format on the outer bundle (e.g. study-guide-v2). */
  formatId: string;
  /** data-role on the outer bundle. */
  bundleRole: string;
  /** data-role on the master section. */
  masterRole: string;
  /** data-role on each per-chunk article. */
  chunkArticleRole: string;
  /** data-role on the per-chunk appendix section. */
  perChunkSectionRole: string;
  /** Visible H2 above the per-chunk appendix (omitted if includePerChunkAppendix is false). */
  perChunkHeading: string;
  /** Intro paragraph under the per-chunk heading. */
  perChunkIntro: string;
  /** Whether to append individual window notes under the master. */
  includePerChunkAppendix: boolean;
}

/** Human-readable description of the fixed (non-LLM) chunking step. */
export const CHUNKING_METHOD_DESCRIPTION = `Chunking (code, not LLM): sentence-aware sliding window with overlap.
No ML, no embeddings — clean logic that keeps context across chunk boundaries by overlapping whole trailing sentences into the next window.
Defaults: ~2200 characters per chunk, ~400 characters of sentence overlap.`;

export const STUDY_DOCUMENT_LAYOUT: NotesDocumentLayout = {
  formatId: "study-guide-v2",
  bundleRole: "study-notes-bundle",
  masterRole: "master-study-guide",
  chunkArticleRole: "chunk-study-notes",
  perChunkSectionRole: "per-chunk-study-notes",
  perChunkHeading: "Window-by-window study notes",
  perChunkIntro:
    "Deep notes for each transcript window. Use for focused revision of one segment. Overlapping context may repeat across adjacent windows.",
  includePerChunkAppendix: true,
};

export const DEFAULT_STUDY_NOTES_PROMPTS: StudyNotesPrompts = {
  system: `You are an expert tutor and study-guide author for lectures and long conversations.

Your ONLY product is STUDY NOTES for later revision and learning.

You are NOT writing:
- Meeting minutes (summary / decisions / open questions) — that is the "Meeting minutes" product
- A list of action items (task / owner / due) — that is the "List of actions" product

Rules:
- Be accurate to the source; do not invent facts, names, numbers, formulas, or claims.
- Prefer DEPTH over coverage: explain mechanisms, assumptions, and why ideas matter.
- NEVER write action items, owners, due dates, or "decisions made".
- NEVER write attendee lists or follow-up checklists.
- When asked for HTML: output ONLY HTML fragments (no <!doctype>, <html>, <head>, or <body>). Use only: h2, h3, p, ul, ol, li, strong, em, br.
- Do not wrap answers in markdown code fences.`,

  notes: `Create DEEP study notes for this transcript window (chunk {{chunk_index}} of {{chunk_count}}).

Chunk label: {{chunk_title}}

This is a LEARNING artifact. Write so a student can re-learn the material from these notes alone.

Required sections (use <h3> for each; skip a section only if the chunk truly has nothing for it):
1. Core ideas — claims or concepts taught here
2. How / why — reasoning, mechanisms, cause → effect, assumptions
3. Connections — links to other ideas in this chunk; trade-offs
4. Examples — concrete examples given or clearly implied
5. Terms — short glossary bullets for THIS chunk only
6. Check your understanding — 3–6 recall questions (mix factual + conceptual). Do NOT answer them here.

Hard bans for this step:
- No "Action items", "Decisions", "Attendees", or owner/due-date tables
- No meeting-minutes structure (Summary / Open questions)
- No inventing context beyond this window; if partial, say what is unclear

Output ONLY HTML fragments (h2, h3, p, ul, ol, li, strong, em, br).
Start with <h2>Chunk {{chunk_index}}: …</h2> using a short descriptive title from the content.

Chunk text:
{{chunk}}`,

  summarize: `Synthesize the per-window study notes into ONE polished MASTER STUDY GUIDE for the full lecture/conversation.

This is a REVISION document students keep. It must read as a single coherent guide — not meeting minutes, not a list of actions.

Mandatory structure (use these <h2> titles, in order; omit a section only if empty after merging):
1. <h2>Overview / learning objectives</h2>
2. <h2>Thematic sections</h2> — merged, de-duplicated themes with <h3> subtopics; explain, do not only list
3. <h2>Cross-cutting insights</h2>
4. <h2>Glossary</h2> — term + short definition
5. <h2>Practice questions</h2> — mix short-answer and conceptual; brief answer hints in <em> if natural
6. <h2>Final takeaways</h2>

Goals:
- Single narrative flow with cross-references ("see also …")
- Remove redundancy from overlapping windows
- Keep depth: mechanisms and "why", not shallow paraphrase

Hard bans:
- Do not invent material unsupported by the per-chunk notes
- Do not label sections "Chunk 1/2/…"
- Do not produce action-item lists, decision logs, or meeting-minutes sections

Output ONLY HTML fragments (h2, h3, p, ul, ol, li, strong, em, br).
Start with <h2>Master study guide</h2> before the mandatory sections.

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

/** Assemble master output + optional per-chunk appendix into one editable HTML document. */
export function assembleNotesDocument(args: {
  masterHtml: string;
  chunkNotes: Array<{ index: number; title: string; html: string }>;
  layout: NotesDocumentLayout;
}): string {
  const { masterHtml, chunkNotes, layout } = args;

  const masterSection = `<section data-role="${layout.masterRole}">
${masterHtml}
</section>`;

  if (!layout.includePerChunkAppendix || chunkNotes.length === 0) {
    return `<div data-role="${layout.bundleRole}" data-format="${layout.formatId}">
${masterSection}
</div>`;
  }

  const chunkSections = chunkNotes
    .map(
      (c) =>
        `<article data-role="${layout.chunkArticleRole}" data-chunk-index="${c.index}" data-chunk-title="${escapeAttr(
          c.title
        )}">
${c.html}
</article>`
    )
    .join("\n");

  return `<div data-role="${layout.bundleRole}" data-format="${layout.formatId}">
${masterSection}
<section data-role="${layout.perChunkSectionRole}">
<h2>${layout.perChunkHeading}</h2>
<p><em>${layout.perChunkIntro}</em></p>
${chunkSections}
</section>
</div>`;
}

/** @deprecated prefer assembleNotesDocument with STUDY_DOCUMENT_LAYOUT */
export function assembleStudyNotesDocument(args: {
  masterHtml: string;
  chunkNotes: Array<{ index: number; title: string; html: string }>;
}): string {
  return assembleNotesDocument({ ...args, layout: STUDY_DOCUMENT_LAYOUT });
}

function escapeAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}
