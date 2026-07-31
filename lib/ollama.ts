import { execFile } from "child_process";
import { promisify } from "util";
import { chunkTranscriptSlidingWindow } from "@/lib/chunk-transcript";
import {
  applyPromptTemplate,
  assembleNotesDocument,
  stripChunkResidueFromMaster,
  type StudyNotesPrompts,
  DEFAULT_STUDY_NOTES_PROMPTS,
  STUDY_DOCUMENT_LAYOUT,
} from "@/lib/study-notes-prompts";
import type { NotesPipelineOptions } from "@/lib/notes-kinds";

const DEFAULT_PIPELINE: NotesPipelineOptions = {
  mode: "study-guide",
  skipSummarizeWhenSingleChunk: false,
  documentLayout: STUDY_DOCUMENT_LAYOUT,
};

const execFileAsync = promisify(execFile);

export type OllamaProvider = "cloud" | "gcp";

export interface OllamaConfig {
  provider: OllamaProvider;
  baseUrl: string;
  /** Explicit bearer token (Cloud API key or pre-minted identity token). */
  apiKey?: string;
  model: string;
  /** When true, mint a Cloud Run identity token via `gcloud auth print-identity-token`. */
  useGcloudIdentity?: boolean;
}

/** Cached gcloud identity token. Refresh before ~1h expiry. */
let cachedIdentityToken: { token: string; expiresAt: number } | null = null;

export function resolveOllamaConfig(provider: OllamaProvider): OllamaConfig {
  if (provider === "cloud") {
    const apiKey = process.env.OLLAMA_API_KEY?.trim();
    if (!apiKey) {
      throw new OllamaConfigError(
        "Ollama Cloud is not configured. Set OLLAMA_API_KEY."
      );
    }
    return {
      provider,
      baseUrl: (process.env.OLLAMA_CLOUD_URL ?? "https://ollama.com").replace(
        /\/$/,
        ""
      ),
      apiKey,
      model: process.env.OLLAMA_CLOUD_MODEL?.trim() || "gpt-oss:20b",
    };
  }

  const baseUrl = process.env.OLLAMA_GCP_URL?.trim().replace(/\/$/, "");
  if (!baseUrl) {
    throw new OllamaConfigError(
      "Ollama GCP is not configured. Set OLLAMA_GCP_URL to your Cloud Run (or other) Ollama endpoint."
    );
  }

  const apiKey = process.env.OLLAMA_GCP_API_KEY?.trim() || undefined;

  // Private Cloud Run needs a Google identity token.
  // Prefer explicit key; otherwise use gcloud in the app container / host.
  return {
    provider,
    baseUrl,
    apiKey,
    useGcloudIdentity: !apiKey,
    model: process.env.OLLAMA_GCP_MODEL?.trim() || "gemma3:4b",
  };
}

export class OllamaConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OllamaConfigError";
  }
}

export class OllamaRequestError extends Error {
  status: number;
  constructor(message: string, status = 502) {
    super(message);
    this.name = "OllamaRequestError";
    this.status = status;
  }
}

