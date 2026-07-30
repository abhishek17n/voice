import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import {
  generateNotesFromTranscript,
  OllamaConfigError,
  OllamaRequestError,
  type OllamaProvider,
} from "@/lib/ollama";
import {
  NOTES_KIND_CONFIGS,
  promptsFromSettingsMapForKind,
  validatePromptsPatchForKind,
  type NotesPrompts,
} from "@/lib/notes-kinds";

export const dynamic = "force-dynamic";
export const maxDuration = 600;

const CONFIG = NOTES_KIND_CONFIGS.actions;
const PROVIDERS = new Set<OllamaProvider>(["cloud", "gcp"]);

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  let body: {
    provider?: string;
    prompts?: Partial<NotesPrompts>;
  } = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const provider = body.provider as OllamaProvider | undefined;
  if (!provider || !PROVIDERS.has(provider)) {
    return NextResponse.json(
      { error: 'provider must be "cloud" or "gcp"' },
      { status: 400 }
    );
  }

  const recording = await prisma.recording.findUnique({
    where: { id: params.id },
  });
  if (!recording) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const transcript = recording.transcript?.trim();
  if (!transcript) {
    return NextResponse.json(
      {
        error:
          "No transcript available yet. Wait for transcription to finish, then try again.",
      },
      { status: 400 }
    );
  }

  const settingKeys = Object.values(CONFIG.settingKeys);
  const settingsRows = await prisma.setting.findMany({
    where: { key: { in: settingKeys } },
  });
  const settingsMap = Object.fromEntries(
    settingsRows.map((s) => [s.key, s.value])
  );
  let prompts = promptsFromSettingsMapForKind(settingsMap, CONFIG);

  // Optional one-off overrides from the editor (not persisted unless saved via settings).
  if (body.prompts && typeof body.prompts === "object") {
    const result = validatePromptsPatchForKind(
      body.prompts as Record<string, unknown>,
      CONFIG
    );
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }
    prompts = { ...prompts, ...result.patch };
  }

  try {
    const { html, model, chunkCount } = await generateNotesFromTranscript(
      provider,
      transcript,
      prompts,
      CONFIG.pipeline
    );

    const updated = await prisma.recording.update({
      where: { id: params.id },
      data: { [CONFIG.dbField]: html },
    });

    return NextResponse.json({
      keyPoints: updated.keyPoints,
      model,
      provider,
      chunkCount,
    });
  } catch (err) {
    if (err instanceof OllamaConfigError) {
      return NextResponse.json({ error: err.message }, { status: 503 });
    }
    if (err instanceof OllamaRequestError) {
      return NextResponse.json(
        { error: err.message },
        { status: err.status }
      );
    }
    console.error("generate-key-points (list of actions) failed:", err);
    return NextResponse.json(
      { error: "Failed to generate list of actions" },
      { status: 500 }
    );
  }
}
