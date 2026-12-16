import nodemailer from 'nodemailer';
import { pl } from './pl.ts';

export type MailKind = 'confirm' | 'manage' | 'published' | 'rejected' | 'expired' | 'blocked';

export type MailJobDetails = {
  applicationId?: string;
  eventId?: string | null;
  token?: string;
  reason?: string;
  endsAt?: string | null;
  blockId?: string;
};

export type MailJob = {
  id: string;
  link_id: string | null;
  recipient: string;
  kind: MailKind;
  details: MailJobDetails;
  attempts: number;
  attempt_started_at: Date;
};

export type MailSendResult =
  | { ok: true }
  | { ok: false; retry: boolean; unknown?: boolean; retryAfter?: number; error?: string };

export type MailSender = (job: MailJob) => Promise<MailSendResult>;

export type SmtpConfig = {
  host: string;
  port: number;
  secure: boolean;
  user: string | null;
  password: string | null;
  from: string;
  appUrl: string;
};

export type MailMessage = {
  to: string;
  subject: string;
  text: string;
  messageId: string;
};

const tokenPattern = /^[A-Za-z0-9_-]{43}$/;

function appUrl(value: string | undefined, production: boolean) {
  if (!value) throw new Error('APP_URL is required to send email');
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error('APP_URL must be a valid address');
  }
  if (url.username || url.password) throw new Error('APP_URL must not contain credentials');
  if (production ? url.protocol !== 'https:' : !['http:', 'https:'].includes(url.protocol)) {
    throw new Error(production ? 'APP_URL must use HTTPS in production' : 'APP_URL must use HTTP or HTTPS');
  }
  url.pathname = url.pathname.replace(/\/+$/, '');
  return url.toString().replace(/\/$/, '');
}

export function smtpConfig(env: Record<string, string | undefined>): SmtpConfig | null {
  const host = env.SMTP_HOST?.trim() ?? '';
  const portValue = env.SMTP_PORT?.trim() ?? '';
  const user = env.SMTP_USER?.trim() ?? '';
  const password = env.SMTP_PASSWORD ?? '';
  const from = env.MAIL_FROM?.trim() ?? '';
  const configured = Boolean(host || portValue || user || password || from);
  if (!configured) return null;
  if (!host) throw new Error('SMTP_HOST is required');
  const port = portValue ? Number(portValue) : 465;
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('SMTP_PORT must be a valid port');
  if (!from || /\s|[<>]/.test(from)) throw new Error('MAIL_FROM must be a plain email address');
  if (Boolean(user) !== Boolean(password)) throw new Error('SMTP_USER and SMTP_PASSWORD must be set together');
  return {
    host, port, secure: port === 465, user: user || null, password: password || null,
    from, appUrl: appUrl(env.APP_URL, env.NODE_ENV === 'production'),
  };
}

export function mailMessage(job: Pick<MailJob, 'id' | 'link_id' | 'recipient' | 'kind' | 'details'>, appUrlValue: string): MailMessage {
  const origin = new URL(appUrlValue);
  const subject = pl.mail[job.kind];
  const footer = `\n\n${pl.site}`;
  const linkNotice = `\n\n${pl.mail.linkNotice}`;
  let text: string;
  if (job.kind === 'confirm' || job.kind === 'manage') {
    const value = job.details.token;
    if (!job.link_id || typeof value !== 'string' || !tokenPattern.test(value)) {
      throw new Error('Email link job has no valid token');
    }
    const link = new URL(`/potwierdz/${value}`, origin).toString();
    const intro = job.kind === 'confirm' ? pl.mail.confirmIntro : pl.mail.manageIntro;
    text = `${intro}\n${link}${linkNotice}${footer}`;
  } else if (job.kind === 'published') {
    const eventId = job.details.eventId ?? job.details.applicationId;
    if (!eventId) throw new Error('Published email job has no event');
    const publicLink = new URL(`/wydarzenia/${encodeURIComponent(eventId)}`, origin).toString();
    const manageLink = new URL(`/zarzadzaj/${encodeURIComponent(eventId)}`, origin).toString();
    text = `${pl.mail.publicCard}:\n${publicLink}\n\n${pl.mail.managePage}:\n${manageLink}${footer}`;
  } else if (job.kind === 'rejected' || job.kind === 'expired') {
    const id = job.details.eventId ?? job.details.applicationId;
    const reason = job.details.reason?.trim();
    const lines = [subject];
    if (reason) lines.push(`${pl.mail.reason}: ${reason}`);
    if (id) {
      const manageLink = new URL(`/zarzadzaj/${encodeURIComponent(id)}`, origin).toString();
      lines.push(`${pl.mail.managePage}: ${manageLink}`);
    }
    text = `${lines.join('\n\n')}${footer}`;
  } else {
    const reason = job.details.reason?.trim();
    const lines = [subject];
    if (reason) lines.push(`${pl.mail.reason}: ${reason}`);
    const endsAt = job.details.endsAt ? new Date(job.details.endsAt) : null;
    if (endsAt && !Number.isNaN(endsAt.getTime())) {
      const date = new Intl.DateTimeFormat('pl-PL', { dateStyle: 'long', timeZone: 'Europe/Warsaw' }).format(endsAt);
      lines.push(`${pl.mail.blockedUntil}: ${date}`);
    } else {
      lines.push(pl.mail.permanentBlock);
    }
    lines.push(pl.mail.blockedHelp);
    text = `${lines.join('\n\n')}${footer}`;
  }
  const host = origin.hostname.replace(/[^A-Za-z0-9.-]/g, '-') || 'localhost';
  return {
    to: job.recipient,
    subject,
    text,
    messageId: `<mail-${job.id}@${host}>`,
  };
}

