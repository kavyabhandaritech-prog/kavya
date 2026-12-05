import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: "Privacy Policy — NEXORA" },
      {
        name: "description",
        content:
          "NEXORA processes documents, spreadsheets, PDFs, and calculations strictly inside your browser without uploading files to external servers.",
      },
      { property: "og:title", content: "Privacy Policy — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: PrivacyPage,
});

function PrivacyPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <Link
        to="/"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="size-4" /> Back to home
      </Link>

      <h1 className="mt-6 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
        Privacy Policy
      </h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Built around local-first browser processing for everyday and confidential client files.
      </p>

      <div className="mt-8 space-y-6 text-sm leading-relaxed text-foreground">
        <section className="rounded-xl border border-border bg-card p-5">
          <h2 className="text-base font-semibold">1. Your files stay in your browser</h2>
          <p className="mt-2 text-muted-foreground">
            When you open a PDF, bank statement, GSTR-2B export, Purchase Register, Trial Balance, or Excel
            spreadsheet in any tool on NEXORA, file parsing, OCR recognition, reconciliation, and Excel/PDF
            generation execute locally inside your browser&apos;s memory. No document contents, GSTINs,
            account numbers, or financial figures are uploaded to NEXORA servers or third-party APIs.
          </p>
          <p className="mt-2 text-muted-foreground">
            If you run OCR on a scanned image-only bank statement PDF, your browser fetches Tesseract&apos;s
            open-source English OCR engine and trained language data into local browser cache so recognition can
            run offline in-page; your PDF pages themselves remain strictly on your device.
          </p>
        </section>

        <section className="rounded-xl border border-border bg-card p-5">
          <h2 className="text-base font-semibold">2. No accounts, logins, or tracking clutter</h2>
          <p className="mt-2 text-muted-foreground">
            You do not need to register, sign in, or share an email address or phone number to use any utility on
            NEXORA.
          </p>
        </section>

        <section className="rounded-xl border border-border bg-card p-5">
          <h2 className="text-base font-semibold">3. Local browser storage &amp; static assets</h2>
          <p className="mt-2 text-muted-foreground">
            Your browser&apos;s <code className="font-mono text-xs">localStorage</code> is used solely on your own
            device to remember your light/dark theme choice and keep a short list of your recently opened tools
            (which you can clear at any time from the homepage). Standard web font stylesheets may also be loaded
            from public CDNs by your browser with zero access to your tool inputs.
          </p>
        </section>
      </div>
    </main>
  );
}
