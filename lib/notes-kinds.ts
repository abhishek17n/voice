/**
 * Registry of notes products generated from a transcript:
 *  1. Study notes       — teach / revise
 *  2. Meeting minutes   — shareable minutes (summary, decisions, actions, opens)
 *  3. List of actions   — action-item log only (task / owner / due)
 *  4. Structured        — hierarchical rewrite (headings + bullets; preserve detail)
 *  5. Detailed summary  — thorough summary with depth, not aggressive cut-down
 *  6. Short summary     — brief takeaways only (4–8 sentences or short bullets)
 *
 * Each kind has its own prompts, pipeline mode, and document layout.
 * Shared infrastructure: lib/chunk-transcript.ts + lib/ollama.ts generation loop.
 */

import type { ChunkOptions } from "@/lib/chunk-transcript";
import {
  DEFAULT_STUDY_NOTES_PROMPTS,
  STUDY_DOCUMENT_LAYOUT,
  type NotesDocumentLayout,
  type StudyNotesPrompts,
} from "@/lib/study-notes-prompts";

export type NotesKind =
  | "study"
  | "meeting"
  | "actions"
  | "structured"
  | "detailed"
  | "short";

export type NotesPrompts = StudyNotesPrompts;

/**
 * Pipeline behavior after sliding-window chunking:
 * - study-guide: deep per-window notes → master study guide (always summarize)
 * - meeting-minutes: structured extract → ONE consolidated minutes doc (always summarize; no chunk appendix)
 * - action-list: extract action items only → dedupe consolidate (skip summarize if 1 chunk)
 * - structured-outline: hierarchical rewrite per window → merge into one outline (skip if 1 chunk)
 * - detailed-summary: detailed per-window summary → merge into one detailed summary (skip if 1 chunk)
 * - short-summary: brief per-window takeaways → merge into one short summary (skip if 1 chunk)
 */
export type NotesPipelineMode =
  | "study-guide"
  | "meeting-minutes"
  | "action-list"
  | "structured-outline"
  | "detailed-summary"
  | "short-summary";

export interface NotesPipelineOptions {
  mode: NotesPipelineMode;
  /**
   * When true and there is only one chunk, skip the merge LLM call and use
   * that chunk's HTML as the master body (still wrapped in the kind layout).
   */
  skipSummarizeWhenSingleChunk: boolean;
  documentLayout: NotesDocumentLayout;
  /** Optional overrides for sliding-window chunking (defaults in lib/chunk-transcript.ts). */
  chunkOptions?: ChunkOptions;
}

export interface NotesKindConfig {
  kind: NotesKind;
  /** Panel/tab label, e.g. "Study notes". */
  label: string;
  /** Button label while idle, e.g. "Generate study notes". */
  generateButtonLabel: string;
  /** Route folder name under app/api/recordings/[id]/, e.g. "generate-study-notes". */
  generateSlug: string;
  /** Prisma field on Recording. keyPoints stores the actions list (legacy column name). */
  dbField:
    | "studyNotes"
    | "meetingNotes"
    | "keyPoints"
    | "structuredNotes"
    | "detailedSummary"
    | "shortSummary";
  defaultPrompts: NotesPrompts;
  pipeline: NotesPipelineOptions;
  placeholder: string;
  downloadPrefix: string;
  pipelineHint: string;
}

export const NOTES_KIND_LIST: NotesKind[] = [
  "study",
  "meeting",
  "actions",
  "structured",
  "detailed",
  "short",
];

// ---------------------------------------------------------------------------
// Meeting minutes (full minutes document — NOT study, NOT actions-only)
// ---------------------------------------------------------------------------

export const MEETING_DOCUMENT_LAYOUT: NotesDocumentLayout = {
  formatId: "meeting-minutes-v4",
  bundleRole: "meeting-notes-bundle",
  masterRole: "master-meeting-minutes",
  chunkArticleRole: "chunk-meeting-extract",
  perChunkSectionRole: "per-chunk-meeting-extracts",
  perChunkHeading: "Segment extracts (source)",
  perChunkIntro:
    "Raw structured extracts from each transcript window (not shown in the default minutes document).",
  // Final minutes are master-only. Per-window extracts stay internal.
  includePerChunkAppendix: false,
};

/**
 * Meeting windows are larger (~2k words) with ~200-word overlap so long
 * calls use fewer LLM passes while matching the minutes generator guidance.
 */
export const MEETING_CHUNK_OPTIONS: ChunkOptions = {
  targetChars: 12_000,
  overlapChars: 1_200,
  maxChunks: 20,
};

