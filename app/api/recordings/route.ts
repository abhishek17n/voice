import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams.get("q")?.trim() ?? "";

  const rows = await prisma.$queryRaw<
    { id: string; title: string; duration: number; status: string; createdAt: Date; transcript: string | null }[]
  >(Prisma.sql`
    SELECT id, title, duration, status, "createdAt", LEFT(transcript, 200) AS transcript
    FROM "Recording"
    ${q ? Prisma.sql`WHERE title ILIKE ${"%" + q + "%"} OR transcript ILIKE ${"%" + q + "%"}` : Prisma.empty}
    ORDER BY "createdAt" DESC
    LIMIT 200
  `);

  return NextResponse.json(rows);
}
