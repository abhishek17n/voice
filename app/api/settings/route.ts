import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import {
  CHUNKING_METHOD_DESCRIPTION,
  DEFAULT_STUDY_NOTES_PROMPTS,
  PROMPT_SETTING_KEYS,
  promptsFromSettingsMap,
  validatePromptsPatch,
  type StudyNotesPromptKey,
} from "@/lib/study-notes-prompts";

export const dynamic = "force-dynamic";

const ALLOWED_MODELS = ["base", "small", "medium"];
const ALLOWED_LANGUAGES = ["auto", "en", "hi", "es", "fr", "de", "pt", "zh", "ja", "ar"];
const ALLOWED_BEAM_SIZES = ["1", "3", "5"];

export async function GET() {
  const settings = await prisma.setting.findMany();
  const map = Object.fromEntries(settings.map((s) => [s.key, s.value]));
  const studyNotesPrompts = promptsFromSettingsMap(map);

  return NextResponse.json({
    whisper_model: map.whisper_model ?? "medium",
    whisper_language: map.whisper_language ?? "en",
    whisper_beam_size: map.whisper_beam_size ?? "5",
    study_notes_prompts: studyNotesPrompts,
    study_notes_prompts_defaults: DEFAULT_STUDY_NOTES_PROMPTS,
    study_notes_chunking: CHUNKING_METHOD_DESCRIPTION,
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

  // Nested object: { study_notes_prompts: { system, notes, summarize } }
  // or flat keys for convenience. (Chunking is code — not a prompt.)
  let promptBody: Record<string, unknown> = {};
  if (
    body.study_notes_prompts &&
    typeof body.study_notes_prompts === "object" &&
    body.study_notes_prompts !== null
  ) {
    promptBody = body.study_notes_prompts as Record<string, unknown>;
    // Ignore legacy "chunk" LLM prompt if still present in clients.
    delete promptBody.chunk;
  } else {
    for (const key of Object.keys(DEFAULT_STUDY_NOTES_PROMPTS) as StudyNotesPromptKey[]) {
      if (body[key] !== undefined) promptBody[key] = body[key];
    }
  }

  if (Object.keys(promptBody).length > 0) {
    const result = validatePromptsPatch(promptBody);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }
    for (const [key, value] of Object.entries(result.patch)) {
      if (value === undefined) continue;
      const settingKey =
        PROMPT_SETTING_KEYS[key as StudyNotesPromptKey];
      await prisma.setting.upsert({
        where: { key: settingKey },
        update: { value },
        create: { key: settingKey, value },
      });
    }
  }

  // Reset prompts to built-in defaults (+ drop legacy chunk prompt key)
  if (body.reset_study_notes_prompts === true) {
    for (const key of Object.keys(PROMPT_SETTING_KEYS) as StudyNotesPromptKey[]) {
      const settingKey = PROMPT_SETTING_KEYS[key];
      await prisma.setting
        .delete({ where: { key: settingKey } })
        .catch(() => undefined);
    }
    await prisma.setting
      .delete({ where: { key: "study_notes_prompt_chunk" } })
      .catch(() => undefined);
  }

  return NextResponse.json({ ok: true });
}