interface ChatResponse {
  message?: { content?: string };
  error?: string;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const RETRYABLE_STATUS_CODES = new Set([429, 503]);

/** Retry schedule for the hosted, already-warm Ollama Cloud API. */
const WARM_RETRY_DELAYS_MS = [2000, 4000];

/**
 * Retry schedule for the self-hosted Cloud Run Ollama instance, which scales
 * to zero when idle. The first request after idle time has to wait for a
 * container (and the model) to boot, so a cold-started request that fails
 * needs real gaps before retrying rather than a quick backoff.
 */
const COLD_START_RETRY_DELAYS_MS = [5000, 15000, 30000, 45000];

/** Pause between sequential per-chunk calls as cheap insurance against rate limits. */
const CHUNK_PACE_MS = 1500;

async function getGcloudIdentityToken(): Promise<string> {
  const { stdout } = await execFileAsync(
    "gcloud",
    ["auth", "print-identity-token"],
    {
      timeout: 30_000,
      maxBuffer: 1024 * 1024,
      env: process.env,
    }
  );
  const token = stdout.trim();
  if (!token) throw new Error("empty token from gcloud");
  return token;
}

/**
 * Resolve a bearer token for private Cloud Run Ollama via gcloud in-process.
 * Uses host credentials mounted into the app container (see docker-compose).
 */
async function getGcpIdentityToken(): Promise<string> {
  const now = Date.now();
  if (cachedIdentityToken && cachedIdentityToken.expiresAt > now + 60_000) {
    return cachedIdentityToken.token;
  }

  try {
    const token = await getGcloudIdentityToken();
    cachedIdentityToken = { token, expiresAt: now + 50 * 60_000 };
    return token;
  } catch (err) {
    const detail = err instanceof Error ? err.message : "unknown error";
    throw new OllamaConfigError(
      `Ollama GCP auth failed (private Cloud Run). ` +
        `Install/login gcloud as an account with run.invoker ` +
        `(e.g. systemtraderjk3@gmail.com), and mount ~/.config/gcloud into the app. ` +
        `Or set OLLAMA_GCP_API_KEY. gcloud error: ${detail}`
    );
  }
}

async function resolveAuthHeader(
  config: OllamaConfig
): Promise<string | undefined> {
  if (config.apiKey) {
    return `Bearer ${config.apiKey}`;
  }
  if (config.useGcloudIdentity) {
    const token = await getGcpIdentityToken();
    return `Bearer ${token}`;
  }
  return undefined;
}

/**
 * Call Ollama /api/chat (Cloud or self-hosted GCP) and return message content.
 *
 * Retries on 429/503 and on network/timeout failures. The GCP provider uses a
 * longer, more patient backoff schedule than Cloud, since its Cloud Run
 * instance scales to zero when idle and a cold start can make the first
 * request after idle time fail or hang before the container is ready.
 */
export async function ollamaChat(
  config: OllamaConfig,
  userPrompt: string,
  options?: { system?: string; timeoutMs?: number }
): Promise<string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };

  const messages: { role: string; content: string }[] = [];
  if (options?.system) {
    messages.push({ role: "system", content: options.system });
  }
  messages.push({ role: "user", content: userPrompt });

  const timeoutMs = options?.timeoutMs ?? 180_000;
  const retryDelays =
    config.provider === "gcp" ? COLD_START_RETRY_DELAYS_MS : WARM_RETRY_DELAYS_MS;

  let lastErr: Error = new OllamaRequestError("Failed to reach Ollama");

  for (let attempt = 0; attempt <= retryDelays.length; attempt++) {
    const auth = await resolveAuthHeader(config);
    if (auth) {
      headers.Authorization = auth;
    } else {
      delete headers.Authorization;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await fetch(`${config.baseUrl}/api/chat`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          model: config.model,
          messages,
          stream: false,
        }),
        signal: controller.signal,
      });

      const text = await res.text();
      let data: ChatResponse = {};
      try {
        data = text ? (JSON.parse(text) as ChatResponse) : {};
      } catch {
        // non-JSON body
      }

      if (!res.ok) {
        // Force token refresh on next attempt.
        if (res.status === 401 || res.status === 403) {
          cachedIdentityToken = null;
        }
        const detail =
          data.error ||
          text.slice(0, 300) ||
          res.statusText ||
          "Unknown Ollama error";
        const err = new OllamaRequestError(
          `Ollama request failed (${res.status}): ${detail}`,
          res.status >= 400 && res.status < 500 ? res.status : 502
        );

        if (RETRYABLE_STATUS_CODES.has(res.status) && attempt < retryDelays.length) {
          lastErr = err;
          await sleep(retryDelays[attempt]);
          continue;
        }
        throw err;
      }

      const content = data.message?.content?.trim();
      if (!content) {
        throw new OllamaRequestError(
          "Ollama returned an empty response. Check the model name and endpoint."
        );
      }
      return content;
    } catch (err) {
      if (err instanceof OllamaConfigError) {
        throw err;
      }
      if (err instanceof OllamaRequestError) {
        throw err;
      }

      const isTimeout = err instanceof Error && err.name === "AbortError";
      const isNetworkError = err instanceof TypeError;

      if ((isTimeout || isNetworkError) && attempt < retryDelays.length) {
        lastErr = err instanceof Error ? err : new Error(String(err));
        await sleep(retryDelays[attempt]);
        continue;
      }

      if (isTimeout) {
        throw new OllamaRequestError(
          config.provider === "gcp"
            ? "Ollama request timed out repeatedly. The Cloud Run instance may be cold-starting slowly — try again shortly."
            : "Ollama request timed out. Try a smaller model or shorter transcript.",
          504
        );
      }
      throw new OllamaRequestError(
        err instanceof Error ? err.message : "Failed to reach Ollama"
      );
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastErr;
}

