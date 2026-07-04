import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const recordings = await prisma.recording.findMany({
    orderBy: { createdAt: "desc" },
  });
  return NextResponse.json(recordings);
}
