import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { computeReport } from "@/server/services/reports";

const PERIOD_RE = /^\d{4}-(0[1-9]|1[0-2])-01$/;

export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const monthsParam = searchParams.get("months");
  const months = monthsParam === null ? 6 : Number(monthsParam);
  if (!Number.isInteger(months) || months < 1 || months > 24) {
    return NextResponse.json(
      { error: "Parameter months harus bilangan bulat 1-24" },
      { status: 400 }
    );
  }
  const period = searchParams.get("period") ?? undefined;
  if (period && !PERIOD_RE.test(period)) {
    return NextResponse.json(
      { error: "Parameter period harus format YYYY-MM-01" },
      { status: 400 }
    );
  }
  const from = searchParams.get("from") ?? undefined;
  const to = searchParams.get("to") ?? undefined;
  const fromDate = from ? new Date(from) : null;
  const toDate = to ? new Date(to) : null;
  if (fromDate && Number.isNaN(fromDate.getTime())) {
    return NextResponse.json({ error: "Parameter from bukan tanggal valid" }, { status: 400 });
  }
  if (toDate && Number.isNaN(toDate.getTime())) {
    return NextResponse.json({ error: "Parameter to bukan tanggal valid" }, { status: 400 });
  }
  if ((from && !to) || (!from && to)) {
    return NextResponse.json(
      { error: "Parameter from dan to harus dikirim berpasangan" },
      { status: 400 }
    );
  }
  if (fromDate && toDate && fromDate >= toDate) {
    return NextResponse.json(
      { error: "Rentang tanggal tidak valid: from harus sebelum to" },
      { status: 400 }
    );
  }

  const report = await computeReport(user.id, { months, period, from, to });
  return NextResponse.json(report);
}
