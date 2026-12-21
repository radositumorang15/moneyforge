import { NextResponse } from "next/server";
import { z } from "zod";
import { sqlClient } from "@/db";
import {
  getSessionUser,
  isMissingSchemaError,
  MIGRATION_REQUIRED_MESSAGE,
} from "@/lib/auth";
import { isUuid } from "@/server/services/ownership";

/**
 * Lampiran struk per transaksi: maks 3, JPG/PNG/PDF maks 5MB.
 * Isi disimpan base64 di DB; tipe diverifikasi dari magic bytes,
 * bukan hanya klaim MIME klien. Semua akses cek kepemilikan.
 */
export const MAX_ATTACHMENTS_PER_TXN = 3;
export const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;

const ALLOWED: Record<string, { ext: string; magic: (b: Buffer) => boolean }> = {
  "image/jpeg": {
    ext: "jpg",
    magic: (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  },
  "image/png": {
    ext: "png",
    magic: (b) =>
      b.length > 8 &&
      b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 &&
      b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a,
  },
  "application/pdf": {
    ext: "pdf",
    magic: (b) => b.length > 5 && b.subarray(0, 5).toString("latin1") === "%PDF-",
  },
};

function migration503() {
  return NextResponse.json({ error: MIGRATION_REQUIRED_MESSAGE }, { status: 503 });
}

async function ownedTransaction(userId: string, transactionId: string) {
  const rows = (await sqlClient.query(
    `SELECT id FROM duitku.transactions
     WHERE id = $1::uuid AND user_id = $2::uuid AND deleted_at IS NULL LIMIT 1`,
    [transactionId, userId]
  )) as unknown as { id: string }[];
  return rows[0] ?? null;
}

/**
 * GET ?transactionId=  -> daftar lampiran (tanpa isi berkas)
 * GET ?id=&download=1  -> unduh berkas (inline untuk gambar/PDF)
 */
export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  const transactionId = searchParams.get("transactionId");

  try {
    if (id) {
      if (!isUuid(id)) {
        return NextResponse.json({ error: "Lampiran tidak ditemukan" }, { status: 404 });
      }
      const rows = (await sqlClient.query(
        `SELECT id, file_name AS "fileName", mime_type AS "mimeType",
                size_bytes AS "sizeBytes", data_base64 AS "dataBase64"
         FROM duitku.attachments
         WHERE id = $1::uuid AND user_id = $2::uuid LIMIT 1`,
        [id, user.id]
      )) as unknown as Record<string, unknown>[];
      const att = rows[0];
      if (!att) {
        return NextResponse.json({ error: "Lampiran tidak ditemukan" }, { status: 404 });
      }
      const bytes = Buffer.from(String(att.dataBase64), "base64");
      const safeName = String(att.fileName).replace(/["\r\n]/g, "_").slice(0, 120);
      return new NextResponse(new Uint8Array(bytes), {
        headers: {
          "Content-Type": String(att.mimeType),
          "Content-Length": String(bytes.length),
          "Content-Disposition": `inline; filename="${safeName}"`,
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }

    if (!transactionId || !isUuid(transactionId)) {
      return NextResponse.json(
        { error: "Parameter transactionId wajib dan harus valid" },
        { status: 400 }
      );
    }
    if (!(await ownedTransaction(user.id, transactionId))) {
      return NextResponse.json({ error: "Transaksi tidak ditemukan" }, { status: 404 });
    }
    const rows = (await sqlClient.query(
      `SELECT id, transaction_id AS "transactionId", file_name AS "fileName",
              mime_type AS "mimeType", size_bytes AS "sizeBytes",
              created_at AS "createdAt"
       FROM duitku.attachments
       WHERE transaction_id = $1::uuid AND user_id = $2::uuid
       ORDER BY created_at ASC`,
      [transactionId, user.id]
    )) as unknown as Record<string, unknown>[];
    return NextResponse.json({
      attachments: rows.map((r) => ({
        id: String(r.id),
        transactionId: String(r.transactionId),
        fileName: String(r.fileName),
        mimeType: String(r.mimeType),
        sizeBytes: Number(r.sizeBytes),
        createdAt: new Date(String(r.createdAt)).toISOString(),
        url: `/api/attachments?id=${String(r.id)}&download=1`,
      })),
      maxPerTransaction: MAX_ATTACHMENTS_PER_TXN,
      maxBytes: MAX_ATTACHMENT_BYTES,
    });
  } catch (err) {
    if (isMissingSchemaError(err)) return migration503();
    throw err;
  }
}

const uploadSchema = z.object({
  transactionId: z.string().uuid(),
  fileName: z.string().trim().min(1).max(160),
  mimeType: z.enum(["image/jpeg", "image/png", "application/pdf"]),
  // base64 5MB ~= 6,7MB karakter.
  dataBase64: z.string().min(1).max(7_200_000),
});

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await req.json().catch(() => null);
  const parsed = uploadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Data lampiran tidak valid" },
      { status: 400 }
    );
  }
  const d = parsed.data;
  const base64 = d.dataBase64.replace(/^data:[^;]+;base64,/, "").replace(/\s/g, "");
  let bytes: Buffer;
  try {
    bytes = Buffer.from(base64, "base64");
  } catch {
    return NextResponse.json({ error: "Isi berkas tidak terbaca" }, { status: 400 });
  }
  if (bytes.length === 0) {
    return NextResponse.json({ error: "Berkas kosong" }, { status: 400 });
  }
  if (bytes.length > MAX_ATTACHMENT_BYTES) {
    return NextResponse.json(
      { error: "Ukuran lampiran maksimal 5MB" },
      { status: 400 }
    );
  }
  const spec = ALLOWED[d.mimeType];
  if (!spec.magic(bytes)) {
    return NextResponse.json(
      { error: "Isi berkas tidak sesuai tipe JPG/PNG/PDF yang diklaim" },
      { status: 400 }
    );
  }

  try {
    if (!(await ownedTransaction(user.id, d.transactionId))) {
      return NextResponse.json({ error: "Transaksi tidak ditemukan" }, { status: 404 });
    }
    // Sisip hanya bila jumlah saat ini < 3 (atomik dalam satu statement).
    const rows = (await sqlClient.query(
      `INSERT INTO duitku.attachments
         (user_id, transaction_id, file_name, mime_type, size_bytes, data_base64)
       SELECT $1::uuid, $2::uuid, $3, $4, $5::int, $6
       WHERE (SELECT count(*) FROM duitku.attachments
              WHERE transaction_id = $2::uuid AND user_id = $1::uuid) < $7::int
       RETURNING id, file_name AS "fileName", mime_type AS "mimeType",
                 size_bytes AS "sizeBytes", created_at AS "createdAt"`,
      [
        user.id,
        d.transactionId,
        d.fileName,
        d.mimeType,
        bytes.length,
        bytes.toString("base64"),
        MAX_ATTACHMENTS_PER_TXN,
      ]
    )) as unknown as Record<string, unknown>[];
    if (rows.length === 0) {
      return NextResponse.json(
        { error: `Maksimal ${MAX_ATTACHMENTS_PER_TXN} lampiran per transaksi` },
        { status: 400 }
      );
    }
    const r = rows[0];
    return NextResponse.json(
      {
        attachment: {
          id: String(r.id),
          transactionId: d.transactionId,
          fileName: String(r.fileName),
          mimeType: String(r.mimeType),
          sizeBytes: Number(r.sizeBytes),
          createdAt: new Date(String(r.createdAt)).toISOString(),
          url: `/api/attachments?id=${String(r.id)}&download=1`,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    if (isMissingSchemaError(err)) return migration503();
    throw err;
  }
}

export async function DELETE(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const id = new URL(req.url).searchParams.get("id");
  if (!id || !isUuid(id)) {
    return NextResponse.json({ error: "Lampiran tidak ditemukan" }, { status: 404 });
  }
  try {
    const rows = (await sqlClient.query(
      `DELETE FROM duitku.attachments
       WHERE id = $1::uuid AND user_id = $2::uuid RETURNING id`,
      [id, user.id]
    )) as unknown as { id: string }[];
    if (rows.length === 0) {
      return NextResponse.json({ error: "Lampiran tidak ditemukan" }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (isMissingSchemaError(err)) return migration503();
    throw err;
  }
}
