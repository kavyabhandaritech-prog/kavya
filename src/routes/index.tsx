import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Clock, FileCheck2, Search, Upload, X } from "lucide-react";
import { formatFileBytes } from "@/lib/calc/numbers-format";
import { clearRecentTools, getRecentToolPaths } from "@/lib/recent-tools";
import {
  CATEGORIES,
  CATEGORY_META,
  TOOLS,
  searchTools,
  suggestToolsForFileName,
  type FileSuggestionResult,
  type ToolCatalogItem,
} from "@/lib/tools-catalog";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "NEXORA — Everything Useful. One Place." },
      {
        name: "description",
        content:
          "Discover simple tools for documents, images, calculations, spreadsheets and everyday digital tasks — fast, free, and private in your browser.",
      },
      { property: "og:title", content: "NEXORA — Everything Useful. One Place." },
      {
        property: "og:description",
        content: "Find it. Use it. Get it done. Fast browser utilities with zero sign-up required.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: HomePage,
});

interface DroppedFileInfo {
  name: string;
  sizeBytes: number;
  suggestion: FileSuggestionResult;
}

const EXAMPLE_SEARCHES = [
  "Compress PDF",
  "Remove duplicate rows",
  "Compare two spreadsheets",
  "Bank PDF to Excel",
  "GSTIN Validator",
];

