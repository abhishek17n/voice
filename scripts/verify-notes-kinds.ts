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

assert(NOTES_KIND_LIST.join(",") === "study,meeting,actions", "kind list order");

assert(study.pipeline.mode === "study-guide", "study mode");
assert(meeting.pipeline.mode === "meeting-minutes", "meeting mode");
assert(actions.pipeline.mode === "action-list", "actions mode");

assert(study.pipeline.skipSummarizeWhenSingleChunk === false, "study always summarizes");
assert(meeting.pipeline.skipSummarizeWhenSingleChunk === true, "meeting skips single-chunk summarize");
assert(actions.pipeline.skipSummarizeWhenSingleChunk === true, "actions skips single-chunk summarize");

assert(study.label === "Study notes", "study label");
assert(meeting.label === "Meeting minutes", "meeting label");
assert(actions.label === "List of actions", "actions label");

assert(study.pipeline.documentLayout.formatId === "study-guide-v2", "study format id");
assert(meeting.pipeline.documentLayout.formatId === "meeting-minutes-v2", "meeting format id");
assert(actions.pipeline.documentLayout.formatId === "action-list-v2", "actions format id");

const formats = new Set(
  NOTES_KIND_LIST.map((k) => NOTES_KIND_CONFIGS[k].pipeline.documentLayout.formatId)
);
assert(formats.size === 3, "three distinct formatIds");

const systems = NOTES_KIND_LIST.map((k) => NOTES_KIND_CONFIGS[k].defaultPrompts.system);
assert(new Set(systems).size === 3, "three distinct system prompts");

// Cross-product hard bans
assert(/Meeting minutes/i.test(study.defaultPrompts.system), "study mentions meeting product ban");
assert(/List of actions/i.test(study.defaultPrompts.system), "study mentions actions product ban");
assert(/Study notes/i.test(meeting.defaultPrompts.system), "meeting bans study product");
assert(/List of actions/i.test(meeting.defaultPrompts.system), "meeting bans actions-only product");
assert(/Study notes/i.test(actions.defaultPrompts.system), "actions bans study product");
assert(/Meeting minutes/i.test(actions.defaultPrompts.system), "actions bans minutes product");

assert(/Master study guide/i.test(study.defaultPrompts.summarize), "study master title");
assert(/Master meeting minutes/i.test(meeting.defaultPrompts.summarize), "meeting master title");
assert(/List of actions/i.test(actions.defaultPrompts.summarize), "actions master title");

// Actions require Task/Owner/Due shape
assert(/Owner:/i.test(actions.defaultPrompts.notes), "actions notes require Owner");
assert(/Due:/i.test(actions.defaultPrompts.notes), "actions notes require Due");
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
assert(meetingDoc.includes("meeting-minutes-v2"), "meeting format");
assert(meetingDoc.includes("Segment extracts (source)"), "meeting appendix");

const actionsDoc = assembleNotesDocument({
  masterHtml: "<h2>List of actions</h2><ul><li><strong>Task</strong> — Owner: unassigned — Due: not specified</li></ul>",
  chunkNotes,
  layout: ACTIONS_DOCUMENT_LAYOUT,
});
assert(actionsDoc.includes("action-list-v2"), "actions format");
assert(actionsDoc.includes("Actions by window"), "actions appendix");
assert(actionsDoc.includes("master-action-list"), "actions master role");

const legacy = assembleStudyNotesDocument({
  masterHtml: "<h2>Master study guide</h2>",
  chunkNotes: [{ index: 1, title: "T", html: "<p>x</p>" }],
});
assert(legacy.includes("study-guide-v2"), "legacy assemble uses study layout");

assert(study.generateSlug === "generate-study-notes", "study slug");
assert(meeting.generateSlug === "generate-meeting-notes", "meeting slug");
assert(actions.generateSlug === "generate-key-points", "actions slug (legacy route)");
assert(actions.dbField === "keyPoints", "actions stored in keyPoints column");

const allKeys = NOTES_KIND_LIST.flatMap((k) =>
  Object.values(NOTES_KIND_CONFIGS[k].settingKeys)
);
assert(new Set(allKeys).size === allKeys.length, "setting keys unique across kinds");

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
  "<ul><li>a</li></ul>",
  "action-list"
);
assert(promotedActions.startsWith("<h2>List of actions</h2>"), "promote prefixes action list title");

const root = join(__dirname, "..");
for (const slug of [
  "generate-study-notes",
  "generate-meeting-notes",
  "generate-key-points",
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
assert(ollamaSrc.includes("List of actions"), "ollama promote title for actions");

const editorSrc = readFileSync(join(root, "components/NotesEditor.tsx"), "utf8");
assert(editorSrc.includes("pipelineHint"), "editor shows pipelineHint");
assert(editorSrc.includes("list of actions"), "editor actions system label");
assert(editorSrc.includes("Master action list"), "editor actions summarize label");

const tabsSrc = readFileSync(join(root, "components/NotesTabs.tsx"), "utf8");
assert(tabsSrc.includes('"actions"'), "tabs include actions tab");
assert(tabsSrc.includes("NOTES_KIND_CONFIGS.actions"), "tabs wire actions config");
assert(!tabsSrc.includes("NOTES_KIND_CONFIGS.points"), "tabs no longer use points");

console.log("\n" + (failed === 0 ? "ALL CHECKS PASSED" : `${failed} CHECK(S) FAILED`));
process.exit(failed === 0 ? 0 : 1);
