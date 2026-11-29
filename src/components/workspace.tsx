"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import type { FileMeta } from "@/lib/types";

const POLL_MS = 2500;
const DIRECT_LIMIT = 4 * 1024 * 1024;

function statusColor(status: FileMeta["status"]) {
  if (status === "ready") return "var(--ok)";
  if (status === "error") return "var(--err)";
  if (status === "awaiting_upload") return "var(--muted)";
  return "var(--warn)";
}

function formatBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

export function Workspace() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<FileMeta[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<FileMeta | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [, startTransition] = useTransition();

  const active = useMemo(
    () =>
      files.filter((f) =>
        ["uploaded", "parsing", "normalizing", "generating"].includes(f.status),
      ),
    [files],
  );

  async function refresh() {
    const res = await fetch("/api/files", { cache: "no-store" });
    if (!res.ok) throw new Error("Could not load files");
    const data = (await res.json()) as { files: FileMeta[] };
    setFiles(data.files);
  }

  useEffect(() => {
    startTransition(() => {
      void refresh().catch((e) =>
        setError(e instanceof Error ? e.message : "Failed to load"),
      );
    });
  }, []);

  useEffect(() => {
    if (active.length === 0) return;
    const timer = setInterval(() => {
      void refresh().catch(() => undefined);
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [active.length]);

  async function uploadViaServer(file: File) {
    const form = new FormData();
    form.append("file", file);
    const res = await fetch("/api/files/upload", { method: "POST", body: form });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Upload failed");
  }

  async function uploadViaPresign(file: File) {
    const create = await fetch("/api/files", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        filename: file.name,
        size: file.size,
        contentType: file.type || "application/pdf",
      }),
    });
    const created = await create.json();
    if (!create.ok) throw new Error(created.error || "Could not create upload");

    const put = await fetch(created.uploadUrl as string, {
      method: "PUT",
      headers: { "Content-Type": file.type || "application/pdf" },
      body: file,
    });
    if (!put.ok) {
      throw new Error(
        "Direct R2 upload blocked. Add CORS on the runbook-pdfs bucket (see About), or use a PDF under 4MB.",
      );
    }

    const processRes = await fetch(`/api/files/${created.id}/process`, {
      method: "POST",
    });
    const processData = await processRes.json();
    if (!processRes.ok) throw new Error(processData.error || "Process failed");
  }

  async function onPick(fileList: FileList | null) {
    if (!fileList?.length) return;
    setError(null);
    setUploading(true);
    try {
      for (const file of Array.from(fileList)) {
        if (!file.name.toLowerCase().endsWith(".pdf")) {
          throw new Error(`${file.name} is not a PDF`);
        }
        if (file.size <= DIRECT_LIMIT) {
          await uploadViaServer(file);
        } else {
          await uploadViaPresign(file);
        }
      }
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  async function confirmDelete() {
    if (!pendingDelete) return;
    setDeleting(true);
    setError(null);
    try {
      const res = await fetch(`/api/files/${pendingDelete.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Delete failed");
      setPendingDelete(null);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Delete failed");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <main className="mx-auto w-full max-w-5xl px-6 pb-24 pt-8">
      <section className="rise mb-14 max-w-2xl">
        <p className="prompt mb-3 text-xs font-semibold uppercase tracking-[0.18em] text-[var(--accent)]">
          sft from manuals
        </p>
        <h1 className="display mb-4 text-5xl font-extrabold leading-[1.05] tracking-tight sm:text-6xl">
          Runbook
          <span className="cursor-blink" aria-hidden />
        </h1>
        <ol className="mt-2 max-w-xl space-y-2 text-base leading-relaxed text-[var(--muted)] sm:text-lg">
          <li>
            <span className="text-[var(--ok)]">1)</span> Add a device PDF
            (manual, install guide, or connection doc).
          </li>
          <li>
            <span className="text-[var(--ok)]">2)</span> Runbook OCRs the pages,
            normalizes procedures, and drafts agent Q&A pairs.
          </li>
          <li>
            <span className="text-[var(--ok)]">3)</span> Download the SFT JSON
            dataset for fine-tuning.
          </li>
        </ol>
        <div className="mt-8 flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={uploading}
            onClick={() => inputRef.current?.click()}
            className="border border-[var(--accent)] bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-[var(--accent-ink)] transition hover:brightness-110 disabled:opacity-60"
          >
            {uploading ? "./upload …" : "+ add pdf"}
          </button>
          <input
            ref={inputRef}
            type="file"
            accept="application/pdf,.pdf"
            multiple
            className="hidden"
            onChange={(e) => void onPick(e.target.files)}
          />
        </div>
        {error ? (
          <p className="mt-4 text-sm font-medium text-[var(--err)]">
            err: {error}
          </p>
        ) : null}
      </section>

      <section className="rise" style={{ animationDelay: "80ms" }}>
        <div className="mb-4 flex items-end justify-between gap-4 border-b border-[var(--line)] pb-3">
          <h2 className="display text-2xl font-bold tracking-tight">
            <span className="text-[var(--cursor)]">$</span> files
          </h2>
          <p className="text-xs text-[var(--muted)]">{files.length} uploaded</p>
        </div>

        {files.length === 0 ? (
          <div className="border border-dashed border-[var(--line)] bg-[var(--panel)] px-6 py-16 text-center text-sm text-[var(--muted)]">
            <span className="text-[var(--cursor)]">$</span> no manuals yet. add
            a pdf to start a dataset run.
          </div>
        ) : (
          <ul className="space-y-2">
            {files.map((file) => (
              <li
                key={file.id}
                className="border border-[var(--line)] bg-[var(--panel)] px-4 py-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold tracking-tight text-[var(--ink)]">
                      <span className="text-[var(--muted)]">./</span>
                      {file.filename}
                    </p>
                    <p className="mt-1 text-xs text-[var(--muted)]">
                      {formatBytes(file.size)}
                      {file.pageCount ? ` · ${file.pageCount} pages` : ""}
                      {file.procedureCount
                        ? ` · ${file.procedureCount} procedures`
                        : ""}
                      {file.exampleCount
                        ? ` · ${file.exampleCount} examples`
                        : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 sm:gap-3">
                    <span
                      className="text-[10px] font-semibold uppercase tracking-[0.14em]"
                      style={{ color: statusColor(file.status) }}
                    >
                      [{file.status.replaceAll("_", " ")}]
                    </span>
                    {file.status === "ready" ? (
                      <a
                        href={`/api/files/${file.id}/download`}
                        className="border border-[var(--ok)] px-3 py-1.5 text-xs font-semibold text-[var(--ok)] transition hover:bg-[var(--ok)] hover:text-[var(--bg)]"
                      >
                        download json
                      </a>
                    ) : null}
                    <button
                      type="button"
                      aria-label={`Delete ${file.filename}`}
                      title="Delete"
                      onClick={() => setPendingDelete(file)}
                      className="ml-1 inline-flex h-8 w-8 items-center justify-center text-[var(--muted)] transition hover:bg-[rgba(255,107,90,0.12)] hover:text-[var(--err)]"
                    >
                      <svg
                        width="14"
                        height="14"
                        viewBox="0 0 14 14"
                        fill="none"
                        aria-hidden
                      >
                        <path
                          d="M3 3l8 8M11 3L3 11"
                          stroke="currentColor"
                          strokeWidth="1.75"
                          strokeLinecap="round"
                        />
                      </svg>
                    </button>
                  </div>
                </div>

                {["uploaded", "parsing", "normalizing", "generating"].includes(
                  file.status,
                ) ? (
                  <div className="mt-4">
                    <div className="mb-2 flex items-center justify-between text-xs text-[var(--muted)]">
                      <span className="pulse-soft">{file.stage}</span>
                      <span>{file.progress}%</span>
                    </div>
                    <div className="progress-track">
                      <div
                        className="progress-fill"
                        style={{ width: `${file.progress}%` }}
                      />
                    </div>
                  </div>
                ) : null}

                {file.status === "error" && file.error ? (
                  <p className="mt-3 text-xs text-[var(--err)]">{file.error}</p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      {pendingDelete ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[rgba(0,0,0,0.72)] px-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-title"
          onClick={() => {
            if (!deleting) setPendingDelete(null);
          }}
        >
          <div
            className="w-full max-w-md border border-[var(--line)] bg-[var(--panel-strong)] p-6 shadow-[var(--shadow)]"
            onClick={(e) => e.stopPropagation()}
          >
            <h3
              id="delete-title"
              className="display text-xl font-bold tracking-tight"
            >
              <span className="text-[var(--err)]">rm</span> this file?
            </h3>
            <p className="mt-3 text-sm text-[var(--muted)]">
              This permanently removes{" "}
              <span className="font-semibold text-[var(--ink)]">
                {pendingDelete.filename}
              </span>
              , its generated dataset JSON, and all related parse artifacts from
              storage.
            </p>
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setPendingDelete(null)}
                className="border border-[var(--line)] px-4 py-2 text-xs font-semibold uppercase tracking-wide transition hover:border-[var(--muted)] disabled:opacity-60"
              >
                cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void confirmDelete()}
                className="border border-[var(--err)] bg-[var(--err)] px-4 py-2 text-xs font-semibold uppercase tracking-wide text-[var(--bg)] transition hover:brightness-110 disabled:opacity-60"
              >
                {deleting ? "deleting…" : "delete"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
}
