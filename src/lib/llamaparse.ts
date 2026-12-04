type ParseJobCreate = {
  id: string;
  status: string;
};

type ParseJobGet = {
  job: {
    id: string;
    status: string;
    error_message?: string | null;
  };
  markdown?: {
    pages?: Array<{ page?: number; markdown?: string; success?: boolean }>;
  };
  markdown_full?: string;
};

const BASE = "https://api.cloud.llamaindex.ai";

function apiKey() {
  const key = process.env.LLAMA_CLOUD_API_KEY;
  if (!key) throw new Error("Missing LLAMA_CLOUD_API_KEY");
  return key;
}

async function sleep(ms: number) {
  await new Promise((r) => setTimeout(r, ms));
}

async function pollParseJob(jobId: string): Promise<ParseJobGet> {
  let result: ParseJobGet | null = null;
  // Large manuals can take a while; durable workflow steps can wait.
  for (let i = 0; i < 450; i++) {
    await sleep(2000);
    const getRes = await fetch(
      `${BASE}/api/v2/parse/${jobId}?expand=markdown,markdown_full`,
      { headers: { Authorization: `Bearer ${apiKey()}` } },
    );
    if (!getRes.ok) {
      throw new Error(
        `LlamaParse poll failed (${getRes.status}): ${await getRes.text()}`,
      );
    }
    result = (await getRes.json()) as ParseJobGet;
    const status = result.job?.status;
    if (status === "COMPLETED") return result;
    if (status === "FAILED" || status === "CANCELLED") {
      throw new Error(
        `LlamaParse ${status}: ${result.job?.error_message ?? "unknown error"}`,
      );
    }
  }
  throw new Error("LlamaParse timed out waiting for completion");
}

function pagesFromResult(result: ParseJobGet) {
  const pages = (result.markdown?.pages ?? [])
    .map((p, idx) => ({
      page: p.page ?? idx + 1,
      markdown: (p.markdown ?? "").trim(),
    }))
    .filter((p) => p.markdown.length > 0);

  const fullMarkdown =
    result.markdown_full?.trim() ||
    pages.map((p) => `<!-- page ${p.page} -->\n${p.markdown}`).join("\n\n");

  return { pages, fullMarkdown };
}

export async function parsePdfFromUrl(sourceUrl: string) {
  const createRes = await fetch(`${BASE}/api/v2/parse`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey()}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      source_url: sourceUrl,
      tier: "cost_effective",
      version: "latest",
    }),
  });

  if (!createRes.ok) {
    throw new Error(
      `LlamaParse create failed (${createRes.status}): ${await createRes.text()}`,
    );
  }

  const created = (await createRes.json()) as ParseJobCreate;
  if (!created.id) throw new Error("LlamaParse did not return a job id");
  const result = await pollParseJob(created.id);
  return pagesFromResult(result);
}

export async function parsePdfWithLlamaParse(
  pdfBytes: Uint8Array,
  filename: string,
): Promise<{ pages: Array<{ page: number; markdown: string }>; fullMarkdown: string }> {
  const form = new FormData();
  const copy = new Uint8Array(pdfBytes);
  form.append(
    "file",
    new Blob([copy], { type: "application/pdf" }),
    filename,
  );
  form.append(
    "configuration",
    JSON.stringify({
      tier: "cost_effective",
      version: "latest",
    }),
  );

  const createRes = await fetch(`${BASE}/api/v2/parse/upload`, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey()}` },
    body: form,
  });

  if (!createRes.ok) {
    throw new Error(
      `LlamaParse upload failed (${createRes.status}): ${await createRes.text()}`,
    );
  }

  const created = (await createRes.json()) as ParseJobCreate;
  if (!created.id) throw new Error("LlamaParse did not return a job id");
  const result = await pollParseJob(created.id);
  return pagesFromResult(result);
}
