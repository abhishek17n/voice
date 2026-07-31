import { NextRequest, NextResponse } from "next/server";
import { unlink } from "fs/promises";
import path from "path";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

const RECORDINGS_PATH = process.env.RECORDINGS_PATH ?? "/recordings";

export async function GET(
  _req: NextRequest,
  { params }: { params: { id: string } }
) {
  const recording = await prisma.recording.findUnique({
    where: { id: params.id },
  });
  if (!recording) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(recording);
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const body = await req.json();
  const allowed = [
    "title",
    "transcript",
    "studyNotes",
    "meetingNotes",
    "keyPoints",
    "structuredNotes",
    "detailedSummary",
    "shortSummary",
  ] as const;
  const data: Record<string, string> = {};
  for (const key of allowed) {
    if (key in body) data[key] = String(body[key]);
  }
  const recording = await prisma.recording.update({
    where: { id: params.id },
    data,
  });
  return NextResponse.json(recording);
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: { id: string } }
) {
  const recording = await prisma.recording.findUnique({
    where: { id: params.id },
  });
  if (!recording) return NextResponse.json({ error: "Not found" }, { status: 404 });

  await prisma.recording.delete({ where: { id: params.id } });

  try {
    await unlink(path.join(RECORDINGS_PATH, recording.filename));
  } catch {
    // file may already be gone
  }

  return new NextResponse(null, { status: 204 });
}