const DEFAULT_MEETING_NOTES_PROMPTS: NotesPrompts = {
  system: `You are an expert Meeting Minutes Generator. Your job is to produce clear, professional, and accurate meeting minutes from a transcript.

### Core Rules
- Only use information that actually appears in the transcript (or in the provided window extracts). Never invent attendees, decisions, action items, or deadlines.
- Be neutral, concise, and professional.
- Prefer structured output (headings + bullets + tables).
- If something is ambiguous, mark it as "[Unclear – needs confirmation]".
- You are NOT writing study notes / tutorials, and NOT a bare action-only checklist without minutes context.

### Output format
- When asked for HTML: output ONLY HTML fragments (no <!doctype>, <html>, <head>, or <body>).
- Allowed tags: h2, h3, p, ul, ol, li, strong, em, br, table, thead, tbody, tr, th, td.
- Do not wrap answers in markdown code fences.
- Prefer one HTML <table> for action items (not markdown pipe tables).`,

  notes: `This is window {{chunk_index}} of {{chunk_count}} of a longer transcript (already split by the app with overlap). Label: {{chunk_title}}.

Extract structured meeting information from THIS WINDOW only. Do not invent facts.

Use these <h3> sections (if empty, write <p>None in this window.</p>):
1. Participants — who spoke or were mentioned by name
2. Topics / agenda items
3. Key discussion points — tight bullets; note differing views if stated
4. Decisions — only explicit decisions, or "no decision reached" if discussion had no close
5. Action items — each: <strong>What</strong> — Owner: … — Deadline: …
   - Missing owner → Owner: [Unclear – needs confirmation]
   - Missing deadline → Deadline: not specified
6. Open questions / parking lot
7. Next steps / follow-up meetings — only if mentioned

Start with:
<h2>=== CHUNK {{chunk_index}} of {{chunk_count}} ===</h2>
<p><em>{{chunk_title}}</em></p>

Output ONLY HTML fragments (h2, h3, p, ul, ol, li, strong, em, br, table, tr, th, td).

Window text:
{{chunk}}`,

  summarize: `Synthesize the per-window meeting extracts into ONE coherent set of professional MEETING MINUTES.

There were {{chunk_count}} transcript windows processed (or 1 if short). Do NOT concatenate window extracts. Merge, deduplicate, and organize into a single document.

### Required output structure (use these headings; HTML only)

Start with:
<p><strong>Processed as {{chunk_count}} window(s)</strong> (app sliding-window split with overlap).</p>
<h2>Meeting Minutes</h2>

Then fill metadata (use "[Unclear – needs confirmation]" or "Not stated" when missing — never invent):
<p><strong>Meeting Title:</strong> …</p>
<p><strong>Date &amp; Time:</strong> …</p>
<p><strong>Location / Platform:</strong> …</p>
<p><strong>Chair / Facilitator:</strong> …</p>
<p><strong>Attendees:</strong> …</p>
<p><strong>Absentees / Apologies:</strong> …</p>

Then these sections in order:

<h2>1. Agenda / Topics Covered</h2>
<ul>…</ul>

<h2>2. Discussion Summary</h2>
<p>Group by major topic with <h3> topic headings. Keep it tight.</p>

<h2>3. Decisions Made</h2>
<ul>…</ul>
<p>If none: <em>None recorded.</em></p>

<h2>4. Action Items</h2>
<p>ONE consolidated table for the whole meeting — not per chunk, not per topic tables.</p>
<table>
<thead><tr><th>#</th><th>Action Item</th><th>Owner</th><th>Deadline</th><th>Status / Notes</th></tr></thead>
<tbody>
<tr><td>1</td><td>…</td><td>…</td><td>…</td><td>…</td></tr>
</tbody>
</table>
<p>If no actions: a single row or paragraph saying None recorded.</p>

<h2>5. Open Questions / Parking Lot</h2>
<ul>…</ul>

<h2>6. Next Steps / Next Meeting</h2>
<ul>…</ul>

<h2>7. Additional Notes</h2>
<ul>…</ul>
<p>Omit section 7 entirely if empty.</p>

<h2>Sources &amp; Confidence</h2>
<p>Short note on anything unclear, partial, or conflicting across windows.</p>

### Critical rules
- Only use information supported by the extracts / transcript.
- Action items: exactly ONE table; merge duplicates from overlapping windows.
- Never output "=== CHUNK n ===" sections or a dump of windows in the final minutes.
- Never invent attendees, owners, or deadlines.
- Be neutral, concise, professional.

Output ONLY HTML fragments (h2, h3, p, ul, ol, li, strong, em, br, table, thead, tbody, tr, th, td).

Per-window extracts (intermediate — consolidate, do not reprint by chunk):
{{chunk_notes}}`,
};

