# Runbook

Turn device manuals into SFT JSON datasets for agent connection troubleshooting.

## Stack

- **LlamaParse** — PDF text + OCR
- **Groq `openai/gpt-oss-120b`** — procedure normalization + teacher SFT pairs
- **Cloudflare R2** — PDF and dataset storage (`runbook-pdfs`)
- **Vercel + Workflow SDK** — app host and durable processing

## Local

```bash
cp .env.example .env.local
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Deploy

Set the same env vars in the Vercel project, deploy, then point `runbook.alisacore.com` at the Vercel deployment.
