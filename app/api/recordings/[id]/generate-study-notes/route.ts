import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import {
  generateNotesFromTranscript,
  OllamaConfigError,
  OllamaRequestError,
  type OllamaProvider,
} from "@/lib/ollama";
import { NOTES_KIND_CONFIGS } from "@/lib/notes-kinds";

export const dynamic = "force-dynamic";
export const maxDuration = 600;

const CONFIG = NOTES_KIND_CONFIGS.study;
const PROVIDERS = new Set<OllamaProvider>(["cloud", "gcp"]);

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  let body: { provider?: string } = {};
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

  try {
    const { html, model, chunkCount } = await generateNotesFromTranscript(
      provider,
      transcript,
      CONFIG.defaultPrompts,
      CONFIG.pipeline
    );

    const updated = await prisma.recording.update({
      where: { id: params.id },
      data: { studyNotes: html },
    });

    return NextResponse.json({
      studyNotes: updated.studyNotes,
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
    console.error("generate-study-notes failed:", err);
    return NextResponse.json(
      { error: "Failed to generate study notes" },
      { status: 500 }
    );
  }
}
