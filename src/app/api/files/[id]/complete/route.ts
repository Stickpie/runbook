import { NextResponse } from "next/server";
import { start } from "workflow/api";
import { assemblePdfFromChunks } from "@/lib/assemble";
import { headObjectSize, loadMeta, saveMeta } from "@/lib/r2";
import { processManual } from "@/workflows/process-manual";

type Params = { params: Promise<{ id: string }> };

export async function POST(_request: Request, { params }: Params) {
  const { id } = await params;
  if (!id || id.includes("/") || id.includes("..")) {
    return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  }

  const meta = await loadMeta(id);
  if (!meta) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  await saveMeta({
    ...meta,
    status: "uploaded",
    progress: 45,
    stage: "Assembling PDF in cloud storage",
    updatedAt: new Date().toISOString(),
  });

  let assembledBytes = 0;
  try {
    const expectedParts =
      meta.size > 0 ? Math.ceil(meta.size / (3 * 1024 * 1024)) : undefined;
    const assembled = await assemblePdfFromChunks(
      id,
      meta.contentType,
      meta.size > 0 ? meta.size : undefined,
      expectedParts,
    );
    assembledBytes = assembled.assembledBytes;
  } catch (err) {
    const message = err instanceof Error ? err.message : "Assemble failed";
    await saveMeta({
      ...meta,
      status: "error",
      progress: 100,
      stage: "Failed",
      error: message,
      updatedAt: new Date().toISOString(),
    });
    return NextResponse.json({ error: message }, { status: 500 });
  }

  const storedSize = await headObjectSize(meta.pdfKey);
  if (!storedSize || storedSize <= 0) {
    return NextResponse.json(
      { error: "Assembled PDF missing from storage" },
      { status: 500 },
    );
  }
  if (meta.size > 0 && storedSize !== meta.size) {
    const message = `Uploaded PDF incomplete: expected ${meta.size} bytes, stored ${storedSize}`;
    await saveMeta({
      ...meta,
      status: "error",
      progress: 100,
      stage: "Failed",
      error: message,
      updatedAt: new Date().toISOString(),
    });
    return NextResponse.json({ error: message }, { status: 500 });
  }

  const next = {
    ...meta,
    size: storedSize || assembledBytes,
    status: "uploaded" as const,
    progress: 5,
    stage: "Queued for processing",
    updatedAt: new Date().toISOString(),
    error: undefined,
  };
  await saveMeta(next);

  const run = await start(processManual, [id]);
  return NextResponse.json({ ok: true, meta: next, runId: run.runId });
}
