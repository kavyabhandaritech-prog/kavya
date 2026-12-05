import {
  PDFArray,
  PDFBool,
  PDFContentStream,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFRawStream,
  PDFRef,
  PDFStream,
  PDFString,
  PDFWriter,
} from "pdf-lib";

// Standard PDF RC4 padding string (ISO 32000-1 Table 61 / Algorithm 2)
const PDF_PADDING = new Uint8Array([
  0x28, 0xbf, 0x4e, 0x5e, 0x4e, 0x75, 0x8a, 0x41, 0x64, 0x00, 0x4e, 0x56, 0xff, 0xfa, 0x01, 0x08,
  0x2e, 0x2e, 0x00, 0xb6, 0xd0, 0x68, 0x3e, 0x80, 0x2f, 0x0c, 0xa9, 0xfe, 0x64, 0x53, 0x69, 0x7a,
]);

/** Pure JS RFC 1321 MD5 digest returning 16 bytes (works identically in browser & Node). */
function md5Bytes(input: Uint8Array): Uint8Array {
  const K = new Uint32Array([
    0xd76aa478, 0xe8c7b756, 0x242070db, 0xc1bdceee, 0xf57c0faf, 0x4787c62a, 0xa8304613, 0xfd469501,
    0x698098d8, 0x8b44f7af, 0xffff5bb1, 0x895cd7be, 0x6b901122, 0xfd987193, 0xa679438e, 0x49b40821,
    0xf61e2562, 0xc040b340, 0x265e5a51, 0xe9b6c7aa, 0xd62f105d, 0x02441453, 0xd8a1e681, 0xe7d3fbc8,
    0x21e1cde6, 0xc33707d6, 0xf4d50d87, 0x455a14ed, 0xa9e3e905, 0xfcefa3f8, 0x676f02d9, 0x8d2a4c8a,
    0xfffa3942, 0x8771f681, 0x6d9d6122, 0xfde5380c, 0xa4beea44, 0x4bdecfa9, 0xf6bb4b60, 0xbebfbc70,
    0x289b7ec6, 0xeaa127fa, 0xd4ef3085, 0x04881d05, 0xd9d4d039, 0xe6db99e5, 0x1fa27cf8, 0xc4ac5665,
    0xf4292244, 0x432aff97, 0xab9423a7, 0xfc93a039, 0x655b59c3, 0x8f0ccc92, 0xffeff47d, 0x85845dd1,
    0x6fa87e4f, 0xfe2ce6e0, 0xa3014314, 0x4e0811a1, 0xf7537e82, 0xbd3af235, 0x2ad7d2bb, 0xeb86d391,
  ]);
  const S = [
    7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9,
    14, 20, 5, 9, 14, 20, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 6, 10, 15, 21,
    6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
  ];

  const bitLen = input.length * 8;
  const padLen = ((input.length + 8) >> 6) * 64 + 64;
  const buf = new Uint8Array(padLen);
  buf.set(input);
  buf[input.length] = 0x80;
  const view = new DataView(buf.buffer);
  view.setUint32(padLen - 8, bitLen >>> 0, true);
  view.setUint32(padLen - 4, Math.floor(bitLen / 0x100000000) >>> 0, true);

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;

  for (let offset = 0; offset < padLen; offset += 64) {
    let A = a0;
    let B = b0;
    let C = c0;
    let D = d0;
    for (let i = 0; i < 64; i++) {
      let F = 0;
      let g = 0;
      if (i < 16) {
        F = (B & C) | (~B & D);
        g = i;
      } else if (i < 32) {
        F = (D & B) | (~D & C);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        F = B ^ C ^ D;
        g = (3 * i + 5) % 16;
      } else {
        F = C ^ (B | ~D);
        g = (7 * i) % 16;
      }
      const word = view.getUint32(offset + g * 4, true);
      const sum = (A + F + (K[i] ?? 0) + word) >>> 0;
      const shift = S[i] ?? 0;
      const rot = ((sum << shift) | (sum >>> (32 - shift))) >>> 0;
      A = D;
      D = C;
      C = B;
      B = (B + rot) >>> 0;
    }
    a0 = (a0 + A) >>> 0;
    b0 = (b0 + B) >>> 0;
    c0 = (c0 + C) >>> 0;
    d0 = (d0 + D) >>> 0;
  }

  const out = new Uint8Array(16);
  const outView = new DataView(out.buffer);
  outView.setUint32(0, a0, true);
  outView.setUint32(4, b0, true);
  outView.setUint32(8, c0, true);
  outView.setUint32(12, d0, true);
  return out;
}

