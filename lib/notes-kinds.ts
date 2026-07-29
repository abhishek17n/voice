/**
 * Registry of the different "notes" flavors generated from a transcript.
 * Each kind reuses the same pipeline (lib/chunk-transcript.ts chunking +
 * lib/ollama.ts generateNotesFromTranscript with cold-start retry) — only
 * the prompts, storage field, and API route differ.
 */

import {
  DEFAULT_STUDY_NOTES_PROMPTS,
  PROMPT_SETTING_KEYS,
  type StudyNotesPrompts,
} from "@/lib/study-notes-prompts";

export type NotesKind = "study" | "meeting" | "points";

export type NotesPrompts = StudyNotesPrompts;

export interface NotesKindConfig {
  kind: NotesKind;
  /** Panel/tab label, e.g. "Study notes". */
  label: string;
  /** Button label while idle, e.g. "Generate study notes". */
  generateButtonLabel: string;
  /** Route folder name under app/api/recordings/[id]/, e.g. "generate-study-notes". */
  generateSlug: string;
  dbField: "studyNotes" | "meetingNotes" | "keyPoints";
  /** Field names used in the /api/settings GET/POST payload. */
  settingsField: string;
  settingsDefaultsField: string;
  resetFlag: string;
  settingKeys: { system: string; notes: string; summarize: string };
  defaultPrompts: NotesPrompts;
  placeholder: string;
  downloadPrefix: string;
  notesFieldHint: string;
  summarizeFieldHint: string;
  pipelineHint: string;
}

export const NOTES_KIND_LIST: NotesKind[] = ["study", "meeting", "points"];

const MEETING_PROMPT_SETTING_KEYS = {
  system: "meeting_notes_prompt_system",
  notes: "meeting_notes_prompt_notes",
  summarize: "meeting_notes_prompt_summarize",
} as const;

const DEFAULT_MEETING_NOTES_PROMPTS: NotesPrompts = {
  system: `You are an expert meeting-minutes writer.

Rules:
- Be accurate to the source material; do not invent attendees, decisions, dates, or numbers.
- Prefer concrete, actionable language over vague summary.
- When asked for HTML: output ONLY HTML fragments (no <!doctype>, <html>, <head>, or <body>). Use only: h2, h3, p, ul, ol, li, strong, em, br.
- Do not wrap answers in markdown code fences.`,

  notes: `Create meeting notes for this transcript window (chunk {{chunk_index}} of {{chunk_count}}).

Chunk label: {{chunk_title}}

Cover as many of the following as the content supports:

1. Topics discussed — what was talked about in this window
2. Decisions made — anything the group agreed on or committed to
3. Action items — task, owner (if named), and due date (if mentioned)
4. Open questions / unresolved issues
5. Notable quotes or figures worth preserving verbatim

Be precise and faithful to the chunk. If an owner or date is not stated, say so rather than inventing one.

Output ONLY HTML fragments (h2, h3, p, ul, ol, li, strong, em, br).
Start with <h2>Chunk {{chunk_index}}: …</h2> using a short descriptive title derived from the content.

Chunk text:
{{chunk}}`,

  summarize: `Synthesize the following per-chunk meeting notes into ONE consolidated set of master meeting minutes.

Goals:
- Single coherent set of minutes (not a dump of chunks)
- Decisions consolidated and de-duplicated
- Action items consolidated into one list: task, owner (or "unassigned"), due date (or "not specified")
- Open questions carried forward, de-duplicated
- Clear section hierarchy suitable for sharing with attendees

Suggested structure (adapt if content is short):
1. Summary
2. Decisions
3. Action items
4. Open questions
5. Other notes

Do not invent material that is not supported by the per-chunk notes. Remove redundancy from overlapping windows. Do not label sections as "Chunk 1/2/…" in the master minutes.

Output ONLY HTML fragments (h2, h3, p, ul, ol, li, strong, em, br). Start with <h2>Master meeting minutes</h2>.

Per-chunk meeting notes:
{{chunk_notes}}`,
};

const POINTS_PROMPT_SETTING_KEYS = {
  system: "key_points_prompt_system",
  notes: "key_points_prompt_notes",
  summarize: "key_points_prompt_summarize",
} as const;

