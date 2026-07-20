const WHISPER_URL = process.env.WHISPER_SERVICE_URL ?? "http://localhost:8000";

export type TranscribeOptions = {
  modelName?: string;
  language?: string;
  beamSize?: number;
};

function bodyFor(filePath: string, opts: TranscribeOptions) {
  return JSON.stringify({
    file_path: filePath,
    model_name: opts.modelName ?? null,
    language: opts.language ?? null,
    beam_size: opts.beamSize ?? null,
  });
}

export async function* transcribeByPathStreaming(
  filePath: string,
  opts: TranscribeOptions = {},
): AsyncGenerator<string> {
  const res = await fetch(`${WHISPER_URL}/transcribe-stream`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: bodyFor(filePath, opts),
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

export async function transcribeByPath(
  filePath: string,
  opts: TranscribeOptions = {},
): Promise<string> {
  const res = await fetch(`${WHISPER_URL}/transcribe-path`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: bodyFor(filePath, opts),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Whisper service error ${res.status}: ${text}`);
  }

  const data = await res.json();
  return data.text as string;
}
