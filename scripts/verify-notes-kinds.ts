/**
 * Offline verification for notes-kind differentiation (no Ollama).
 * Three products: Study notes | Meeting minutes | List of actions
 * Run: npx tsx scripts/verify-notes-kinds.ts
 */
import {
  NOTES_KIND_CONFIGS,
  NOTES_KIND_LIST,
  MEETING_DOCUMENT_LAYOUT,
  ACTIONS_DOCUMENT_LAYOUT,
} from "../lib/notes-kinds";
import {
  assembleNotesDocument,
  assembleStudyNotesDocument,
  STUDY_DOCUMENT_LAYOUT,
  applyPromptTemplate,
} from "../lib/study-notes-prompts";
import { readFileSync } from "fs";
import { join } from "path";

let failed = 0;
function assert(cond: unknown, msg: string) {
  if (!cond) {
    console.error("FAIL:", msg);
    failed++;
  } else {
    console.log("OK:", msg);
  }
}

const study = NOTES_KIND_CONFIGS.study;
const meeting = NOTES_KIND_CONFIGS.meeting;
const actions = NOTES_KIND_CONFIGS.actions;

assert(
  NOTES_KIND_LIST.join(",") ===
    "study,meeting,actions,structured,detailed,short",
  "kind list order"
);

const structured = NOTES_KIND_CONFIGS.structured;

assert(study.pipeline.mode === "study-guide", "study mode");
assert(meeting.pipeline.mode === "meeting-minutes", "meeting mode");
assert(actions.pipeline.mode === "action-list", "actions mode");
assert(structured.pipeline.mode === "structured-outline", "structured mode");

assert(study.pipeline.skipSummarizeWhenSingleChunk === false, "study always summarizes");
assert(meeting.pipeline.skipSummarizeWhenSingleChunk === false, "meeting always consolidates");
assert(actions.pipeline.skipSummarizeWhenSingleChunk === true, "actions skips single-chunk summarize");
assert(
  structured.pipeline.skipSummarizeWhenSingleChunk === true,
  "structured skips single-chunk summarize"
);

assert(study.label === "Study notes", "study label");
assert(meeting.label === "Meeting minutes", "meeting label");
assert(actions.label === "List of actions", "actions label");
assert(structured.label === "Structured", "structured label");
const detailed = NOTES_KIND_CONFIGS.detailed;
assert(detailed.label === "Detailed summary", "detailed label");
assert(detailed.pipeline.mode === "detailed-summary", "detailed mode");
assert(
  detailed.pipeline.documentLayout.includePerChunkAppendix === false,
  "detailed omits per-chunk appendix"
);
assert(
  /detailed summary/i.test(detailed.defaultPrompts.notes),
  "detailed notes prompt"
);
assert(
  /Do not over-summarize/i.test(detailed.defaultPrompts.notes),
  "detailed keeps depth"
);
assert(
  /hierarchical structure/i.test(structured.defaultPrompts.system) ||
    /hierarchical/i.test(structured.defaultPrompts.notes),
  "structured prompt is hierarchical rewrite"
);
assert(
  /do not summarize aggressively/i.test(structured.defaultPrompts.notes),
  "structured preserves detail"
);

assert(study.pipeline.documentLayout.formatId === "study-guide-v2", "study format id");
assert(meeting.pipeline.documentLayout.formatId === "meeting-minutes-v4", "meeting format id");
assert(
  meeting.pipeline.documentLayout.includePerChunkAppendix === false,
  "meeting omits per-chunk appendix"
);
assert(
  (meeting.pipeline.chunkOptions?.targetChars ?? 0) >= 10_000,
  "meeting uses larger windows"
);
assert(
  /Meeting Minutes Generator/i.test(meeting.defaultPrompts.system),
  "meeting uses Meeting Minutes Generator system prompt"
);
assert(
  /Action Items/i.test(meeting.defaultPrompts.summarize) &&
    /table/i.test(meeting.defaultPrompts.summarize),
  "meeting master requires action items table"
);
assert(actions.pipeline.documentLayout.formatId === "action-list-v3", "actions format id");
assert(
  actions.pipeline.documentLayout.includePerChunkAppendix === false,
  "actions omits per-chunk appendix"
);

const formats = new Set(
  NOTES_KIND_LIST.map((k) => NOTES_KIND_CONFIGS[k].pipeline.documentLayout.formatId)
);
assert(formats.size === NOTES_KIND_LIST.length, "distinct formatIds per kind");

const systems = NOTES_KIND_LIST.map((k) => NOTES_KIND_CONFIGS[k].defaultPrompts.system);
assert(new Set(systems).size === NOTES_KIND_LIST.length, "distinct system prompts per kind");

// Cross-product hard bans
assert(/Meeting minutes/i.test(study.defaultPrompts.system), "study mentions meeting product ban");
assert(/List of actions/i.test(study.defaultPrompts.system), "study mentions actions product ban");
assert(
  /study notes/i.test(meeting.defaultPrompts.system) ||
    /tutorials/i.test(meeting.defaultPrompts.system),
  "meeting bans study product"
);
assert(
  /action-only/i.test(meeting.defaultPrompts.system) ||
    /bare action/i.test(meeting.defaultPrompts.system),
  "meeting bans actions-only product"
);
assert(/Study notes/i.test(actions.defaultPrompts.system), "actions bans study product");
assert(/Meeting minutes/i.test(actions.defaultPrompts.system), "actions bans minutes product");

