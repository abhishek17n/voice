const WHISPER_URL = process.env.WHISPER_SERVICE_URL ?? "http://localhost:8000";

export async function transcribeAudio(
  audioBuffer: Buffer,
  filename: string
): Promise<string> {
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(audioBuffer)]), filename);

  const res = await fetch(`${WHISPER_URL}/transcribe`, {
    method: "POST",
    body: form,
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Whisper service error ${res.status}: ${text}`);
  }

  const data = await res.json();
  return data.text as string;
}
