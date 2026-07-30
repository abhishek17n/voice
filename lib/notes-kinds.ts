/**
 * Registry of three separate notes products generated from a transcript:
 *  1. Study notes     — teach / revise
 *  2. Meeting minutes — shareable minutes (summary, decisions, actions, opens)
 *  3. List of actions — action-item log only (task / owner / due)
 *
 * Each kind has its own prompts, pipeline mode, and document layout.
 * Shared infrastructure: lib/chunk-transcript.ts + lib/ollama.ts generation loop.
 */

import {
  DEFAULT_STUDY_NOTES_PROMPTS,
  PROMPT_SETTING_KEYS,
  STUDY_DOCUMENT_LAYOUT,
  type NotesDocumentLayout,
  type StudyNotesPrompts,
} from "@/lib/study-notes-prompts";

export type NotesKind = "study" | "meeting" | "actions";

export type NotesPrompts = StudyNotesPrompts;

/**
 * Pipeline behavior after sliding-window chunking:
 * - study-guide: deep per-window notes → master study guide (always summarize)
 * - meeting-minutes: structured extract → consolidate minutes (skip summarize if 1 chunk)
 * - action-list: extract action items only → dedupe consolidate (skip summarize if 1 chunk)
 */
export type NotesPipelineMode =
  | "study-guide"
  | "meeting-minutes"
  | "action-list";

export interface NotesPipelineOptions {
  mode: NotesPipelineMode;
  /**
   * When true and there is only one chunk, skip the merge LLM call and use
   * that chunk's HTML as the master body (still wrapped in the kind layout).
   */
  skipSummarizeWhenSingleChunk: boolean;
  documentLayout: NotesDocumentLayout;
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
  dbField: "studyNotes" | "meetingNotes" | "keyPoints";
  /** Field names used in the /api/settings GET/POST payload. */
  settingsField: string;
  settingsDefaultsField: string;
  resetFlag: string;
  settingKeys: { system: string; notes: string; summarize: string };
  defaultPrompts: NotesPrompts;
  pipeline: NotesPipelineOptions;
  placeholder: string;
  downloadPrefix: string;
  notesFieldHint: string;
  summarizeFieldHint: string;
  pipelineHint: string;
}

export const NOTES_KIND_LIST: NotesKind[] = ["study", "meeting", "actions"];

// ---------------------------------------------------------------------------
// Meeting minutes (full minutes document — NOT study, NOT actions-only)
// ---------------------------------------------------------------------------

const MEETING_PROMPT_SETTING_KEYS = {
  system: "meeting_notes_prompt_system",
  notes: "meeting_notes_prompt_notes",
  summarize: "meeting_notes_prompt_summarize",
} as const;

export const MEETING_DOCUMENT_LAYOUT: NotesDocumentLayout = {
  formatId: "meeting-minutes-v2",
  bundleRole: "meeting-notes-bundle",
  masterRole: "master-meeting-minutes",
  chunkArticleRole: "chunk-meeting-extract",
  perChunkSectionRole: "per-chunk-meeting-extracts",
  perChunkHeading: "Segment extracts (source)",
  perChunkIntro:
    "Raw structured extracts from each transcript window. Prefer the master minutes above for sharing; use segments only to audit what was said where.",
  includePerChunkAppendix: true,
};