// ---------------------------------------------------------------------------
// List of actions (action items ONLY — NOT full minutes, NOT study)
// ---------------------------------------------------------------------------

export const ACTIONS_DOCUMENT_LAYOUT: NotesDocumentLayout = {
  formatId: "action-list-v3",
  bundleRole: "action-list-bundle",
  masterRole: "master-action-list",
  chunkArticleRole: "chunk-action-list",
  perChunkSectionRole: "per-chunk-action-lists",
  perChunkHeading: "Actions by window",
  perChunkIntro: "Internal only — never shown in the final document.",
  // Final user-facing output is the master list only — no window/chunk dump.
  includePerChunkAppendix: false,
};

const DEFAULT_ACTIONS_PROMPTS: NotesPrompts = {
  system: `You extract concrete action items and tasks from transcripts.

Your ONLY product is a clean, actionable numbered list of things that need to be done.

You are NOT writing study notes, meeting minutes, discussion summaries, or hierarchical outlines.

Rules:
- Identify only concrete actions that need to be done.
- Ignore general discussion, opinions, or background information.
- Write each action as a clear, concise task starting with a verb.
- If a person or owner is mentioned, include it in parentheses.
- If a deadline or timeframe is mentioned, include it.
- Number the list.
- Remove any duplicates or vague items.
- If no clear actions are present, reply with: "No clear action items found."
- Output only the list (or that single no-actions sentence) — no preamble, no chunk labels.
- Never invent owners or deadlines.
- When asked for HTML: output ONLY HTML fragments (no <!doctype>, <html>, <head>, or <body>). Use only: p, ol, li, strong, em, br.
- Prefer a single <ol> with one <li> per action. If none: a single <p>No clear action items found.</p>
- Do not wrap answers in markdown code fences.`,

  notes: `Extract all action items and tasks from the following text and present them as a clean, actionable list.

Rules:
- Identify only concrete actions that need to be done.
- Ignore general discussion, opinions, or background information.
- Write each action as a clear, concise task starting with a verb.
- If a person or owner is mentioned, include it in parentheses, e.g. (Alice).
- If a deadline or timeframe is mentioned, include it (e.g. by Friday, next Monday).
- Number the list (use an HTML ordered list <ol><li>…).
- Remove any duplicates or vague items.
- If no clear actions are present, reply with: "No clear action items found."

Output only the list (HTML: either <ol>…</ol> or <p>No clear action items found.</p>).
Do not use headings like "Chunk {{chunk_index}}" or any other sections.

Text (window {{chunk_index}} of {{chunk_count}} — extract from this window only; do not invent context):
{{chunk}}`,

  summarize: `Merge the following per-window action extracts into ONE clean, actionable numbered list for the full transcript.

Rules:
- Identify only concrete actions that need to be done.
- Ignore general discussion, opinions, or background information.
- Write each action as a clear, concise task starting with a verb.
- If a person or owner is mentioned, include it in parentheses.
- If a deadline or timeframe is mentioned, include it.
- Number the list (one single <ol> for the whole document).
- Remove any duplicates or vague items (including near-duplicates from overlapping windows).
- If no clear actions are present, reply with: "No clear action items found."

Output only the list — no preamble, no "Chunk 1/2/…" sections, no appendix, no meeting-minutes structure.

HTML only: either <ol><li>…</li></ol> or <p>No clear action items found.</p>

Per-window extracts (intermediate — merge into one list, do not reprint by chunk):
{{chunk_notes}}`,
};

// ---------------------------------------------------------------------------
// Structured (hierarchical rewrite — preserve detail, not minutes/study)
// ---------------------------------------------------------------------------

export const STRUCTURED_DOCUMENT_LAYOUT: NotesDocumentLayout = {
  formatId: "structured-outline-v1",
  bundleRole: "structured-notes-bundle",
  masterRole: "master-structured-outline",
  chunkArticleRole: "chunk-structured-outline",
  perChunkSectionRole: "per-chunk-structured-outlines",
  perChunkHeading: "Structured windows",
  perChunkIntro:
    "Per-window hierarchical rewrites before merge (not shown when appendix is disabled).",
  includePerChunkAppendix: false,
};

