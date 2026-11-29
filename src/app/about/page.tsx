export default function AboutPage() {
  return (
    <main className="mx-auto w-full max-w-3xl px-6 pb-24 pt-8">
      <p className="prompt mb-3 text-xs font-semibold uppercase tracking-[0.18em] text-[var(--accent)]">
        about
      </p>
      <h1 className="display mb-6 text-5xl font-extrabold tracking-tight">
        Manuals -&gt; agent memory
      </h1>
      <div className="space-y-6 text-base leading-relaxed text-[var(--muted)] sm:text-lg">
        <p>
          Runbook turns device documentation into supervised fine-tuning data
          for custom models.
        </p>
        <p>
          Upload a PDF. LlamaParse extracts text and OCRs figures. Groq’s open
          teacher model (`gpt-oss-120b`) normalizes each procedure into a
          reusable record: device, firmware range, protocol, prerequisites,
          ordered steps, success checks, and source passage IDs. It then drafts
          a realistic agent request, a reference fix, and the passages that
          support each actionable step. You download one JSON dataset per
          manual.
        </p>
        <p>
          Storage is Cloudflare R2. Inference and OCR are API-only. Nothing in
          the pipeline depends on a local GPU or local OCR models.
        </p>
      </div>

      <section className="mt-14">
        <h2 className="display mb-4 text-2xl font-bold tracking-tight">
          Pipeline
        </h2>
        <ol className="space-y-3 border border-[var(--line)] bg-[var(--panel)] p-5 text-[var(--muted)]">
          <li>
            <strong className="text-[var(--ok)]">1. Ingest</strong>: PDF lands
            in R2 (`runbook-pdfs`).
          </li>
          <li>
            <strong className="text-[var(--ok)]">2. Parse</strong>: LlamaParse
            cost-effective tier recovers layout, tables, and picture text.
          </li>
          <li>
            <strong className="text-[var(--ok)]">3. Normalize</strong>: Teacher
            model splits device-specific procedures across hundreds of pages.
          </li>
          <li>
            <strong className="text-[var(--ok)]">4. Teach</strong>: Same model
            writes SFT pairs from source passages to downloadable JSON.
          </li>
        </ol>
      </section>

      <section className="mt-14 border border-[var(--line)] bg-[var(--panel)] p-6">
        <h2 className="display mb-3 text-xl font-bold tracking-tight">
          Large PDF uploads (R2 CORS)
        </h2>
        <p className="mb-3 text-[var(--muted)]">
          Files under 4MB upload through the app. Larger manuals go to R2 via a
          signed URL, which needs this CORS policy on the{" "}
          <code>runbook-pdfs</code> bucket (Cloudflare dashboard {"->"} R2 {"->"}{" "}
          bucket {"->"} Settings):
        </p>
        <pre className="overflow-x-auto border border-[var(--line)] bg-[var(--bg-deep)] p-4 text-xs text-[var(--ok)] sm:text-sm">
{`[
  {
    "AllowedOrigins": [
      "http://localhost:3000",
      "https://*.vercel.app",
      "https://runbook.alisacore.com"
    ],
    "AllowedMethods": ["GET", "PUT", "HEAD"],
    "AllowedHeaders": ["*"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3600
  }
]`}
        </pre>
      </section>
    </main>
  );
}
