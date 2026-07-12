import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const uploadId = randomUUID();
  const body = await req.json().catch(() => ({}));

  if (body?.live) {
    await prisma.recording.create({
      data: { id: uploadId, duration: 0, filename: `${uploadId}.mp3`, status: "PROCESSING" },
    });
  }

  return NextResponse.json({ uploadId });
}
