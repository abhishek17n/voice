import path from "path";
import { mkdir, rm } from "fs/promises";
import { prisma, updateRecordingIfExists } from "@/lib/db";
import { transcribeByPathStreaming } from "@/lib/whisper";
import { splitIntoChunks, CHUNK_SECONDS, getDuration } from "@/lib/audio";

const RECORDINGS_PATH = process.env.RECORDINGS_PATH ?? "/recordings";

function parseBeamSize(value: string | undefined): number {
  const n = parseInt(value ?? "5", 10);
  if (!Number.isFinite(n) || n < 1) return 5;
  return Math.min(n, 10);
}

export async function transcribeRecording(id: string, filePath: string, duration: number) {
  try {
    const settings = await prisma.setting.findMany({
      where: { key: { in: ["whisper_model", "whisper_language", "whisper_beam_size"] } },
    });
    const map = Object.fromEntries(settings.map((s) => [s.key, s.value]));
    const modelName = map.whisper_model ?? "medium";
    const language = map.whisper_language ?? "en";
    const beamSize = parseBeamSize(map.whisper_beam_size);

    let transcript = "";
    let count = 0;

    async function appendSegments(p: string) {
      for await (const segment of transcribeByPathStreaming(p, { modelName, language, beamSize })) {
        transcript += (transcript ? " " : "") + segment;
        count++;
        if (count % 10 === 0) {
          await updateRecordingIfExists(id, { transcript });
        }
      }
    }

    let realDuration = duration;
    try {
      realDuration = await getDuration(filePath);
    } catch (err) {
      console.error(`ffprobe duration check failed for ${id}, falling back to reported duration:`, err);
    }

    if (realDuration > CHUNK_SECONDS) {
      const chunkDir = path.join(RECORDINGS_PATH, ".chunks", id);
      await mkdir(chunkDir, { recursive: true });
      try {
        const chunks = await splitIntoChunks(filePath, chunkDir);
        for (const chunk of chunks) {
          await appendSegments(chunk);
        }
      } finally {
        await rm(chunkDir, { recursive: true, force: true });
      }
    } else {
      await appendSegments(filePath);
    }

    await updateRecordingIfExists(id, { transcript, status: "DONE" });
  } catch (err) {
    console.error(`Transcription failed for ${id}:`, err);
    await updateRecordingIfExists(id, { status: "FAILED" });
  }
}
