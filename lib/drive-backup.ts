// Backup / restore the whole app (Postgres DB + recordings) to/from Google Drive.
//
// Auth reuses the host's gcloud Application Default Credentials, the same host
// ~/.config/gcloud bind-mount docker-compose.yml already uses for the Ollama GCP
// identity token (see lib/ollama.ts) -- this is a single-user app, so there's no
// downloaded OAuth client / service-account key to manage. The one-time setup is a
// single command run on the host (not in the container):
//
//   gcloud auth application-default login --scopes=openid,\
//     https://www.googleapis.com/auth/userinfo.email,\
//     https://www.googleapis.com/auth/cloud-platform,\
//     https://www.googleapis.com/auth/drive.file
//
// ...signed in as whichever Google account should own the backups
// (systemtraderjk3@gmail.com). `drive.file` is deliberately narrow -- Drive access
// limited to files/folders this app itself creates, not the account's whole Drive.
import { execFile } from "child_process";
import { promisify } from "util";
import fs from "fs/promises";
import { createReadStream, createWriteStream, existsSync, readFileSync } from "fs";
import type { Readable } from "stream";
import { pipeline } from "stream/promises";
import os from "os";
import path from "path";
import { GoogleAuth, type AuthClient } from "google-auth-library";

const execFileAsync = promisify(execFile);

const SCOPES = ["https://www.googleapis.com/auth/drive.file"];
const BACKUP_FOLDER_NAME = "Voice Backups";
const DRIVE_API = "https://www.googleapis.com/drive/v3";
const DRIVE_UPLOAD_API = "https://www.googleapis.com/upload/drive/v3";

const DATABASE_URL = process.env.DATABASE_URL ?? "";
const RECORDINGS_PATH = process.env.RECORDINGS_PATH ?? "/recordings";

const SETUP_INSTRUCTIONS =
  "No Google Drive credentials found on this host. Run this once, signed in as the " +
  "backup account, then restart the app:\n\n" +
  "gcloud auth application-default login --scopes=" +
  "openid,https://www.googleapis.com/auth/userinfo.email," +
  "https://www.googleapis.com/auth/cloud-platform,https://www.googleapis.com/auth/drive.file";

export class DriveNotConfiguredError extends Error {}

export interface DriveBackupFile {
  id: string;
  name: string;
  size?: string;
  createdTime?: string;
}

// Same well-known path `gcloud auth application-default login` writes to, honoring
// CLOUDSDK_CONFIG the way the container's entrypoint sets it up (see
// scripts/docker-entrypoint.sh, which copies the read-only host mount there).
function adcPath(): string {
  const configDir = process.env.CLOUDSDK_CONFIG || path.join(os.homedir(), ".config", "gcloud");
  return path.join(configDir, "application_default_credentials.json");
}

let cachedClient: AuthClient | null = null;

// Going through the AuthClient's own request() (instead of a bearer token + raw
// fetch) matters here: it's what attaches the X-Goog-User-Project header from the
// ADC file's quota_project_id. Drive's API rejects authorized-user credentials
// with no quota project attached, and that header is the only way to supply one.
function getClient(): AuthClient {
  if (cachedClient) return cachedClient;
  const credPath = adcPath();
  if (!existsSync(credPath)) {
    throw new DriveNotConfiguredError(SETUP_INSTRUCTIONS);
  }
  const json = JSON.parse(readFileSync(credPath, "utf8"));
  const auth = new GoogleAuth({ scopes: SCOPES });
  cachedClient = auth.fromJSON(json);
  return cachedClient;
}

async function driveRequest<T>(opts: {
  url: string;
  method?: "GET" | "POST";
  headers?: Record<string, string>;
  data?: unknown;
  multipart?: { headers: Record<string, string>; content: string | Readable }[];
  responseType?: "json" | "arraybuffer" | "stream";
}): Promise<T> {
  const client = getClient();
  try {
    const res = await client.request<T>(opts);
    return res.data;
  } catch (err) {
    throw new Error(`Drive API request failed on ${opts.url}: ${err instanceof Error ? err.message : err}`);
  }
}

async function getOrCreateBackupFolder(): Promise<string> {
  const q = encodeURIComponent(
    `name='${BACKUP_FOLDER_NAME}' and mimeType='application/vnd.google-apps.folder' and trashed=false`
  );
  const { files } = await driveRequest<{ files: { id: string }[] }>({
    url: `${DRIVE_API}/files?q=${q}&spaces=drive&fields=files(id)`,
  });
  if (files.length > 0) return files[0].id;

  const folder = await driveRequest<{ id: string }>({
    url: `${DRIVE_API}/files?fields=id`,
    method: "POST",
    headers: { "Content-Type": "application/json" },
    data: { name: BACKUP_FOLDER_NAME, mimeType: "application/vnd.google-apps.folder" },
  });
  return folder.id;
}

