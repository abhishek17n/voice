import { NextResponse } from "next/server";
import { createBackup, listBackups, DriveNotConfiguredError } from "@/lib/drive-backup";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const backups = await listBackups();
    return NextResponse.json({ configured: true, backups });
  } catch (err) {
    if (err instanceof DriveNotConfiguredError) {
      return NextResponse.json({ configured: false, error: err.message, backups: [] });
    }
    console.error("Failed to list Drive backups:", err);
    return NextResponse.json({ error: "Couldn't reach Google Drive." }, { status: 502 });
  }
}

export async function POST() {
  try {
    const meta = await createBackup();
    return NextResponse.json({ ok: true, backup: meta });
  } catch (err) {
    if (err instanceof DriveNotConfiguredError) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    console.error("Drive backup failed:", err);
    return NextResponse.json({ error: "Backup failed." }, { status: 500 });
  }
}
