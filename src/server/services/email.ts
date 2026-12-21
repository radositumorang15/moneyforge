/**
 * Pengiriman email via Resend (pola yang sama dengan reset kata sandi).
 * Tanpa RESEND_API_KEY/EMAIL_FROM email dilewati (skipped) — pemanggil
 * mencatatnya di hasil cron, bukan gagal senyap tanpa jejak.
 */
export type EmailResult = {
  sent: boolean;
  skipped: boolean;
  error?: string;
};

export function emailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);
}

export async function sendEmail(input: {
  to: string;
  subject: string;
  text: string;
}): Promise<EmailResult> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!apiKey || !from) {
    return { sent: false, skipped: true, error: "RESEND_API_KEY/EMAIL_FROM belum diatur" };
  }
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ from, to: input.to, subject: input.subject, text: input.text }),
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) {
      return { sent: false, skipped: false, error: `Resend HTTP ${res.status}` };
    }
    return { sent: true, skipped: false };
  } catch (err) {
    return {
      sent: false,
      skipped: false,
      error: err instanceof Error ? err.message : "Gagal mengirim email",
    };
  }
}