const DEFAULT_MEETING_NOTES_PROMPTS: NotesPrompts = {
  system: `You are an expert meeting-minutes writer for professional follow-up.

Your ONLY product is full MEETING MINUTES — a shareable record with summary, decisions, action items, and open questions.

You are NOT writing:
- Study notes / tutorials / glossaries / practice questions (that is the "Study notes" product)
- A standalone action-only checklist without minutes context (that is the "List of actions" product)

Rules:
- Be accurate; do not invent attendees, decisions, owners, dates, or numbers.
- Prefer concrete, actionable language (who does what by when) inside the minutes structure.
- When asked for HTML: output ONLY HTML fragments (no <!doctype>, <html>, <head>, or <body>). Use only: h2, h3, p, ul, ol, li, strong, em, br.
- Do not wrap answers in markdown code fences.`,

  notes: `Extract MEETING STRUCTURE from this transcript window (chunk {{chunk_index}} of {{chunk_count}}).

Chunk label: {{chunk_title}}

This is an operational extract for MINUTES — not teaching notes, not an actions-only log.

Required sections (use <h3> for each; if empty, write a single <p>None in this window.</p> under that heading):
1. Topics — short bullets of what was discussed
2. Decisions — only explicit agreements or commitments
3. Action items — each bullet: <strong>Task</strong> — Owner: … — Due: …
   - If owner missing: Owner: unassigned
   - If due missing: Due: not specified
4. Open questions — unresolved issues or asks
5. Notable quotes / figures — only if worth preserving verbatim

Hard bans for this step:
- No study-style "Core ideas / How why / Glossary / Recall questions"
- No flat inventory of every sentence spoken
- Do not invent owners or dates; mark missing fields as above

Output ONLY HTML fragments (h2, h3, p, ul, ol, li, strong, em, br).
Start with <h2>Chunk {{chunk_index}}: …</h2> using a short descriptive title from the content.

Chunk text:
{{chunk}}`,

  summarize: `Consolidate the per-window meeting extracts into ONE set of MASTER MEETING MINUTES suitable to email to attendees.

This is a FOLLOW-UP MINUTES document — not a study guide, not a bare action checklist.

Mandatory structure (use these exact <h2> titles, in order):
1. <h2>Summary</h2> — 3–6 sentences max on purpose and outcomes
2. <h2>Decisions</h2> — de-duplicated; if none: <p>None recorded.</p>
3. <h2>Action items</h2> — consolidated list; each: Task — Owner (or unassigned) — Due (or not specified)
4. <h2>Open questions</h2> — de-duplicated carry-forwards; if none: <p>None recorded.</p>
5. <h2>Other notes</h2> — only items that do not fit above (optional; omit heading if empty)

Goals:
- Full minutes narrative + structure (summary and decisions matter, not only actions)
- Remove redundancy from overlapping windows
- Owners/dates stay explicit; never invent them

Hard bans:
- Do not invent material unsupported by the extracts
- Do not label sections "Chunk 1/2/…"
- Do not produce glossaries, practice questions, or learning objectives
- Do not collapse the whole document into only an action list (use the List of actions product for that)

Output ONLY HTML fragments (h2, h3, p, ul, ol, li, strong, em, br).
Start with <h2>Master meeting minutes</h2> before the mandatory sections.

Per-chunk meeting extracts:
{{chunk_notes}}`,
};

// ---------------------------------------------------------------------------
// List of actions (action items ONLY — NOT full minutes, NOT study)
// ---------------------------------------------------------------------------

const ACTIONS_PROMPT_SETTING_KEYS = {
  system: "action_list_prompt_system",
  notes: "action_list_prompt_notes",
  summarize: "action_list_prompt_summarize",
} as const;

export const ACTIONS_DOCUMENT_LAYOUT: NotesDocumentLayout = {
  formatId: "action-list-v2",
  bundleRole: "action-list-bundle",
  masterRole: "master-action-list",
  chunkArticleRole: "chunk-action-list",
  perChunkSectionRole: "per-chunk-action-lists",
  perChunkHeading: "Actions by window",
  perChunkIntro:
    "Per-window action extracts before consolidation. The master list above is the source of truth; windows may still contain near-duplicates from overlap.",
  includePerChunkAppendix: true,
};