assert(/Master study guide/i.test(study.defaultPrompts.summarize), "study master title");
assert(
  /Meeting Minutes/i.test(meeting.defaultPrompts.summarize) ||
    /Master meeting minutes/i.test(meeting.defaultPrompts.summarize),
  "meeting master title"
);
assert(
  /ONE clean, actionable numbered list/i.test(actions.defaultPrompts.summarize) ||
    /No clear action items found/i.test(actions.defaultPrompts.summarize),
  "actions master is numbered list merge"
);

// Actions require Task/Owner/Due shape
assert(/starting with a verb/i.test(actions.defaultPrompts.notes), "actions start with verb");
assert(
  /No clear action items found/i.test(actions.defaultPrompts.notes),
  "actions empty-state message"
);
assert(/parentheses/i.test(actions.defaultPrompts.notes), "actions owner in parentheses");
// Meeting has full minutes sections
assert(/Open questions/i.test(meeting.defaultPrompts.summarize), "meeting has open questions");
assert(/Decisions/i.test(meeting.defaultPrompts.summarize), "meeting has decisions");
// Study has glossary/practice
assert(/Glossary/i.test(study.defaultPrompts.summarize), "study has glossary");
assert(/Practice questions/i.test(study.defaultPrompts.summarize), "study has practice questions");

for (const kind of NOTES_KIND_LIST) {
  const p = NOTES_KIND_CONFIGS[kind].defaultPrompts;
  assert(p.notes.includes("{{chunk}}"), `${kind} notes has {{chunk}}`);
  assert(p.notes.includes("{{chunk_index}}"), `${kind} notes has {{chunk_index}}`);
  assert(p.summarize.includes("{{chunk_notes}}"), `${kind} summarize has {{chunk_notes}}`);
}

const filled = applyPromptTemplate("Chunk {{chunk_index}} of {{chunk_count}}: {{chunk}}", {
  chunk_index: "2",
  chunk_count: "5",
  chunk: "hello",
});
assert(filled === "Chunk 2 of 5: hello", "applyPromptTemplate substitution");

const chunkNotes = [
  { index: 1, title: 'Intro "A"', html: "<h2>Chunk 1: Intro</h2><p>depth</p>" },
  { index: 2, title: "Part B", html: "<h2>Chunk 2: Part B</h2><ul><li>x</li></ul>" },
];

const studyDoc = assembleNotesDocument({
  masterHtml: "<h2>Master study guide</h2><p>overview</p>",
  chunkNotes,
  layout: STUDY_DOCUMENT_LAYOUT,
});
assert(studyDoc.includes('data-format="study-guide-v2"'), "study doc format");
assert(studyDoc.includes("Window-by-window study notes"), "study appendix heading");

const meetingDoc = assembleNotesDocument({
  masterHtml: "<h2>Master meeting minutes</h2><h2>Decisions</h2><p>None</p>",
  chunkNotes,
  layout: MEETING_DOCUMENT_LAYOUT,
});
assert(meetingDoc.includes("meeting-minutes-v4"), "meeting format");
assert(!meetingDoc.includes("Segment extracts"), "meeting has no chunk appendix heading");
assert(!meetingDoc.includes("data-chunk-index"), "meeting master-only (no chunk articles)");

const actionsDoc = assembleNotesDocument({
  masterHtml:
    "<ol><li>Write API contract (Alice) by Friday</li><li>Set up staging (Bob) next Monday</li></ol>",
  chunkNotes,
  layout: ACTIONS_DOCUMENT_LAYOUT,
});
assert(actionsDoc.includes("action-list-v3"), "actions format");
assert(!actionsDoc.includes("Actions by window"), "actions has no chunk appendix heading");
assert(!actionsDoc.includes("data-chunk-index"), "actions master-only (no chunk articles)");
assert(actionsDoc.includes("master-action-list"), "actions master role");
assert(actionsDoc.includes("<ol>"), "actions uses ordered list");

const legacy = assembleStudyNotesDocument({
  masterHtml: "<h2>Master study guide</h2>",
  chunkNotes: [{ index: 1, title: "T", html: "<p>x</p>" }],
});
assert(legacy.includes("study-guide-v2"), "legacy assemble uses study layout");