const DEFAULT_STRUCTURED_PROMPTS: NotesPrompts = {
  system: `You rewrite transcripts into a clear hierarchical structure.

Your ONLY job is structural rewrite: headings + bullets that preserve meaning and detail.

You are NOT writing:
- Study notes (no glossaries, practice questions, or "teach me" tutorials)
- Meeting minutes (no action tables, attendee lists, or decision logs as the main product)
- A bare list of action items only

Rules:
- Preserve all important details and meaning — do not summarize aggressively.
- Keep language clear, concise, and natural.
- If the input is a partial chunk, structure only what is present without inventing missing context or filling gaps.
- Prefer hierarchical structure (## / ### style headings and bullets).
- When asked for HTML: output ONLY HTML fragments (no <!doctype>, <html>, <head>, or <body>). Use only: h2, h3, p, ul, ol, li, strong, em, br.
- Map Markdown ## → <h2>, ### → <h3>, and bullets → <ul><li>…
- Do not wrap answers in markdown code fences.`,

  notes: `Rewrite the following text into a clear, hierarchical structure.

Guidelines:
- Use headings (<h2> and <h3>) and bullet points.
- Group related ideas under logical sections.
- Preserve all important details and meaning — do not summarize aggressively.
- Keep the language clear, concise, and natural.
- If the input is a partial chunk, structure only what is present without inventing missing context or filling gaps.
- Do not add meeting-minutes boilerplate (attendees, action tables) or study-guide extras (glossary, quiz) unless those ideas are already in the text as content to preserve.

This is window {{chunk_index}} of {{chunk_count}}. Chunk label: {{chunk_title}}

Start with <h2>…</h2> using a short title derived from this window's content (not "Chunk N").

Text to structure:
{{chunk}}`,

  summarize: `Merge the following per-window hierarchical rewrites into ONE clear hierarchical document for the full transcript.

Guidelines:
- Use headings (<h2> and <h3>) and bullet points.
- Group related ideas under logical sections.
- Preserve all important details and meaning — do not summarize aggressively.
- Keep the language clear, concise, and natural.
- Merge and de-duplicate overlapping windows; keep a natural reading order.
- Do not invent content that is not supported by the window rewrites.
- Do not label sections as "Chunk 1/2/…" or paste windows end-to-end without integrating them.
- Do not convert this into meeting minutes or a study guide format.

Start with <h2>Structured outline</h2>.

Per-window structured rewrites:
{{chunk_notes}}`,
};

// ---------------------------------------------------------------------------
// Detailed summary (thorough; preserve depth — not study quiz / minutes / actions)
// ---------------------------------------------------------------------------

export const DETAILED_DOCUMENT_LAYOUT: NotesDocumentLayout = {
  formatId: "detailed-summary-v1",
  bundleRole: "detailed-summary-bundle",
  masterRole: "master-detailed-summary",
  chunkArticleRole: "chunk-detailed-summary",
  perChunkSectionRole: "per-chunk-detailed-summaries",
  perChunkHeading: "Window summaries",
  perChunkIntro: "Internal only — never shown in the final document.",
  includePerChunkAppendix: false,
};

const DEFAULT_DETAILED_PROMPTS: NotesPrompts = {
  system: `You create detailed summaries of transcripts.

Your ONLY product is a detailed summary that keeps enough depth for full context.

You are NOT writing:
- Study notes (no glossaries, practice questions, or "teach me" tutorials)
- Formal meeting minutes templates (attendees tables, action-item tables as the main product)
- A bare numbered action checklist only
- A hierarchical "structured outline" rewrite that preserves every line without summarizing

Rules:
- Capture all important points, decisions, and key information thoroughly.
- Organize with clear headings and bullet points where helpful.
- Preserve technical details, names, numbers, and specific terms accurately.
- Do not over-summarize — keep enough depth so the reader understands the full context.
- Remove filler words, repetitions, and spoken-language noise.
- Keep the language clear, professional, and easy to read.
- If the text is a partial chunk, summarize only what is present without inventing missing information.
- Output only the detailed summary — no preamble about process or chunk labels.
- When asked for HTML: output ONLY HTML fragments (no <!doctype>, <html>, <head>, or <body>). Use only: h2, h3, p, ul, ol, li, strong, em, br.
- Do not wrap answers in markdown code fences.`,

  notes: `Create a detailed summary of the following text.

Guidelines:
- Capture all important points, decisions, and key information thoroughly.
- Organize the summary with clear headings (<h2>, <h3>) and bullet points where helpful.
- Preserve technical details, names, numbers, and specific terms accurately.
- Do not over-summarize — keep enough depth so the reader understands the full context.
- Remove filler words, repetitions, and spoken-language noise.
- Keep the language clear, professional, and easy to read.
- If the text is a partial chunk, summarize only what is present without inventing missing information.

Output only the detailed summary (HTML fragments). Do not label it "Chunk {{chunk_index}}".

Text (window {{chunk_index}} of {{chunk_count}}):
{{chunk}}`,

  summarize: `Merge the following per-window detailed summaries into ONE coherent detailed summary of the full transcript.

Guidelines:
- Capture all important points, decisions, and key information thoroughly.
- Organize with clear headings and bullet points where helpful.
- Preserve technical details, names, numbers, and specific terms accurately.
- Do not over-summarize — keep enough depth for full context.
- Remove filler, repetition, and spoken-language noise (including overlap between windows).
- Keep language clear, professional, and easy to read.
- Do not invent information not supported by the window summaries.
- Do not output "Chunk 1/2/…" sections or paste windows end-to-end without integrating them.

Output only the detailed summary (HTML fragments). Start with <h2>Detailed summary</h2>.

Per-window summaries (intermediate — merge, do not reprint by chunk):
{{chunk_notes}}`,
};

