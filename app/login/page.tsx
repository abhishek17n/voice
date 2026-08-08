"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { BrandMark } from "@/components/AppShell";

export default function LoginPage() {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    const res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password }),
    });
    setLoading(false);
    if (res.ok) {
      router.push("/");
      router.refresh();
    } else {
      setError("Incorrect password");
      setPassword("");
    }
  }

  return (
    <main className="relative min-h-screen overflow-hidden">
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute -left-24 -top-10 h-[28rem] w-[28rem] rounded-full bg-bloom-400/20 blur-3xl animate-shimmer" />
        <div className="absolute -right-20 bottom-0 h-[24rem] w-[24rem] rounded-full bg-rec/12 blur-3xl" />
        <div className="absolute left-1/3 top-1/2 h-56 w-56 -translate-y-1/2 rounded-full bg-white/40 blur-3xl" />
      </div>

      <div className="relative grid min-h-screen lg:grid-cols-[1.1fr_0.9fr]">
        <section className="relative hidden flex-col justify-between overflow-hidden px-12 py-12 lg:flex xl:px-16">
          <div className="absolute inset-6 rounded-[36px] border border-white/50 bg-white/25 shadow-glass backdrop-blur-sm" />
          <div className="relative flex items-center gap-3">
            <BrandMark />
            <div>
              <div className="text-[14px] font-semibold tracking-tight">Voice</div>
              <div className="font-display text-[13px] italic text-ink-400">studio</div>
            </div>
          </div>

          <div className="relative max-w-lg animate-rise">
            <p className="page-kicker">Private workspace</p>
            <h1 className="mt-4 font-display text-[3.6rem] leading-[1.02] tracking-display text-ink-900">
              Record once.
              <br />
              <span className="italic text-bloom-600">Understand</span> forever.
            </h1>
            <p className="mt-6 max-w-sm text-[15px] leading-relaxed text-ink-500">
              A calm place for meetings and thoughts — transcribed with care, then shaped into notes that last.
            </p>
            <div className="mt-8 flex flex-wrap gap-2">
              <span className="chip-neutral">Local-first</span>
              <span className="chip-neutral">Whisper</span>
              <span className="chip-accent">Beautiful notes</span>
            </div>
          </div>

          <p className="relative text-[12px] text-ink-400">Your machine · Your voice · Your archive</p>
        </section>

        <section className="flex items-center justify-center px-4 py-12">
          <div className="w-full max-w-[390px] animate-rise">
            <div className="mb-8 flex flex-col items-center text-center lg:items-start lg:text-left">
              <div className="mb-5 lg:hidden">
                <BrandMark size="lg" />
              </div>
              <p className="page-kicker">Sign in</p>
              <h2 className="mt-2 font-display text-[2.15rem] tracking-display text-ink-900">
                Welcome <span className="italic text-bloom-600">back</span>
              </h2>
              <p className="mt-2 text-[14px] text-ink-500">Enter your password to open the studio.</p>
            </div>

            <div className="card p-7 sm:p-8 shadow-float">
              <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                <div>
                  <label
                    htmlFor="password"
                    className="mb-2 block text-[10.5px] font-semibold uppercase tracking-[0.16em] text-ink-400"
                  >
                    Password
                  </label>
                  <input
                    id="password"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    autoFocus
                    required
                    className="field"
                  />
                </div>

                {error && (
                  <div className="banner-danger !py-2.5 !text-xs" role="alert">
                    {error}
                  </div>
                )}

                <button type="submit" disabled={loading || !password} className="btn-primary mt-1 w-full !py-3">
                  {loading ? "Checking…" : "Enter studio"}
                </button>
              </form>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
