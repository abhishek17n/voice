import { NextRequest, NextResponse } from "next/server";
import { readFile } from "fs/promises";
import path from "path";
import { existsSync } from "fs";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

const RECORDINGS_PATH = process.env.RECORDINGS_PATH ?? "/recordings";

export async function GET(
  _req: NextRequest,
  { params }: { params: { id: string } }
) {
  const recording = await prisma.recording.findUnique({
    where: { id: params.id },
    select: { filename: true, title: true, createdAt: true },
  });
  if (!recording) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const filePath = path.join(RECORDINGS_PATH, recording.filename);
  if (!existsSync(filePath)) {
    return NextResponse.json({ error: "Audio file missing" }, { status: 404 });
  }

  const name = recording.title || recording.createdAt.toISOString().slice(0, 10);
  const buffer = await readFile(filePath);

  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "audio/mpeg",
      "Content-Disposition": `attachment; filename="${name}.mp3"`,
      "Content-Length": String(buffer.length),
    },
  });
}