// Backups run 1GB+ (recordings dir + db dump), so the request body is streamed
// from disk instead of buffered into memory -- reading the whole file into a
// Buffer here is what used to OOM-kill the app container (2g limit) on every
// backup once recordings grew past a few hundred MB. gaxios' `multipart` option
// streams each part (via async generator + PassThrough) instead of building the
// full multipart body up front, so memory use stays flat regardless of file size.
async function uploadFile(name: string, filePath: string, mimeType: string): Promise<DriveBackupFile> {
  const folderId = await getOrCreateBackupFolder();
  const metadata = { name, parents: [folderId] };

  return await driveRequest<DriveBackupFile>({
    url: `${DRIVE_UPLOAD_API}/files?uploadType=multipart&fields=id,name,size,createdTime`,
    method: "POST",
    multipart: [
      { headers: { "Content-Type": "application/json; charset=UTF-8" }, content: JSON.stringify(metadata) },
      { headers: { "Content-Type": mimeType }, content: createReadStream(filePath) },
    ],
  });
}

export async function listBackups(): Promise<DriveBackupFile[]> {
  const folderId = await getOrCreateBackupFolder();
  const q = encodeURIComponent(`'${folderId}' in parents and trashed=false`);
  const { files } = await driveRequest<{ files: DriveBackupFile[] }>({
    url: `${DRIVE_API}/files?q=${q}&orderBy=createdTime desc&fields=files(id,name,size,createdTime)&pageSize=100`,
  });
  return files ?? [];
}

/** Snapshot the Postgres DB + recordings dir into one gzipped tarball on Drive. */
export async function createBackup(): Promise<DriveBackupFile> {
  if (!DATABASE_URL) throw new Error("DATABASE_URL is not set.");

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "voice-backup-"));
  try {
    const dbDumpPath = path.join(tmpDir, "voice-db.sql");
    // --clean --if-exists makes the dump self-contained: restoring it drops and
    // recreates objects, so restore is a safe overwrite instead of failing on
    // (or silently duplicating into) whatever's already in the database.
    await execFileAsync("pg_dump", [
      DATABASE_URL,
      "--clean",
      "--if-exists",
      "--no-owner",
      "--no-privileges",
      "-f",
      dbDumpPath,
    ]);

    const recordingsTarPath = path.join(tmpDir, "voice-recordings.tar.gz");
    await execFileAsync("tar", [
      "czf",
      recordingsTarPath,
      "-C",
      path.dirname(RECORDINGS_PATH),
      "--exclude=recordings/.chunks",
      "--exclude=recordings/.live",
      "--exclude=recordings/*.tmp",
      path.basename(RECORDINGS_PATH),
    ]);

    const timestamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\..+/, "").replace("T", "_");
    const combinedPath = path.join(tmpDir, `voice_backup_${timestamp}.tar.gz`);
    await execFileAsync("tar", ["czf", combinedPath, "-C", tmpDir, "voice-db.sql", "voice-recordings.tar.gz"]);

    return await uploadFile(path.basename(combinedPath), combinedPath, "application/gzip");
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
}

/** Restore a backup by Drive file id, overwriting the DB and merging recordings back in. */
export async function restoreBackup(
  fileId: string,
  { wipeRecordings = false }: { wipeRecordings?: boolean } = {}
): Promise<void> {
  if (!DATABASE_URL) throw new Error("DATABASE_URL is not set.");

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "voice-restore-"));
  try {
    const combinedPath = path.join(tmpDir, "backup.tar.gz");
    // Same reasoning as uploadFile: stream Drive's response straight to disk
    // rather than buffering the whole (1GB+) file into memory as an ArrayBuffer.
    const download = await driveRequest<Readable>({
      url: `${DRIVE_API}/files/${fileId}?alt=media`,
      responseType: "stream",
    });
    await pipeline(download, createWriteStream(combinedPath));

    await execFileAsync("tar", ["xzf", combinedPath, "-C", tmpDir]);

    await execFileAsync("psql", [DATABASE_URL, "-v", "ON_ERROR_STOP=1", "-f", path.join(tmpDir, "voice-db.sql")]);

    if (wipeRecordings) {
      const entries = await fs.readdir(RECORDINGS_PATH).catch(() => []);
      await Promise.all(entries.map((e) => fs.rm(path.join(RECORDINGS_PATH, e), { recursive: true, force: true })));
    }
    await execFileAsync("tar", ["xzf", path.join(tmpDir, "voice-recordings.tar.gz"), "-C", path.dirname(RECORDINGS_PATH)]);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
}
