import { useNavigate } from "@tanstack/react-router";
import { ArrowRight, Sparkles } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "@/components/ui/command";
import { CATEGORY_META, TOOLS, searchTools } from "@/lib/tools-catalog";

interface CommandSearchProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const QUICK_INTENTS = [
  "Reduce PDF size",
  "Remove duplicate rows",
  "Compare two spreadsheets",
  "Bank PDF to Excel",
  "Check GSTIN number",
];

export function CommandSearch({ open, onOpenChange }: CommandSearchProps) {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (!open) setQuery("");
  }, [open]);

  const results = useMemo(() => searchTools(query), [query]);

  function openTool(to: string) {
    onOpenChange(false);
    void navigate({ to });
  }

  function jumpToCategory(categoryId: string) {
    onOpenChange(false);
    void navigate({ to: "/tools", search: { category: categoryId } });
  }

  return (
    <CommandDialog
      open={open}
      onOpenChange={onOpenChange}
      commandProps={{ shouldFilter: false }}
    >
      <CommandInput
        value={query}
        onValueChange={setQuery}
        placeholder="Search tools or describe a task (e.g. reduce PDF size, remove duplicate rows)..."
      />
      <CommandList className="max-h-[400px]">
        <CommandEmpty>
          <div className="space-y-2 px-4 py-2">
            <p className="text-sm font-medium text-foreground">
              No live tool matched &ldquo;{query}&rdquo;.
            </p>
            <p className="text-xs text-muted-foreground">
              Try a task phrase or keyword from our currently live utilities:
            </p>
            <div className="flex flex-wrap justify-center gap-1.5 pt-1">
              {QUICK_INTENTS.map((phrase) => (
                <button
                  key={phrase}
                  type="button"
                  onClick={() => setQuery(phrase)}
                  className="rounded-md border border-border bg-secondary px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-accent"
                >
                  {phrase}
                </button>
              ))}
            </div>
          </div>
        </CommandEmpty>

        {query.trim() === "" && (
          <>
            <CommandGroup heading="Popular tasks">
              {TOOLS.filter((t) => t.popular).map((tool) => (
                <CommandItem
                  key={tool.to}
                  value={tool.title}
                  onSelect={() => openTool(tool.to)}
                  className="cursor-pointer py-2.5"
                >
                  <tool.icon className="size-4 text-brand" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium text-foreground">{tool.title}</div>
                    <div className="truncate text-xs text-muted-foreground">{tool.desc}</div>
                  </div>
                  <CommandShortcut className="hidden font-mono sm:inline">{tool.category}</CommandShortcut>
                </CommandItem>
              ))}
            </CommandGroup>

            <CommandSeparator />

            <CommandGroup heading="Browse categories">
              {CATEGORY_META.map((cat) => {
                const liveCount = TOOLS.filter((t) => t.category === cat.id).length;
                return (
                  <CommandItem
                    key={cat.id}
                    value={cat.id}
                    onSelect={() => jumpToCategory(cat.id)}
                    className="cursor-pointer"
                  >
                    <cat.icon className="size-4 text-muted-foreground" />
                    <span className="flex-1 text-sm text-foreground">{cat.id}</span>
                    <span className="font-mono text-xs text-muted-foreground tabular-nums">
                      {liveCount > 0 ? `${liveCount} live` : cat.phaseNote}
                    </span>
                  </CommandItem>
                );
              })}
            </CommandGroup>
          </>
        )}

        {query.trim() !== "" && results.length > 0 && (
          <CommandGroup heading={`Matching tools (${results.length})`}>
            {results.map((tool) => (
              <CommandItem
                key={tool.to}
                value={tool.to}
                onSelect={() => openTool(tool.to)}
                className="cursor-pointer py-2.5"
              >
                <tool.icon className="size-4 text-brand" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate font-medium text-foreground">{tool.title}</span>
                  </div>
                  <div className="truncate text-xs text-muted-foreground">
                    {tool.category} · {tool.desc}
                  </div>
                </div>
                <ArrowRight className="size-3.5 text-muted-foreground" />
              </CommandItem>
            ))}
          </CommandGroup>
        )}

        {query.trim() === "" && (
          <div className="flex items-center justify-between border-t border-border px-3 py-2 text-[11px] text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <Sparkles className="size-3 text-brand" />
              Intent-aware search · {TOOLS.length} live utilities
            </span>
            <span className="font-mono">Enter to open · Esc to close</span>
          </div>
        )}
      </CommandList>
    </CommandDialog>
  );
}