const DEFAULT_POINTS_PROMPTS: NotesPrompts = {
  system: `You are an expert at exhaustive point-extraction from transcripts.

Rules:
- Capture every distinct point, claim, fact, or instruction — do not summarize detail away.
- One point per line. Keep each point short and self-contained (it should make sense read on its own).
- Be accurate to the source material; do not invent points that were not said.
- When asked for HTML: output ONLY HTML fragments (no <!doctype>, <html>, <head>, or <body>). Use only: h2, h3, ul, li, strong, em.
- Do not wrap answers in markdown code fences.`,

  notes: `List every distinct point made in this transcript window (chunk {{chunk_index}} of {{chunk_count}}) as a flat bullet list.

Chunk label: {{chunk_title}}

Rules:
- One bullet per distinct point — do not group or summarize multiple points into one bullet.
- Keep bullets short (a sentence or less) but specific enough to stand alone.
- Preserve the order points were made in.
- Do not add analysis, headers, or commentary — just the list of points.

Output ONLY HTML fragments (h2, ul, li, strong, em).
Start with <h2>Chunk {{chunk_index}}: …</h2> using a short descriptive title derived from the content, followed by a single <ul> of points.

Chunk text:
{{chunk}}`,

  summarize: `Merge the following per-chunk point lists into ONE consolidated master list of all distinct points from the full transcript.

Goals:
- One flat list, roughly in original order
- Remove near-duplicate points introduced by overlapping chunk windows
- Do not lose any distinct point — when in doubt, keep it
- Do not add analysis, categorization, or commentary beyond the points themselves

Do not invent points that are not supported by the per-chunk lists. Do not label sections as "Chunk 1/2/…" in the master list.

Output ONLY HTML fragments (h2, ul, li, strong, em). Start with <h2>All points</h2> followed by a single <ul>.

Per-chunk point lists:
{{chunk_notes}}`,
};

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
    placeholder: "Write or paste study notes here… or generate them from the transcript",
    downloadPrefix: "study-notes",
    notesFieldHint:
      "Used for each transcript window. Placeholders: {{chunk}}, {{chunk_title}}, {{chunk_index}}, {{chunk_count}}",
    summarizeFieldHint: "Used to merge all chunk notes. Placeholder: {{chunk_notes}}",
    pipelineHint: "Sliding-window chunks → deep per-chunk notes → master study guide",
  },
  meeting: {
    kind: "meeting",
    label: "Meeting notes",
    generateButtonLabel: "Generate meeting notes",
    generateSlug: "generate-meeting-notes",
    dbField: "meetingNotes",
    settingsField: "meeting_notes_prompts",
    settingsDefaultsField: "meeting_notes_prompts_defaults",
    resetFlag: "reset_meeting_notes_prompts",
    settingKeys: MEETING_PROMPT_SETTING_KEYS,
    defaultPrompts: DEFAULT_MEETING_NOTES_PROMPTS,
    placeholder: "Write or paste meeting notes here… or generate them from the transcript",
    downloadPrefix: "meeting-notes",
    notesFieldHint:
      "Used for each transcript window. Placeholders: {{chunk}}, {{chunk_title}}, {{chunk_index}}, {{chunk_count}}",
    summarizeFieldHint: "Used to merge all chunk notes. Placeholder: {{chunk_notes}}",
    pipelineHint: "Sliding-window chunks → per-chunk meeting notes → master meeting minutes",
  },
  points: {
    kind: "points",
    label: "List all points",
    generateButtonLabel: "Generate list of points",
    generateSlug: "generate-key-points",
    dbField: "keyPoints",
    settingsField: "key_points_prompts",
    settingsDefaultsField: "key_points_prompts_defaults",
    resetFlag: "reset_key_points_prompts",
    settingKeys: POINTS_PROMPT_SETTING_KEYS,
    defaultPrompts: DEFAULT_POINTS_PROMPTS,
    placeholder: "Write or paste points here… or generate them from the transcript",
    downloadPrefix: "key-points",
    notesFieldHint:
      "Used for each transcript window. Placeholders: {{chunk}}, {{chunk_title}}, {{chunk_index}}, {{chunk_count}}",
    summarizeFieldHint: "Used to merge all chunk point-lists. Placeholder: {{chunk_notes}}",
    pipelineHint: "Sliding-window chunks → per-chunk point lists → deduped master list",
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
