import { NextRequest, NextResponse } from "next/server";
import { writeFile } from "fs/promises";
import { spawn } from "child_process";
import path from "path";
import { randomUUID } from "crypto";
import { prisma } from "@/lib/db";
import { transcribeRecording } from "@/lib/transcribe";

export const dynamic = "force-dynamic";

const RECORDINGS_PATH = process.env.RECORDINGS_PATH ?? "/recordings";

function getDuration(filePath: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const ff = spawn("ffprobe", [
      "-v", "error",
      "-show_entries", "format=duration",
      "-of", "default=noprint_wrappers=1:nokey=1",
      filePath,
    ], { stdio: ["ignore", "pipe", "ignore"] });
    let out = "";
    ff.stdout.on("data", (d) => (out += d));
    ff.on("close", (code) => {
      if (code === 0) resolve(Math.round(parseFloat(out) || 0));
      else reject(new Error(`ffprobe exited with code ${code}`));
    });
    ff.on("error", reject);
  });
}

export async function POST(req: NextRequest) {
  const form = await req.formData();
  const file = form.get("file") as File | null;

  if (!file) {
    return NextResponse.json({ error: "No file" }, { status: 400 });
  }

  const originalName = file.name || "upload.mp3";
  const ext = path.extname(originalName).toLowerCase();
  if (ext !== ".mp3") {
    return NextResponse.json({ error: "Only MP3 files are supported" }, { status: 400 });
  }

  const title = path.basename(originalName, ext);
  const id = randomUUID();
  const mp3Path = path.join(RECORDINGS_PATH, `${id}.mp3`);

  await writeFile(mp3Path, Buffer.from(await file.arrayBuffer()));

  let duration = 0;
  try {
    duration = await getDuration(mp3Path);
  } catch (err) {
    console.error(`Failed to read duration for ${id}:`, err);
  }

  const recording = await prisma.recording.create({
    data: { id, title, duration, filename: `${id}.mp3`, status: "PROCESSING" },
  });

  void transcribeRecording(id, mp3Path, duration);

  return NextResponse.json({ id: recording.id });
}
