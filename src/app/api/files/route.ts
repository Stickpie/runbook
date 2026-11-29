import { randomUUID } from "crypto";
import { NextResponse } from "next/server";
import { listMetas, pdfKey, presignPdfUpload, saveMeta } from "@/lib/r2";
import type { FileMeta } from "@/lib/types";

export async function GET() {
  const files = await listMetas();
  return NextResponse.json({ files });
}

export async function POST(request: Request) {
  const body = (await request.json()) as {
    filename?: string;
    size?: number;
    contentType?: string;
  };

  const filename = body.filename?.trim();
  if (!filename || !filename.toLowerCase().endsWith(".pdf")) {
    return NextResponse.json(
      { error: "A PDF filename is required" },
      { status: 400 },
    );
  }

  const id = randomUUID();
  const contentType = body.contentType || "application/pdf";
  const now = new Date().toISOString();
  const meta: FileMeta = {
    id,
    filename,
    size: body.size ?? 0,
    contentType,
    status: "awaiting_upload",
    progress: 0,
    stage: "Waiting for upload",
    createdAt: now,
    updatedAt: now,
    pdfKey: pdfKey(id),
  };

  await saveMeta(meta);
  const { url } = await presignPdfUpload(id, contentType);

  return NextResponse.json({ id, uploadUrl: url, meta });
}
