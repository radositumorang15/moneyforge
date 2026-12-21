import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getDashboardData } from "@/server/services/finance";

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const data = await getDashboardData(user.id);
  return NextResponse.json(data);
}
