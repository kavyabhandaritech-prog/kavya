import { useRef } from "react";
import { Upload } from "lucide-react";

/** Click-or-drop picker for a single Excel workbook. */
export function ExcelDrop({
  label,
  fileName,
  onFile,
  testId,
}: {
  label: string;
  fileName?: string | undefined;
  onFile: (f: File) => void;
  testId?: string | undefined;
}) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <button
        type="button"
        onClick={() => ref.current?.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          const f = e.dataTransfer.files[0];
          if (f) onFile(f);
        }}
        className="flex w-full flex-col items-center gap-2 rounded-lg border-2 border-dashed border-border p-5 text-sm hover:bg-secondary"
      >
        <Upload className="size-6 text-muted-foreground" />
        <span className="font-medium">{fileName ?? label}</span>
        <span className="text-xs text-muted-foreground">.xlsx / .xls, max 10 MB</span>
      </button>
      <input
        ref={ref}
        type="file"
        accept=".xlsx,.xlsm,.xls"
        className="hidden"
        data-testid={testId}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onFile(f);
          e.target.value = "";
        }}
      />
    </>
  );
}
