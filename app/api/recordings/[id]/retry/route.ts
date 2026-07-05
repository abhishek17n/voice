import { NextRequest, NextResponse } from "next/server";
import path from "path";
import { prisma } from "@/lib/db";
import { transcribeRecording } from "@/lib/transcribe";

export const dynamic = "force-dynamic";

const RECORDINGS_PATH = process.env.RECORDINGS_PATH ?? "/recordings";

export async function POST(
  _req: NextRequest,
  { params }: { params: { id: string } }
) {
  const recording = await prisma.recording.findUnique({ where: { id: params.id } });
  if (!recording) return NextResponse.json({ error: "Not found" }, { status: 404 });

  await prisma.recording.update({ where: { id: recording.id }, data: { status: "PROCESSING" } });

  const filePath = path.join(RECORDINGS_PATH, recording.filename);
  void transcribeRecording(recording.id, filePath, recording.duration);

  return NextResponse.json({ ok: true });
}
