import path from "path";
import { mkdir, rm } from "fs/promises";
import { prisma } from "@/lib/db";
import { transcribeByPathStreaming } from "@/lib/whisper";
import { splitIntoChunks, CHUNK_SECONDS, getDuration } from "@/lib/audio";

const RECORDINGS_PATH = process.env.RECORDINGS_PATH ?? "/recordings";

export async function transcribeRecording(id: string, filePath: string, duration: number) {
  try {
    const settings = await prisma.setting.findMany({
      where: { key: { in: ["whisper_model", "whisper_language"] } },
    });
    const map = Object.fromEntries(settings.map((s) => [s.key, s.value]));
    const modelName = map.whisper_model ?? "medium";
    const language = map.whisper_language ?? "en";

    let transcript = "";
    let count = 0;

    async function appendSegments(p: string) {
      for await (const segment of transcribeByPathStreaming(p, modelName, language)) {
        transcript += (transcript ? " " : "") + segment;
        count++;
        if (count % 10 === 0) {
          await prisma.recording.update({ where: { id }, data: { transcript } });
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

    await prisma.recording.update({ where: { id }, data: { transcript, status: "DONE" } });
  } catch (err) {
    console.error(`Transcription failed for ${id}:`, err);
    await prisma.recording.update({ where: { id }, data: { status: "FAILED" } });
  }
}