/** Strip code fences and normalize model output into HTML for the notes editor. */
export function toStudyNotesHtml(raw: string): string {
  let content = raw.trim();
  const fenced = content.match(/```(?:html)?\s*([\s\S]*?)```/i);
  if (fenced) content = fenced[1].trim();

  if (/<[a-z][\s\S]*>/i.test(content)) {
    return content;
  }

  // Plain text / light markdown → simple HTML (including GFM tables)
  const escaped = content
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

  const lines = escaped.split(/\n/);
  const blocks: string[] = [];
  let listItems: string[] = [];
  let tableRows: string[][] = [];

  const flushList = () => {
    if (listItems.length) {
      blocks.push(`<ul>${listItems.map((li) => `<li>${li}</li>`).join("")}</ul>`);
      listItems = [];
    }
  };

  const flushTable = () => {
    if (!tableRows.length) return;
    // Drop markdown separator rows (|---|---|)
    const rows = tableRows.filter(
      (cells) => !cells.every((c) => /^[\s:-]+$/.test(c))
    );
    if (!rows.length) {
      tableRows = [];
      return;
    }
    const [header, ...body] = rows;
    const thead = `<thead><tr>${header
      .map((c) => `<th>${c.trim()}</th>`)
      .join("")}</tr></thead>`;
    const tbody = body.length
      ? `<tbody>${body
          .map(
            (r) =>
              `<tr>${r.map((c) => `<td>${c.trim()}</td>`).join("")}</tr>`
          )
          .join("")}</tbody>`
      : "";
    blocks.push(`<table>${thead}${tbody}</table>`);
    tableRows = [];
  };

  for (const line of lines) {
    const heading = line.match(/^(#{1,3})\s+(.+)$/);
    const bullet = line.match(/^[-*•]\s+(.+)$/);
    const tableRow = line.match(/^\|(.+)\|$/);
    if (tableRow) {
      flushList();
      tableRows.push(tableRow[1].split("|").map((c) => c.trim()));
      continue;
    }
    if (tableRows.length) flushTable();
    if (heading) {
      flushList();
      const level = Math.min(heading[1].length + 1, 3); // # → h2, ## → h3
      const tag = level === 2 ? "h2" : "h3";
      blocks.push(`<${tag}>${heading[2]}</${tag}>`);
    } else if (bullet) {
      listItems.push(bullet[1]);
    } else if (!line.trim()) {
      flushList();
    } else {
      flushList();
      blocks.push(`<p>${line}</p>`);
    }
  }
  flushList();
  flushTable();

  return blocks.join("") || `<p>${escaped}</p>`;
}

/**
 * Multi-step notes generation. Shared loop; kind-specific behavior via
 * prompts + NotesPipelineOptions (mode, single-chunk skip, document layout):
 * 1) sentence-aware sliding window with overlap (code, no LLM)
 * 2) per-chunk extract / notes (LLM) — purpose set by prompts
 * 3) master merge (LLM) — skipped for actions when only one chunk; meeting always merges
 * Output: kind-labeled master section; optional per-chunk appendix only if layout allows.
 */
export async function generateNotesFromTranscript(
  provider: OllamaProvider,
  transcript: string,
  prompts: StudyNotesPrompts = DEFAULT_STUDY_NOTES_PROMPTS,
  pipeline: NotesPipelineOptions = DEFAULT_PIPELINE
): Promise<{ html: string; model: string; chunkCount: number }> {
  const config = resolveOllamaConfig(provider);
  const system = prompts.system;
  const chatOpts = { system, timeoutMs: 180_000 };

  // Step 1: sentence-aware sliding window with overlap (no ML / embeddings).
  // Kind may override window size (e.g. meeting minutes use larger windows).
  const chunks = chunkTranscriptSlidingWindow(
    transcript,
    pipeline.chunkOptions
  );
  if (chunks.length === 0) {
    throw new OllamaRequestError("Transcript is empty after chunking.", 400);
  }

  // Step 2: per-chunk extraction (study depth / meeting structure / actions).
  // Paced to avoid tripping rate limits on sequential provider calls.
  // These extracts are intermediate; meeting minutes never surface them in the final HTML.
  const chunkNoteParts: Array<{ index: number; title: string; html: string }> =
    [];
  for (let i = 0; i < chunks.length; i++) {
    const c = chunks[i];
    const notesPrompt = applyPromptTemplate(prompts.notes, {
      chunk: c.text,
      chunk_title: c.title,
      chunk_index: String(c.index),
      chunk_count: String(chunks.length),
      transcript,
    });
    const notesRaw = await ollamaChat(config, notesPrompt, chatOpts);
    chunkNoteParts.push({
      index: c.index,
      title: c.title,
      html: toStudyNotesHtml(notesRaw),
    });
    if (i < chunks.length - 1) {
      await sleep(CHUNK_PACE_MS);
    }
  }

  // Step 3: master merge — or reuse sole chunk when the kind opts out of
  // a redundant synthesize call (action-list only by default).
  let masterHtml: string;
  const skipSummarize =
    pipeline.skipSummarizeWhenSingleChunk && chunkNoteParts.length === 1;

  if (skipSummarize) {
    masterHtml = promoteSingleChunkToMaster(
      chunkNoteParts[0].html,
      pipeline.mode
    );
  } else {
    // Compact intermediate payload for the merger so it cannot easily
    // re-emit a long chunk-by-chunk dump as the final document.
    const combinedNotes =
      pipeline.mode === "meeting-minutes"
        ? chunkNoteParts
            .map(
              (c) =>
                `<!-- window ${c.index}: ${c.title} -->\n${c.html}`
            )
            .join("\n\n")
        : chunkNoteParts
            .map(
              (c) =>
                `<section data-chunk="${c.index}" data-title="${c.title.replace(/"/g, "&quot;")}">\n${c.html}\n</section>`
            )
            .join("\n\n");

    const summarizePrompt = applyPromptTemplate(prompts.summarize, {
      chunk_notes: combinedNotes,
      transcript,
      chunk_count: String(chunkNoteParts.length),
    });
    const summaryRaw = await ollamaChat(config, summarizePrompt, chatOpts);
    masterHtml = toStudyNotesHtml(summaryRaw);
  }

  masterHtml = stripChunkResidueFromMaster(masterHtml);

  // Meeting minutes: final user-facing doc is master only — drop window extracts.
  const appendixChunks = pipeline.documentLayout.includePerChunkAppendix
    ? chunkNoteParts
    : [];

  return {
    html: assembleNotesDocument({
      masterHtml,
      chunkNotes: appendixChunks,
      layout: pipeline.documentLayout,
    }),
    model: config.model,
    chunkCount: chunks.length,
  };
}

/**
 * When we skip the merge LLM for a single window, retitle the chunk heading
 * to the kind's master title so the top of the doc still reads correctly.
 */
function promoteSingleChunkToMaster(
  chunkHtml: string,
  mode: NotesPipelineOptions["mode"]
): string {
  // Action lists are "output only the list" — no master heading wrapper.
  if (mode === "action-list") {
    return chunkHtml
      .replace(/<h2[^>]*>\s*Chunk\s+\d+\s*:[^<]*<\/h2>\s*/gi, "")
      .trim();
  }

  const masterTitle =
    mode === "meeting-minutes"
      ? "Meeting Minutes"
      : mode === "structured-outline"
        ? "Structured outline"
        : mode === "detailed-summary"
          ? "Detailed summary"
          : mode === "short-summary"
            ? "Short summary"
            : "Master study guide";

  // Replace first Chunk N: … heading if present; otherwise prefix a master h2.
  if (/<h2[^>]*>\s*Chunk\s+\d+/i.test(chunkHtml)) {
    return chunkHtml.replace(
      /<h2([^>]*)>\s*Chunk\s+\d+\s*:[^<]*<\/h2>/i,
      `<h2$1>${masterTitle}</h2>`
    );
  }
  return `<h2>${masterTitle}</h2>\n${chunkHtml}`;
}

/** @deprecated use generateNotesFromTranscript — kept as an alias so existing imports keep working. */
export const generateStudyNotesFromTranscript = generateNotesFromTranscript;
