import type { Metadata } from "next";
import { JetBrains_Mono, Syne } from "next/font/google";
import Link from "next/link";
import "./globals.css";

const syne = Syne({
  variable: "--font-syne",
  subsets: ["latin"],
  weight: ["600", "700", "800"],
});

const jetbrains = JetBrains_Mono({
  variable: "--font-jetbrains",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = {
  title: "Runbook",
  description:
    "Turn device manuals into SFT datasets. PDF OCR to agent Q&A JSON.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${syne.variable} ${jetbrains.variable} h-full`}>
      <body className="min-h-full">
        <div className="noise" aria-hidden />
        <div className="scanlines" aria-hidden />
        <div className="shell min-h-full">
          <header className="mx-auto flex w-full max-w-5xl items-center justify-between border-b border-[var(--line)] px-6 py-5">
            <Link
              href="/"
              className="display text-xl font-bold tracking-tight text-[var(--ink)]"
            >
              <span className="text-[var(--cursor)]">~/</span>runbook
            </Link>
            <nav className="flex items-center gap-6 text-xs font-medium uppercase tracking-[0.14em] text-[var(--muted)]">
              <Link
                href="/"
                className="transition hover:text-[var(--ok)]"
              >
                workspace
              </Link>
              <Link
                href="/about"
                className="transition hover:text-[var(--ok)]"
              >
                about
              </Link>
            </nav>
          </header>
          {children}
        </div>
      </body>
    </html>
  );
}