function rc4(key: Uint8Array, data: Uint8Array): Uint8Array {
  const s = new Uint8Array(256);
  for (let i = 0; i < 256; i++) s[i] = i;
  let j = 0;
  for (let i = 0; i < 256; i++) {
    j = (j + (s[i] ?? 0) + (key[i % key.length] ?? 0)) & 0xff;
    const tmp = s[i] ?? 0;
    s[i] = s[j] ?? 0;
    s[j] = tmp;
  }
  const out = new Uint8Array(data.length);
  let i = 0;
  j = 0;
  for (let k = 0; k < data.length; k++) {
    i = (i + 1) & 0xff;
    j = (j + (s[i] ?? 0)) & 0xff;
    const tmp = s[i] ?? 0;
    s[i] = s[j] ?? 0;
    s[j] = tmp;
    const rnd = s[((s[i] ?? 0) + (s[j] ?? 0)) & 0xff] ?? 0;
    out[k] = (data[k] ?? 0) ^ rnd;
  }
  return out;
}

function padPassword(password: string): Uint8Array {
  const raw = new TextEncoder().encode(password);
  const out = new Uint8Array(32);
  const take = Math.min(32, raw.length);
  out.set(raw.subarray(0, take), 0);
  if (take < 32) {
    out.set(PDF_PADDING.subarray(0, 32 - take), take);
  }
  return out;
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0").toUpperCase()).join("");
}

function concatBytes(...arrays: Uint8Array[]): Uint8Array {
  const total = arrays.reduce((sum, a) => sum + a.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const a of arrays) {
    out.set(a, offset);
    offset += a.length;
  }
  return out;
}

export interface PdfPermissionFlags {
  allowPrinting: boolean;
  allowCopying: boolean;
  allowModifying: boolean;
}

function encodePermissionFlags(perms: PdfPermissionFlags): number {
  // ISO 32000-1 Table 22 (Revision 3)
  let p = -3904; // base reserved high bits set, permissions bits clear (0xFFFFF0C0)
  if (perms.allowPrinting) p |= 1 << 2 | 1 << 11; // bit 3 + high-quality print bit 12
  if (perms.allowModifying) p |= 1 << 3 | 1 << 5 | 1 << 8 | 1 << 10; // modify, annotations, form fill, assemble
  if (perms.allowCopying) p |= 1 << 4 | 1 << 9; // copy text/graphics + accessibility extract
  return p | 0; // signed 32-bit integer
}

function computeOwnerValue(userPwd: string, ownerPwd: string): Uint8Array {
  const effOwner = ownerPwd || userPwd;
  let digest = md5Bytes(padPassword(effOwner));
  for (let i = 0; i < 50; i++) {
    digest = md5Bytes(digest);
  }
  const key = digest.subarray(0, 16);
  let encrypted = rc4(key, padPassword(userPwd));
  for (let i = 1; i <= 19; i++) {
    const iterKey = key.map((b) => b ^ i);
    encrypted = rc4(iterKey, encrypted);
  }
  return encrypted;
}

