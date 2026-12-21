import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { getDashboardData } from "@/server/services/finance";
import { AppShell } from "@/components/app-shell";
import { DashboardClient } from "@/components/dashboard-client";
import { Landing } from "@/components/landing";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const user = await getSessionUser();

  // Tamu melihat landing page publik.
  if (!user) {
    return <Landing />;
  }

  // Pengguna login yang belum selesai onboarding diarahkan ke onboarding,
  // sama seperti perilaku layout (app) sebelumnya.
  if (!user.onboardingCompleted) {
    redirect("/onboarding");
  }

  const initialData = await getDashboardData(user.id);
  return (
    <AppShell initialUser={user}>
      <DashboardClient
        initialData={initialData}
        userName={user.name}
        currency={user.currency}
      />
    </AppShell>
  );
}