assert(study.generateSlug === "generate-study-notes", "study slug");
assert(meeting.generateSlug === "generate-meeting-notes", "meeting slug");
assert(actions.generateSlug === "generate-key-points", "actions slug (legacy route)");
assert(actions.dbField === "keyPoints", "actions stored in keyPoints column");
assert(structured.generateSlug === "generate-structured-notes", "structured slug");
assert(structured.dbField === "structuredNotes", "structured db field");
assert(
  structured.pipeline.documentLayout.includePerChunkAppendix === false,
  "structured master-only"
);
assert(detailed.generateSlug === "generate-detailed-summary", "detailed slug");
assert(detailed.dbField === "detailedSummary", "detailed db field");
const shortKind = NOTES_KIND_CONFIGS.short;
assert(shortKind.label === "Short summary", "short label");
assert(shortKind.pipeline.mode === "short-summary", "short mode");
assert(
  shortKind.pipeline.documentLayout.includePerChunkAppendix === false,
  "short omits per-chunk appendix"
);
assert(shortKind.generateSlug === "generate-short-summary", "short slug");
assert(shortKind.dbField === "shortSummary", "short db field");
assert(
  /short and concise summary/i.test(shortKind.defaultPrompts.notes),
  "short notes prompt"
);
assert(
  /4 to 8 sentences/i.test(shortKind.defaultPrompts.notes),
  "short keeps brief target"
);

assert(
  study.defaultPrompts.notes !== meeting.defaultPrompts.notes &&
    meeting.defaultPrompts.notes !== actions.defaultPrompts.notes,
  "notes prompts differ across kinds"
);

function promoteSingleChunkToMaster(
  chunkHtml: string,
  mode: "study-guide" | "meeting-minutes" | "action-list"
): string {
  const masterTitle =
    mode === "meeting-minutes"
      ? "Master meeting minutes"
      : mode === "action-list"
        ? "List of actions"
        : "Master study guide";
  if (/<h2[^>]*>\s*Chunk\s+\d+/i.test(chunkHtml)) {
    return chunkHtml.replace(
      /<h2([^>]*)>\s*Chunk\s+\d+\s*:[^<]*<\/h2>/i,
      `<h2$1>${masterTitle}</h2>`
    );
  }
  return `<h2>${masterTitle}</h2>\n${chunkHtml}`;
}

const promoted = promoteSingleChunkToMaster(
  "<h2>Chunk 1: Kickoff</h2><ul><li>task</li></ul>",
  "meeting-minutes"
);
assert(promoted.includes("Master meeting minutes"), "promote retitles chunk heading");
assert(!promoted.includes("Chunk 1"), "promote removes Chunk 1");

const promotedActions = promoteSingleChunkToMaster(
  "<ol><li>Send survey (Carol)</li></ol>",
  "action-list"
);
assert(
  promotedActions.includes("<ol>") && !promotedActions.includes("Chunk"),
  "promote keeps action list without chunk labels"
);

const root = join(__dirname, "..");
for (const slug of [
  "generate-study-notes",
  "generate-meeting-notes",
  "generate-key-points",
  "generate-structured-notes",
  "generate-detailed-summary",
  "generate-short-summary",
]) {
  const src = readFileSync(
    join(root, `app/api/recordings/[id]/${slug}/route.ts`),
    "utf8"
  );
  assert(src.includes("CONFIG.pipeline"), `${slug} passes CONFIG.pipeline`);
  assert(src.includes("generateNotesFromTranscript"), `${slug} uses generateNotesFromTranscript`);
}

const keyPointsRoute = readFileSync(
  join(root, "app/api/recordings/[id]/generate-key-points/route.ts"),
  "utf8"
);
assert(keyPointsRoute.includes("NOTES_KIND_CONFIGS.actions"), "route uses actions config");

const ollamaSrc = readFileSync(join(root, "lib/ollama.ts"), "utf8");
assert(ollamaSrc.includes("action-list"), "ollama knows action-list mode");
assert(ollamaSrc.includes("action-list"), "ollama handles action-list mode");

const editorSrc = readFileSync(join(root, "components/NotesEditor.tsx"), "utf8");
assert(editorSrc.includes("pipelineHint"), "editor uses pipelineHint for generate title");
assert(!editorSrc.includes("Edit prompts"), "editor has no Edit prompts UI");
assert(!editorSrc.includes("savePrompts"), "editor has no save prompts");
assert(!editorSrc.includes("showPrompts"), "editor has no prompts panel state");

const tabsSrc = readFileSync(join(root, "components/NotesTabs.tsx"), "utf8");
assert(tabsSrc.includes('"actions"'), "tabs include actions tab");
assert(tabsSrc.includes("NOTES_KIND_CONFIGS.actions"), "tabs wire actions config");
assert(tabsSrc.includes('"structured"'), "tabs include structured tab");
assert(tabsSrc.includes("NOTES_KIND_CONFIGS.structured"), "tabs wire structured config");
assert(tabsSrc.includes('"detailed"'), "tabs include detailed tab");
assert(tabsSrc.includes("NOTES_KIND_CONFIGS.detailed"), "tabs wire detailed config");
assert(tabsSrc.includes('"short"'), "tabs include short tab");
assert(tabsSrc.includes("NOTES_KIND_CONFIGS.short"), "tabs wire short config");
assert(!tabsSrc.includes("NOTES_KIND_CONFIGS.points"), "tabs no longer use points");

console.log("\n" + (failed === 0 ? "ALL CHECKS PASSED" : `${failed} CHECK(S) FAILED`));
process.exit(failed === 0 ? 0 : 1);