const DEFAULT_ACTIONS_PROMPTS: NotesPrompts = {
  system: `You are an expert at extracting ACTION ITEMS and commitments from transcripts.

Your ONLY product is a LIST OF ACTIONS — tasks people committed to, were assigned, or must follow up on.

You are NOT writing:
- Study notes / tutorials / glossaries / practice questions (that is the "Study notes" product)
- Full meeting minutes with Summary / Decisions / Open questions sections (that is the "Meeting minutes" product)

Rules:
- Include only real actions: things to do, deliver, send, schedule, review, decide later, or follow up.
- Exclude pure discussion, background, opinions, and decisions that require no follow-up work.
- Every action must be a concrete task someone can execute.
- Be accurate; do not invent tasks, owners, or due dates.
- When asked for HTML: output ONLY HTML fragments (no <!doctype>, <html>, <head>, or <body>). Use only: h2, h3, p, ul, ol, li, strong, em, br.
- Do not wrap answers in markdown code fences.`,

  notes: `Extract EVERY action item from this transcript window (chunk {{chunk_index}} of {{chunk_count}}).

Chunk label: {{chunk_title}}

This is an ACTION LOG only — not minutes, not study notes.

For each action, write one <li> in this shape:
<strong>Task</strong> — Owner: … — Due: … — Context: (short optional note)
- Owner: named person if stated, else "unassigned"
- Due: date/timeframe if stated, else "not specified"
- Context: optional; omit if the task is clear alone

Include:
- Explicit assignments ("Alice will…", "Can you send…")
- Commitments ("I'll follow up…", "We'll ship by…")
- Implied next steps that clearly require work ("Need to schedule a demo with…")

Exclude:
- Decisions with no follow-up work
- Open questions that are not tasks (unless someone was asked to find the answer — then it is an action)
- Teaching content, definitions, examples, opinions

If there are no actions in this window, output the heading and <p>None in this window.</p>

Hard bans:
- No Summary / Decisions / Open questions / Topics / Glossary / Practice questions sections
- No study-style explanations
- Do not invent owners or dates

Output ONLY HTML fragments (h2, h3, p, ul, li, strong, em, br).
Start with <h2>Chunk {{chunk_index}}: …</h2> then a single <ul> of actions (or the None paragraph).

Chunk text:
{{chunk}}`,

  summarize: `Merge the per-window action extracts into ONE consolidated MASTER LIST OF ACTIONS for the full transcript.

This is an ACTION CHECKLIST only — not meeting minutes, not a study guide.

Mandatory structure:
1. <h2>List of actions</h2>
2. A single <ul> of de-duplicated action items
3. Optional <h2>Unassigned / unclear</h2> only if some items lack a clear owner and you want them grouped — otherwise keep one flat list

Each action bullet MUST use:
<strong>Task</strong> — Owner: … — Due: …
(optional) — Context: …

Goals:
- Deduplicate near-identical actions from overlapping windows (keep the clearer wording)
- Prefer over-inclusion of real tasks; when in doubt whether something is an action, KEEP it
- Never invent owners or due dates
- Preserve a sensible order (roughly original order, or group unassigned last if helpful)

Hard bans:
- No Summary, Decisions, Open questions, Topics, Glossary, Learning objectives, or Practice questions
- No tutorial prose or meeting narrative
- Do not invent actions unsupported by the per-chunk lists
- Do not label sections "Chunk 1/2/…"

Output ONLY HTML fragments (h2, h3, p, ul, li, strong, em, br).
Start with <h2>List of actions</h2>.

Per-chunk action extracts:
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
    settingsField: "study_notes_prompts",
    settingsDefaultsField: "study_notes_prompts_defaults",
    resetFlag: "reset_study_notes_prompts",
    settingKeys: PROMPT_SETTING_KEYS,
    defaultPrompts: DEFAULT_STUDY_NOTES_PROMPTS,
    pipeline: {
      mode: "study-guide",
      // Always run master synthesis so the study guide has cross-chunk structure.
      skipSummarizeWhenSingleChunk: false,
      documentLayout: STUDY_DOCUMENT_LAYOUT,
    },
    placeholder: "Write or paste study notes here… or generate them from the transcript",
    downloadPrefix: "study-notes",
    notesFieldHint:
      "Per-window TEACHING notes. Placeholders: {{chunk}}, {{chunk_title}}, {{chunk_index}}, {{chunk_count}}",
    summarizeFieldHint:
      "Merge into a master study guide (objectives, themes, glossary, practice). Placeholder: {{chunk_notes}}",
    pipelineHint:
      "Study notes: sliding windows → deep teach-notes per window → master study guide (always synthesizes)",
  },
  meeting: {
    kind: "meeting",
    label: "Meeting minutes",
    generateButtonLabel: "Generate meeting minutes",
    generateSlug: "generate-meeting-notes",
    dbField: "meetingNotes",
    settingsField: "meeting_notes_prompts",
    settingsDefaultsField: "meeting_notes_prompts_defaults",
    resetFlag: "reset_meeting_notes_prompts",
    settingKeys: MEETING_PROMPT_SETTING_KEYS,
    defaultPrompts: DEFAULT_MEETING_NOTES_PROMPTS,
    pipeline: {
      mode: "meeting-minutes",
      // Single segment already has Topics/Decisions/Actions shape — skip extra merge call.
      skipSummarizeWhenSingleChunk: true,
      documentLayout: MEETING_DOCUMENT_LAYOUT,
    },
    placeholder:
      "Write or paste meeting minutes here… or generate them from the transcript",
    downloadPrefix: "meeting-minutes",
    notesFieldHint:
      "Per-window MINUTES extract: topics, decisions, action items, open questions. Placeholders: {{chunk}}, {{chunk_title}}, {{chunk_index}}, {{chunk_count}}",
    summarizeFieldHint:
      "Consolidate into master minutes (Summary → Decisions → Action items → Open questions). Placeholder: {{chunk_notes}}",
    pipelineHint:
      "Meeting minutes: sliding windows → structured extract → master minutes (skips merge if only 1 window)",
  },
  actions: {
    kind: "actions",
    label: "List of actions",
    generateButtonLabel: "Generate list of actions",
    generateSlug: "generate-key-points",
    dbField: "keyPoints",
    settingsField: "action_list_prompts",
    settingsDefaultsField: "action_list_prompts_defaults",
    resetFlag: "reset_action_list_prompts",
    settingKeys: ACTIONS_PROMPT_SETTING_KEYS,
    defaultPrompts: DEFAULT_ACTIONS_PROMPTS,
    pipeline: {
      mode: "action-list",
      // One window is already an action list — no merge needed.
      skipSummarizeWhenSingleChunk: true,
      documentLayout: ACTIONS_DOCUMENT_LAYOUT,
    },
    placeholder:
      "Write or paste action items here… or generate them from the transcript",
    downloadPrefix: "list-of-actions",
    notesFieldHint:
      "Per-window ACTION items only (Task — Owner — Due). Placeholders: {{chunk}}, {{chunk_title}}, {{chunk_index}}, {{chunk_count}}",
    summarizeFieldHint:
      "Dedupe into one master list of actions (no minutes narrative). Placeholder: {{chunk_notes}}",
    pipelineHint:
      "List of actions: sliding windows → action extract → dedupe merge (skips merge if only 1 window)",
  },
};

export function promptsFromSettingsMapForKind(
  map: Record<string, string | undefined>,
  config: NotesKindConfig
): NotesPrompts {
  return {
    system: map[config.settingKeys.system]?.trim() || config.defaultPrompts.system,
    notes: map[config.settingKeys.notes]?.trim() || config.defaultPrompts.notes,
    summarize:
      map[config.settingKeys.summarize]?.trim() || config.defaultPrompts.summarize,
  };
}

const MAX_PROMPT_LEN = 20_000;

export function validatePromptsPatchForKind(
  body: Record<string, unknown>,
  config: NotesKindConfig
): { ok: true; patch: Partial<NotesPrompts> } | { ok: false; error: string } {
  const patch: Partial<NotesPrompts> = {};
  for (const key of Object.keys(config.defaultPrompts) as (keyof NotesPrompts)[]) {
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
