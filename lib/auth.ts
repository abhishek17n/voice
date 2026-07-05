// Works in both Node.js (API routes) and Edge (middleware) using Web Crypto API

function toHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function computeSessionToken(): Promise<string> {
  const secret = process.env.AUTH_SECRET ?? "changeme";
  const password = process.env.AUTH_PASSWORD ?? "";
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(password)
  );
  return toHex(sig);
}

export const SESSION_COOKIE = "letterly_session";
