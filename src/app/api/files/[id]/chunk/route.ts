import { NextResponse } from "next/server";
import { loadMeta, putBytes, saveMeta } from "@/lib/r2";

type Params = { params: Promise<{ id: string }> };

const MAX_CHUNK = 3.5 * 1024 * 1024;

export async function POST(request: Request, { params }: Params) {
  const { id } = await params;
  if (!id || id.includes("/") || id.includes("..")) {
    return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  }

  const meta = await loadMeta(id);
  if (!meta) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const form = await request.formData();
  const part = form.get("part");
  const indexRaw = form.get("index");
  const totalRaw = form.get("total");

  if (!(part instanceof File)) {
    return NextResponse.json({ error: "part is required" }, { status: 400 });
  }

  const index = Number(indexRaw);
  const total = Number(totalRaw);
  if (!Number.isInteger(index) || index < 0 || !Number.isInteger(total) || total < 1) {
    return NextResponse.json({ error: "Invalid chunk index" }, { status: 400 });
  }
  if (part.size > MAX_CHUNK) {
    return NextResponse.json(
      { error: `Chunk too large (max ${Math.floor(MAX_CHUNK)} bytes)` },
      { status: 413 },
    );
  }

  const bytes = Buffer.from(await part.arrayBuffer());
  await putBytes(
    `uploads/${id}/parts/${String(index).padStart(5, "0")}`,
    bytes,
    "application/octet-stream",
  );

  const received = index + 1;
  const progress = Math.min(40, Math.round((received / total) * 40));
  await saveMeta({
    ...meta,
    status: "awaiting_upload",
    progress,
    stage: `Uploading chunk ${received}/${total}`,
    updatedAt: new Date().toISOString(),
  });

  return NextResponse.json({ ok: true, index, received, total });
}