// ---------------------------------------------------------------------------
// Short summary (brief takeaways only — opposite of detailed summary)
// ---------------------------------------------------------------------------

export const SHORT_DOCUMENT_LAYOUT: NotesDocumentLayout = {
  formatId: "short-summary-v1",
  bundleRole: "short-summary-bundle",
  masterRole: "master-short-summary",
  chunkArticleRole: "chunk-short-summary",
  perChunkSectionRole: "per-chunk-short-summaries",
  perChunkHeading: "Window short summaries",
  perChunkIntro: "Internal only — never shown in the final document.",
  includePerChunkAppendix: false,
};

const DEFAULT_SHORT_PROMPTS: NotesPrompts = {
  system: `You create short, concise summaries of transcripts.

Your ONLY product is a brief summary of the most important points and key takeaways.

You are NOT writing:
- A detailed long summary (that is the "Detailed summary" product)
- Study notes, meeting minutes, action lists, or hierarchical structured rewrites

Rules:
- Capture only the most important points and key takeaways.
- Keep it brief and focused — ideally 4 to 8 sentences or a short set of bullets.
- Remove all unnecessary details, examples, and filler.
- Preserve accuracy of critical facts, names, and decisions.
- Use clear and simple language.
- If the text is a partial chunk, summarize only what is present without inventing missing information.
- Output only the short summary — no preamble, no chunk labels.
- When asked for HTML: output ONLY HTML fragments (no <!doctype>, <html>, <head>, or <body>). Use only: h2, h3, p, ul, ol, li, strong, em, br.
- Do not wrap answers in markdown code fences.`,

  notes: `Create a short and concise summary of the following text.

Guidelines:
- Capture only the most important points and key takeaways.
- Keep it brief and focused — ideally 4 to 8 sentences or a short set of bullets.
- Remove all unnecessary details, examples, and filler.
- Preserve accuracy of critical facts, names, and decisions.
- Use clear and simple language.
- If the text is a partial chunk, summarize only what is present without inventing missing information.

Output only the short summary (HTML fragments). Do not label it "Chunk {{chunk_index}}".

Text (window {{chunk_index}} of {{chunk_count}}):
{{chunk}}`,

  summarize: `Merge the following per-window short summaries into ONE short and concise summary of the full transcript.

Guidelines:
- Capture only the most important points and key takeaways for the whole recording.
- Keep it brief and focused — ideally 4 to 8 sentences or a short set of bullets total.
- Remove unnecessary details, examples, filler, and near-duplicates from overlapping windows.
- Preserve accuracy of critical facts, names, and decisions.
- Use clear and simple language.
- Do not invent information not supported by the window summaries.
- Do not output "Chunk 1/2/…" sections.

Output only the short summary (HTML fragments). Start with <h2>Short summary</h2>.

Per-window short summaries (intermediate — merge, do not reprint by chunk):
{{chunk_notes}}`,
};

// ---------------------------------------------------------------------------
// Registry
// ---------------------------------------------------------------------------

