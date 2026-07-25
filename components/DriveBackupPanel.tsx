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
        className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center transition-colors"
      >
        <svg className="w-4 h-4 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M3 15a4 4 0 004 4h9a5 5 0 00.85-9.93A6 6 0 006.1 8.05 4.5 4.5 0 003 15z"
          />
        </svg>
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-2 w-72 bg-white rounded-2xl shadow-xl shadow-emerald-100 border border-emerald-50 p-4 z-50 text-slate-700">
          <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">Google Drive backup</p>

          {loading && <p className="text-xs text-slate-400">Loading…</p>}

          {!loading && configured === false && (
            <div className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-2 mb-2 whitespace-pre-wrap break-words">
              {setupHelp || "Not set up yet."}
            </div>
          )}

          {!loading && configured && (
            <>
              <button
                onClick={backupNow}
                disabled={backingUp}
                className="w-full text-xs font-semibold py-2 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 transition-colors mb-3"
              >
                {backingUp ? "Backing up…" : "Back up now"}
              </button>

              <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">Restore</p>
              {backups.length === 0 ? (
                <p className="text-xs text-slate-400 mb-2">No backups yet.</p>
              ) : (
                <>
                  <select
                    value={selectedId}
                    onChange={(e) => setSelectedId(e.target.value)}
                    className="w-full text-xs border border-slate-200 rounded-lg px-2 py-1.5 mb-2 bg-white"
                  >
                    <option value="">Choose a backup…</option>
                    {backups.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name} ({(b.createdTime ?? "").slice(0, 19).replace("T", " ")})
                      </option>
                    ))}
                  </select>
                  <label className="flex items-start gap-2 text-[11px] text-slate-500 mb-1.5">
                    <input
                      type="checkbox"
                      checked={wipeRecordings}
                      onChange={(e) => setWipeRecordings(e.target.checked)}
                      className="mt-0.5"
                    />
                    Delete recordings not in this backup
                  </label>
                  <label className="flex items-start gap-2 text-[11px] text-slate-500 mb-2">
                    <input
                      type="checkbox"
                      checked={confirmed}
                      onChange={(e) => setConfirmed(e.target.checked)}
                      className="mt-0.5"
                    />
                    I understand this overwrites the database
                  </label>
                  <button
                    onClick={restore}
                    disabled={!selectedId || !confirmed || restoringId !== null}
                    className="w-full text-xs font-semibold py-2 rounded-lg bg-slate-700 text-white hover:bg-slate-800 disabled:opacity-40 transition-colors"
                  >
                    {restoringId ? "Restoring…" : "Restore"}
                  </button>
                </>
              )}
            </>
          )}

          {message && <p className="text-[11px] text-slate-500 mt-2">{message}</p>}
        </div>
      )}
    </div>
  );
}
