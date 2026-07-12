import { NextRequest, NextResponse } from "next/server";
import { unlink } from "fs/promises";
import { spawn } from "child_process";
import path from "path";
import { prisma, updateRecordingIfExists } from "@/lib/db";
import { transcribeRecording } from "@/lib/transcribe";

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

export async function POST(
  req: NextRequest,
  { params }: { params: { uploadId: string } }
) {
  const { duration, title } = await req.json() as { duration: number; title?: string };
  const id = params.uploadId;
  const tmpPath = path.join(RECORDINGS_PATH, `${id}.tmp`);
  const mp3Path = path.join(RECORDINGS_PATH, `${id}.mp3`);

  const recording = await prisma.recording.upsert({
    where: { id },
    create: { id, duration, filename: `${id}.mp3`, status: "PROCESSING", ...(title ? { title } : {}) },
    update: { duration, status: "PROCESSING", ...(title ? { title } : {}) },
  });

  void (async () => {
    try {
      // ffmpeg detects format from magic bytes — works for webm, mp4, any input
      await convertToMp3(tmpPath, mp3Path);
      await transcribeRecording(id, tmpPath, duration);
    } catch (err) {
      console.error(`MP3 conversion failed for ${id}:`, err);
      await updateRecordingIfExists(id, { status: "FAILED" });
    } finally {
      await unlink(tmpPath).catch(() => {});
    }
  })();

  return NextResponse.json({ id: recording.id });
}
