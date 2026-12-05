import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, CheckCircle2, Lock, Zap } from "lucide-react";
import { CATEGORY_META, TOOLS } from "@/lib/tools-catalog";

export const Route = createFileRoute("/about")({
  head: () => ({
    meta: [
      { title: "About NEXORA — Everything Useful. One Place." },
      {
        name: "description",
        content:
          "Learn how NEXORA brings everyday PDF, Excel, calculation, and accounting utilities into one clean, fast, privacy-first web platform.",
      },
      { property: "og:title", content: "About NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: AboutPage,
});

function AboutPage() {
  return (
    <main className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
      <Link
        to="/"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="size-4" /> Back to home
      </Link>

      <p className="mt-6 text-xs font-semibold uppercase tracking-wider text-brand">
        Everything Useful. One Place.
      </p>
      <h1 className="mt-1.5 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
        About NEXORA
      </h1>
      <p className="mt-3 text-base leading-relaxed text-muted-foreground">
        NEXORA brings together everyday digital utilities and specialized accounting workflows in one
        clutter-free workspace: open the tool you need, process your file or numbers locally, verify the
        results, and export clean outputs without hopping across ad-heavy websites.
      </p>

      <div className="mt-10 grid gap-5 sm:grid-cols-3">
        <div className="rounded-xl border border-border bg-card p-5">
          <Lock className="size-5 text-brand" />
          <h2 className="mt-3 text-base font-semibold text-foreground">Browser-first privacy</h2>
          <p className="mt-1.5 text-sm text-muted-foreground">
            PDFs, bank statements, spreadsheets, GSTR-2B files, and trial balances run directly inside your
            browser memory — never uploaded to an external server.
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-5">
          <Zap className="size-5 text-brand" />
          <h2 className="mt-3 text-base font-semibold text-foreground">Zero friction</h2>
          <p className="mt-1.5 text-sm text-muted-foreground">
            No forced accounts, no paywalls, and no pop-ups. Press{" "}
            <kbd className="rounded border border-border bg-secondary px-1 py-0.5 font-mono text-[11px]">Ctrl+K</kbd>{" "}
            anywhere to jump straight to any tool.
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-5">
          <CheckCircle2 className="size-5 text-brand" />
          <h2 className="mt-3 text-base font-semibold text-foreground">Honest, working outputs</h2>
          <p className="mt-1.5 text-sm text-muted-foreground">
            Every listed tool runs real client-side calculations or document transformations, shows step-by-step
            workings, and exports ready-to-use Excel, CSV, or PDF files.
          </p>
        </div>
      </div>

      <section className="mt-10 rounded-xl border border-border bg-card p-6">
        <h2 className="text-lg font-semibold text-foreground">
          Platform Structure &amp; Live Utilities ({TOOLS.length} live today)
        </h2>
        <div className="mt-5 grid gap-5 sm:grid-cols-2">
          {CATEGORY_META.map((cat) => {
            const items = TOOLS.filter((t) => t.category === cat.id);
            return (
              <div key={cat.id} className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    {cat.id}
                  </h3>
                  <span className="font-mono text-[11px] text-muted-foreground">
                    {items.length > 0 ? `${items.length} live` : cat.phaseNote}
                  </span>
                </div>
                {items.length > 0 ? (
                  <ul className="space-y-1 text-sm">
                    {items.map((t) => (
                      <li key={t.to}>
                        <Link to={t.to} className="text-foreground underline-offset-4 hover:underline">
                          {t.title}
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-muted-foreground">{cat.description}</p>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </main>
  );
}
