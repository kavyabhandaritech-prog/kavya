import { Link } from "@tanstack/react-router";
import { ArrowLeft, Info, RotateCcw } from "lucide-react";
import { useEffect, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { recordRecentTool } from "@/lib/recent-tools";

export interface ToolShellProps {
  category: string;
  title: string;
  intro: string;
  onReset?: () => void;
  resetLabel?: string;
  instructions?: string[];
  limitations?: string[];
  children: ReactNode;
}

export function ToolShell({
  category,
  title,
  intro,
  onReset,
  resetLabel = "Reset",
  instructions,
  limitations,
  children,
}: ToolShellProps) {
  useEffect(() => {
    if (typeof window !== "undefined") {
      recordRecentTool(window.location.pathname);
    }
  }, []);

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/tools"
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-4" /> All tools
        </Link>

        {onReset && (
          <Button type="button" variant="outline" size="sm" onClick={onReset}>
            <RotateCcw className="size-3.5" /> {resetLabel}
          </Button>
        )}
      </div>

      <p className="mt-5 text-xs font-semibold uppercase tracking-wider text-brand">{category}</p>
      <h1 className="mt-1 text-2xl font-bold tracking-tight text-foreground sm:text-4xl">{title}</h1>
      <p className="mt-2 max-w-3xl text-sm leading-relaxed text-muted-foreground sm:text-base">{intro}</p>

      <div className="mt-8">{children}</div>

      {(instructions?.length || limitations?.length) && (
        <section
          aria-label="Instructions and limitations"
          className="mt-10 rounded-xl border border-border bg-card p-5"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <Info className="size-4 text-brand" />
            <span>Instructions &amp; Limitations</span>
          </div>
          <div className="mt-4 grid gap-6 text-xs leading-relaxed text-muted-foreground md:grid-cols-2">
            {instructions && instructions.length > 0 && (
              <div>
                <h2 className="font-semibold uppercase tracking-wider text-foreground">How to use</h2>
                <ol className="mt-2 list-decimal space-y-1.5 pl-4">
                  {instructions.map((step, idx) => (
                    <li key={idx}>{step}</li>
                  ))}
                </ol>
              </div>
            )}
            {limitations && limitations.length > 0 && (
              <div>
                <h2 className="font-semibold uppercase tracking-wider text-foreground">
                  Notes &amp; limitations
                </h2>
                <ul className="mt-2 list-disc space-y-1.5 pl-4">
                  {limitations.map((note, idx) => (
                    <li key={idx}>{note}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </section>
      )}
    </main>
  );
}

export function Panel({ title, action, children }: { title: string; action?: ReactNode | undefined; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-border bg-card p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-foreground sm:text-lg">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function FieldError({ msg }: { msg?: string | undefined }) {
  if (!msg) return null;
  return <p role="alert" className="mt-1 text-xs text-destructive">{msg}</p>;
}
