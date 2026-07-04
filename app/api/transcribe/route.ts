import { NextRequest, NextResponse } from "next/server";
import { writeFile } from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";
import { transcribeAudio } from "@/lib/whisper";

const RECORDINGS_PATH = process.env.RECORDINGS_PATH ?? "/recordings";

export async function POST(req: NextRequest) {
  const form = await req.formData();
  const audio = form.get("audio") as File | null;
  const durationRaw = form.get("duration") as string | null;

  if (!audio) {
    return NextResponse.json({ error: "No audio file" }, { status: 400 });
  }

  const duration = Math.round(Number(durationRaw) || 0);
  const id = randomUUID();
  const filename = `${id}.webm`;
  const filePath = path.join(RECORDINGS_PATH, filename);

  const buffer = Buffer.from(await audio.arrayBuffer());
  await writeFile(filePath, buffer);

  const recording = await prisma.recording.create({
    data: { id, duration, filename, status: "PROCESSING" },
  });

  try {
    const transcript = await transcribeAudio(buffer, filename);
    const updated = await prisma.recording.update({
      where: { id },
      data: { transcript, status: "DONE" },
    });
    return NextResponse.json(updated);
  } catch (err) {
    await prisma.recording.update({
      where: { id },
      data: { status: "FAILED" },
    });
    console.error("Transcription failed:", err);
    return NextResponse.json(recording, { status: 206 });
  }
}
