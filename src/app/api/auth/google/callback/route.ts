import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { authAccounts, users } from "@/db/schema";
import {
  createSession,
  isMissingSchemaError,
  seedDefaultCategories,
} from "@/lib/auth";
import {
  exchangeGoogleCode,
  googleOAuthConfigured,
  verifyOAuthState,
  GOOGLE_STATE_COOKIE,
} from "@/server/services/google-oauth";
import { writeAuditLog } from "@/server/services/audit";

export const dynamic = "force-dynamic";

function redirectWithError(req: Request, code: string) {
  const res = NextResponse.redirect(new URL(`/login?error=${code}`, req.url));
  res.cookies.set(GOOGLE_STATE_COOKIE, "", { path: "/api/auth/google", maxAge: 0 });
  return res;
}

/**
 * Callback Google OAuth: verifikasi state CSRF, tukar code, ambil profil,
 * lalu buat/taut akun (auth_accounts) dan buat sesi yang sama seperti
 * login email. Penautan ke akun email yang sudah ada hanya bila Google
 * menyatakan email terverifikasi.
 */
export async function GET(req: Request) {
  if (!googleOAuthConfigured()) return redirectWithError(req, "google_belum_dikonfigurasi");

  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const oauthError = url.searchParams.get("error");
  const cookieStore = await cookies();
  const stateCookie = cookieStore.get(GOOGLE_STATE_COOKIE)?.value;

  if (oauthError) return redirectWithError(req, "google_dibatalkan");
  if (!code || !verifyOAuthState(state, stateCookie)) {
    return redirectWithError(req, "google_state_tidak_valid");
  }

  let profile;
  try {
    profile = await exchangeGoogleCode(req, code);
  } catch (err) {
    console.error("google callback:", err instanceof Error ? err.message : err);
    profile = null;
  }
  if (!profile) return redirectWithError(req, "google_gagal");

  try {
    // 1) Akun Google sudah tertaut sebelumnya?
    const [linked] = await db
      .select({ userId: authAccounts.userId })
      .from(authAccounts)
      .where(
        and(
          eq(authAccounts.provider, "google"),
          eq(authAccounts.providerAccountId, profile.sub)
        )
      )
      .limit(1);

    let userId: string;
    let onboardingCompleted: boolean;
    let isNewUser = false;

    if (linked) {
      const [existing] = await db
        .select({ id: users.id, onboardingCompleted: users.onboardingCompleted })
        .from(users)
        .where(eq(users.id, linked.userId))
        .limit(1);
      if (!existing) return redirectWithError(req, "google_gagal");
      userId = existing.id;
      onboardingCompleted = existing.onboardingCompleted;
      await db
        .update(authAccounts)
        .set({ email: profile.email, updatedAt: new Date() })
        .where(
          and(
            eq(authAccounts.provider, "google"),
            eq(authAccounts.providerAccountId, profile.sub)
          )
        );
    } else {
      // 2) Email sama dengan akun yang sudah ada? Tautkan hanya bila
      // Google memverifikasi email tersebut (mencegah pengambilalihan).
      const [byEmail] = await db
        .select({ id: users.id, onboardingCompleted: users.onboardingCompleted })
        .from(users)
        .where(eq(users.email, profile.email))
        .limit(1);
      if (byEmail && !profile.emailVerified) {
        return redirectWithError(req, "google_email_belum_terverifikasi");
      }
      if (byEmail) {
        userId = byEmail.id;
        onboardingCompleted = byEmail.onboardingCompleted;
        await db.insert(authAccounts).values({
          userId,
          provider: "google",
          providerAccountId: profile.sub,
          email: profile.email,
        });
        await db
          .update(users)
          .set({ emailVerifiedAt: new Date(), updatedAt: new Date() })
          .where(eq(users.id, userId));
        await writeAuditLog({
          userId,
          action: "auth.google_linked",
          entity: "user",
          entityId: userId,
          metadata: { email: profile.email },
          req,
        });
      } else {
        // 3) Pengguna baru lewat Google (tanpa kata sandi lokal).
        const [created] = await db
          .insert(users)
          .values({
            name: profile.name.slice(0, 80),
            email: profile.email,
            passwordHash: null,
            avatarUrl: profile.picture,
            emailVerifiedAt: profile.emailVerified ? new Date() : null,
          })
          .returning({ id: users.id, onboardingCompleted: users.onboardingCompleted });
        userId = created.id;
        onboardingCompleted = created.onboardingCompleted;
        isNewUser = true;
        await db.insert(authAccounts).values({
          userId,
          provider: "google",
          providerAccountId: profile.sub,
          email: profile.email,
        });
        await seedDefaultCategories(userId);
        await writeAuditLog({
          userId,
          action: "auth.register_google",
          entity: "user",
          entityId: userId,
          metadata: { email: profile.email },
          req,
        });
      }
    }

    await createSession(userId);
    await writeAuditLog({
      userId,
      action: "auth.login_google",
      entity: "user",
      entityId: userId,
      req,
    });
    const target = onboardingCompleted ? "/" : "/onboarding";
    const res = NextResponse.redirect(new URL(target, req.url));
    res.cookies.set(GOOGLE_STATE_COOKIE, "", { path: "/api/auth/google", maxAge: 0 });
    void isNewUser;
    return res;
  } catch (err) {
    if (isMissingSchemaError(err)) {
      return redirectWithError(req, "google_butuh_migrasi");
    }
    console.error("google callback error:", err instanceof Error ? err.message : err);
    return redirectWithError(req, "google_gagal");
  }
}
