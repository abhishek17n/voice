import { NextRequest, NextResponse } from "next/server";
import { writeFile, readFile, unlink } from "fs/promises";
import { spawn } from "child_process";
import path from "path";
import { randomUUID } from "crypto";
import { prisma } from "@/lib/db";
import { transcribeAudio } from "@/lib/whisper";

export const dynamic = "force-dynamic";

const RECORDINGS_PATH = process.env.RECORDINGS_PATH ?? "/recordings";

function convertToMp3(inputPath: string, outputPath: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const ff = spawn("ffmpeg", [
      "-i", inputPath,
      "-vn", "-ar", "44100", "-ac", "2", "-b:a", "128k",
      outputPath,
    ], { stdio: ["ignore", "ignore", "ignore"] });
    ff.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg exited with code ${code}`));
    });
    ff.on("error", reject);
  });
}

export async function POST(req: NextRequest) {
  const form = await req.formData();
  const audio = form.get("audio") as File | null;
  const durationRaw = form.get("duration") as string | null;

  if (!audio) {
    return NextResponse.json({ error: "No audio file" }, { status: 400 });
  }

  const duration = Math.round(Number(durationRaw) || 0);
  const id = randomUUID();
  const webmPath = path.join(RECORDINGS_PATH, `${id}.webm`);
  const mp3Path = path.join(RECORDINGS_PATH, `${id}.mp3`);

  await writeFile(webmPath, Buffer.from(await audio.arrayBuffer()));
  await convertToMp3(webmPath, mp3Path);
  await unlink(webmPath);

  const recording = await prisma.recording.create({
    data: { id, duration, filename: `${id}.mp3`, status: "PROCESSING" },
  });

  void runTranscription(id, mp3Path);

  return NextResponse.json({ id: recording.id });
}

async function runTranscription(id: string, filePath: string) {
  try {
    const buffer = await readFile(filePath);
    const transcript = await transcribeAudio(buffer, path.basename(filePath));
    await prisma.recording.update({
      where: { id },
      data: { transcript, status: "DONE" },
    });
  } catch (err) {
    console.error(`Transcription failed for ${id}:`, err);
    await prisma.recording.update({
      where: { id },
      data: { status: "FAILED" },
    });
  }
}
