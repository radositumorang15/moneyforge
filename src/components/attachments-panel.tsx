"use client";

import { useCallback, useEffect, useState } from "react";
import { Paperclip, Trash2, FileText, Download } from "lucide-react";

type Attachment = {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  url: string;
};

const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES = ["image/jpeg", "image/png", "application/pdf"];

function formatSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/**
 * Lampiran struk satu transaksi: maks 3, JPG/PNG/PDF maks 5MB.
 * Gambar ditampilkan sebagai pratinjau, PDF sebagai tautan unduh/buka.
 */
export function AttachmentsPanel({ transactionId }: { transactionId: string }) {
  const [items, setItems] = useState<Attachment[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/attachments?transactionId=${transactionId}`);
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || "Gagal memuat lampiran");
        setItems([]);
        return;
      }
      setError("");
      setItems(data.attachments ?? []);
    } catch {
      setError("Gagal memuat lampiran (jaringan)");
    } finally {
      setLoading(false);
    }
  }, [transactionId]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleUpload(file: File | null) {
    if (!file) return;
    setError("");
    if (!ALLOWED_TYPES.includes(file.type)) {
      setError("Lampiran harus JPG, PNG, atau PDF");
      return;
    }
    if (file.size > MAX_BYTES) {
      setError("Ukuran lampiran maksimal 5MB");
      return;
    }
    if (items.length >= 3) {
      setError("Maksimal 3 lampiran per transaksi");
      return;
    }
    setUploading(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error("read"));
        reader.readAsDataURL(file);
      });
      const res = await fetch("/api/attachments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          transactionId,
          fileName: file.name,
          mimeType: file.type,
          dataBase64: dataUrl,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || `Unggah gagal (server ${res.status})`);
        return;
      }
      await load();
    } catch {
      setError("Terjadi kesalahan jaringan saat unggah lampiran");
    } finally {
      setUploading(false);
    }
  }

  async function handleDelete(id: string) {
    setError("");
    try {
      const res = await fetch(`/api/attachments?id=${id}`, { method: "DELETE" });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || "Gagal menghapus lampiran");
        return;
      }
      await load();
    } catch {
      setError("Terjadi kesalahan jaringan");
    }
  }

  return (
    <div className="space-y-2">
      {loading ? (
        <p className="text-caption text-text-2">Memuat lampiran…</p>
      ) : items.length === 0 ? (
        <p className="text-caption text-text-2">Belum ada lampiran struk.</p>
      ) : (
        <ul className="space-y-2">
          {items.map((att) => (
            <li
              key={att.id}
              className="flex items-center gap-3 rounded-tile bg-surface-2 p-2.5"
            >
              {att.mimeType.startsWith("image/") ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={att.url}
                  alt={`Struk ${att.fileName}`}
                  className="size-12 shrink-0 rounded-lg object-cover"
                />
              ) : (
                <span className="grid size-12 shrink-0 place-items-center rounded-lg bg-surface text-negative">
                  <FileText className="size-5" />
                </span>
              )}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{att.fileName}</span>
                <span className="block text-caption text-text-2">
                  {att.mimeType === "application/pdf" ? "PDF" : "Gambar"} · {formatSize(att.sizeBytes)}
                </span>
              </span>
              <a
                href={att.url}
                target="_blank"
                rel="noreferrer"
                aria-label={`Buka lampiran ${att.fileName}`}
                className="grid size-10 shrink-0 place-items-center rounded-full text-text-2 hover:bg-surface"
              >
                <Download className="size-4" />
              </a>
              <button
                type="button"
                aria-label={`Hapus lampiran ${att.fileName}`}
                onClick={() => handleDelete(att.id)}
                className="grid size-10 shrink-0 place-items-center rounded-full text-negative hover:bg-negative/10"
              >
                <Trash2 className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {items.length < 3 && (
        <label className="flex cursor-pointer items-center justify-center gap-2 rounded-tile border border-dashed border-line px-4 py-3 text-sm font-medium text-text-2 hover:text-text">
          <Paperclip className="size-4" />
          {uploading ? "Mengunggah…" : "Tambah struk (JPG/PNG/PDF, maks 5MB)"}
          <input
            type="file"
            accept="image/jpeg,image/png,application/pdf"
            className="hidden"
            disabled={uploading}
            onChange={(e) => handleUpload(e.target.files?.[0] ?? null)}
          />
        </label>
      )}
      {error && (
        <p className="text-caption font-medium text-negative" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
