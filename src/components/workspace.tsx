"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import type { FileMeta } from "@/lib/types";

const POLL_MS = 2500;
const DIRECT_LIMIT = 3 * 1024 * 1024;
const CHUNK_SIZE = 3 * 1024 * 1024;

function statusColor(status: FileMeta["status"]) {
  if (status === "ready") return "var(--ok)";
  if (status === "error") return "var(--err)";
  if (status === "awaiting_upload") return "var(--muted)";
  return "var(--warn)";
}

export function Workspace() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<FileMeta[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [pendingDelete, setPendingDelete] = useState<FileMeta | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [, startTransition] = useTransition();

  const active = useMemo(
    () =>
      files.filter((f) =>
        [
          "awaiting_upload",
          "uploaded",
          "parsing",
          "normalizing",
          "generating",
        ].includes(f.status),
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
    setUploadProgress(5);
    await new Promise<void>((resolve, reject) => {
      const form = new FormData();
      form.append("file", file);
      const xhr = new XMLHttpRequest();
      xhr.open("POST", "/api/files/upload");
      xhr.upload.onprogress = (event) => {
        if (!event.lengthComputable) return;
        const pct = Math.max(
          5,
          Math.min(92, Math.round((event.loaded / event.total) * 90)),
        );
        setUploadProgress(pct);
      };
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          setUploadProgress(100);
          resolve();
          return;
        }
        let message = `Upload failed (${xhr.status})`;
        try {
          const data = JSON.parse(xhr.responseText) as { error?: string };
          message = data.error || message;
        } catch {
          // keep default
        }
        reject(new Error(message));
      };
      xhr.onerror = () => reject(new TypeError("Network error while uploading"));
      xhr.send(form);
    });
  }

  async function uploadViaChunks(file: File) {
    setUploadProgress(1);
    const initRes = await fetch("/api/files/init", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        filename: file.name,
        size: file.size,
        contentType: file.type || "application/pdf",
      }),
    });
    const initData = await initRes.json();
    if (!initRes.ok) {
      throw new Error(initData.error || "Could not start upload");
    }

    const id = initData.id as string;
    const total = Math.ceil(file.size / CHUNK_SIZE);
    let uploadedBytes = 0;

    for (let index = 0; index < total; index++) {
      const start = index * CHUNK_SIZE;
      const end = Math.min(start + CHUNK_SIZE, file.size);
      const blob = file.slice(start, end);
      const form = new FormData();
      form.append("part", blob, `part-${index}`);
      form.append("index", String(index));
      form.append("total", String(total));

      const chunkRes = await fetch(`/api/files/${id}/chunk`, {
        method: "POST",
        body: form,
      });
      if (!chunkRes.ok) {
        let message = `Chunk ${index + 1}/${total} failed`;
        try {
          const data = await chunkRes.json();
          message = data.error || message;
        } catch {
          message = `${message} (${chunkRes.status})`;
        }
        throw new Error(message);
      }

      uploadedBytes += blob.size;
      // Reserve the last ~8% for assemble + queue.
      const pct = Math.min(
        92,
        Math.round((uploadedBytes / file.size) * 92),
      );
      setUploadProgress(Math.max(2, pct));
    }

    setUploadProgress(94);
    const completeRes = await fetch(`/api/files/${id}/complete`, {
      method: "POST",
    });
    const completeData = await completeRes.json();
    if (!completeRes.ok) {
      throw new Error(completeData.error || "Could not finish upload");
    }
    setUploadProgress(100);
  }

  async function onPick(fileList: FileList | null) {
    if (!fileList?.length) return;
    setError(null);
    setUploading(true);
    setUploadProgress(0);
    try {
      for (const file of Array.from(fileList)) {
        if (!file.name.toLowerCase().endsWith(".pdf")) {
          throw new Error(`${file.name} is not a PDF`);
        }
        setUploadProgress(0);
        if (file.size <= DIRECT_LIMIT) {
          await uploadViaServer(file);
        } else {
          await uploadViaChunks(file);
        }
      }
      await refresh();
    } catch (e) {
      const message =
        e instanceof TypeError
          ? "Network error while uploading. For large PDFs, keep this tab open until upload finishes."
          : e instanceof Error
            ? e.message
            : "Upload failed";
      setError(message);
    } finally {
      setUploading(false);
      setUploadProgress(0);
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
        <h1 className="display mb-4 text-5xl font-extrabold leading-[0.95] tracking-tight sm:text-6xl">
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
            className="upload-btn border border-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-[var(--accent)] transition hover:text-[var(--accent-ink)] disabled:hover:text-[var(--accent)]"
            style={{
              color:
                uploading && uploadProgress > 42
                  ? "var(--accent-ink)"
                  : undefined,
            }}
            aria-busy={uploading}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={uploading ? uploadProgress : undefined}
          >
            <span
              className="upload-btn__fill"
              style={{ width: uploading ? `${uploadProgress}%` : "0%" }}
              aria-hidden
            />
            <span className="upload-btn__label">
              {uploading ? `./upload ${uploadProgress}%` : "+ add pdf"}
            </span>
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
                <div className="flex flex-col gap-3">
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="break-all font-semibold tracking-tight text-[var(--ink)]">
                        <span className="text-[var(--muted)]">./</span>
                        {file.filename}
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-label={`Delete ${file.filename}`}
                      title="Delete"
                      onClick={() => setPendingDelete(file)}
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center text-[var(--muted)] transition hover:bg-[rgba(255,107,90,0.12)] hover:text-[var(--err)]"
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
                  <div className="flex flex-wrap items-center gap-2">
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
                  </div>
                </div>

                {[
                  "awaiting_upload",
                  "uploaded",
                  "parsing",
                  "normalizing",
                  "generating",
                ].includes(file.status) ? (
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
              Delete this file?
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
