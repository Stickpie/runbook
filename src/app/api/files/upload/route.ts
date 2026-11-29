import { randomUUID } from "crypto";
import { NextResponse } from "next/server";
import { start } from "workflow/api";
import { pdfKey, putBytes, saveMeta } from "@/lib/r2";
import type { FileMeta } from "@/lib/types";
import { processManual } from "@/workflows/process-manual";

// Server-side upload fallback for when browser→R2 CORS is not configured yet.
export async function POST(request: Request) {
  const form = await request.formData();
  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "file is required" }, { status: 400 });
  }
  if (!file.name.toLowerCase().endsWith(".pdf")) {
    return NextResponse.json({ error: "Only PDF files are supported" }, { status: 400 });
  }

  const id = randomUUID();
  const bytes = Buffer.from(await file.arrayBuffer());
  const key = pdfKey(id);
  await putBytes(key, bytes, file.type || "application/pdf");

  const now = new Date().toISOString();
  const meta: FileMeta = {
    id,
    filename: file.name,
    size: bytes.byteLength,
    contentType: file.type || "application/pdf",
    status: "uploaded",
    progress: 5,
    stage: "Queued for processing",
    createdAt: now,
    updatedAt: now,
    pdfKey: key,
  };
  await saveMeta(meta);

  const run = await start(processManual, [id]);
  return NextResponse.json({ id, meta, runId: run.runId });
}
