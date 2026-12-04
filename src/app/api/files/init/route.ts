import { randomUUID } from "crypto";
import { NextResponse } from "next/server";
import { pdfKey, saveMeta } from "@/lib/r2";
import type { FileMeta } from "@/lib/types";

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
  const now = new Date().toISOString();
  const meta: FileMeta = {
    id,
    filename,
    size: body.size ?? 0,
    contentType: body.contentType || "application/pdf",
    status: "awaiting_upload",
    progress: 1,
    stage: "Receiving upload",
    createdAt: now,
    updatedAt: now,
    pdfKey: pdfKey(id),
  };
  await saveMeta(meta);

  return NextResponse.json({ id, meta });
}
