import { NextResponse } from "next/server";
import { googleOAuthConfigured } from "@/server/services/google-oauth";
import { emailConfigured } from "@/server/services/email";

export const dynamic = "force-dynamic";

/**
 * Status publik fitur auth (tanpa data sensitif) agar UI login/daftar
 * menampilkan tombol Google hanya bila OAuth dikonfigurasi.
 */
export async function GET() {
  return NextResponse.json({
    googleEnabled: googleOAuthConfigured(),
    emailConfigured: emailConfigured(),
  });
}
