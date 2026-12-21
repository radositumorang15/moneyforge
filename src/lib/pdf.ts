/**
 * Generator PDF sederhana tanpa dependensi: teks multi-halaman dengan
 * font Helvetica bawaan PDF. Menghasilkan berkas PDF 1.4 valid yang
 * bisa dibuka pembaca PDF mana pun.
 *
 * Karakter di luar Latin-1 (mis. emoji) diganti "?" agar struktur
 * berkas tetap valid; aksara Latin-1 (é, ü, dll.) dipertahankan.
 */

export type PdfLine = {
  text: string;
  /** Ukuran font pt (default 10). */
  size?: number;
  bold?: boolean;
  /** Jarak ekstra sebelum baris ini (pt). */
  spaceBefore?: number;
  /** Warna RGB 0-1 (default hitam). */
  color?: [number, number, number];
};

const PAGE_W = 595.28; // A4
const PAGE_H = 841.89;
const MARGIN = 48;
const MAX_Y = PAGE_H - MARGIN;
const MIN_Y = MARGIN;

function toLatin1(s: string): string {
  let out = "";
  for (const ch of s) {
    const code = ch.codePointAt(0) ?? 63;
    if (code === 0x2013 || code === 0x2014) out += "-";
    else if (code === 0x2018 || code === 0x2019) out += "'";
    else if (code === 0x201c || code === 0x201d) out += '"';
    else if (code === 0x2022) out += "-";
    else if (code === 0x00b7) out += "-";
    else if (code <= 0xff) out += ch;
    else out += "?";
  }
  return out;
}

function escapePdfText(s: string): string {
  return toLatin1(s).replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

/** Perkiraan lebar teks Helvetica (rata-rata 0,5em) untuk pemotongan baris. */
function wrapLine(text: string, size: number, bold: boolean): string[] {
  const maxChars = Math.max(
    20,
    Math.floor((PAGE_W - MARGIN * 2) / (size * (bold ? 0.55 : 0.5)))
  );
  if (text.length <= maxChars) return [text];
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    if (cur && cur.length + 1 + w.length > maxChars) {
      lines.push(cur);
      cur = w;
    } else {
      cur = cur ? `${cur} ${w}` : w;
    }
    while (cur.length > maxChars) {
      lines.push(cur.slice(0, maxChars));
      cur = cur.slice(maxChars);
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

export function buildPdf(title: string, lines: PdfLine[]): Uint8Array {
  // Susun halaman: setiap halaman = daftar perintah teks.
  const pages: string[][] = [[]];
  let y = MAX_Y;
  const newPage = () => {
    pages.push([]);
    y = MAX_Y;
  };
  for (const line of lines) {
    const size = line.size ?? 10;
    const leading = size * 1.45;
    const wrapped = wrapLine(line.text, size, Boolean(line.bold));
    y -= line.spaceBefore ?? 0;
    for (const part of wrapped) {
      if (y - leading < MIN_Y) newPage();
      y -= leading;
      const [r, g, b] = line.color ?? [0.08, 0.08, 0.1];
      const font = line.bold ? "F2" : "F1";
      pages[pages.length - 1].push(
        `BT /${font} ${size} Tf ${r} ${g} ${b} rg ${MARGIN} ${y.toFixed(1)} Td (${escapePdfText(part)}) Tj ET`
      );
    }
  }

  // Objek: 1 katalog, 2 pages, 3 font reguler, 4 font tebal,
  // lalu per halaman: page + content.
  const objects: string[] = [];
  const pageObjNums: number[] = [];
  let nextObj = 5;
  const pageObjs: { page: number; content: number; stream: string }[] = [];
  for (const cmds of pages) {
    const stream = cmds.join("\n");
    pageObjs.push({ page: nextObj, content: nextObj + 1, stream });
    pageObjNums.push(nextObj);
    nextObj += 2;
  }
  objects[1] = `<< /Type /Catalog /Pages 2 0 R >>`;
  objects[2] = `<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(" ")}] /Count ${pageObjNums.length} >>`;
  objects[3] = `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>`;
  objects[4] = `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>`;
  for (const p of pageObjs) {
    objects[p.page] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] ` +
      `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${p.content} 0 R >>`;
    objects[p.content] = `<< /Length ${p.stream.length} >>\nstream\n${p.stream}\nendstream`;
  }
  const infoObj = nextObj;
  objects[infoObj] = `<< /Title (${escapePdfText(title)}) /Producer (MoneyForge) >>`;

  // Rakit berkas dengan offset byte yang tepat (Latin-1 = 1 byte/karakter).
  let out = "%PDF-1.4\n%\xe2\xe3\xcf\xd3\n";
  const offsets: number[] = [];
  for (let n = 1; n < objects.length; n++) {
    if (!objects[n]) continue;
    offsets[n] = out.length;
    out += `${n} 0 obj\n${objects[n]}\nendobj\n`;
  }
  const xrefPos = out.length;
  const count = objects.length;
  out += `xref\n0 ${count}\n0000000000 65535 f \n`;
  for (let n = 1; n < count; n++) {
    out += `${String(offsets[n] ?? 0).padStart(10, "0")} 00000 n \n`;
  }
  out += `trailer\n<< /Size ${count} /Root 1 0 R /Info ${infoObj} 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;

  const bytes = new Uint8Array(out.length);
  for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 0xff;
  return bytes;
}
