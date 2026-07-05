import { NextRequest, NextResponse } from "next/server";
import { appendFile } from "fs/promises";
import path from "path";

export const dynamic = "force-dynamic";

const RECORDINGS_PATH = process.env.RECORDINGS_PATH ?? "/recordings";

export async function POST(
  req: NextRequest,
  { params }: { params: { uploadId: string } }
) {
  const form = await req.formData();
  const chunk = form.get("chunk") as File | null;
  if (!chunk) {
    return NextResponse.json({ error: "No chunk" }, { status: 400 });
  }

  const tmpPath = path.join(RECORDINGS_PATH, `${params.uploadId}.tmp`);
  await appendFile(tmpPath, Buffer.from(await chunk.arrayBuffer()));

  return NextResponse.json({ ok: true });
}
