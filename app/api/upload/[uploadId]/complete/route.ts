import { NextRequest, NextResponse } from "next/server";
import path from "path";
import { access } from "fs/promises";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

const RECORDINGS_PATH = process.env.RECORDINGS_PATH ?? "/recordings";

async function exists(p: string): Promise<boolean> {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

/**
 * Finalize upload and queue server-side transcription.
 * Does NOT run Whisper in the web process — the transcription-worker picks it up.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: { uploadId: string } }
) {
  const { duration, title } = (await req.json()) as {
    duration: number;
    title?: string;
  };
  const id = params.uploadId;
  const tmpPath = path.join(RECORDINGS_PATH, `${id}.tmp`);
  const mp3Path = path.join(RECORDINGS_PATH, `${id}.mp3`);

  const hasTmp = await exists(tmpPath);
  const hasMp3 = await exists(mp3Path);
  if (!hasTmp && !hasMp3) {
    return NextResponse.json(
      { error: "Upload incomplete — no audio received" },
      { status: 400 },
    );
  }

  const recording = await prisma.recording.upsert({
    where: { id },
    create: {
      id,
      duration,
      filename: `${id}.mp3`,
      status: "QUEUED",
      ...(title ? { title } : {}),
    },
    update: {
      duration,
      status: "QUEUED",
      ...(title ? { title } : {}),
    },
  });

  return NextResponse.json({ id: recording.id });
}
