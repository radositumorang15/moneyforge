import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { getDashboardData } from "@/server/services/finance";
import { DashboardClient } from "@/components/dashboard-client";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");

  const initialData = await getDashboardData(user.id);
  return <DashboardClient initialData={initialData} userName={user.name} currency={user.currency} />;
}