function computeEncryptionKey(
  userPwd: string,
  ownerValue: Uint8Array,
  permissions: number,
  fileId: Uint8Array,
): Uint8Array {
  const permBytes = new Uint8Array(4);
  new DataView(permBytes.buffer).setInt32(0, permissions, true);
  let digest = md5Bytes(concatBytes(padPassword(userPwd), ownerValue, permBytes, fileId));
  for (let i = 0; i < 50; i++) {
    digest = md5Bytes(digest.subarray(0, 16));
  }
  return digest.subarray(0, 16);
}

function computeUserValue(encKey: Uint8Array, fileId: Uint8Array): Uint8Array {
  const digest = md5Bytes(concatBytes(PDF_PADDING, fileId));
  let encrypted = rc4(encKey, digest);
  for (let i = 1; i <= 19; i++) {
    const iterKey = encKey.map((b) => b ^ i);
    encrypted = rc4(iterKey, encrypted);
  }
  const out = new Uint8Array(32);
  out.set(encrypted, 0);
  out.set(PDF_PADDING.subarray(0, 16), 16);
  return out;
}

function deriveObjectKey(encKey: Uint8Array, objNum: number, genNum: number): Uint8Array {
  const suffix = new Uint8Array(5);
  suffix[0] = objNum & 0xff;
  suffix[1] = (objNum >> 8) & 0xff;
  suffix[2] = (objNum >> 16) & 0xff;
  suffix[3] = genNum & 0xff;
  suffix[4] = (genNum >> 8) & 0xff;
  const hash = md5Bytes(concatBytes(encKey, suffix));
  return hash.subarray(0, Math.min(16, encKey.length + 5));
}

function encryptObjectStrings(
  obj: unknown,
  objKey: Uint8Array,
): unknown {
  if (obj instanceof PDFString) {
    const plain = obj.asBytes();
    const cipher = rc4(objKey, plain);
    return PDFHexString.of(toHex(cipher));
  }
  if (obj instanceof PDFHexString) {
    const plain = obj.asBytes();
    const cipher = rc4(objKey, plain);
    return PDFHexString.of(toHex(cipher));
  }
  if (obj instanceof PDFArray) {
    const len = obj.size();
    for (let i = 0; i < len; i++) {
      const child = obj.get(i);
      const replaced = encryptObjectStrings(child, objKey);
      if (replaced !== child && replaced !== undefined) {
        obj.set(i, replaced as never);
      }
    }
    return obj;
  }
  if (obj instanceof PDFDict) {
    for (const [k, v] of obj.entries()) {
      const replaced = encryptObjectStrings(v, objKey);
      if (replaced !== v && replaced !== undefined) {
        obj.set(k, replaced as never);
      }
    }
    return obj;
  }
  return obj;
}

export interface ProtectPdfOptions {
  userPassword: string;
  ownerPassword?: string;
  permissions?: PdfPermissionFlags;
}

/**
 * Applies standard PDF RC4-128 (ISO 32000-1 V=2, R=3) password encryption locally in browser.
 */