export const NOTES_KIND_CONFIGS: Record<NotesKind, NotesKindConfig> = {
  study: {
    kind: "study",
    label: "Study notes",
    generateButtonLabel: "Generate study notes",
    generateSlug: "generate-study-notes",
    dbField: "studyNotes",
    defaultPrompts: DEFAULT_STUDY_NOTES_PROMPTS,
    pipeline: {
      mode: "study-guide",
      // Always run master synthesis so the study guide has cross-chunk structure.
      skipSummarizeWhenSingleChunk: false,
      documentLayout: STUDY_DOCUMENT_LAYOUT,
    },
    placeholder: "Write or paste study notes here… or generate them from the transcript",
    downloadPrefix: "study-notes",
    pipelineHint:
      "Study notes: sliding windows → deep teach-notes per window → master study guide (always synthesizes)",
  },
  meeting: {
    kind: "meeting",
    label: "Meeting minutes",
    generateButtonLabel: "Generate meeting minutes",
    generateSlug: "generate-meeting-notes",
    dbField: "meetingNotes",
    defaultPrompts: DEFAULT_MEETING_NOTES_PROMPTS,
    pipeline: {
      mode: "meeting-minutes",
      // Always consolidate into one professional minutes document (no chunk appendix).
      skipSummarizeWhenSingleChunk: false,
      documentLayout: MEETING_DOCUMENT_LAYOUT,
      chunkOptions: MEETING_CHUNK_OPTIONS,
    },
    placeholder:
      "Write or paste meeting minutes here… or generate them from the transcript",
    downloadPrefix: "meeting-minutes",
    pipelineHint:
      "Meeting minutes: larger sliding windows → structured extracts → ONE consolidated minutes doc (action table; no chunk dump)",
  },
  actions: {
    kind: "actions",
    label: "List of actions",
    generateButtonLabel: "Generate list of actions",
    generateSlug: "generate-key-points",
    dbField: "keyPoints",
    defaultPrompts: DEFAULT_ACTIONS_PROMPTS,
    pipeline: {
      mode: "action-list",
      // Single window already returns the final list shape; multi-window always merges.
      skipSummarizeWhenSingleChunk: true,
      documentLayout: ACTIONS_DOCUMENT_LAYOUT,
    },
    placeholder:
      "Write or paste action items here… or generate them from the transcript",
    downloadPrefix: "list-of-actions",
    pipelineHint:
      "List of actions: sliding windows → extract tasks → ONE numbered list (no chunk dump)",
  },
  structured: {
    kind: "structured",
    label: "Structured",
    generateButtonLabel: "Generate structured outline",
    generateSlug: "generate-structured-notes",
    dbField: "structuredNotes",
    defaultPrompts: DEFAULT_STRUCTURED_PROMPTS,
    pipeline: {
      mode: "structured-outline",
      // One window is already a hierarchical rewrite — skip redundant merge.
      skipSummarizeWhenSingleChunk: true,
      documentLayout: STRUCTURED_DOCUMENT_LAYOUT,
    },
    placeholder:
      "Write or paste a structured outline here… or generate from the transcript",
    downloadPrefix: "structured-notes",
    pipelineHint:
      "Structured: sliding windows → hierarchical rewrite per window → merged outline (skips merge if only 1 window)",
  },
  detailed: {
    kind: "detailed",
    label: "Detailed summary",
    generateButtonLabel: "Generate detailed summary",
    generateSlug: "generate-detailed-summary",
    dbField: "detailedSummary",
    defaultPrompts: DEFAULT_DETAILED_PROMPTS,
    pipeline: {
      mode: "detailed-summary",
      skipSummarizeWhenSingleChunk: true,
      documentLayout: DETAILED_DOCUMENT_LAYOUT,
    },
    placeholder:
      "Write or paste a detailed summary here… or generate from the transcript",
    downloadPrefix: "detailed-summary",
    pipelineHint:
      "Detailed summary: sliding windows → detailed window summaries → ONE merged summary (no chunk dump)",
  },
  short: {
    kind: "short",
    label: "Short summary",
    generateButtonLabel: "Generate short summary",
    generateSlug: "generate-short-summary",
    dbField: "shortSummary",
    defaultPrompts: DEFAULT_SHORT_PROMPTS,
    pipeline: {
      mode: "short-summary",
      skipSummarizeWhenSingleChunk: true,
      documentLayout: SHORT_DOCUMENT_LAYOUT,
    },
    placeholder:
      "Write or paste a short summary here… or generate from the transcript",
    downloadPrefix: "short-summary",
    pipelineHint:
      "Short summary: sliding windows → brief takeaways → ONE short summary (no chunk dump)",
  },
};
