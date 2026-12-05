import * as Sentry from '@sentry/nextjs';
import { Resend } from 'resend';
import { env } from './env';

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/**
 * Best-effort transactional email via Resend. Returns false (never throws) when Resend is not configured or fails,
 * so a mail outage can never break onboarding. Requires RESEND_API_KEY and EMAIL_FROM (verified domain).
 */
export async function sendWelcomeEmail(to: string, fullName: string): Promise<boolean> {
  const e = env();
  if (!e.RESEND_API_KEY || !e.EMAIL_FROM) return false;
  try {
    const resend = new Resend(e.RESEND_API_KEY);
    const name = escapeHtml(fullName.split(' ')[0] ?? 'there');
    const { error } = await resend.emails.send({
      from: e.EMAIL_FROM,
      to,
      subject: "You're all set on NoCram",
      html: `<p>Hi ${name},</p><p>Your courses are set up. Open NoCram today, finish one short lesson, and start your streak.</p><p>- The NoCram team</p>`,
      text: `Hi ${fullName.split(' ')[0] ?? 'there'},\n\nYour courses are set up. Open NoCram today, finish one short lesson, and start your streak.\n\n- The NoCram team`,
    });
    if (error) {
      Sentry.captureMessage('Resend rejected welcome email', { level: 'warning', extra: { name: error.name } });
      return false;
    }
    return true;
  } catch (err) {
    Sentry.captureException(err, { tags: { area: 'email' } });
    return false;
  }
}
