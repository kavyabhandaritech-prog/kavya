import { Link } from "@tanstack/react-router";
import { Menu, Moon, Search, Sun, X } from "lucide-react";
import { useEffect, useState } from "react";
import { applyTheme, readStoredTheme, type ThemePreference } from "@/lib/theme";

interface SiteHeaderProps {
  onOpenSearch?: () => void;
}

function NexoraLogoMark() {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className="size-7 shrink-0"
    >
      <rect width="32" height="32" rx="7" className="fill-primary" />
      <path
        d="M9 23V9h3.1l7.8 9.9V9H23v14h-3.1l-7.8-9.9V23H9Z"
        className="fill-primary-foreground"
      />
      <rect x="20" y="9" width="3" height="3.2" rx="0.75" className="fill-brand" />
    </svg>
  );
}

export function SiteHeader({ onOpenSearch }: SiteHeaderProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [theme, setTheme] = useState<ThemePreference>("light");

  useEffect(() => {
    setTheme(readStoredTheme());
  }, []);

  function toggleTheme() {
    const next: ThemePreference = theme === "dark" ? "light" : "dark";
    setTheme(next);
    applyTheme(next);
  }

  return (
    <header className="sticky top-0 z-30 border-b border-border bg-background/95 backdrop-blur-xs">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        {/* Zone 1: Brand mark & clean wordmark */}
        <Link
          to="/"
          onClick={() => setMobileOpen(false)}
          className="flex shrink-0 items-center gap-2.5 whitespace-nowrap font-display text-base font-extrabold tracking-tight text-foreground"
        >
          <NexoraLogoMark />
          <span>NEXORA</span>
        </Link>

        {/* Zone 2: Primary navigation links (single line on desktop) */}
        <nav
          aria-label="Primary navigation"
          className="hidden items-center gap-5 whitespace-nowrap text-sm text-muted-foreground lg:flex"
        >
          <Link
            to="/"
            activeOptions={{ exact: true }}
            activeProps={{ className: "font-medium text-foreground" }}
            className="transition-colors hover:text-foreground"
          >
            Home
          </Link>
          <Link
            to="/tools"
            activeProps={{ className: "font-medium text-foreground" }}
            className="transition-colors hover:text-foreground"
          >
            All Tools
          </Link>
          <Link
            to="/"
            hash="categories"
            className="transition-colors hover:text-foreground"
          >
            Categories
          </Link>
          <Link
            to="/"
            hash="recent"
            className="transition-colors hover:text-foreground"
          >
            Recently Used
          </Link>
          <Link
            to="/about"
            activeProps={{ className: "font-medium text-foreground" }}
            className="transition-colors hover:text-foreground"
          >
            About
          </Link>
          <Link
            to="/contact"
            activeProps={{ className: "font-medium text-foreground" }}
            className="transition-colors hover:text-foreground"
          >
            Contact
          </Link>
        </nav>

        {/* Zone 3: Global Search Trigger & Theme Toggle */}
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={onOpenSearch}
            aria-label="Open global tool search (Ctrl+K)"
            className="inline-flex h-8 items-center gap-2 rounded-md border border-border bg-card px-2.5 text-xs text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground"
          >
            <Search className="size-3.5 shrink-0" />
            <span className="hidden sm:inline">Search</span>
            <kbd className="hidden rounded border border-border bg-secondary px-1.5 py-0.5 font-mono text-[10px] font-medium text-foreground sm:inline">
              Ctrl K
            </kbd>
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-card px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-secondary"
          >
            {theme === "dark" ? <Sun className="size-3.5" /> : <Moon className="size-3.5" />}
            <span className="hidden sm:inline">{theme === "dark" ? "Light" : "Dark"}</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label="Toggle navigation menu"
            aria-expanded={mobileOpen}
            className="inline-flex size-8 items-center justify-center rounded-md border border-border bg-card text-foreground lg:hidden"
          >
            {mobileOpen ? <X className="size-4" /> : <Menu className="size-4" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <nav aria-label="Mobile navigation" className="border-t border-border bg-card px-4 py-3 lg:hidden">
          <div className="flex flex-col gap-1 text-sm">
            <Link
              to="/"
              onClick={() => setMobileOpen(false)}
              className="rounded-md px-2.5 py-2 font-medium text-foreground hover:bg-secondary"
            >
              Home
            </Link>
            <Link
              to="/tools"
              onClick={() => setMobileOpen(false)}
              className="rounded-md px-2.5 py-2 text-muted-foreground hover:bg-secondary hover:text-foreground"
            >
              All Tools
            </Link>
            <Link
              to="/"
              hash="categories"
              onClick={() => setMobileOpen(false)}
              className="rounded-md px-2.5 py-2 text-muted-foreground hover:bg-secondary hover:text-foreground"
            >
              Categories
            </Link>
            <Link
              to="/"
              hash="recent"
              onClick={() => setMobileOpen(false)}
              className="rounded-md px-2.5 py-2 text-muted-foreground hover:bg-secondary hover:text-foreground"
            >
              Recently Used
            </Link>
            <Link
              to="/about"
              onClick={() => setMobileOpen(false)}
              className="rounded-md px-2.5 py-2 text-muted-foreground hover:bg-secondary hover:text-foreground"
            >
              About
            </Link>
            <Link
              to="/contact"
              onClick={() => setMobileOpen(false)}
              className="rounded-md px-2.5 py-2 text-muted-foreground hover:bg-secondary hover:text-foreground"
            >
              Contact
            </Link>
          </div>
        </nav>
      )}
    </header>
  );
}
