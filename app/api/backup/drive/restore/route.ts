import { NextRequest, NextResponse } from "next/server";
import { restoreBackup, DriveNotConfiguredError } from "@/lib/drive-backup";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as { fileId?: string; wipeRecordings?: boolean };
  if (!body.fileId) {
    return NextResponse.json({ error: "fileId is required." }, { status: 400 });
  }

  try {
    await restoreBackup(body.fileId, { wipeRecordings: Boolean(body.wipeRecordings) });
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof DriveNotConfiguredError) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    console.error("Drive restore failed:", err);
    return NextResponse.json({ error: "Restore failed." }, { status: 500 });
  }
}
