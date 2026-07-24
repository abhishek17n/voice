/**
 * Sentence-aware sliding window with overlap.
 * No ML, no embeddings — deterministic chunking that keeps context
 * across boundaries via sentence-level overlap.
 */

export interface TranscriptChunk {
  index: number; // 1-based
  title: string;
  text: string;
  /** 0-based sentence start index (inclusive) */
  startSentence: number;
  /** 0-based sentence end index (exclusive) */
  endSentence: number;
}

export interface ChunkOptions {
  /** Target size of each chunk in characters (default 2200). */
  targetChars?: number;
  /** Overlap with previous chunk in characters (default 400). */
  overlapChars?: number;
  /** Hard cap on number of chunks (default 30). */
  maxChunks?: number;
}

const DEFAULT_TARGET = 2200;
const DEFAULT_OVERLAP = 400;
const DEFAULT_MAX = 30;

/** Common abbreviations that should not end a sentence. */
const ABBREV =
  /\b(?:Mr|Mrs|Ms|Dr|Prof|Sr|Jr|vs|etc|approx|Fig|No|Vol|St|Ave|Dept|Univ|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec|U\.S|U\.K|e\.g|i\.e)\./gi;

/**
 * Split text into sentences without cutting on abbreviations or decimals.
 */
export function splitSentences(text: string): string[] {
  const normalized = text.replace(/\r\n/g, "\n").replace(/[ \t]+/g, " ").trim();
  if (!normalized) return [];

  // Protect abbreviations and decimals so the splitter ignores their periods.
  const protectedText = normalized
    .replace(ABBREV, (m) => m.replace(/\./g, "\u0001"))
    .replace(/(\d)\.(\d)/g, "$1\u0001$2");

  const raw = protectedText.match(/[^.!?]+(?:[.!?]+["')\]]*)?(?=\s|$)|[^.!?]+$/g);
  if (!raw) return [normalized];

  return raw
    .map((s) => s.replace(/\u0001/g, ".").trim())
    .filter(Boolean);
}

function firstWords(text: string, max = 8): string {
  const words = text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  const slice = words.slice(0, max).join(" ");
  return words.length > max ? `${slice}…` : slice || "Chunk";
}

/**
 * Sentence-aware sliding window with character-targeted size and overlap.
 * Overlap is measured in characters and realized as whole trailing sentences
 * so context carries cleanly into the next window.
 */
export function chunkTranscriptSlidingWindow(
  transcript: string,
  options: ChunkOptions = {}
): TranscriptChunk[] {
  const targetChars = Math.max(400, options.targetChars ?? DEFAULT_TARGET);
  const overlapChars = Math.max(
    0,
    Math.min(options.overlapChars ?? DEFAULT_OVERLAP, targetChars - 100)
  );
  const maxChunks = Math.max(1, options.maxChunks ?? DEFAULT_MAX);

  const sentences = splitSentences(transcript);
  if (sentences.length === 0) {
    const t = transcript.trim();
    return t
      ? [
          {
            index: 1,
            title: "Chunk 1",
            text: t,
            startSentence: 0,
            endSentence: 0,
          },
        ]
      : [];
  }

  // Single short transcript → one chunk
  const full = sentences.join(" ");
  if (full.length <= targetChars) {
    return [
      {
        index: 1,
        title: `Chunk 1 · ${firstWords(full)}`,
        text: full,
        startSentence: 0,
        endSentence: sentences.length,
      },
    ];
  }

  const chunks: TranscriptChunk[] = [];
  let start = 0;

  while (start < sentences.length && chunks.length < maxChunks) {
    let end = start;
    let size = 0;

    // Grow window until target (always take at least one sentence)
    while (end < sentences.length) {
      const nextLen = sentences[end].length + (end > start ? 1 : 0);
      if (end > start && size + nextLen > targetChars) break;
      size += nextLen;
      end += 1;
      if (size >= targetChars) break;
    }

    // If this is the last allowed chunk, absorb the rest
    if (chunks.length === maxChunks - 1) {
      end = sentences.length;
    }

    const text = sentences.slice(start, end).join(" ");
    chunks.push({
      index: chunks.length + 1,
      title: `Chunk ${chunks.length + 1} · ${firstWords(text)}`,
      text,
      startSentence: start,
      endSentence: end,
    });

    if (end >= sentences.length) break;

    // Next start: walk back from `end` until we cover ~overlapChars
    if (overlapChars <= 0) {
      start = end;
      continue;
    }

    let overlap = 0;
    let nextStart = end;
    for (let i = end - 1; i > start; i--) {
      overlap += sentences[i].length + 1;
      nextStart = i;
      if (overlap >= overlapChars) break;
    }
    // Ensure progress even if a single sentence is huge
    start = nextStart <= start ? end : nextStart;
  }

  // If we hit maxChunks early, append remainder to last chunk
  if (chunks.length && chunks[chunks.length - 1].endSentence < sentences.length) {
    const last = chunks[chunks.length - 1];
    const rest = sentences.slice(last.startSentence).join(" ");
    last.text = rest;
    last.endSentence = sentences.length;
    last.title = `Chunk ${last.index} · ${firstWords(rest)}`;
  }

  return chunks;
}
