import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { CHUNKING_METHOD_DESCRIPTION } from "@/lib/study-notes-prompts";
import {
  NOTES_KIND_CONFIGS,
  NOTES_KIND_LIST,
  promptsFromSettingsMapForKind,
  validatePromptsPatchForKind,
  type NotesPrompts,
} from "@/lib/notes-kinds";

export const dynamic = "force-dynamic";

const ALLOWED_MODELS = ["base", "small", "medium"];
const ALLOWED_LANGUAGES = ["auto", "en", "hi", "es", "fr", "de", "pt", "zh", "ja", "ar"];
const ALLOWED_BEAM_SIZES = ["1", "3", "5"];

export async function GET() {
  const settings = await prisma.setting.findMany();
  const map = Object.fromEntries(settings.map((s) => [s.key, s.value]));

  const notesFields: Record<string, NotesPrompts> = {};
  for (const kind of NOTES_KIND_LIST) {
    const config = NOTES_KIND_CONFIGS[kind];
    notesFields[config.settingsField] = promptsFromSettingsMapForKind(map, config);
    notesFields[config.settingsDefaultsField] = config.defaultPrompts;
  }

  return NextResponse.json({
    whisper_model: map.whisper_model ?? "medium",
    whisper_language: map.whisper_language ?? "en",
    whisper_beam_size: map.whisper_beam_size ?? "5",
    notes_chunking: CHUNKING_METHOD_DESCRIPTION,
    // Legacy field name, kept so older clients don't break.
    study_notes_chunking: CHUNKING_METHOD_DESCRIPTION,
    ...notesFields,
  });
}

export async function POST(req: NextRequest) {
  const body = (await req.json()) as Record<string, unknown>;

  if (body.whisper_model !== undefined) {
    const value = String(body.whisper_model);
    if (!ALLOWED_MODELS.includes(value)) {
      return NextResponse.json({ error: "Invalid model" }, { status: 400 });
    }
    await prisma.setting.upsert({
      where: { key: "whisper_model" },
      update: { value },
      create: { key: "whisper_model", value },
    });
  }

  if (body.whisper_language !== undefined) {
    const value = String(body.whisper_language);
    if (!ALLOWED_LANGUAGES.includes(value)) {
      return NextResponse.json({ error: "Invalid language" }, { status: 400 });
    }
    await prisma.setting.upsert({
      where: { key: "whisper_language" },
      update: { value },
      create: { key: "whisper_language", value },
    });
  }

  if (body.whisper_beam_size !== undefined) {
    const value = String(body.whisper_beam_size);
    if (!ALLOWED_BEAM_SIZES.includes(value)) {
      return NextResponse.json({ error: "Invalid beam size" }, { status: 400 });
    }
    await prisma.setting.upsert({
      where: { key: "whisper_beam_size" },
      update: { value },
      create: { key: "whisper_beam_size", value },
    });
  }

  // Nested object per kind: { study_notes_prompts: { system, notes, summarize } },
  // { meeting_notes_prompts: {...} }, { action_list_prompts: {...} }.
  // (Chunking is code — not a prompt — so it has no setting.)
  for (const kind of NOTES_KIND_LIST) {
    const config = NOTES_KIND_CONFIGS[kind];
    const rawPromptBody = body[config.settingsField];
    if (!rawPromptBody || typeof rawPromptBody !== "object") continue;

    const promptBody = { ...(rawPromptBody as Record<string, unknown>) };
    // Ignore legacy "chunk" LLM prompt if still present in clients.
    delete promptBody.chunk;
    if (Object.keys(promptBody).length === 0) continue;

    const result = validatePromptsPatchForKind(promptBody, config);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }
    for (const [key, value] of Object.entries(result.patch)) {
      if (value === undefined) continue;
      const settingKey =
        config.settingKeys[key as keyof typeof config.settingKeys];
      await prisma.setting.upsert({
        where: { key: settingKey },
        update: { value },
        create: { key: settingKey, value },
      });
    }
  }

  // Reset prompts to built-in defaults for whichever kind(s) were requested.
  for (const kind of NOTES_KIND_LIST) {
    const config = NOTES_KIND_CONFIGS[kind];
    if (body[config.resetFlag] !== true) continue;
    for (const settingKey of Object.values(config.settingKeys)) {
      await prisma.setting.delete({ where: { key: settingKey } }).catch(() => undefined);
    }
  }
  // Legacy chunk prompt key, no longer used for any kind.
  if (body.reset_study_notes_prompts === true) {
    await prisma.setting
      .delete({ where: { key: "study_notes_prompt_chunk" } })
      .catch(() => undefined);
  }

  return NextResponse.json({ ok: true });
}
