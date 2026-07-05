import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams.get("q")?.trim() ?? "";

  const where = q
    ? {
        OR: [
          { title: { contains: q, mode: "insensitive" as const } },
          { transcript: { contains: q, mode: "insensitive" as const } },
        ],
      }
    : {};

  const rows = await prisma.recording.findMany({
    where,
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      title: true,
      duration: true,
      status: true,
      createdAt: true,
      transcript: true,
    },
  });

  const recordings = rows.map((r) => ({
    ...r,
    transcript: r.transcript ? r.transcript.slice(0, 200) : null,
  }));

  return NextResponse.json(recordings);
}
