/**
 * Background transcription worker (OS-level process).
 *
 * Polls Postgres for recordings with status=QUEUED, claims them, converts audio,
 * and runs Whisper via the whisper service. Safe to close the browser.
 *
 * Run: npm run transcription-worker
 * Docker: transcription-worker service in docker-compose.yml
 */

import { access, unlink } from "fs/promises";
import path from "path";
import { prisma, updateRecordingIfExists } from "../lib/db";
import { convertToMp3 } from "../lib/audio";
import { transcribeRecording } from "../lib/transcribe";

const RECORDINGS_PATH = process.env.RECORDINGS_PATH ?? "/recordings";
const POLL_MS = Number(process.env.TRANSCRIPTION_WORKER_POLL_MS) || 3_000;

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function exists(p: string): Promise<boolean> {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

type Job = { id: string; duration: number; filename: string };

/** Claim the oldest queued transcription job. */
async function claimNextJob(): Promise<Job | null> {
  const job = await prisma.recording.findFirst({
    where: { status: "QUEUED" },
    orderBy: { updatedAt: "asc" },
    select: { id: true, duration: true, filename: true },
  });
  if (!job) return null;

  const claimed = await prisma.recording.updateMany({
    where: { id: job.id, status: "QUEUED" },
    data: { status: "PROCESSING" },
  });
  if (claimed.count === 0) return null;
  return job;
}

/**
 * Re-queue interrupted PROCESSING jobs (worker died mid-run).
 * Skip duration=0 rows — those are live recordings still in progress.
 */
async function recoverInterruptedJobs() {
  const stuck = await prisma.recording.findMany({
    where: { status: "PROCESSING", duration: { gt: 0 } },
    select: { id: true },
  });
  if (stuck.length === 0) return;

  const result = await prisma.recording.updateMany({
    where: {
      id: { in: stuck.map((r) => r.id) },
      status: "PROCESSING",
      duration: { gt: 0 },
    },
    data: { status: "QUEUED" },
  });
  if (result.count > 0) {
    console.log(
      `[transcription-worker] re-queued ${result.count} interrupted job(s)`,
    );
  }
}

async function processJob(job: Job) {
  const tmpPath = path.join(RECORDINGS_PATH, `${job.id}.tmp`);
  const mp3Path = path.join(RECORDINGS_PATH, job.filename || `${job.id}.mp3`);

  const hasTmp = await exists(tmpPath);
  const hasMp3 = await exists(mp3Path);

  if (!hasTmp && !hasMp3) {
    throw new Error(`No audio file found for ${job.id} (tmp or mp3)`);
  }

  // Prefer original upload for transcription; always ensure mp3 exists for playback
  if (hasTmp) {
    await convertToMp3(tmpPath, mp3Path);
    await transcribeRecording(job.id, tmpPath, job.duration);
    await unlink(tmpPath).catch(() => {});
  } else {
    await transcribeRecording(job.id, mp3Path, job.duration);
  }
}

async function main() {
  console.log("[transcription-worker] started");
  console.log(
    `[transcription-worker] WHISPER_SERVICE_URL=${process.env.WHISPER_SERVICE_URL ?? "http://localhost:8000"}`,
  );
  console.log(`[transcription-worker] RECORDINGS_PATH=${RECORDINGS_PATH}`);

  await recoverInterruptedJobs();

  for (;;) {
    try {
      const job = await claimNextJob();
      if (!job) {
        await sleep(POLL_MS);
        continue;
      }

      console.log(`[transcription-worker] processing ${job.id}`);
      const started = Date.now();
      try {
        await processJob(job);
        const sec = ((Date.now() - started) / 1000).toFixed(1);
        console.log(`[transcription-worker] finished ${job.id} in ${sec}s`);
      } catch (err) {
        console.error(`[transcription-worker] failed ${job.id}:`, err);
        await updateRecordingIfExists(job.id, { status: "FAILED" });
      }
    } catch (err) {
      console.error("[transcription-worker] loop error:", err);
      await sleep(POLL_MS);
    }
  }
}

main().catch((err) => {
  console.error("[transcription-worker] fatal:", err);
  process.exit(1);
});
