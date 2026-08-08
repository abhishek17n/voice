"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

export function BrandMark({ size = "md" }: { size?: "sm" | "md" | "lg" }) {
  const box =
    size === "lg"
      ? "h-11 w-11 rounded-[15px]"
      : size === "sm"
        ? "h-7 w-7 rounded-[10px]"
        : "h-9 w-9 rounded-[13px]";
  const icon = size === "lg" ? "h-[18px] w-[18px]" : size === "sm" ? "h-3.5 w-3.5" : "h-4 w-4";
  return (
    <div className={`brand-mark ${box}`}>
      <svg className={icon} viewBox="0 0 24 24" fill="none" aria-hidden>
        <path
          d="M8 10.5v3M11 8v8M14 9.5v5M17 11v2"
          stroke="currentColor"
          strokeWidth="2.15"
          strokeLinecap="round"
        />
        <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.35" opacity="0.35" />
      </svg>
    </div>
  );
}

function NavIcon({ name }: { name: "library" | "record" }) {
  if (name === "record") {
    return (
      <span className="relative flex h-1.5 w-1.5">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-current opacity-30" />
        <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-current" />
      </span>
    );
  }
  return (
    <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.7}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M4 7h16M4 12h11M4 17h14" />
    </svg>
  );
}

export function AppShell({
  children,
  wide,
  title,
  actions,
  hideRail = false,
}: {
  children: ReactNode;
  wide?: boolean;
  title?: string;
  actions?: ReactNode;
  hideRail?: boolean;
}) {
  const pathname = usePathname();
  const onLibrary = pathname === "/";
  const onRecord = pathname?.startsWith("/record");
  const barTitle = title || (onRecord ? "Record" : pathname?.startsWith("/transcript") ? "Recording" : "Library");

  if (hideRail) {
    return <div className="shell">{children}</div>;
  }

  return (
    <div className="shell">
      <div className="shell-frame">
        <aside className="rail">
          <div className="rail-inner">
            <div className="rail-brand">
              <BrandMark />
              <div>
                <div className="text-[14px] font-semibold tracking-tight text-ink-900">Voice</div>
                <div className="font-display text-[12px] italic text-ink-400">studio</div>
              </div>
            </div>

            <nav className="rail-nav" aria-label="Primary">
              <Link href="/" className={onLibrary ? "rail-link rail-link-active" : "rail-link"}>
                <NavIcon name="library" />
                Library
              </Link>
              <Link href="/record" className={onRecord ? "rail-link rail-link-active" : "rail-link"}>
                <NavIcon name="record" />
                Record
              </Link>
            </nav>

            <div className="rail-footer">
              <div className="rounded-2xl border border-white/60 bg-white/50 p-3">
                <p className="font-display text-[13px] leading-snug tracking-tight text-ink-600">
                  Capture → notes
                </p>
              </div>
            </div>
          </div>
        </aside>

        <div className="workspace">
          {/* Mobile: compact single bar */}
          <header className="topbar">
            <Link href="/" className="flex min-w-0 items-center gap-2">
              <BrandMark size="sm" />
              <span className="truncate text-[13px] font-semibold tracking-tight">{barTitle}</span>
            </Link>
            <div className="flex shrink-0 items-center gap-1">{actions}</div>
          </header>

          {/* Desktop: slim actions-only bar (no duplicate page title) */}
          {actions && (
            <div className="workspace-bar">
              <div className="flex shrink-0 items-center gap-1.5">{actions}</div>
            </div>
          )}

          <div className={wide ? "workspace-wide" : "workspace-inner"}>{children}</div>
        </div>
      </div>
    </div>
  );
}

export function BackLink({ href = "/", label = "Library" }: { href?: string; label?: string }) {
  return (
    <Link href={href} className="btn-ghost !rounded-full !px-2 !py-1 !text-[12px]">
      <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
      </svg>
      {label}
    </Link>
  );
}