export function classifySmtpError(error: unknown): MailSendResult {
  const value = typeof error === 'object' && error ? error as {
    code?: unknown; responseCode?: unknown; command?: unknown;
  } : {};
  const responseCode = typeof value.responseCode === 'number' ? value.responseCode : null;
  const code = typeof value.code === 'string' ? value.code : '';
  const command = typeof value.command === 'string' ? value.command.toUpperCase() : '';
  const summary = `smtp:${responseCode ?? (code || 'unknown')}${command ? `/${command}` : ''}`.slice(0, 120);
  if (responseCode !== null) {
    if (responseCode >= 500) return { ok: false, retry: false, unknown: false, error: summary };
    if (responseCode >= 400) return { ok: false, retry: true, unknown: false, error: summary };
  }
  // Rejected before message content was transferred: the service did not accept it.
  if (['EMESSAGE', 'EADDRESS', 'ESTREAM'].includes(code)) {
    return { ok: false, retry: false, unknown: false, error: summary };
  }
  if (['EAUTH', 'ECONNREFUSED', 'ENOTFOUND', 'EHOSTUNREACH', 'ENETUNREACH', 'EAI_AGAIN'].includes(code)) {
    return { ok: false, retry: true, unknown: false, error: summary };
  }
  if (['EHLO', 'HELO', 'STARTTLS', 'AUTH', 'MAIL FROM', 'RCPT TO'].includes(command)) {
    return { ok: false, retry: true, unknown: false, error: summary };
  }
  // A broken connection during DATA or after it may still have delivered the message.
  return { ok: false, retry: true, unknown: true, error: summary };
}

export function mailSender(env: Record<string, string | undefined>): MailSender | null {
  const config = smtpConfig(env);
  if (!config) {
    if (env.NODE_ENV === 'production') return null;
    return async () => ({ ok: true });
  }
  const transport = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    auth: config.user ? { user: config.user, pass: config.password ?? '' } : undefined,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 30_000,
  });
  return async job => {
    let message: MailMessage;
    try {
      message = mailMessage(job, config.appUrl);
    } catch {
      return { ok: false, retry: false, unknown: false, error: 'message-invalid' };
    }
    try {
      const info = await transport.sendMail({
        from: { name: pl.site, address: config.from },
        to: message.to,
        subject: message.subject,
        text: message.text,
        messageId: message.messageId,
      });
      const accepted = Array.isArray(info.accepted) ? info.accepted.length : 0;
      const rejected = Array.isArray(info.rejected) ? info.rejected.length : 0;
      if (accepted > 0 && rejected === 0) return { ok: true };
      const response = typeof info.response === 'string' ? info.response : '';
      const code = Number(response.match(/^(\d{3})\b/)?.[1] ?? 0);
      if (code >= 400 && code < 500) {
        return { ok: false, retry: true, unknown: false, error: `smtp:${code}/rejected` };
      }
      return { ok: false, retry: false, unknown: false, error: `smtp:${code || 'rejected'}` };
    } catch (error) {
      return classifySmtpError(error);
    }
  };
}
