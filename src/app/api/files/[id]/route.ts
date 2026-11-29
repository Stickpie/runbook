import { NextResponse } from "next/server";
import { deleteUpload, loadMeta } from "@/lib/r2";

type Params = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Params) {
  const { id } = await params;
  const meta = await loadMeta(id);
  if (!meta) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  return NextResponse.json({ meta });
}

export async function DELETE(_request: Request, { params }: Params) {
  const { id } = await params;
  if (!id || id.includes("/") || id.includes("..")) {
    return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  }

  const meta = await loadMeta(id);
  if (!meta) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  await deleteUpload(id);
  return NextResponse.json({ ok: true, id });
}
