const WHISPER_URL = process.env.WHISPER_SERVICE_URL ?? "http://localhost:8000";

export async function* transcribeByPathStreaming(
  filePath: string,
  modelName?: string,
  language?: string,
): AsyncGenerator<string> {
  const res = await fetch(`${WHISPER_URL}/transcribe-stream`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ file_path: filePath, model_name: modelName ?? null, language: language ?? null }),
  });

  if (!res.ok || !res.body) throw new Error(`Whisper error ${res.status}`);

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const events = buffer.split("\n\n");
    buffer = events.pop()!;

    for (const event of events) {
      for (const line of event.split("\n")) {
        if (!line.startsWith("data: ")) continue;
        const data = line.slice(6).trim();
        if (data === "[DONE]") return;
        const { text, error } = JSON.parse(data);
        if (error) throw new Error(error);
        if (text) yield text as string;
      }
    }
  }
}

export async function transcribeByPath(filePath: string, modelName?: string): Promise<string> {
  const res = await fetch(`${WHISPER_URL}/transcribe-path`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ file_path: filePath, model_name: modelName ?? null }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Whisper service error ${res.status}: ${text}`);
  }

  const data = await res.json();
  return data.text as string;
}

export async function transcribeAudio(
  audioBuffer: Buffer,
  filename: string,
  modelName?: string
): Promise<string> {
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(audioBuffer)]), filename);

  const url = new URL(`${WHISPER_URL}/transcribe`);
  if (modelName) url.searchParams.set("model", modelName);

  const res = await fetch(url.toString(), { method: "POST", body: form });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Whisper service error ${res.status}: ${text}`);
  }

  const data = await res.json();
  return data.text as string;
}
