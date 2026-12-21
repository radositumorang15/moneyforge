import { NextResponse } from "next/server";
import { z } from "zod";
import { sqlClient } from "@/db";
import {
  getSessionUser,
  isMissingSchemaError,
  MIGRATION_REQUIRED_MESSAGE,
} from "@/lib/auth";
import { RECURRING_FREQUENCIES } from "@/lib/schedule-math";

/** Pengingat setoran rutin / DCA (FR-I11): CRUD, diingatkan oleh cron. */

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
      `SELECT d.id, d.name, d.amount, d.frequency,
              d.interval_count AS "intervalCount",
              d.next_run_date AS "nextRunDate",
              d.reminder_days AS "reminderDays",
              d.end_date AS "endDate", d.active,
              d.asset_id AS "assetId", a.symbol AS "assetSymbol",
              a.name AS "assetName",
              d.portfolio_id AS "portfolioId", p.name AS "portfolioName"
       FROM duitku.dca_reminders d
       LEFT JOIN duitku.assets a ON a.id = d.asset_id AND a.user_id = d.user_id
       LEFT JOIN duitku.portfolios p ON p.id = d.portfolio_id AND p.user_id = d.user_id
       WHERE d.user_id = $1::uuid
       ORDER BY d.active DESC, d.next_run_date ASC`,
      [user.id]
    )) as unknown as Record<string, unknown>[];
    return NextResponse.json({
      reminders: rows.map((r) => ({
        ...r,
        amount: Number(r.amount),
        nextRunDate: dateOnly(r.nextRunDate),
        endDate: dateOnly(r.endDate),
      })),
    });
  } catch (err) {
    if (isMissingSchemaError(err)) {
      return NextResponse.json(
        { error: MIGRATION_REQUIRED_MESSAGE, reminders: [] },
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

const postSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("create"),
    name: z.string().trim().min(1, "Nama pengingat wajib diisi").max(80),
    amount: z.number().positive("Nominal setoran harus lebih dari 0"),
    assetId: z.string().uuid().nullable().optional(),
    portfolioId: z.string().uuid().nullable().optional(),
    frequency: z.enum(RECURRING_FREQUENCIES).default("monthly"),
    intervalCount: z.number().int().min(1).max(366).default(1),
    nextRunDate: dateString,
    reminderDays: z.number().int().min(0).max(30).default(1),
    endDate: dateString.nullable().optional(),
    active: z.boolean().default(true),
  }),
  z.object({ action: z.literal("toggle"), id: z.string().uuid(), active: z.boolean() }),
  z.object({ action: z.literal("delete"), id: z.string().uuid() }),
]);

async function ownedExists(
  table: "assets" | "portfolios",
  userId: string,
  id: string
): Promise<boolean> {
  const rows = await sqlClient.query(
    `SELECT id FROM duitku.${table} WHERE id = $1::uuid AND user_id = $2::uuid`,
    [id, userId]
  );
  return rows.length > 0;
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
  const d = parsed.data;
  try {
    if (d.action === "create") {
      if (d.assetId && !(await ownedExists("assets", user.id, d.assetId))) {
        return NextResponse.json({ error: "Aset tidak ditemukan" }, { status: 404 });
      }
      if (d.portfolioId && !(await ownedExists("portfolios", user.id, d.portfolioId))) {
        return NextResponse.json({ error: "Portofolio tidak ditemukan" }, { status: 404 });
      }
      if (d.endDate && d.endDate < d.nextRunDate) {
        return NextResponse.json(
          { error: "Tanggal berakhir tidak boleh sebelum tanggal setoran berikutnya" },
          { status: 400 }
        );
      }
      const rows = await sqlClient.query(
        `INSERT INTO duitku.dca_reminders
           (user_id, asset_id, portfolio_id, name, amount, frequency,
            interval_count, next_run_date, reminder_days, end_date, active)
         VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5::numeric, $6,
                 $7::int, $8::date, $9::smallint, $10::date, $11::boolean)
         RETURNING id`,
        [
          user.id,
          d.assetId ?? null,
          d.portfolioId ?? null,
          d.name,
          d.amount.toFixed(2),
          d.frequency,
          d.intervalCount,
          d.nextRunDate,
          d.reminderDays,
          d.endDate ?? null,
          d.active,
        ]
      );
      return NextResponse.json({ reminder: { id: rows[0].id } }, { status: 201 });
    }
    if (d.action === "toggle") {
      const rows = await sqlClient.query(
        `UPDATE duitku.dca_reminders SET active = $3::boolean, updated_at = now()
         WHERE id = $1::uuid AND user_id = $2::uuid RETURNING id, active`,
        [d.id, user.id, d.active]
      );
      if (rows.length === 0) {
        return NextResponse.json({ error: "Pengingat tidak ditemukan" }, { status: 404 });
      }
      return NextResponse.json({ ok: true, active: rows[0].active });
    }
    const rows = await sqlClient.query(
      `DELETE FROM duitku.dca_reminders
       WHERE id = $1::uuid AND user_id = $2::uuid RETURNING id`,
      [d.id, user.id]
    );
    if (rows.length === 0) {
      return NextResponse.json({ error: "Pengingat tidak ditemukan" }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (isMissingSchemaError(err)) {
      return NextResponse.json({ error: MIGRATION_REQUIRED_MESSAGE }, { status: 503 });
    }
    throw err;
  }
}
