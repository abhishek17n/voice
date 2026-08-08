"use client";

import { useState, useRef, useEffect, useCallback } from "react";

interface DriveBackupFile {
  id: string;
  name: string;
  size?: string;
  createdTime?: string;
}

export default function DriveBackupPanel() {
  const [open, setOpen] = useState(false);
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [setupHelp, setSetupHelp] = useState("");
  const [backups, setBackups] = useState<DriveBackupFile[]>([]);
  const [loading, setLoading] = useState(false);
  const [backingUp, setBackingUp] = useState(false);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [wipeRecordings, setWipeRecordings] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/backup/drive");
      const data = await res.json();
      setConfigured(Boolean(data.configured));
      setSetupHelp(data.error ?? "");
      setBackups(data.backups ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) refresh();
  }, [open, refresh]);

  useEffect(() => {
    function onClickOutside(e: MouseEvent) {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    if (open) document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, [open]);

  async function backupNow() {
    setBackingUp(true);
    setMessage("");
    try {
      const res = await fetch("/api/backup/drive", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Backup failed.");
      setMessage(`Backed up as ${data.backup.name}.`);
      await refresh();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Backup failed.");
    } finally {
      setBackingUp(false);
    }
  }

  async function restore() {
    if (!selectedId || !confirmed) return;
    setRestoringId(selectedId);
    setMessage("");
    try {
      const res = await fetch("/api/backup/drive/restore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fileId: selectedId, wipeRecordings }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Restore failed.");
      setMessage("Restored. Reload the page to see the changes.");
      setConfirmed(false);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Restore failed.");
    } finally {
      setRestoringId(null);
    }
  }

  return (
    <div className="relative" ref={panelRef}>
      <button
        onClick={() => setOpen((o) => !o)}
        title="Backup / restore via Google Drive"
        className={`btn-icon ${open ? "btn-icon-active" : ""}`}
      >
        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M3 15a4 4 0 004 4h9a5 5 0 00.85-9.93A6 6 0 006.1 8.05 4.5 4.5 0 003 15z"
          />
        </svg>
      </button>

      {open && (
        <div className="dropdown w-80">
          <p className="text-sm font-semibold text-ink-900">Google Drive backup</p>
          <p className="mt-1 mb-4 text-[12px] leading-relaxed text-ink-400">
            Snapshot your database and recordings.
          </p>

          {loading && <p className="text-xs text-ink-400">Loading…</p>}

          {!loading && configured === false && (
            <div className="banner-warn mb-2 !py-2 !text-xs whitespace-pre-wrap break-words">
              {setupHelp || "Not set up yet."}
            </div>
          )}

          {!loading && configured && (
            <>
              <button onClick={backupNow} disabled={backingUp} className="btn-primary mb-4 w-full !py-2.5 !text-xs">
                {backingUp ? "Backing up…" : "Back up now"}
              </button>

              <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-400">Restore</p>
              {backups.length === 0 ? (
                <p className="mb-2 text-xs text-ink-400">No backups yet.</p>
              ) : (
                <>
                  <select
                    value={selectedId}
                    onChange={(e) => setSelectedId(e.target.value)}
                    className="field mb-2 !py-2 text-xs"
                  >
                    <option value="">Choose a backup…</option>
                    {backups.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name} ({(b.createdTime ?? "").slice(0, 19).replace("T", " ")})
                      </option>
                    ))}
                  </select>
                  <label className="mb-1.5 flex items-start gap-2 text-[11px] text-ink-500">
                    <input
                      type="checkbox"
                      checked={wipeRecordings}
                      onChange={(e) => setWipeRecordings(e.target.checked)}
                      className="mt-0.5 rounded border-ink-300 text-bloom-600"
                    />
                    Delete recordings not in this backup
                  </label>
                  <label className="mb-3 flex items-start gap-2 text-[11px] text-ink-500">
                    <input
                      type="checkbox"
                      checked={confirmed}
                      onChange={(e) => setConfirmed(e.target.checked)}
                      className="mt-0.5 rounded border-ink-300 text-bloom-600"
                    />
                    I understand this overwrites the database
                  </label>
                  <button
                    onClick={restore}
                    disabled={!selectedId || !confirmed || restoringId !== null}
                    className="btn-secondary w-full !bg-ink-900 !text-white !border-ink-900 hover:!bg-ink-800 !text-xs !py-2.5"
                  >
                    {restoringId ? "Restoring…" : "Restore"}
                  </button>
                </>
              )}
            </>
          )}

          {message && <p className="mt-3 text-[11px] leading-relaxed text-ink-500">{message}</p>}
        </div>
      )}
    </div>
  );
}
