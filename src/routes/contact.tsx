import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { ArrowLeft, Briefcase, Check, Copy, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/contact")({
  head: () => ({
    meta: [
      { title: "Contact & Feedback — NEXORA" },
      {
        name: "description",
        content:
          "Send feedback, report a bug, suggest a new everyday or CA utility, or reach out regarding custom workflow tools on NEXORA.",
      },
      { property: "og:title", content: "Contact & Feedback — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: ContactPage,
});

const TEMPLATE_TEXT = `Subject: NEXORA — Tool Suggestion / Feedback

Name / Organization:
Category or Tool (e.g. PDF, Image, Calculator, Excel, CA Workflow):
What you tried to do or would like added:`;

function ContactPage() {
  const [copied, setCopied] = useState(false);

  async function copyTemplate() {
    try {
      await navigator.clipboard.writeText(TEMPLATE_TEXT);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <main className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
      <Link
        to="/"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="size-4" /> Back to home
      </Link>

      <h1 className="mt-6 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
        Contact &amp; Feedback
      </h1>
      <p className="mt-3 text-base leading-relaxed text-muted-foreground">
        Have an idea for a utility, found an edge case in a calculator or file converter, or want help
        streamlining repetitive document and accounting workflows?
      </p>

      <div className="mt-10 grid gap-6 md:grid-cols-2">
        <section id="feedback" className="scroll-mt-20 rounded-xl border border-border bg-card p-6">
          <div className="flex items-center gap-2.5 text-foreground">
            <Mail className="size-5 text-brand" />
            <h2 className="text-lg font-semibold">Feedback &amp; tool requests</h2>
          </div>
          <p className="mt-2 text-sm text-muted-foreground">
            Request new everyday converters, share redacted bank statement layouts, or report any accuracy
            issue in existing tools.
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            <Button asChild size="sm">
              <a href="mailto:hello@nexora.tools?subject=NEXORA%20Tool%20Feedback">
                <Mail /> Email feedback
              </a>
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={copyTemplate}>
              {copied ? <Check /> : <Copy />}
              {copied ? "Template copied" : "Copy enquiry template"}
            </Button>
          </div>
        </section>

        <section
          id="professional-services"
          className="rounded-xl border border-border bg-card p-6"
        >
          <div className="flex items-center gap-2.5 text-foreground">
            <Briefcase className="size-5 text-brand" />
            <h2 className="text-lg font-semibold">Professional Services enquiry</h2>
          </div>
          <p className="mt-2 text-sm text-muted-foreground">
            Enquiries from CA firms, finance teams, and SMEs for custom Excel templates, practice automation,
            and bespoke browser utilities.
          </p>
          <ul className="mt-3 list-disc space-y-1 pl-5 text-xs text-muted-foreground">
            <li>Custom bank statement &amp; ERP export converters</li>
            <li>GST / TDS / audit working-paper automation</li>
            <li>Private firm-specific browser utilities</li>
          </ul>
          <div className="mt-5">
            <Button asChild size="sm" variant="outline">
              <a href="mailto:services@nexora.tools?subject=NEXORA%20Professional%20Services">
                <Briefcase /> Send services enquiry
              </a>
            </Button>
          </div>
        </section>
      </div>

      <section className="mt-6 rounded-xl border border-border bg-secondary/40 p-5">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Quick enquiry outline
        </h3>
        <pre className="mt-2 whitespace-pre-wrap font-mono text-xs text-foreground">{TEMPLATE_TEXT}</pre>
      </section>
    </main>
  );
}
