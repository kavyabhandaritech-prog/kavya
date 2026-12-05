import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";

export const Route = createFileRoute("/disclaimer")({
  head: () => ({
    meta: [
      { title: "Disclaimer — NEXORA" },
      {
        name: "description",
        content:
          "Professional disclaimer for statutory tax, GST, TDS, and accounting utilities hosted on NEXORA.",
      },
      { property: "og:title", content: "Disclaimer — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: DisclaimerPage,
});

function DisclaimerPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <Link
        to="/"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="size-4" /> Back to home
      </Link>

      <h1 className="mt-6 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
        Disclaimer
      </h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Practical utility tools — always verify critical statutory filings against current notifications.
      </p>

      <div className="mt-8 space-y-6 text-sm leading-relaxed">
        <section className="rounded-xl border border-border bg-card p-5">
          <h2 className="text-base font-semibold text-foreground">Not legal, tax, or audit advice</h2>
          <p className="mt-2 text-muted-foreground">
            The calculators, reconcilers, validators, and document converters on NEXORA are meant to assist users,
            accountants, Chartered Accountants, and businesses with routine calculations and file preparation. Output
            does not constitute formal tax advice or a statutory opinion.
          </p>
        </section>

        <section className="rounded-xl border border-border bg-card p-5">
          <h2 className="text-base font-semibold text-foreground">Verify notifications &amp; client facts</h2>
          <p className="mt-2 text-muted-foreground">
            Tax laws (CGST/SGST/IGST notifications, CBIC circulars, Finance Act amendments, Income-tax rules, and
            CBDT clarifications) change periodically. Always verify due dates, interest rates, ITC eligibility
            conditions (such as Sections 16 and 17(5) of the CGST Act), and rounding conventions before filing
            returns or issuing client deliverables.
          </p>
        </section>

        <section className="rounded-xl border border-border bg-card p-5">
          <h2 className="text-base font-semibold text-foreground">OCR &amp; automated extraction review</h2>
          <p className="mt-2 text-muted-foreground">
            When converting PDF bank statements or messy spreadsheets, always review flagged rows, opening and
            closing balances, and column mappings before importing data into Tally or accounting software.
          </p>
        </section>
      </div>
    </main>
  );
}
