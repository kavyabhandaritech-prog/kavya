import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";

export const Route = createFileRoute("/terms")({
  head: () => ({
    meta: [
      { title: "Terms of Use — NEXORA" },
      {
        name: "description",
        content:
          "Terms of Use for NEXORA free browser-based utilities across documents, spreadsheets, calculators, and professional tools.",
      },
      { property: "og:title", content: "Terms of Use — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: TermsPage,
});

function TermsPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <Link
        to="/"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="size-4" /> Back to home
      </Link>

      <h1 className="mt-6 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
        Terms of Use
      </h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Simple, plain-language terms for using NEXORA utilities.
      </p>

      <div className="mt-8 space-y-6 text-sm leading-relaxed">
        <section className="rounded-xl border border-border bg-card p-5">
          <h2 className="text-base font-semibold text-foreground">1. Free browser utilities</h2>
          <p className="mt-2 text-muted-foreground">
            NEXORA provides free client-side tools for document processing, spreadsheet preparation, calculations,
            and accounting workflows. No registration or account creation is required to use any published tool.
          </p>
        </section>

        <section className="rounded-xl border border-border bg-card p-5">
          <h2 className="text-base font-semibold text-foreground">2. Local execution &amp; user responsibility</h2>
          <p className="mt-2 text-muted-foreground">
            All files selected inside NEXORA are processed locally in your web browser. You are solely responsible
            for retaining original backups of important documents and verifying converted spreadsheets, extracted
            transactions, and tax or financial calculations prior to statutory filing or business use.
          </p>
        </section>

        <section className="rounded-xl border border-border bg-card p-5">
          <h2 className="text-base font-semibold text-foreground">3. Provided as-is without warranty</h2>
          <p className="mt-2 text-muted-foreground">
            Utilities are provided on an &ldquo;as-is&rdquo; and &ldquo;as-available&rdquo; basis. While we test
            calculation accuracy and file parsers continuously, NEXORA makes no warranties regarding uninterrupted
            availability or suitability for specific legal, tax, or audit opinions.
          </p>
        </section>

        <section className="rounded-xl border border-border bg-card p-5">
          <h2 className="text-base font-semibold text-foreground">4. Acceptable use</h2>
          <p className="mt-2 text-muted-foreground">
            Do not attempt to disrupt hosting infrastructure, scrape automated endpoints abusively, or redistribute
            modified versions of NEXORA under misleading branding.
          </p>
        </section>
      </div>
    </main>
  );
}
