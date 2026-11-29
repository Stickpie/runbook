import Groq from "groq-sdk";
import type { Passage, Procedure, SftExample } from "./types";

const MODEL = "openai/gpt-oss-120b";

function client() {
  const key = process.env.GROQ_API_KEY;
  if (!key) throw new Error("Missing GROQ_API_KEY");
  return new Groq({ apiKey: key });
}

async function structuredJson<T>(
  system: string,
  user: string,
  schemaName: string,
  schema: Record<string, unknown>,
): Promise<T> {
  const groq = client();
  const completion = await groq.chat.completions.create({
    model: MODEL,
    temperature: 0.2,
    messages: [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
    response_format: {
      type: "json_schema",
      json_schema: {
        name: schemaName,
        strict: true,
        schema,
      },
    },
  });

  const content = completion.choices[0]?.message?.content;
  if (!content) throw new Error("Groq returned empty content");
  return JSON.parse(content) as T;
}

function chunkPages(
  pages: Array<{ page: number; markdown: string }>,
  maxChars = 12000,
) {
  const chunks: Array<{ pages: number[]; text: string }> = [];
  let buf: string[] = [];
  let pageNums: number[] = [];
  let size = 0;

  for (const page of pages) {
    const block = `\n\n=== PAGE ${page.page} ===\n${page.markdown}`;
    if (size + block.length > maxChars && buf.length) {
      chunks.push({ pages: pageNums, text: buf.join("") });
      buf = [];
      pageNums = [];
      size = 0;
    }
    buf.push(block);
    pageNums.push(page.page);
    size += block.length;
  }
  if (buf.length) chunks.push({ pages: pageNums, text: buf.join("") });
  return chunks;
}

export function passagesFromPages(
  pages: Array<{ page: number; markdown: string }>,
): Passage[] {
  const passages: Passage[] = [];
  let counter = 1;
  for (const page of pages) {
    const parts = page.markdown
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter((p) => p.length > 40);
    for (const part of parts) {
      passages.push({
        id: `p${page.page}-${counter++}`,
        page: page.page,
        text: part.slice(0, 2000),
      });
    }
  }
  return passages;
}

const procedureSchema = {
  type: "object",
  additionalProperties: false,
  required: ["procedures"],
  properties: {
    procedures: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "title",
          "device",
          "fields",
          "prerequisites",
          "steps",
          "successCheck",
          "sourcePassageIds",
        ],
        properties: {
          title: { type: "string" },
          device: { type: "string" },
          fields: {
            type: "object",
            additionalProperties: {
              anyOf: [
                { type: "string" },
                { type: "number" },
                { type: "null" },
                { type: "array", items: { type: "string" } },
              ],
            },
          },
          prerequisites: { type: "array", items: { type: "string" } },
          steps: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["order", "text", "passageIds"],
              properties: {
                order: { type: "number" },
                text: { type: "string" },
                passageIds: { type: "array", items: { type: "string" } },
              },
            },
          },
          successCheck: { type: "string" },
          sourcePassageIds: { type: "array", items: { type: "string" } },
        },
      },
    },
  },
} as const;

// Groq strict mode often rejects additionalProperties maps — use a fixed dynamic field bag instead.
const procedureSchemaStrict = {
  type: "object",
  additionalProperties: false,
  required: ["procedures"],
  properties: {
    procedures: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "title",
          "device",
          "model",
          "firmwareRange",
          "protocol",
          "extraFields",
          "prerequisites",
          "steps",
          "successCheck",
          "sourcePassageIds",
        ],
        properties: {
          title: { type: "string" },
          device: { type: "string" },
          model: { type: "string" },
          firmwareRange: { type: "string" },
          protocol: { type: "string" },
          extraFields: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["key", "value"],
              properties: {
                key: { type: "string" },
                value: { type: "string" },
              },
            },
          },
          prerequisites: { type: "array", items: { type: "string" } },
          steps: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["order", "text", "passageIds"],
              properties: {
                order: { type: "number" },
                text: { type: "string" },
                passageIds: { type: "array", items: { type: "string" } },
              },
            },
          },
          successCheck: { type: "string" },
          sourcePassageIds: { type: "array", items: { type: "string" } },
        },
      },
    },
  },
} as const;

type RawProcedures = {
  procedures: Array<{
    title: string;
    device: string;
    model: string;
    firmwareRange: string;
    protocol: string;
    extraFields: Array<{ key: string; value: string }>;
    prerequisites: string[];
    steps: Array<{ order: number; text: string; passageIds: string[] }>;
    successCheck: string;
    sourcePassageIds: string[];
  }>;
};

