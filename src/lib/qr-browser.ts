// Lazy-loaded browser QR Code (node-qrcode) and Barcode (JsBarcode) rendering helpers.

export interface QrRenderOptions {
  size: number;
  fgColor: string;
  bgColor: string;
  errorCorrectionLevel?: "L" | "M" | "Q" | "H";
}

export interface RenderedQrResult {
  svgString: string;
  pngDataUrl: string;
}

export async function renderQrCodeOutputs(
  payload: string,
  options: QrRenderOptions,
): Promise<RenderedQrResult> {
  const QRCode = (await import("qrcode")).default;
  const size = Math.max(120, Math.min(800, Math.round(options.size)));
  const color = {
    dark: options.fgColor,
    light: options.bgColor,
  };
  const errorCorrectionLevel = options.errorCorrectionLevel ?? "M";

  const [svgString, pngDataUrl] = await Promise.all([
    QRCode.toString(payload, {
      type: "svg",
      width: size,
      margin: 2,
      errorCorrectionLevel,
      color,
    }),
    QRCode.toDataURL(payload, {
      width: size,
      margin: 2,
      errorCorrectionLevel,
      color,
    }),
  ]);

  return { svgString, pngDataUrl };
}

export function dataUrlToPngBlob(dataUrl: string): Blob {
  const parts = dataUrl.split(",");
  const b64 = parts[1] ?? "";
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: "image/png" });
}

export async function renderBarcodeSvgString(params: {
  value: string;
  format: string;
  lineColor: string;
  background: string;
  displayValue: boolean;
  height: number;
  width: number;
}): Promise<string> {
  const JsBarcode = (await import("jsbarcode")).default;
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");

  JsBarcode(svg, params.value, {
    format: params.format,
    lineColor: params.lineColor,
    background: params.background,
    displayValue: params.displayValue,
    height: params.height,
    width: params.width,
    margin: 14,
  });

  if (!svg.getAttribute("xmlns")) {
    svg.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  }
  return new XMLSerializer().serializeToString(svg);
}

export async function svgStringToPngBlob(svgString: string, scale = 2): Promise<Blob> {
  const svgBlob = new Blob([svgString], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(svgBlob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Could not rasterize SVG barcode to PNG."));
      el.src = url;
    });

    const w = Math.max(100, Math.round((img.naturalWidth || 400) * scale));
    const h = Math.max(60, Math.round((img.naturalHeight || 160) * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D context unavailable.");
    ctx.drawImage(img, 0, 0, w, h);

    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((b) => {
        if (b) resolve(b);
        else reject(new Error("PNG encoding failed."));
      }, "image/png");
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}
