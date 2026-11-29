import { NextResponse } from "next/server";
import { datasetKey, getObjectText, loadMeta } from "@/lib/r2";

type Params = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Params) {
  const { id } = await params;
  const meta = await loadMeta(id);
  if (!meta) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  if (meta.status !== "ready") {
    return NextResponse.json(
      { error: "Dataset is not ready yet", status: meta.status },
      { status: 409 },
    );
  }

  const key = meta.datasetKey ?? datasetKey(id);
  const json = await getObjectText(key);
  if (!json) {
    return NextResponse.json({ error: "Dataset missing" }, { status: 404 });
  }

  const safeName = meta.filename.replace(/\.pdf$/i, "") || "runbook";
  return new NextResponse(json, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${safeName}.sft.json"`,
    },
  });
}
