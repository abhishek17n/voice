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

// Backups run 1GB+ and only grow as recordings pile up, so a transient network
// blip partway through shouldn't cost the whole transfer -- both the upload and
// download below checkpoint every CHUNK_SIZE bytes and resume from the last
// acknowledged chunk instead of restarting (or losing however much happened to
// be in flight when the connection dropped). 8 MiB is a multiple of the 256 KiB
// granularity Drive requires for intermediate resumable-upload chunks.
const CHUNK_SIZE = 8 * 1024 * 1024;
const MAX_CHUNK_ATTEMPTS = 5;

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

interface DriveRequestOptions {
  url: string;
  method?: "GET" | "POST" | "PUT";
  headers?: Record<string, string>;
  data?: unknown;
  multipart?: { headers: Record<string, string>; content: string | Readable }[];
  responseType?: "json" | "arraybuffer" | "stream";
  validateStatus?: (status: number) => boolean;
}

// Returns the full response (status/headers included) -- needed for the resumable
// upload/download protocols below, which read the Location/Range response headers.
async function rawDriveRequest<T>(opts: DriveRequestOptions) {
  const client = getClient();
  try {
    return await client.request<T>(opts);
  } catch (err) {
    throw new Error(`Drive API request failed on ${opts.url}: ${err instanceof Error ? err.message : err}`);
  }
}

async function driveRequest<T>(opts: DriveRequestOptions): Promise<T> {
  const res = await rawDriveRequest<T>(opts);
  return res.data;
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

// Drive's documented way to recover an interrupted resumable upload: a bare PUT
// with no body and a `bytes */total` Content-Range. Drive replies 308 with the
// range it actually has, or 200/201 if the upload had in fact already finished
// (e.g. the response to the original PUT was lost after Drive received it).
async function queryResumableUploadOffset(sessionUri: string, size: number): Promise<number> {
  const res = await rawDriveRequest<void>({
    url: sessionUri,
    method: "PUT",
    headers: { "Content-Range": `bytes */${size}` },
    validateStatus: () => true,
  });
  if (res.status === 200 || res.status === 201) return size;
  const range = (res.headers as Record<string, string>)["range"];
  const match = range && /bytes=0-(\d+)/.exec(range);
  return match ? Number(match[1]) + 1 : 0;
}

// Uploads to an already-initiated resumable session, streaming the file from disk
// in fixed-size chunks rather than one PUT covering the whole remaining range --
// each chunk is its own checkpoint, so a dropped connection costs at most one
// chunk's worth of re-upload, not however much was left. On a failed chunk this
// asks Drive how much it actually received before retrying, the same recovery
// Google's own client libraries do under `resumable=True`/`resumable=true`, just
// implemented by hand since this app only depends on google-auth-library, not
// the full googleapis Drive client.
async function uploadResumable<T>(sessionUri: string, filePath: string, mimeType: string, size: number): Promise<T> {
  let offset = 0;
  let attempt = 0;

  while (offset < size) {
    const chunkEnd = Math.min(offset + CHUNK_SIZE, size) - 1; // inclusive
    try {
      const res = await rawDriveRequest<T>({
        url: sessionUri,
        method: "PUT",
        headers: {
          "Content-Type": mimeType,
          "Content-Length": String(chunkEnd - offset + 1),
          "Content-Range": `bytes ${offset}-${chunkEnd}/${size}`,
        },
        data: createReadStream(filePath, { start: offset, end: chunkEnd }),
        validateStatus: (status) => (status >= 200 && status < 300) || status === 308,
      });
      if (res.status !== 308) return res.data; // final chunk accepted, upload complete
      offset = chunkEnd + 1;
      attempt = 0;
      continue;
    } catch {
      // fall through to re-check progress and retry below
    }
    if (++attempt > MAX_CHUNK_ATTEMPTS) {
      throw new Error(`Drive resumable upload chunk failed after ${attempt} attempts.`);
    }
    offset = await queryResumableUploadOffset(sessionUri, size);
  }
  throw new Error("Drive resumable upload ended without a final response.");
}

// Backups run 1GB+ (recordings dir + db dump), so the request body is streamed
// from disk instead of buffered into memory -- reading the whole file into a
// Buffer here is what used to OOM-kill the app container (2g limit) on every
// backup once recordings grew past a few hundred MB. Uses a real resumable
// upload session (see uploadResumable) rather than one streamed-but-unresumable
// request, so a dropped connection costs a retry, not the whole upload.
async function uploadFile(name: string, filePath: string, mimeType: string): Promise<DriveBackupFile> {
  const folderId = await getOrCreateBackupFolder();
  const { size } = await fs.stat(filePath);
  const metadata = { name, parents: [folderId] };

  const initRes = await rawDriveRequest<void>({
    url: `${DRIVE_UPLOAD_API}/files?uploadType=resumable&fields=id,name,size,createdTime`,
    method: "POST",
    headers: {
      "Content-Type": "application/json; charset=UTF-8",
      "X-Upload-Content-Type": mimeType,
      "X-Upload-Content-Length": String(size),
    },
    data: metadata,
  });
  const sessionUri = (initRes.headers as Record<string, string>)["location"];
  if (!sessionUri) throw new Error("Drive did not return a resumable upload session URI.");

  return await uploadResumable<DriveBackupFile>(sessionUri, filePath, mimeType, size);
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

async function getDriveFileSize(fileId: string): Promise<number> {
  const { size } = await driveRequest<{ size?: string }>({
    url: `${DRIVE_API}/files/${fileId}?fields=size`,
  });
  if (!size) throw new Error(`Drive did not report a size for file ${fileId}.`);
  return Number(size);
}

// Streams a Drive file to disk in fixed-size chunks via HTTP Range requests --
// the download-side counterpart to uploadResumable above, and for the same
// reason: each chunk is its own checkpoint on disk, so a dropped connection
// costs at most one chunk's worth of re-download, not the whole (possibly
// multi-GB) file. Drive's `alt=media` download supports standard Range requests.
async function downloadToFile(fileId: string, destPath: string): Promise<void> {
  const size = await getDriveFileSize(fileId);
  let written = 0;
  let attempt = 0;

  while (written < size) {
    const chunkEnd = Math.min(written + CHUNK_SIZE, size) - 1; // inclusive
    try {
      const res = await rawDriveRequest<Readable>({
        url: `${DRIVE_API}/files/${fileId}?alt=media`,
        headers: { Range: `bytes=${written}-${chunkEnd}` },
        responseType: "stream",
        validateStatus: (status) => status === 200 || status === 206,
      });
      await pipeline(res.data, createWriteStream(destPath, { flags: written > 0 ? "a" : "w" }));
      written = chunkEnd + 1;
      attempt = 0;
      continue;
    } catch {
      // fall through to re-check progress and retry below
    }
    if (++attempt > MAX_CHUNK_ATTEMPTS) {
      throw new Error(`Drive download chunk failed after ${attempt} attempts.`);
    }
    written = (await fs.stat(destPath).catch(() => undefined))?.size ?? 0;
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
    await downloadToFile(fileId, combinedPath);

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
