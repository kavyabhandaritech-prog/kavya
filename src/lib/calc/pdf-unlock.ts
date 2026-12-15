// Removes the password (and permission restrictions) from a PDF, given the password.
// Uses @cantoo/pdf-lib, a pdf-lib fork that can decrypt RC4 and AES (128/256) PDFs.
// Loaded on demand so it never enters the main bundle.

export type UnlockResult =
  | { ok: true; bytes: Uint8Array; pageCount: number; hadOpenPassword: boolean }
  | { ok: false; error: string; needsPassword?: boolean };

/** True when the file declares an /Encrypt dictionary (cheap check, no full parse). */
export async function isPdfEncrypted(bytes: Uint8Array): Promise<boolean> {
  const { PDFDocument } = await import("pdf-lib");
  try {
    await PDFDocument.load(bytes, { updateMetadata: false });
    return false;
  } catch (e) {
    return e instanceof Error && /encrypt/i.test(e.message + e.name);
  }
}

export async function unlockPdf(
  bytes: Uint8Array,
  password: string,
  fileLabel = "PDF",
): Promise<UnlockResult> {
  if (!(await isPdfEncrypted(bytes))) {
    return {
      ok: false,
      error: `"${fileLabel}" is not password-protected, so there is nothing to unlock.`,
    };
  }
  const { PDFDocument } = await import("@cantoo/pdf-lib");
  const tryLoad = async (pw: string) => {
    try {
      return await PDFDocument.load(bytes, { password: pw, updateMetadata: false });
    } catch (e) {
      if (e instanceof Error && /password/i.test(e.message)) return null;
      throw e;
    }
  };
  try {
    // Files with only an owner (permissions) password open with an empty user password.
    let doc = await tryLoad("");
    const hadOpenPassword = !doc;
    if (!doc) {
      if (!password)
        return {
          ok: false,
          needsPassword: true,
          error: "This PDF needs its password to open. Enter it and try again.",
        };
      doc = await tryLoad(password);
      if (!doc)
        return {
          ok: false,
          needsPassword: true,
          error: "That password is incorrect. Check it and try again.",
        };
    }
    delete (doc.context.trailerInfo as { Encrypt?: unknown }).Encrypt;
    const out = await doc.save({ useObjectStreams: true });
    return { ok: true, bytes: out, pageCount: doc.getPageCount(), hadOpenPassword };
  } catch {
    return {
      ok: false,
      error: `Could not decrypt "${fileLabel}". The file may be damaged or use an unsupported security handler.`,
    };
  }
}
