import { NextResponse } from "next/server";
import { start } from "workflow/api";
import { getObjectBytes, loadMeta, saveMeta } from "@/lib/r2";
import { processManual } from "@/workflows/process-manual";

type Params = { params: Promise<{ id: string }> };

export async function POST(_request: Request, { params }: Params) {
  const { id } = await params;
  const meta = await loadMeta(id);
  if (!meta) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const pdf = await getObjectBytes(meta.pdfKey);
  if (!pdf || pdf.byteLength === 0) {
    return NextResponse.json(
      { error: "PDF not found in storage. Upload may have failed (check R2 CORS)." },
      { status: 400 },
    );
  }

  const next = {
    ...meta,
    status: "uploaded" as const,
    progress: 5,
    stage: "Queued for processing",
    size: pdf.byteLength,
    updatedAt: new Date().toISOString(),
  };
  await saveMeta(next);

  const run = await start(processManual, [id]);

  return NextResponse.json({
    ok: true,
    meta: next,
    runId: run.runId,
  });
}
