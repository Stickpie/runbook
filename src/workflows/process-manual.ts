import {
  generateSftForProcedure,
  normalizeProcedures,
  passagesFromPages,
} from "@/lib/groq";
import { parsePdfFromUrl, parsePdfWithLlamaParse } from "@/lib/llamaparse";
import {
  datasetKey,
  getObjectBytes,
  loadMeta,
  pdfKey,
  presignPdfDownload,
  putJson,
  saveMeta,
} from "@/lib/r2";
import type { Dataset, FileMeta, Passage, Procedure, SftExample } from "@/lib/types";

async function updateProgress(
  id: string,
  patch: Partial<FileMeta>,
): Promise<FileMeta> {
  "use step";
  const current = await loadMeta(id);
  if (!current) throw new Error(`Missing meta for ${id}`);
  const next: FileMeta = {
    ...current,
    ...patch,
    updatedAt: new Date().toISOString(),
  };
  await saveMeta(next);
  return next;
}

async function runParse(id: string, filename: string) {
  "use step";
  let parsed: {
    pages: Array<{ page: number; markdown: string }>;
    fullMarkdown: string;
  };

  try {
    const { url } = await presignPdfDownload(id);
    parsed = await parsePdfFromUrl(url);
  } catch {
    // Fallback for environments where LlamaParse cannot fetch the signed URL.
    const bytes = await getObjectBytes(pdfKey(id));
    if (!bytes) throw new Error("PDF missing in R2");
    parsed = await parsePdfWithLlamaParse(bytes, filename);
  }

  if (parsed.pages.length === 0) {
    throw new Error("LlamaParse returned no page text");
  }

  const passages = passagesFromPages(parsed.pages);
  await putJson(`uploads/${id}/passages.json`, passages);
  await putJson(`uploads/${id}/pages.json`, parsed.pages);
  return { pageCount: parsed.pages.length, pages: parsed.pages, passages };
}

async function runNormalize(
  id: string,
  pages: Array<{ page: number; markdown: string }>,
  passages: Passage[],
) {
  "use step";
  const procedures = await normalizeProcedures(pages, passages);
  await putJson(`uploads/${id}/procedures.json`, procedures);
  return procedures;
}

async function runGenerate(
  id: string,
  procedures: Procedure[],
  passages: Passage[],
) {
  "use step";
  const examples: SftExample[] = [];
  for (const procedure of procedures) {
    const batch = await generateSftForProcedure(procedure, passages);
    examples.push(...batch);
  }
  await putJson(`uploads/${id}/examples.json`, examples);
  return examples;
}

async function runFinalize(
  id: string,
  filename: string,
  pageCount: number,
  procedures: Procedure[],
  examples: SftExample[],
  passages: Passage[],
) {
  "use step";
  const dataset: Dataset = {
    version: 1,
    generatedAt: new Date().toISOString(),
    source: { fileId: id, filename, pageCount },
    procedures,
    examples,
    passages,
  };
  const key = datasetKey(id);
  await putJson(key, dataset);
  return { key, exampleCount: examples.length, procedureCount: procedures.length };
}

export async function processManual(id: string) {
  "use workflow";

  const meta = await updateProgress(id, {
    status: "parsing",
    progress: 10,
    stage: "Extracting text + OCR with LlamaParse",
  });

  try {
    const parsed = await runParse(id, meta.filename);
    await updateProgress(id, {
      status: "normalizing",
      progress: 40,
      stage: "Normalizing procedures with teacher model",
      pageCount: parsed.pageCount,
    });

    const procedures = await runNormalize(id, parsed.pages, parsed.passages);
    await updateProgress(id, {
      status: "generating",
      progress: 65,
      stage: "Generating SFT question/answer pairs",
      procedureCount: procedures.length,
    });

    const examples = await runGenerate(id, procedures, parsed.passages);
    const finalized = await runFinalize(
      id,
      meta.filename,
      parsed.pageCount,
      procedures,
      examples,
      parsed.passages,
    );

    await updateProgress(id, {
      status: "ready",
      progress: 100,
      stage: "Dataset ready",
      datasetKey: finalized.key,
      exampleCount: finalized.exampleCount,
      procedureCount: finalized.procedureCount,
      pageCount: parsed.pageCount,
      error: undefined,
    });

    return { ok: true as const, id };
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : typeof err === "string"
          ? err
          : err && typeof err === "object" && "message" in err
            ? String((err as { message: unknown }).message)
            : "Unknown processing error";
    await updateProgress(id, {
      status: "error",
      progress: 100,
      stage: "Failed",
      error: message.slice(0, 2000),
    });
    throw err;
  }
}