function HomePage() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const toolsSectionRef = useRef<HTMLElement>(null);
  const [query, setQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("All");
  const [dragging, setDragging] = useState(false);
  const [droppedFile, setDroppedFile] = useState<DroppedFileInfo | null>(null);
  const [recentTools, setRecentTools] = useState<ToolCatalogItem[]>([]);

  useEffect(() => {
    const paths = getRecentToolPaths();
    const matched = paths
      .map((p) => TOOLS.find((t) => t.to === p))
      .filter((t): t is ToolCatalogItem => Boolean(t));
    setRecentTools(matched);
  }, []);

  const filteredTools = useMemo(
    () => searchTools(query, selectedCategory),
    [query, selectedCategory],
  );

  const selectedCategoryMeta = useMemo(
    () => CATEGORY_META.find((c) => c.id === selectedCategory),
    [selectedCategory],
  );

  function handleInspectFile(file: File) {
    setDroppedFile({
      name: file.name,
      sizeBytes: file.size,
      suggestion: suggestToolsForFileName(file.name),
    });
  }

  function handleSelectCategoryFromGrid(catId: string) {
    setSelectedCategory(catId);
    setQuery("");
    toolsSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <main className="mx-auto max-w-6xl px-4 pb-16 pt-10 sm:px-6 sm:pt-14">
      {/* Hero Section */}
      <section className="mx-auto max-w-3xl text-center">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand">
          Find it. Use it. Get it done.
        </p>
        <h1 className="mt-2.5 text-balance text-[clamp(2.25rem,4.8vw,3.5rem)] font-bold leading-[1.08] tracking-tight text-foreground">
          Everything Useful. One Place.
        </h1>
        <p className="mx-auto mt-4 max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
          Discover simple tools for documents, images, calculations, spreadsheets and everyday digital tasks.
        </p>

        {/* Prominent Intent Search Bar */}
        <div className="mt-8">
          <div className="relative flex items-center rounded-xl border border-input bg-card px-3.5 shadow-2xs transition-colors focus-within:border-brand">
            <Search className="size-4.5 shrink-0 text-muted-foreground" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="What do you want to do today?"
              aria-label="Search utilities by task or keyword"
              className="h-12 w-full bg-transparent px-3 text-sm text-foreground outline-hidden placeholder:text-muted-foreground sm:text-base"
            />
            {query.trim() !== "" && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Clear search"
                className="mr-1 rounded-md p-1 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
              >
                <X className="size-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent("nexora:open-search"))}
              className="hidden shrink-0 items-center gap-1 rounded-md border border-border bg-secondary px-2 py-1 font-mono text-[11px] font-medium text-muted-foreground transition-colors hover:text-foreground sm:inline-flex"
              aria-label="Open quick command search"
            >
              Ctrl+K
            </button>
          </div>

          {/* Clickable Quick Example Queries */}
          <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5 text-xs">
            <span className="mr-1 text-muted-foreground">Try:</span>
            {EXAMPLE_SEARCHES.map((example) => (
              <button
                key={example}
                type="button"
                onClick={() => {
                  setQuery(example);
                  setSelectedCategory("All");
                }}
                className="rounded-md border border-border bg-card px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground"
              >
                {example}
              </button>
            ))}
          </div>
        </div>

        {/* Smart File Drop Zone */}
        <div className="mt-5">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              const f = e.dataTransfer.files[0];
              if (f) handleInspectFile(f);
            }}
            className={`flex w-full items-center justify-center gap-3 rounded-xl border border-dashed px-4 py-3.5 text-sm transition-colors ${
              dragging
                ? "border-brand bg-brand-soft text-brand-soft-foreground"
                : "border-border bg-card/70 text-muted-foreground hover:border-foreground/35 hover:bg-card hover:text-foreground"
            }`}
          >
            <Upload className="size-4 shrink-0" />
            <span>Drop a PDF, Image, Word (.docx), Excel or CSV file here to see matching tools</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.docx,.jpg,.jpeg,.png,.webp,.xlsx,.xls,.csv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleInspectFile(f);
              e.target.value = "";
            }}
          />

          {droppedFile && (
            <div className="mt-3 rounded-xl border border-border bg-card p-4 text-left">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <FileCheck2 className="mt-0.5 size-4 shrink-0 text-brand" />
                  <div>
                    <p className="text-sm font-medium text-foreground">
                      {droppedFile.name}{" "}
                      <span className="font-mono text-xs text-muted-foreground">
                        ({droppedFile.suggestion.fileKind} · {formatFileBytes(droppedFile.sizeBytes)})
                      </span>
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">{droppedFile.suggestion.note}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setDroppedFile(null)}
                  aria-label="Clear selected file suggestion"
                  className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                >
                  <X className="size-4" />
                </button>
              </div>

              {droppedFile.suggestion.tools.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {droppedFile.suggestion.tools.map((tool) => (
                    <Link
                      key={tool.to}
                      to={tool.to}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-secondary/70 px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:border-foreground/35 hover:bg-secondary"
                    >
                      <tool.icon className="size-3.5 text-brand" />
                      <span>Open {tool.shortLabel}</span>
                      <ArrowRight className="size-3 text-muted-foreground" />
                    </Link>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* 7-Category Platform Directory Strip */}
      <section id="categories" className="mt-14 scroll-mt-20 border-t border-border pt-10">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-xl font-semibold tracking-tight text-foreground">Browse by Category</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Structured across {CATEGORY_META.length} utility hubs · {TOOLS.length} live tools ready today
            </p>
          </div>
          <Link
            to="/tools"
            className="inline-flex items-center gap-1 text-xs font-semibold text-brand transition-colors hover:underline"
          >
            Full directory <ArrowRight className="size-3.5" />
          </Link>
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {CATEGORY_META.map((cat) => {
            const count = TOOLS.filter((t) => t.category === cat.id).length;
            const active = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => handleSelectCategoryFromGrid(cat.id)}
                className={`group flex flex-col items-start rounded-xl border p-4 text-left transition-colors ${
                  active
                    ? "border-brand bg-brand-soft/60"
                    : "border-border bg-card hover:border-foreground/30"
                }`}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="grid size-8 place-items-center rounded-lg bg-secondary text-foreground">
                    <cat.icon className="size-4 text-brand" />
                  </span>
                  <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                    {count > 0 ? `${count} live` : cat.phaseNote ?? "Upcoming"}
                  </span>
                </div>
                <h3 className="mt-3 text-sm font-semibold text-foreground">{cat.shortTitle}</h3>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{cat.description}</p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Live Tools Catalog */}
      <section ref={toolsSectionRef} id="tools" className="mt-12 scroll-mt-20">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-xl font-semibold tracking-tight text-foreground">
              {selectedCategory === "All" && query.trim() === ""
                ? "Live & Popular Utilities"
                : query.trim() !== ""
                  ? "Search Results"
                  : selectedCategory}
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
              Browser-local · Free · No sign-up required · Showing {filteredTools.length} of {TOOLS.length} live tools
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter live tools by category">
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
                  className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    active
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-card text-muted-foreground hover:border-foreground/30 hover:text-foreground"
                  }`}
                >
                  {cat === "Professional & Accounting Tools" ? "Professional & CA" : cat}{" "}
                  <span className="opacity-65 tabular-nums">{count}</span>
                </button>
              );
            })}
          </div>
        </div>

        {filteredTools.length === 0 ? (
          <div className="mt-6 rounded-xl border border-border bg-card p-10 text-center">
            {query.trim() !== "" ? (
              <>
                <p className="text-sm font-medium text-foreground">
                  No live tools match &ldquo;{query}&rdquo;
                  {selectedCategory !== "All" ? ` in ${selectedCategory}` : ""}.
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Try keywords like PDF merge, compress PDF, duplicate rows, bank PDF, GSTR-2B, GSTIN, TDS, or income tax.
                </p>
              </>
            ) : (
              <>
                <p className="text-sm font-medium text-foreground">
                  {selectedCategory} tools are {selectedCategoryMeta?.phaseNote?.toLowerCase() ?? "upcoming"}.
                </p>
                <p className="mx-auto mt-1 max-w-md text-xs text-muted-foreground">
                  NEXORA never lists placeholder buttons as completed utilities.{" "}
                  {selectedCategoryMeta?.description}
                </p>
              </>
            )}
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setSelectedCategory("All");
              }}
              className="mt-4 inline-flex items-center rounded-lg border border-border bg-secondary px-3.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-secondary/80"
            >
              Show all {TOOLS.length} live tools
            </button>
          </div>
        ) : (
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filteredTools.map((tool) => (
              <Link
                key={tool.to}
                to={tool.to}
                className="group flex flex-col rounded-xl border border-border bg-card p-5 transition-colors hover:border-brand/50"
              >
                <div className="flex items-center gap-3">
                  <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand-soft-foreground">
                    <tool.icon className="size-4.5" />
                  </span>
                  <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                    {tool.category}
                  </span>
                </div>

                <h3 className="mt-4 text-base font-semibold leading-snug text-foreground">
                  {tool.title}
                </h3>
                <p className="mt-1.5 flex-1 text-sm leading-relaxed text-muted-foreground">
                  {tool.desc}
                </p>

                <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-brand">
                  Open tool
                  <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
                </span>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Recently Used Section */}
      <section id="recent" className="mt-14 scroll-mt-20 border-t border-border pt-8">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Clock className="size-4 text-muted-foreground" />
            <h2 className="text-sm font-semibold uppercase tracking-wider text-foreground">
              Recently Used
            </h2>
          </div>
          {recentTools.length > 0 && (
            <button
              type="button"
              onClick={() => {
                clearRecentTools();
                setRecentTools([]);
              }}
              className="text-xs text-muted-foreground transition-colors hover:text-foreground"
            >
              Clear history
            </button>
          )}
        </div>

        {recentTools.length > 0 ? (
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {recentTools.map((tool) => (
              <Link
                key={tool.to}
                to={tool.to}
                className="flex items-center gap-3 rounded-lg border border-border bg-card px-3.5 py-3 text-sm transition-colors hover:border-brand/50"
              >
                <tool.icon className="size-4 shrink-0 text-brand" />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium text-foreground">{tool.shortLabel}</div>
                  <div className="truncate text-[11px] text-muted-foreground">{tool.category}</div>
                </div>
                <ArrowRight className="size-3.5 shrink-0 text-muted-foreground" />
              </Link>
            ))}
          </div>
        ) : (
          <p className="mt-3 text-xs text-muted-foreground">
            Your recently opened tools are saved locally in this browser for quick return access. Open any utility above to populate this list.
          </p>
        )}
      </section>
    </main>
  );
}
