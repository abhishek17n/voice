import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

/**
 * Re-queue transcription on the server-side worker.
 * Safe if the browser closes immediately after.
 */
export async function POST(
  _req: NextRequest,
  { params }: { params: { id: string } }
) {
  const recording = await prisma.recording.findUnique({ where: { id: params.id } });
  if (!recording) return NextResponse.json({ error: "Not found" }, { status: 404 });

  if (recording.status === "QUEUED" || recording.status === "PROCESSING") {
    return NextResponse.json({ ok: true, status: recording.status });
  }

  await prisma.recording.update({
    where: { id: recording.id },
    data: { status: "QUEUED" },
  });

  return NextResponse.json({ ok: true, status: "QUEUED" });
}
