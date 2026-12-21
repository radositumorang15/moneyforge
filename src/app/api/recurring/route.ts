import { NextResponse } from "next/server";
import { z } from "zod";
import { sqlClient } from "@/db";
import {
  getSessionUser,
  isMissingSchemaError,
  MIGRATION_REQUIRED_MESSAGE,
} from "@/lib/auth";
import { normalizeTags } from "@/lib/planning-math";
import { RECURRING_FREQUENCIES } from "@/lib/schedule-math";
import {
  getOwnedWallet,
  getOwnedCategory,
  isAdjustmentCategory,
} from "@/server/services/ownership";

/** Transaksi berulang (FR-T7): CRUD aturan, dieksekusi oleh cron. */

function dateOnly(v: unknown): string | null {
  if (v == null) return null;
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(v).slice(0, 10);
}

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const rows = (await sqlClient.query(
      `SELECT r.id, r.name, r.type, r.wallet_id AS "walletId",
              w.name AS "walletName",
              r.to_wallet_id AS "toWalletId", tw.name AS "toWalletName",
              r.category_id AS "categoryId", c.name AS "categoryName",
              r.amount, r.merchant, r.note, r.tags, r.frequency,
              r.interval_count AS "intervalCount",
              r.next_run_date AS "nextRunDate", r.end_date AS "endDate",
              r.last_run_date AS "lastRunDate", r.active,
              r.created_at AS "createdAt"
       FROM duitku.recurring_rules r
       LEFT JOIN duitku.wallets w ON w.id = r.wallet_id AND w.user_id = r.user_id
       LEFT JOIN duitku.wallets tw ON tw.id = r.to_wallet_id AND tw.user_id = r.user_id
       LEFT JOIN duitku.categories c ON c.id = r.category_id AND c.user_id = r.user_id
       WHERE r.user_id = $1::uuid
       ORDER BY r.active DESC, r.next_run_date ASC, r.created_at ASC`,
      [user.id]
    )) as unknown as Record<string, unknown>[];
    return NextResponse.json({
      rules: rows.map((r) => ({
        ...r,
        amount: Number(r.amount),
        nextRunDate: dateOnly(r.nextRunDate),
        endDate: dateOnly(r.endDate),
        lastRunDate: dateOnly(r.lastRunDate),
        tags: (r.tags as string[] | null) ?? [],
      })),
    });
  } catch (err) {
    if (isMissingSchemaError(err)) {
      return NextResponse.json(
        { error: MIGRATION_REQUIRED_MESSAGE, rules: [] },
        { status: 503 }
      );
    }
    throw err;
  }
}

const dateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal harus berformat YYYY-MM-DD")
  .refine((v) => !Number.isNaN(Date.parse(v)), "Tanggal tidak valid");

const tagsSchema = z
  .array(z.string().max(60))
  .max(50)
  .transform((tags) => normalizeTags(tags))
  .refine((tags): tags is string[] => tags !== null, {
    message: "Tag maksimal 10, masing-masing maksimal 30 karakter",
  });

const ruleFields = {
  name: z.string().trim().min(1, "Nama aturan wajib diisi").max(80),
  type: z.enum(["income", "expense", "transfer"]),
  walletId: z.string().uuid("Dompet wajib dipilih"),
  toWalletId: z.string().uuid().nullable().optional(),
  categoryId: z.string().uuid().nullable().optional(),
  amount: z.number().positive("Nominal harus lebih dari 0"),
  merchant: z.string().trim().max(80).nullable().optional(),
  note: z.string().max(1000).nullable().optional(),
  tags: tagsSchema.default([]),
  frequency: z.enum(RECURRING_FREQUENCIES).default("monthly"),
  intervalCount: z.number().int().min(1).max(366).default(1),
  nextRunDate: dateString,
  endDate: dateString.nullable().optional(),
  active: z.boolean().default(true),
};

const postSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create"), ...ruleFields }),
  z.object({
    action: z.literal("update"),
    id: z.string().uuid(),
    ...Object.fromEntries(
      Object.entries(ruleFields).map(([k, v]) => [k, (v as z.ZodTypeAny).optional()])
    ),
  }),
  z.object({ action: z.literal("toggle"), id: z.string().uuid(), active: z.boolean() }),
  z.object({ action: z.literal("delete"), id: z.string().uuid() }),
]);

type RuleInput = {
  name?: string;
  type?: "income" | "expense" | "transfer";
  walletId?: string;
  toWalletId?: string | null;
  categoryId?: string | null;
  amount?: number;
  merchant?: string | null;
  note?: string | null;
  tags?: string[];
  frequency?: string;
  intervalCount?: number;
  nextRunDate?: string;
  endDate?: string | null;
  active?: boolean;
};

/** Validasi kepemilikan + konsistensi tipe. Mengembalikan pesan error/null. */
async function validateRule(
  userId: string,
  d: Required<Pick<RuleInput, "type" | "walletId">> & RuleInput
): Promise<string | null> {
  if (!(await getOwnedWallet(userId, d.walletId))) return "Dompet tidak ditemukan";
  if (d.type === "transfer") {
    if (!d.toWalletId) return "Dompet tujuan wajib dipilih untuk transfer";
    if (d.toWalletId === d.walletId) return "Dompet asal dan tujuan tidak boleh sama";
    if (!(await getOwnedWallet(userId, d.toWalletId))) {
      return "Dompet tujuan tidak ditemukan";
    }
  }
  if (d.categoryId) {
    const category = await getOwnedCategory(userId, d.categoryId);
    if (!category) return "Kategori tidak ditemukan";
    if (d.type === "transfer") return "Transfer tidak memakai kategori";
    if (category.type !== d.type || isAdjustmentCategory(category)) {
      return "Kategori tidak sesuai dengan tipe transaksi";
    }
  }
  if (d.endDate && d.nextRunDate && d.endDate < d.nextRunDate) {
    return "Tanggal berakhir tidak boleh sebelum tanggal jalan berikutnya";
  }
  return null;
}

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await req.json().catch(() => null);
  const parsed = postSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Data tidak valid" },
      { status: 400 }
    );
  }
  const d = parsed.data as { action: string; id?: string } & RuleInput;

  try {
    if (d.action === "create") {
      const input = d as Required<Pick<RuleInput, "type" | "walletId">> & RuleInput;
      const error = await validateRule(user.id, input);
      if (error) return NextResponse.json({ error }, { status: 400 });
      const rows = await sqlClient.query(
        `INSERT INTO duitku.recurring_rules
           (user_id, name, type, wallet_id, to_wallet_id, category_id, amount,
            merchant, note, tags, frequency, interval_count, next_run_date,
            end_date, active)
         VALUES ($1::uuid, $2, $3::duitku.txn_type, $4::uuid, $5::uuid, $6::uuid,
                 $7::numeric, $8, $9, $10::text[], $11, $12::int, $13::date,
                 $14::date, $15::boolean)
         RETURNING id`,
        [
          user.id,
          d.name,
          d.type,
          d.walletId,
          d.type === "transfer" ? d.toWalletId : null,
          d.type === "transfer" ? null : d.categoryId ?? null,
          d.amount!.toFixed(2),
          d.merchant || null,
          d.note || null,
          d.tags ?? [],
          d.frequency ?? "monthly",
          d.intervalCount ?? 1,
          d.nextRunDate,
          d.endDate ?? null,
          d.active ?? true,
        ]
      );
      return NextResponse.json({ rule: { id: rows[0].id } }, { status: 201 });
    }

    if (d.action === "toggle") {
      const rows = await sqlClient.query(
        `UPDATE duitku.recurring_rules SET active = $3::boolean, updated_at = now()
         WHERE id = $1::uuid AND user_id = $2::uuid RETURNING id, active`,
        [d.id, user.id, d.active]
      );
      if (rows.length === 0) {
        return NextResponse.json({ error: "Aturan tidak ditemukan" }, { status: 404 });
      }
      return NextResponse.json({ ok: true, active: rows[0].active });
    }

    if (d.action === "delete") {
      const rows = await sqlClient.query(
        `DELETE FROM duitku.recurring_rules
         WHERE id = $1::uuid AND user_id = $2::uuid RETURNING id`,
        [d.id, user.id]
      );
      if (rows.length === 0) {
        return NextResponse.json({ error: "Aturan tidak ditemukan" }, { status: 404 });
      }
      return NextResponse.json({ ok: true });
    }

    if (d.action === "update") {
      const existing = (await sqlClient.query(
        `SELECT name, type, wallet_id AS "walletId", to_wallet_id AS "toWalletId",
                category_id AS "categoryId", amount, merchant, note, tags,
                frequency, interval_count AS "intervalCount",
                next_run_date AS "nextRunDate", end_date AS "endDate", active
         FROM duitku.recurring_rules WHERE id = $1::uuid AND user_id = $2::uuid`,
        [d.id, user.id]
      )) as unknown as Record<string, unknown>[];
      if (existing.length === 0) {
        return NextResponse.json({ error: "Aturan tidak ditemukan" }, { status: 404 });
      }
      const cur = existing[0];
      const merged: RuleInput = {
        name: d.name ?? String(cur.name),
        type: d.type ?? (cur.type as RuleInput["type"]),
        walletId: d.walletId ?? String(cur.walletId),
        toWalletId: d.toWalletId !== undefined ? d.toWalletId : (cur.toWalletId as string | null),
        categoryId: d.categoryId !== undefined ? d.categoryId : (cur.categoryId as string | null),
        amount: d.amount ?? Number(cur.amount),
        merchant: d.merchant !== undefined ? d.merchant : (cur.merchant as string | null),
        note: d.note !== undefined ? d.note : (cur.note as string | null),
        tags: d.tags ?? ((cur.tags as string[] | null) ?? []),
        frequency: d.frequency ?? String(cur.frequency),
        intervalCount: d.intervalCount ?? Number(cur.intervalCount ?? 1),
        nextRunDate: d.nextRunDate ?? dateOnly(cur.nextRunDate)!,
        endDate: d.endDate !== undefined ? d.endDate : dateOnly(cur.endDate),
        active: d.active ?? Boolean(cur.active),
      };
      const error = await validateRule(
        user.id,
        merged as Required<Pick<RuleInput, "type" | "walletId">> & RuleInput
      );
      if (error) return NextResponse.json({ error }, { status: 400 });
      await sqlClient.query(
        `UPDATE duitku.recurring_rules SET
           name = $3, type = $4::duitku.txn_type, wallet_id = $5::uuid,
           to_wallet_id = $6::uuid, category_id = $7::uuid, amount = $8::numeric,
           merchant = $9, note = $10, tags = $11::text[], frequency = $12,
           interval_count = $13::int, next_run_date = $14::date,
           end_date = $15::date, active = $16::boolean, updated_at = now()
         WHERE id = $1::uuid AND user_id = $2::uuid`,
        [
          d.id,
          user.id,
          merged.name,
          merged.type,
          merged.walletId,
          merged.type === "transfer" ? merged.toWalletId : null,
          merged.type === "transfer" ? null : merged.categoryId ?? null,
          merged.amount!.toFixed(2),
          merged.merchant || null,
          merged.note || null,
          merged.tags ?? [],
          merged.frequency,
          merged.intervalCount,
          merged.nextRunDate,
          merged.endDate ?? null,
          merged.active,
        ]
      );
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: "Aksi tidak dikenal" }, { status: 400 });
  } catch (err) {
    if (isMissingSchemaError(err)) {
      return NextResponse.json({ error: MIGRATION_REQUIRED_MESSAGE }, { status: 503 });
    }
    throw err;
  }
}
