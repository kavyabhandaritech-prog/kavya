import { createFileRoute } from "@tanstack/react-router";
import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Highlighter,
  PenLine,
  Save,
  Square,
  Trash2,
  Type,
  Undo2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Panel, ToolShell } from "@/components/toolkit/tool-shell";
import {
  ActionFooterBar,
  DownloadBar,
  FileDropZone,
  ProcessingStatusBar,
  ToolErrorAlert,
} from "@/components/nexora/tool-ux";
import { usePdfWithThumbnails } from "@/components/nexora/pdf-page-grid";
import { suggestedName } from "@/lib/calc/pdf-tools";
import { TEXT_LINE_HEIGHT, type PdfEdit } from "@/lib/calc/pdf-edit";

export const Route = createFileRoute("/tools/pdf-edit")({
  head: () => ({
    meta: [
      { title: "Edit PDF — NEXORA" },
      {
        name: "description",
        content:
          "Add text, highlights, boxes and freehand drawing to a PDF in your browser. No upload.",
      },
      { property: "og:title", content: "Edit PDF — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: EditPdfPage,
});

const RENDER_SCALE = 1.5;
type Tool = "text" | "highlight" | "draw" | "box";
const TOOLS: { id: Tool; label: string; icon: typeof Type }[] = [
  { id: "text", label: "Text", icon: Type },
  { id: "highlight", label: "Highlight", icon: Highlighter },
  { id: "draw", label: "Draw", icon: PenLine },
  { id: "box", label: "Box", icon: Square },
];
const COLORS = ["#111827", "#dc2626", "#2563eb", "#16a34a", "#facc15", "#f97316"];

function EditPdfPage() {
  const { pdf, busy, error, progress, load, setError, reset } = usePdfWithThumbnails({
    scale: RENDER_SCALE,
    maxPages: 100,
  });
  const [pageNo, setPageNo] = useState(1);
  const [tool, setTool] = useState<Tool>("text");
  const [color, setColor] = useState(COLORS[0]!);
  const [fontSize, setFontSize] = useState(14);
  const [strokeWidth, setStrokeWidth] = useState(2);
  const [text, setText] = useState("Your text");
  const [edits, setEdits] = useState<PdfEdit[]>([]);
  const [draft, setDraft] = useState<PdfEdit | null>(null);
  const [working, setWorking] = useState(false);
  const [result, setResult] = useState<Uint8Array | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const startRef = useRef<[number, number] | null>(null);

  const thumb = pdf?.thumbs.find((t) => t.pageNumber === pageNo);
  const vw = thumb ? thumb.width / RENDER_SCALE : 0;
  const vh = thumb ? thumb.height / RENDER_SCALE : 0;
  const effectiveColor = tool === "highlight" && color === COLORS[0] ? "#facc15" : color;

  function point(e: ReactPointerEvent): [number, number] {
    const r = svgRef.current!.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * vw, ((e.clientY - r.top) / r.height) * vh];
  }

  function commit(edit: PdfEdit) {
    setEdits((prev) => [...prev, edit]);
    setResult(null);
  }

  function onDown(e: ReactPointerEvent<SVGSVGElement>) {
    if (!thumb) return;
    const [x, y] = point(e);
    if (tool === "text") {
      if (!text.trim()) return setError("Type the text to add first.");
      setError(null);
      commit({ kind: "text", page: pageNo, x, y, text, size: fontSize, color });
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    startRef.current = [x, y];
    if (tool === "draw")
      setDraft({ kind: "ink", page: pageNo, points: [[x, y]], color, width: strokeWidth });
    else if (tool === "highlight")
      setDraft({ kind: "highlight", page: pageNo, x, y, w: 0, h: 0, color: effectiveColor });
    else setDraft({ kind: "box", page: pageNo, x, y, w: 0, h: 0, color, width: strokeWidth });
  }

  function onMove(e: ReactPointerEvent<SVGSVGElement>) {
    if (!draft || !startRef.current) return;
    const [x, y] = point(e);
    const [sx, sy] = startRef.current;
    if (draft.kind === "ink") setDraft({ ...draft, points: [...draft.points, [x, y]] });
    else if (draft.kind === "highlight" || draft.kind === "box")
      setDraft({
        ...draft,
        x: Math.min(sx, x),
        y: Math.min(sy, y),
        w: Math.abs(x - sx),
        h: Math.abs(y - sy),
      });
  }

  function onUp() {
    if (draft) {
      const tooSmall =
        (draft.kind === "highlight" || draft.kind === "box") && (draft.w < 2 || draft.h < 2);
      if (!tooSmall) commit(draft);
    }
    setDraft(null);
    startRef.current = null;
  }

  async function save() {
    if (!pdf) return;
    setWorking(true);
    setError(null);
    try {
      const { applyPdfEdits } = await import("@/lib/calc/pdf-edit");
      const res = await applyPdfEdits(pdf.bytes, edits);
      if (!res.ok) return setError(res.error);
      setResult(res.bytes);
    } finally {
      setWorking(false);
    }
  }

  const pageEdits = edits.filter((e) => e.page === pageNo);
  const shown = draft ? [...pageEdits, draft] : pageEdits;
  const maxPage = pdf ? Math.min(pdf.pageCount, pdf.thumbs.length) : 1;

  return (
    <ToolShell
      category="PDF & Documents"
      title="Edit PDF"
      intro="Add text, highlight passages, draw boxes or sign by hand on any page, then save a new PDF. Editing happens in your browser; nothing is uploaded."
      onReset={() => {
        reset();
        setEdits([]);
        setResult(null);
        setPageNo(1);
      }}
      instructions={[
        "Upload a PDF.",
        "Pick a tool: Text (type it, then click the page), Highlight or Box (drag), or Draw (drag freehand).",
        "Choose a colour and size. Use Undo to remove the last edit.",
        "Click Save PDF, set the file name, and download.",
      ]}
      limitations={[
        "Edits are added on top of the page; existing PDF text can't be retyped.",
        "Pages beyond the first 100 are not shown for editing.",
        "Text uses a standard font, so symbols like ₹ are written as Rs.",
      ]}
    >
      <div className="space-y-6">
        <Panel title="1. Upload PDF">
          <FileDropZone
            accept="application/pdf,.pdf"
            label="Drop a PDF here or click to browse"
            hint="Up to 60 MB · Processed locally"
            disabled={busy}
            onFiles={(f) => {
              setEdits([]);
              setResult(null);
              setPageNo(1);
              void load(f);
            }}
          />
          <ToolErrorAlert message={error} />
          <ProcessingStatusBar
            busy={busy || working}
            text={progress || (working ? "Saving edits..." : "")}
          />
        </Panel>

        {pdf && thumb && (
          <Panel title={`2. Edit (${edits.length} ${edits.length === 1 ? "edit" : "edits"})`}>
            <div className="mb-4 flex flex-wrap items-end gap-3">
              <div className="flex gap-1" role="toolbar" aria-label="Editing tools">
                {TOOLS.map((t) => (
                  <Button
                    key={t.id}
                    type="button"
                    size="sm"
                    variant={tool === t.id ? "default" : "outline"}
                    aria-pressed={tool === t.id}
                    onClick={() => setTool(t.id)}
                  >
                    <t.icon /> {t.label}
                  </Button>
                ))}
              </div>
              <div className="flex items-center gap-1" aria-label="Colour">
                {COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={`Colour ${c}`}
                    aria-pressed={color === c}
                    onClick={() => setColor(c)}
                    className={`size-6 rounded-full border-2 ${color === c ? "border-foreground" : "border-transparent"}`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
              {tool === "text" ? (
                <>
                  <div className="min-w-48 flex-1">
                    <Label htmlFor="edit-text" className="text-xs">
                      Text (click the page to place)
                    </Label>
                    <Input id="edit-text" value={text} onChange={(e) => setText(e.target.value)} />
                  </div>
                  <div className="w-20">
                    <Label htmlFor="edit-size" className="text-xs">
                      Size
                    </Label>
                    <Input
                      id="edit-size"
                      type="number"
                      min={6}
                      max={96}
                      value={fontSize}
                      onChange={(e) =>
                        setFontSize(Math.min(96, Math.max(6, Number(e.target.value) || 14)))
                      }
                    />
                  </div>
                </>
              ) : tool !== "highlight" ? (
                <div className="w-24">
                  <Label htmlFor="edit-stroke" className="text-xs">
                    Line width
                  </Label>
                  <Input
                    id="edit-stroke"
                    type="number"
                    min={1}
                    max={20}
                    value={strokeWidth}
                    onChange={(e) =>
                      setStrokeWidth(Math.min(20, Math.max(1, Number(e.target.value) || 2)))
                    }
                  />
                </div>
              ) : null}
              <div className="ml-auto flex gap-1">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={edits.length === 0}
                  onClick={() => setEdits((p) => p.slice(0, -1))}
                >
                  <Undo2 /> Undo
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={pageEdits.length === 0}
                  onClick={() => setEdits((p) => p.filter((e) => e.page !== pageNo))}
                >
                  <Trash2 /> Clear page
                </Button>
              </div>
            </div>

            <div className="mb-3 flex items-center justify-center gap-3">
              <Button
                type="button"
                size="icon"
                variant="outline"
                aria-label="Previous page"
                disabled={pageNo <= 1}
                onClick={() => setPageNo((p) => p - 1)}
              >
                <ChevronLeft />
              </Button>
              <span className="text-sm tabular-nums">
                Page {pageNo} of {maxPage}
              </span>
              <Button
                type="button"
                size="icon"
                variant="outline"
                aria-label="Next page"
                disabled={pageNo >= maxPage}
                onClick={() => setPageNo((p) => p + 1)}
              >
                <ChevronRight />
              </Button>
            </div>

            <div className="relative mx-auto w-full max-w-3xl overflow-hidden rounded border bg-white shadow-sm">
              <img
                src={thumb.dataUrl}
                alt={`Page ${pageNo}`}
                className="block w-full select-none"
                draggable={false}
              />
              <svg
                ref={svgRef}
                data-testid="edit-canvas"
                viewBox={`0 0 ${vw} ${vh}`}
                className={`absolute inset-0 size-full touch-none ${tool === "text" ? "cursor-text" : "cursor-crosshair"}`}
                onPointerDown={onDown}
                onPointerMove={onMove}
                onPointerUp={onUp}
                onPointerCancel={onUp}
              >
                {shown.map((e, i) =>
                  e.kind === "text" ? (
                    <text
                      key={i}
                      x={e.x}
                      fontSize={e.size}
                      fill={e.color}
                      fontFamily="Helvetica, Arial, sans-serif"
                    >
                      {e.text.split("\n").map((line, li) => (
                        <tspan key={li} x={e.x} y={e.y + e.size * (0.85 + TEXT_LINE_HEIGHT * li)}>
                          {line}
                        </tspan>
                      ))}
                    </text>
                  ) : e.kind === "highlight" ? (
                    <rect
                      key={i}
                      x={e.x}
                      y={e.y}
                      width={e.w}
                      height={e.h}
                      fill={e.color}
                      opacity={0.4}
                      style={{ mixBlendMode: "multiply" }}
                    />
                  ) : e.kind === "box" ? (
                    <rect
                      key={i}
                      x={e.x}
                      y={e.y}
                      width={e.w}
                      height={e.h}
                      fill="none"
                      stroke={e.color}
                      strokeWidth={e.width}
                    />
                  ) : (
                    <polyline
                      key={i}
                      points={e.points.map((p) => p.join(",")).join(" ")}
                      fill="none"
                      stroke={e.color}
                      strokeWidth={e.width}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  ),
                )}
              </svg>
            </div>

            <ActionFooterBar>
              <Button type="button" disabled={edits.length === 0 || working} onClick={save}>
                <Save /> Save PDF
              </Button>
            </ActionFooterBar>
            {result && (
              <DownloadBar
                data={result}
                defaultName={suggestedName(pdf.name, "edited")}
                ext="pdf"
              />
            )}
          </Panel>
        )}
      </div>
    </ToolShell>
  );
}
