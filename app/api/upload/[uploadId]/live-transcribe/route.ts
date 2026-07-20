import { NextRequest, NextResponse } from "next/server";
import { mkdir, unlink } from "fs/promises";
import { randomUUID } from "crypto";
import path from "path";
import { prisma, updateRecordingIfExists } from "@/lib/db";
import { transcribeByPath } from "@/lib/whisper";
import { extractSegment } from "@/lib/audio";

export const dynamic = "force-dynamic";

const RECORDINGS_PATH = process.env.RECORDINGS_PATH ?? "/recordings";
const MAX_WINDOW_SECONDS = 300;

export async function POST(
  req: NextRequest,
  { params }: { params: { uploadId: string } }
) {
  const { from, to } = (await req.json()) as { from: number; to: number };
  const id = params.uploadId;

  if (
    typeof from !== "number" || typeof to !== "number" ||
    !Number.isFinite(from) || !Number.isFinite(to) ||
    from < 0 || to <= from || to - from > MAX_WINDOW_SECONDS
  ) {
    return NextResponse.json({ error: "Invalid window" }, { status: 400 });
  }

  const tmpPath = path.join(RECORDINGS_PATH, `${id}.tmp`);
  const liveDir = path.join(RECORDINGS_PATH, ".live");
  const segmentPath = path.join(liveDir, `${id}-${randomUUID()}.mp3`);

  try {
    const settings = await prisma.setting.findMany({
      where: { key: { in: ["whisper_model", "whisper_language", "whisper_beam_size"] } },
    });
    const map = Object.fromEntries(settings.map((s) => [s.key, s.value]));
    const modelName = map.whisper_model ?? "medium";
    const language = map.whisper_language ?? "en";
    const beamParsed = parseInt(map.whisper_beam_size ?? "5", 10);
    const beamSize = Number.isFinite(beamParsed) && beamParsed >= 1 ? Math.min(beamParsed, 10) : 5;

    await mkdir(liveDir, { recursive: true });
    await extractSegment(tmpPath, segmentPath, from, to - from);

    const text = (await transcribeByPath(segmentPath, { modelName, language, beamSize })).trim();

    if (text) {
      const current = await prisma.recording.findUnique({ where: { id }, select: { transcript: true } });
      const transcript = (current?.transcript ? current.transcript + " " : "") + text;
      await updateRecordingIfExists(id, { transcript });
    }

    return NextResponse.json({ text });
  } catch (err) {
    console.error(`Live transcribe failed for ${id} [${from}-${to}]:`, err);
    return NextResponse.json({ error: "Live transcribe failed" }, { status: 500 });
  } finally {
    await unlink(segmentPath).catch(() => {});
  }
}
