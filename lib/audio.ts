import { spawn } from "child_process";
import { readdir } from "fs/promises";
import path from "path";

export const CHUNK_SECONDS = 600;

export function splitIntoChunks(filePath: string, outDir: string): Promise<string[]> {
  return new Promise((resolve, reject) => {
    const pattern = path.join(outDir, "chunk-%05d.mp3");
    const ff = spawn("ffmpeg", [
      "-i", filePath,
      "-vn", "-ar", "44100", "-ac", "2", "-b:a", "128k",
      "-f", "segment",
      "-segment_time", String(CHUNK_SECONDS),
      "-reset_timestamps", "1",
      pattern,
    ], { stdio: ["ignore", "ignore", "ignore"] });
    ff.on("close", (code) => {
      if (code !== 0) return reject(new Error(`ffmpeg segment exited with code ${code}`));
      readdir(outDir)
        .then((files) =>
          resolve(
            files
              .filter((f) => f.startsWith("chunk-") && f.endsWith(".mp3"))
              .sort()
              .map((f) => path.join(outDir, f))
          )
        )
        .catch(reject);
    });
    ff.on("error", reject);
  });
}
