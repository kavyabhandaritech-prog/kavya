import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, Search, X } from "lucide-react";
import { CATEGORIES, CATEGORY_META, TOOLS, searchTools } from "@/lib/tools-catalog";

interface ToolsSearchParams {
  category?: string | undefined;
}

export const Route = createFileRoute("/tools/")({
  validateSearch: (search: Record<string, unknown>): ToolsSearchParams => ({
    category: typeof search["category"] === "string" ? search["category"] : undefined,
  }),
  head: () => ({
    meta: [
      { title: "All Tools Directory — NEXORA" },
      {
        name: "description",
        content:
          "Browse all live NEXORA utilities across PDF & Documents, Excel & Data, and Professional & Accounting Tools.",
      },
      { property: "og:title", content: "All Tools Directory — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: ToolsDirectoryPage,
});

function ToolsDirectoryPage() {
  const { category: initialCategory } = Route.useSearch();
  const [query, setQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>(
    initialCategory && (CATEGORIES as readonly string[]).includes(initialCategory)
      ? initialCategory
      : "All",
  );

  const visibleTools = useMemo(
    () => searchTools(query, selectedCategory),
    [query, selectedCategory],
  );

  const selectedMeta = useMemo(
    () => CATEGORY_META.find((c) => c.id === selectedCategory),
    [selectedCategory],
  );

  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <Link
        to="/"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="size-4" /> Back to home
      </Link>

      <div className="mt-5 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-brand">NEXORA Directory</p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
            All Tools
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground">
            {TOOLS.length} browser-local utilities currently live across {CATEGORY_META.length} platform categories.
          </p>
        </div>

        <div className="relative w-full md:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter tools by task or keyword..."
            aria-label="Filter directory tools"
            className="h-10 w-full rounded-lg border border-input bg-card pl-9 pr-8 text-sm text-foreground outline-hidden placeholder:text-muted-foreground focus:border-brand"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Clear filter"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"
            >
              <X className="size-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Category Filter Tabs */}
      <div className="mt-6 flex flex-wrap gap-1.5" role="tablist" aria-label="Directory categories">
        {["All", ...CATEGORIES].map((cat) => {
          const count = cat === "All" ? TOOLS.length : TOOLS.filter((t) => t.category === cat).length;
          const active = selectedCategory === cat;
          return (
            <button
              key={cat}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSelectedCategory(cat)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                active
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-card text-muted-foreground hover:border-foreground/30 hover:text-foreground"
              }`}
            >
              {cat} <span className="opacity-65 tabular-nums">{count}</span>
            </button>
          );
        })}
      </div>

      {visibleTools.length === 0 ? (
        <div className="mt-8 rounded-xl border border-border bg-card p-10 text-center">
          <p className="text-sm font-medium text-foreground">
            {query.trim()
              ? `No live tools matched "${query}".`
              : `${selectedCategory} tools are ${selectedMeta?.phaseNote?.toLowerCase() ?? "scheduled next"}.`}
          </p>
          <p className="mx-auto mt-1.5 max-w-md text-xs text-muted-foreground">
            {selectedMeta?.description ??
              "Only genuine, fully working client-side utilities are published in the directory."}
          </p>
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setSelectedCategory("All");
            }}
            className="mt-4 inline-flex items-center rounded-lg border border-border bg-secondary px-3.5 py-1.5 text-xs font-medium text-foreground hover:bg-secondary/80"
          >
            Reset filters ({TOOLS.length} live)
          </button>
        </div>
      ) : (
        <div className="mt-8 space-y-10">
          {CATEGORY_META.filter((cat) => selectedCategory === "All" || cat.id === selectedCategory).map(
            (cat) => {
              const items = visibleTools.filter((t) => t.category === cat.id);
              if (items.length === 0) return null;
              return (
                <section key={cat.id} aria-labelledby={`dir-${cat.id}`}>
                  <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border pb-2.5">
                    <div className="flex items-center gap-2">
                      <cat.icon className="size-4 text-brand" />
                      <h2 id={`dir-${cat.id}`} className="text-base font-semibold text-foreground">
                        {cat.id}
                      </h2>
                    </div>
                    <span className="font-mono text-xs text-muted-foreground tabular-nums">
                      {items.length} {items.length === 1 ? "tool" : "tools"}
                    </span>
                  </div>

                  <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {items.map((tool) => (
                      <Link
                        key={tool.to}
                        to={tool.to}
                        className="group flex flex-col rounded-xl border border-border bg-card p-5 transition-colors hover:border-brand/50"
                      >
                        <div className="flex items-center gap-2.5">
                          <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand-soft-foreground">
                            <tool.icon className="size-4" />
                          </span>
                          <h3 className="text-base font-semibold leading-snug text-foreground">
                            {tool.title}
                          </h3>
                        </div>
                        <p className="mt-2.5 flex-1 text-sm leading-relaxed text-muted-foreground">
                          {tool.desc}
                        </p>
                        <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-brand">
                          Open utility
                          <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
                        </span>
                      </Link>
                    ))}
                  </div>
                </section>
              );
            },
          )}
        </div>
      )}
    </main>
  );
}
