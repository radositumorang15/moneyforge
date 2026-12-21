/**
 * Utilitas CSV bersama (ekspor & impor): escaping aman dari formula
 * injection, BOM UTF-8 agar Excel membaca aksara Indonesia dengan benar,
 * dan parser yang menangani kutip, delimiter ; / , / tab.
 */

/** Sanitasi sel agar tidak dieksekusi sebagai formula spreadsheet. */
export function sanitizeCsvCell(value: string): string {
  // Awali dengan apostrof bila sel diawali karakter formula (= + - @)
  // atau whitespace/control sebelum karakter tersebut.
  if (/^[\s\t\r]*[=+\-@]/.test(value)) return `'${value}`;
  return value;
}

export function csvEscape(value: string | number | null | undefined): string {
  const s = sanitizeCsvCell(String(value ?? ""));
  return `"${s.replaceAll('"', '""')}"`;
}

/** Gabungkan baris-baris CSV dengan BOM UTF-8 di awal. */
export function buildCsv(rows: (string | number | null | undefined)[][]): string {
  return (
    "\uFEFF" + rows.map((r) => r.map((c) => csvEscape(c)).join(",")).join("\r\n") + "\r\n"
  );
}

export type ParsedCsv = {
  headers: string[];
  rows: string[][];
  delimiter: string;
};

function detectDelimiter(firstLine: string): string {
  const candidates = [";", ",", "\t"];
  let best = ",";
  let bestCount = -1;
  for (const d of candidates) {
    let count = 0;
    let inQuotes = false;
    for (const ch of firstLine) {
      if (ch === '"') inQuotes = !inQuotes;
      else if (ch === d && !inQuotes) count++;
    }
    if (count > bestCount) {
      bestCount = count;
      best = d;
    }
  }
  return best;
}

/**
 * Parser CSV RFC-4180-ish: kutip ganda, delimiter di dalam kutip,
 * baris baru di dalam kutip, BOM. Baris kosong diabaikan.
 */
export function parseCsv(text: string): ParsedCsv {
  const clean = text.replace(/^\uFEFF/, "");
  const firstLineEnd = clean.search(/\r?\n/);
  const firstLine = firstLineEnd === -1 ? clean : clean.slice(0, firstLineEnd);
  const delimiter = detectDelimiter(firstLine);

  const records: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;
  let i = 0;
  const pushCell = () => {
    row.push(cell);
    cell = "";
  };
  const pushRow = () => {
    pushCell();
    if (row.some((c) => c.trim() !== "")) records.push(row);
    row = [];
  };
  while (i < clean.length) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          cell += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i++;
        continue;
      }
      cell += ch;
      i++;
      continue;
    }
    if (ch === '"' && cell.trim() === "") {
      inQuotes = true;
      cell = "";
      i++;
      continue;
    }
    if (ch === delimiter) {
      pushCell();
      i++;
      continue;
    }
    if (ch === "\r") {
      if (clean[i + 1] === "\n") i++;
      pushRow();
      i++;
      continue;
    }
    if (ch === "\n") {
      pushRow();
      i++;
      continue;
    }
    cell += ch;
    i++;
  }
  if (cell !== "" || row.length > 0) pushRow();

  if (records.length === 0) return { headers: [], rows: [], delimiter };
  const headers = records[0].map((h) => h.trim());
  return { headers, rows: records.slice(1), delimiter };
}
