import crypto from "crypto";
import { appBaseUrl } from "./email-verification";

/**
 * Login Google OAuth 2.0 (FR-A1), aktif hanya bila GOOGLE_CLIENT_ID dan
 * GOOGLE_CLIENT_SECRET diatur. Redirect URI yang harus didaftarkan di
 * Google Cloud Console: `${APP_URL}/api/auth/google/callback`.
 */

export const GOOGLE_STATE_COOKIE = "duitku_google_state";

export function googleOAuthConfigured(): boolean {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim()
  );
}

export function googleRedirectUri(req: Request): string {
  return `${appBaseUrl(req)}/api/auth/google/callback`;
}

/**
 * Nilai cookie state: token acak, ditandatangani HMAC bila SESSION_SECRET
 * diatur (lapis tambahan; perbandingan cookie vs parameter state tetap
 * menjadi penjaga CSRF utama).
 */
export function createOAuthState(): { state: string; cookieValue: string } {
  const state = crypto.randomBytes(24).toString("hex");
  const secret = process.env.SESSION_SECRET?.trim();
  if (!secret) return { state, cookieValue: state };
  const sig = crypto.createHmac("sha256", secret).update(state).digest("hex");
  return { state, cookieValue: `${state}.${sig}` };
}

export function verifyOAuthState(
  stateParam: string | null,
  cookieValue: string | undefined
): boolean {
  if (!stateParam || !cookieValue) return false;
  const secret = process.env.SESSION_SECRET?.trim();
  let expected = stateParam;
  if (secret) {
    const sig = crypto.createHmac("sha256", secret).update(stateParam).digest("hex");
    expected = `${stateParam}.${sig}`;
  }
  const a = Buffer.from(expected);
  const b = Buffer.from(cookieValue);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function googleAuthUrl(req: Request, state: string): string {
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!.trim(),
    redirect_uri: googleRedirectUri(req),
    response_type: "code",
    scope: "openid email profile",
    state,
    prompt: "select_account",
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export type GoogleProfile = {
  sub: string;
  email: string;
  emailVerified: boolean;
  name: string;
  picture: string | null;
};

/** Tukar authorization code menjadi profil Google. Null bila gagal. */
export async function exchangeGoogleCode(
  req: Request,
  code: string
): Promise<GoogleProfile | null> {
  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID!.trim(),
      client_secret: process.env.GOOGLE_CLIENT_SECRET!.trim(),
      redirect_uri: googleRedirectUri(req),
      grant_type: "authorization_code",
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!tokenRes.ok) {
    console.error(`google-oauth: tukar code gagal HTTP ${tokenRes.status}`);
    return null;
  }
  const tokenJson = (await tokenRes.json().catch(() => null)) as {
    access_token?: string;
  } | null;
  if (!tokenJson?.access_token) return null;

  const profileRes = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: { Authorization: `Bearer ${tokenJson.access_token}` },
    signal: AbortSignal.timeout(15000),
  });
  if (!profileRes.ok) {
    console.error(`google-oauth: ambil profil gagal HTTP ${profileRes.status}`);
    return null;
  }
  const p = (await profileRes.json().catch(() => null)) as {
    sub?: string;
    email?: string;
    email_verified?: boolean;
    name?: string;
    picture?: string;
  } | null;
  if (!p?.sub || !p.email) return null;
  return {
    sub: p.sub,
    email: p.email.trim().toLowerCase(),
    emailVerified: p.email_verified === true,
    name: (p.name ?? "").trim() || p.email.split("@")[0],
    picture: p.picture ?? null,
  };
}
