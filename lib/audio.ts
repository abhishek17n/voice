import { spawn } from "child_process";
import { createReadStream } from "fs";
import { readdir } from "fs/promises";
import path from "path";

export const CHUNK_SECONDS = 600;

export function streamFile(filePath: string, start?: number, end?: number): ReadableStream {
  const nodeStream = createReadStream(filePath, start !== undefined ? { start, end } : undefined);
  return new ReadableStream({
    start(controller) {
      nodeStream.on("data", (chunk) => controller.enqueue(chunk));
      nodeStream.on("end", () => controller.close());
      nodeStream.on("error", (err) => controller.error(err));
    },
    cancel() {
      nodeStream.destroy();
    },
  });
}

export function getDuration(filePath: string): Promise<number> {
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

/** Convert any ffmpeg-readable audio to mp3 for playback storage. */
export function convertToMp3(inputPath: string, outputPath: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const ff = spawn("ffmpeg", [
      "-y",
      "-i", inputPath,
      "-vn", "-ar", "44100", "-ac", "2", "-b:a", "128k",
      outputPath,
    ], { stdio: ["ignore", "ignore", "ignore"] });
    ff.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg convert exited with code ${code}`));
    });
    ff.on("error", reject);
  });
}

function runSegmentSplit(filePath: string, outDir: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const pattern = path.join(outDir, "chunk-%05d.mp3");
    const ff = spawn("ffmpeg", [
      "-i", filePath,
      "-vn", "-ar", "44100", "-ac", "2", "-b:a", "128k",
      "-f", "segment",
      "-segment_time", String(CHUNK_SECONDS),
      "-reset_timestamps", "1",
      pattern,
    ], { stdio: ["ignore", "ignore", "ignore"] });
    ff.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg segment exited with code ${code}`));
    });
    ff.on("error", reject);
  });
}

export function extractSegment(
  filePath: string,
  outPath: string,
  startSec: number,
  durationSec: number
): Promise<void> {
  return new Promise((resolve, reject) => {
    const ff = spawn("ffmpeg", [
      "-ss", String(startSec),
      "-t", String(durationSec),
      "-i", filePath,
      "-vn", "-ar", "44100", "-ac", "2", "-b:a", "128k",
      outPath,
    ], { stdio: ["ignore", "ignore", "ignore"] });
    ff.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg segment extract exited with code ${code}`));
    });
    ff.on("error", reject);
  });
}

export async function splitIntoChunks(filePath: string, outDir: string): Promise<string[]> {
  await runSegmentSplit(filePath, outDir);

  const files = await readdir(outDir);
  const candidates = files
    .filter((f) => f.startsWith("chunk-") && f.endsWith(".mp3"))
    .sort()
    .map((f) => path.join(outDir, f));

  // When the source duration isn't an exact multiple of CHUNK_SECONDS, ffmpeg's
  // segment muxer can leave a truncated trailing file with less than one full
  // mp3 frame — unreadable by ffprobe/Whisper. Drop any chunk that fails to
  // decode instead of failing the whole transcription over a fraction of a second.
  const valid: string[] = [];
  for (const chunk of candidates) {
    try {
      await getDuration(chunk);
      valid.push(chunk);
    } catch (err) {
      console.error(`Dropping unreadable chunk ${chunk}:`, err);
    }
  }
  return valid;
}
