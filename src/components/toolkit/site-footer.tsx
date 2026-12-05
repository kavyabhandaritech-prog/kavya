import { Link } from "@tanstack/react-router";

export function SiteFooter() {
  return (
    <footer className="mt-16 border-t border-border bg-background">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="space-y-1">
          <p className="font-display text-sm font-bold tracking-tight text-foreground">
            NEXORA <span className="font-sans text-xs font-normal text-muted-foreground">· Everything Useful. One Place.</span>
          </p>
          <p>
            Fast, browser-based utilities for documents, data, calculations, and professional accounting workflows. Files stay on your device.
          </p>
        </div>

        <nav aria-label="Footer navigation" className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <Link to="/about" className="transition-colors hover:text-foreground">
            About NEXORA
          </Link>
          <Link to="/contact" className="transition-colors hover:text-foreground">
            Contact
          </Link>
          <Link to="/privacy" className="transition-colors hover:text-foreground">
            Privacy Policy
          </Link>
          <Link to="/terms" className="transition-colors hover:text-foreground">
            Terms of Use
          </Link>
          <Link to="/disclaimer" className="transition-colors hover:text-foreground">
            Disclaimer
          </Link>
          <Link to="/contact" hash="feedback" className="transition-colors hover:text-foreground">
            Feedback
          </Link>
        </nav>
      </div>
    </footer>
  );
}