export async function normalizeProcedures(
  pages: Array<{ page: number; markdown: string }>,
  passages: Passage[],
): Promise<Procedure[]> {
  const chunks = chunkPages(pages);
  const all: Procedure[] = [];
  let procCounter = 1;

  for (const chunk of chunks) {
    const relevantPassages = passages.filter((p) =>
      chunk.pages.includes(p.page),
    );
    const passageIndex = relevantPassages
      .map((p) => `- ${p.id} (page ${p.page}): ${p.text.slice(0, 400)}`)
      .join("\n");

    const raw = await structuredJson<RawProcedures>(
      `You are Runbook's procedure normalizer for device connection manuals.
Extract distinct troubleshooting / connection / setup procedures from the manual excerpt.
Differentiate devices clearly (e.g. Raspberry Pi vs TV).
Fields must be grounded in the text. Use empty string when unknown.
sourcePassageIds and step passageIds MUST reference provided passage IDs only.
A procedure may span pages. Skip marketing fluff.`,
      `PASSAGES:\n${passageIndex}\n\nMANUAL EXCERPT:\n${chunk.text}`,
      "procedure_batch",
      procedureSchemaStrict as unknown as Record<string, unknown>,
    );

    for (const item of raw.procedures) {
      const fields: Record<string, string | string[] | number | null> = {
        model: item.model,
        firmwareRange: item.firmwareRange,
        protocol: item.protocol,
      };
      for (const extra of item.extraFields ?? []) {
        if (extra.key) fields[extra.key] = extra.value;
      }
      all.push({
        id: `proc-${procCounter++}`,
        title: item.title,
        device: item.device || "unknown",
        fields,
        prerequisites: item.prerequisites ?? [],
        steps: (item.steps ?? []).map((s, i) => ({
          order: s.order || i + 1,
          text: s.text,
          passageIds: s.passageIds ?? [],
        })),
        successCheck: item.successCheck || "",
        sourcePassageIds: item.sourcePassageIds ?? [],
      });
    }
  }

  void procedureSchema;
  return all;
}

const sftSchema = {
  type: "object",
  additionalProperties: false,
  required: ["examples"],
  properties: {
    examples: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "agentRequest",
          "referenceResponse",
          "supportingPassages",
        ],
        properties: {
          agentRequest: { type: "string" },
          referenceResponse: { type: "string" },
          supportingPassages: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["stepIndex", "passageIds", "quote"],
              properties: {
                stepIndex: { type: "number" },
                passageIds: { type: "array", items: { type: "string" } },
                quote: { type: "string" },
              },
            },
          },
        },
      },
    },
  },
} as const;

type RawSft = {
  examples: Array<{
    agentRequest: string;
    referenceResponse: string;
    supportingPassages: Array<{
      stepIndex: number;
      passageIds: string[];
      quote: string;
    }>;
  }>;
};

export async function generateSftForProcedure(
  procedure: Procedure,
  passages: Passage[],
): Promise<SftExample[]> {
  const passageMap = new Map(passages.map((p) => [p.id, p]));
  const used = procedure.sourcePassageIds
    .map((id) => passageMap.get(id))
    .filter((p): p is Passage => !!p);
  const stepPassages = procedure.steps.flatMap((s) => s.passageIds);
  for (const id of stepPassages) {
    const p = passageMap.get(id);
    if (p && !used.find((u) => u.id === id)) used.push(p);
  }

  const passageBlock = used
    .map((p) => `- ${p.id} (page ${p.page}): ${p.text}`)
    .join("\n");

  const raw = await structuredJson<RawSft>(
    `You are the teacher model for Runbook SFT data.
Given a normalized device procedure and source passages, draft realistic training cases for an AI agent that helps other agents fix device connection issues.
Produce 1-3 examples.
agentRequest: how a stuck agent would ask for help (symptoms, device, constraints).
referenceResponse: a precise fix grounded in the procedure steps.
supportingPassages: for each actionable step, cite passage IDs and a short quote.
Do not invent hardware facts absent from the procedure/passages.`,
    `PROCEDURE JSON:\n${JSON.stringify(procedure, null, 2)}\n\nSOURCE PASSAGES:\n${passageBlock}`,
    "sft_batch",
    sftSchema as unknown as Record<string, unknown>,
  );

  return (raw.examples ?? []).map((ex, i) => ({
    id: `${procedure.id}-ex-${i + 1}`,
    procedureId: procedure.id,
    device: procedure.device,
    agentRequest: ex.agentRequest,
    referenceResponse: ex.referenceResponse,
    supportingPassages: ex.supportingPassages ?? [],
  }));
}
