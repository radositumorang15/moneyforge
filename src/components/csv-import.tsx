"use client";

import { useMemo, useState } from "react";
import { Upload, FileSpreadsheet, AlertTriangle, CheckCircle2 } from "lucide-react";
import { parseCsv } from "@/lib/csv";
import {
  IMPORT_FIELDS,
  MAX_IMPORT_BYTES,
  MAX_IMPORT_ROWS,
  guessMapping,
  normalizeImportRow,
  type ImportMapping,
  type NormalizedImportRow,
} from "@/lib/csv-import";
import { formatMoneyText, formatDateID } from "@/lib/format";

/**
 * Impor CSV transaksi (FR-E2): unggah -> petakan kolom -> pratinjau
 * baris valid/error -> simpan. Server memvalidasi ulang + dedupe.
 */
export function CsvImportPanel({ onImported }: { onImported?: () => void }) {
  const [fileName, setFileName] = useState("");
  const [headers, setHeaders] = useState<string[]>([]);
  const [rows, setRows] = useState<string[][]>([]);
  const [mapping, setMapping] = useState<ImportMapping | null>(null);
  const [createCategories, setCreateCategories] = useState(true);
  const [createWallets, setCreateWallets] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<{
    inserted: number;
    skippedDuplicates: number[];
    errors: { rowNumber: number; error: string }[];
    createdCategories: string[];
    createdWallets: string[];
  } | null>(null);

  const preview = useMemo(() => {
    if (!mapping) return { valid: [] as NormalizedImportRow[], errors: [] as { rowNumber: number; error: string }[] };
    const valid: NormalizedImportRow[] = [];
    const errors: { rowNumber: number; error: string }[] = [];
    rows.forEach((cells, i) => {
      const r = normalizeImportRow(cells, mapping, i + 1);
      if (r.ok) valid.push(r.row);
      else errors.push({ rowNumber: r.rowNumber, error: r.error });
    });
    return { valid, errors };
  }, [rows, mapping]);

  async function handleFile(file: File | null) {
    setError("");
    setResult(null);
    if (!file) return;
    if (file.size > MAX_IMPORT_BYTES) {
      setError(`Berkas terlalu besar (maksimal ${MAX_IMPORT_BYTES / 1024 / 1024}MB)`);
      return;
    }
    try {
      const text = await file.text();
      const parsed = parseCsv(text);
      if (parsed.headers.length === 0 || parsed.rows.length === 0) {
        setError("CSV kosong atau tidak punya baris data. Baris pertama harus header kolom.");
        return;
      }
      if (parsed.rows.length > MAX_IMPORT_ROWS) {
        setError(`CSV berisi ${parsed.rows.length} baris, maksimal ${MAX_IMPORT_ROWS} baris per impor. Pecah berkasnya.`);
        return;
      }
      setFileName(file.name);
      setHeaders(parsed.headers);
      setRows(parsed.rows);
      setMapping(guessMapping(parsed.headers));
    } catch {
      setError("Gagal membaca berkas CSV");
    }
  }

  async function submitImport() {
    if (!mapping || preview.valid.length === 0) return;
    if (mapping.date < 0 || mapping.amount < 0) {
      setError("Kolom Tanggal dan Nominal wajib dipetakan");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rows: preview.valid,
          createMissingCategories: createCategories,
          createMissingWallets: createWallets,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || `Impor gagal (server ${res.status})`);
        return;
      }
      setResult(data);
      onImported?.();
    } catch {
      setError("Terjadi kesalahan jaringan saat impor");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <label className="flex cursor-pointer items-center justify-center gap-2 rounded-tile border border-dashed border-line bg-surface-2 px-4 py-5 text-sm font-medium text-text-2 hover:text-text">
          <Upload className="size-4" />
          {fileName ? `Berkas: ${fileName} — ketuk untuk ganti` : "Pilih berkas CSV (maks 2MB, 2.000 baris)"}
          <input
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={(e) => handleFile(e.target.files?.[0] ?? null)}
          />
        </label>
        <p className="mt-2 text-caption text-text-2">
          Baris pertama harus header. Format tanggal YYYY-MM-DD atau DD/MM/YYYY;
          nominal boleh format Indonesia (1.500.000). Nominal negatif atau kolom
          tipe menentukan pemasukan/pengeluaran. Duplikat (tanggal + nominal +
          dompet + merchant sama) dilewati otomatis.
        </p>
      </div>

      {mapping && headers.length > 0 && (
        <>
          <div>
            <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold">
              <FileSpreadsheet className="size-4" /> Pemetaan Kolom
            </h3>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {IMPORT_FIELDS.map((field) => (
                <label key={field.key} className="block">
                  <span className="mb-1 block text-caption text-text-2">
                    {field.label}{field.required ? " *" : ""}
                  </span>
                  <select
                    value={mapping[field.key]}
                    onChange={(e) =>
                      setMapping({ ...mapping, [field.key]: Number(e.target.value) })
                    }
                    className="h-11 w-full rounded-tile border border-line bg-surface px-3 text-sm"
                  >
                    <option value={-1}>— tidak dipakai —</option>
                    {headers.map((h, i) => (
                      <option key={i} value={i}>
                        {h || `Kolom ${i + 1}`}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          </div>

          <div className="space-y-2 text-sm">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={createCategories}
                onChange={(e) => setCreateCategories(e.target.checked)}
                className="size-4"
              />
              Buat kategori yang belum ada
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={createWallets}
                onChange={(e) => setCreateWallets(e.target.checked)}
                className="size-4"
              />
              Buat dompet yang belum ada (saldo awal 0)
            </label>
            <p className="text-caption text-text-2">
              Tanpa centang, baris dengan kategori/dompet tak dikenal akan
              dilaporkan sebagai error dan tidak disimpan. Baris tanpa dompet
              masuk ke dompet pertamamu.
            </p>
          </div>

          <div>
            <h3 className="mb-2 text-sm font-semibold">
              Pratinjau: {preview.valid.length} baris valid
              {preview.errors.length > 0 && `, ${preview.errors.length} baris error`}
            </h3>
            {preview.errors.length > 0 && (
              <div className="mb-3 max-h-32 overflow-y-auto rounded-tile bg-negative/10 p-3 text-caption text-negative" role="alert">
                {preview.errors.slice(0, 20).map((e) => (
                  <p key={e.rowNumber}>Baris {e.rowNumber}: {e.error}</p>
                ))}
                {preview.errors.length > 20 && (
                  <p>…dan {preview.errors.length - 20} error lain</p>
                )}
              </div>
            )}
            <div className="max-h-64 overflow-auto rounded-tile border border-line">
              <table className="w-full text-left text-caption">
                <thead className="bg-surface-2">
                  <tr>
                    <th className="px-3 py-2">Tanggal</th>
                    <th className="px-3 py-2">Tipe</th>
                    <th className="px-3 py-2">Nominal</th>
                    <th className="px-3 py-2">Kategori</th>
                    <th className="px-3 py-2">Dompet</th>
                    <th className="px-3 py-2">Merchant</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.valid.slice(0, 50).map((r) => (
                    <tr key={r.rowNumber} className="border-t border-line">
                      <td className="px-3 py-1.5">{formatDateID(r.dateISO)}</td>
                      <td className="px-3 py-1.5">{r.type === "income" ? "Pemasukan" : "Pengeluaran"}</td>
                      <td className="px-3 py-1.5 tabular">{formatMoneyText(r.amount)}</td>
                      <td className="px-3 py-1.5">{r.categoryName ?? "—"}</td>
                      <td className="px-3 py-1.5">{r.walletName ?? "—"}</td>
                      <td className="px-3 py-1.5">{r.merchant ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {preview.valid.length > 50 && (
              <p className="mt-1 text-caption text-text-2">
                Menampilkan 50 dari {preview.valid.length} baris valid.
              </p>
            )}
          </div>

          <button
            type="button"
            disabled={saving || preview.valid.length === 0}
            onClick={submitImport}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-ink text-sm font-semibold text-on-ink disabled:opacity-60 dark:bg-white dark:text-ink"
          >
            <Upload className="size-4" />
            {saving ? "Mengimpor..." : `Impor ${preview.valid.length} Transaksi`}
          </button>
        </>
      )}

      {error && (
        <p className="flex items-start gap-2 rounded-tile bg-negative/10 p-3 text-sm text-negative" role="alert">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" /> {error}
        </p>
      )}

      {result && (
        <div className="rounded-tile bg-surface-2 p-4 text-sm" role="status">
          <p className="flex items-center gap-2 font-semibold">
            <CheckCircle2 className="size-4 text-positive" />
            Impor selesai: {result.inserted} transaksi tersimpan
          </p>
          <ul className="mt-2 space-y-1 text-text-2">
            {result.skippedDuplicates.length > 0 && (
              <li>
                {result.skippedDuplicates.length} baris duplikat dilewati
                (baris {result.skippedDuplicates.slice(0, 10).join(", ")}
                {result.skippedDuplicates.length > 10 ? ", …" : ""})
              </li>
            )}
            {result.createdCategories.length > 0 && (
              <li>Kategori baru dibuat: {[...new Set(result.createdCategories)].join(", ")}</li>
            )}
            {result.createdWallets.length > 0 && (
              <li>Dompet baru dibuat: {[...new Set(result.createdWallets)].join(", ")}</li>
            )}
            {result.errors.map((e) => (
              <li key={e.rowNumber} className="text-negative">
                Baris {e.rowNumber}: {e.error}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