export async function protectPdfBuffer(
  pdfBytes: Uint8Array,
  options: ProtectPdfOptions,
  fileLabel = "PDF",
): Promise<{ ok: true; bytes: Uint8Array; pageCount: number } | { ok: false; error: string }> {
  const userPwd = options.userPassword ?? "";
  const ownerPwd = options.ownerPassword ?? "";
  if (!userPwd && !ownerPwd) {
    return { ok: false, error: "Enter at least an open password or an owner permissions password." };
  }
  if (!pdfBytes || pdfBytes.byteLength === 0) {
    return { ok: false, error: `"${fileLabel}" is empty.` };
  }

  let doc: PDFDocument;
  try {
    doc = await PDFDocument.load(pdfBytes, { ignoreEncryption: false });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/encrypt/i.test(msg)) {
      return {
        ok: false,
        error: `"${fileLabel}" is already password-protected. Unlock/save an unprotected copy first before applying a new password.`,
      };
    }
    return {
      ok: false,
      error: `Could not read "${fileLabel}". Make sure it is a valid, uncorrupted PDF.`,
    };
  }

  const pageCount = doc.getPageCount();
  if (pageCount === 0) {
    return { ok: false, error: `"${fileLabel}" has 0 pages.` };
  }

  // Normalize through an uncompressed save so every object lives as plain indirect objects (no ObjStm/XRefStm)
  const flatBytes = await doc.save({ useObjectStreams: false, addDefaultPage: false });
  const flatDoc = await PDFDocument.load(flatBytes);
  await flatDoc.flush();

  const perms = options.permissions ?? {
    allowPrinting: true,
    allowCopying: false,
    allowModifying: false,
  };
  const permissionsInt = encodePermissionFlags(perms);

  // Deterministic 16-byte document ID based on file size + timestamp salt
  const seed = new TextEncoder().encode(`nexora-${flatBytes.byteLength}-${Date.now()}-${Math.random()}`);
  const fileId = md5Bytes(seed);

  const ownerValue = computeOwnerValue(userPwd, ownerPwd);
  const encKey = computeEncryptionKey(userPwd, ownerValue, permissionsInt, fileId);
  const userValue = computeUserValue(encKey, fileId);

  const ctx = flatDoc.context;
  const encryptDict = PDFDict.withContext(ctx);
  encryptDict.set(PDFName.of("Filter"), PDFName.of("Standard"));
  encryptDict.set(PDFName.of("V"), PDFNumber.of(2));
  encryptDict.set(PDFName.of("R"), PDFNumber.of(3));
  encryptDict.set(PDFName.of("Length"), PDFNumber.of(128));
  encryptDict.set(PDFName.of("P"), PDFNumber.of(permissionsInt));
  encryptDict.set(PDFName.of("O"), PDFHexString.of(toHex(ownerValue)));
  encryptDict.set(PDFName.of("U"), PDFHexString.of(toHex(userValue)));
  encryptDict.set(PDFName.of("EncryptMetadata"), PDFBool.True);

  const indirectObjects = ctx.enumerateIndirectObjects();
  for (const [ref, object] of indirectObjects) {
    const objKey = deriveObjectKey(encKey, ref.objectNumber, ref.generationNumber);

    if (object instanceof PDFContentStream) {
      const plainBytes = object.getUnencodedContents();
      const cipher = rc4(objKey, plainBytes);
      const rawDict = object.dict;
      encryptObjectStrings(rawDict, objKey);
      rawDict.set(PDFName.of("Length"), PDFNumber.of(cipher.length));
      rawDict.delete(PDFName.of("Filter"));
      rawDict.delete(PDFName.of("DecodeParms"));
      ctx.assign(ref, PDFRawStream.of(rawDict, cipher));
    } else if (object instanceof PDFRawStream || object instanceof PDFStream) {
      const rawBytes = object instanceof PDFRawStream ? object.contents : object.getContents();
      const cipher = rc4(objKey, rawBytes);
      encryptObjectStrings(object.dict, objKey);
      object.dict.set(PDFName.of("Length"), PDFNumber.of(cipher.length));
      ctx.assign(ref, PDFRawStream.of(object.dict, cipher));
    } else {
      const replaced = encryptObjectStrings(object, objKey);
      if (replaced !== object && replaced !== undefined) {
        ctx.assign(ref, replaced as never);
      }
    }
  }

  const encryptRef: PDFRef = ctx.register(encryptDict);
  const idArray = PDFArray.withContext(ctx);
  idArray.push(PDFHexString.of(toHex(fileId)));
  idArray.push(PDFHexString.of(toHex(fileId)));

  ctx.trailerInfo.Encrypt = encryptRef;
  ctx.trailerInfo.ID = idArray;

  const outBytes = await PDFWriter.forContext(ctx, 50).serializeToBuffer();
  return { ok: true, bytes: outBytes, pageCount };
}
