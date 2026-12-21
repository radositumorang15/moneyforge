import { NextResponse } from "next/server";
import {
  createOAuthState,
  googleAuthUrl,
  googleOAuthConfigured,
  GOOGLE_STATE_COOKIE,
} from "@/server/services/google-oauth";

export const dynamic = "force-dynamic";

/** Mulai login Google: redirect ke Google dengan state CSRF di cookie. */
export async function GET(req: Request) {
  if (!googleOAuthConfigured()) {
    return NextResponse.redirect(
      new URL("/login?error=google_belum_dikonfigurasi", req.url)
    );
  }
  const { state, cookieValue } = createOAuthState();
  const res = NextResponse.redirect(googleAuthUrl(req, state));
  res.cookies.set(GOOGLE_STATE_COOKIE, cookieValue, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/auth/google",
    maxAge: 10 * 60,
  });
  return res;
}
