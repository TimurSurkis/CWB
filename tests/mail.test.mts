import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer, type Socket } from 'node:net';
import { test } from 'node:test';
import { mailRetryDelaySeconds } from '../lib/mail-delivery.mts';
import { classifySmtpError, mailMessage, mailSender, smtpConfig } from '../lib/mail.mts';
import type { MailJob } from '../lib/mail.mts';

const appUrl = 'https://events.example.test';
const token = 'A'.repeat(43);

function job(overrides: Partial<MailJob> = {}): MailJob {
  return {
    id: randomUUID(),
    link_id: randomUUID(),
    recipient: 'user@example.test',
    kind: 'confirm',
    details: { applicationId: randomUUID(), token },
    attempts: 1,
    attempt_started_at: new Date(),
    ...overrides,
  };
}

test('builds Polish messages with the expected links and stable message id', () => {
  const confirm = job();
  const message = mailMessage(confirm, appUrl);
  assert.equal(message.to, 'user@example.test');
  assert.equal(message.subject, 'Potwierdź zgłoszenie wydarzenia');
  assert.match(message.text, new RegExp(`https://events\\.example\\.test/potwierdz/${token}`));
  assert.match(message.text, /wygasa po godzinie/);
  assert.equal(message.messageId, `<mail-${confirm.id}@events.example.test>`);
  assert.equal(mailMessage(confirm, appUrl).messageId, message.messageId);

  const published = mailMessage(job({ kind: 'published', link_id: null, details: { applicationId: randomUUID(), eventId: randomUUID() } }), appUrl);
  assert.match(published.text, /https:\/\/events\.example\.test\/wydarzenia\//);
  assert.match(published.text, /https:\/\/events\.example\.test\/zarzadzaj\//);
  assert.doesNotMatch(published.text, /potwierdz/);

  const rejected = mailMessage(job({ kind: 'rejected', link_id: null, details: { applicationId: randomUUID(), reason: 'Brak danych' } }), appUrl);
  assert.match(rejected.text, /Brak danych/);
  assert.match(rejected.text, /https:\/\/events\.example\.test\/zarzadzaj\//);

  const blocked = mailMessage(job({ kind: 'blocked', link_id: null, details: { reason: 'Powtarzające się naruszenia', endsAt: null } }), appUrl);
  assert.match(blocked.text, /Blokada bezterminowa/);
  assert.match(blocked.text, /Powtarzające się naruszenia/);

  assert.throws(() => mailMessage(job({ details: { token: 'short' } }), appUrl), /token/);
  assert.throws(() => mailMessage(job({ link_id: null }), appUrl), /token/);
});

test('validates SMTP configuration and keeps local delivery in development', async () => {
  assert.equal(smtpConfig({}), null);
  assert.equal(mailSender({ NODE_ENV: 'production' }), null);
  const local = mailSender({ NODE_ENV: 'development' });
  assert.ok(local);
  assert.deepEqual(await local(job()), { ok: true });
  assert.throws(() => smtpConfig({ SMTP_HOST: 'smtp.example.test' }), /MAIL_FROM/);
  assert.throws(() => smtpConfig({
    SMTP_HOST: 'smtp.example.test', MAIL_FROM: 'project@example.test',
    APP_URL: 'http://events.example.test', NODE_ENV: 'production',
  }), /HTTPS/);
  assert.throws(() => smtpConfig({
    SMTP_HOST: 'smtp.example.test', MAIL_FROM: 'project@example.test',
    SMTP_USER: 'project', APP_URL: appUrl,
  }), /together/);
  const config = smtpConfig({
    SMTP_HOST: 'smtp.gmail.com', SMTP_USER: 'project@example.test', SMTP_PASSWORD: 'secret',
    MAIL_FROM: 'project@example.test', APP_URL: appUrl, NODE_ENV: 'production',
  });
  assert.deepEqual(config, {
    host: 'smtp.gmail.com', port: 465, secure: true, user: 'project@example.test',
    password: 'secret', from: 'project@example.test', appUrl,
  });
});

test('treats only explicit SMTP refusals as not possibly delivered', () => {
  assert.deepEqual(classifySmtpError({ responseCode: 550, code: 'EENVELOPE', command: 'RCPT TO' }), {
    ok: false, retry: false, unknown: false, error: 'smtp:550/RCPT TO',
  });
  assert.deepEqual(classifySmtpError({ responseCode: 450, code: 'EENVELOPE', command: 'DATA' }), {
    ok: false, retry: true, unknown: false, error: 'smtp:450/DATA',
  });
  assert.deepEqual(classifySmtpError({ code: 'ECONNREFUSED' }), {
    ok: false, retry: true, unknown: false, error: 'smtp:ECONNREFUSED',
  });
  assert.deepEqual(classifySmtpError({ code: 'ETIMEDOUT', command: 'DATA' }), {
    ok: false, retry: true, unknown: true, error: 'smtp:ETIMEDOUT/DATA',
  });
  assert.deepEqual(classifySmtpError({ code: 'ECONNRESET' }), {
    ok: false, retry: true, unknown: true, error: 'smtp:ECONNRESET',
  });
  assert.equal(mailRetryDelaySeconds(1), 30);
  assert.equal(mailRetryDelaySeconds(3), 120);
  assert.equal(mailRetryDelaySeconds(2, 100), 100);
});

type SmtpMode = 'accept' | 'drop-after-data' | 'temp-reject' | 'reject';

async function fakeSmtp(mode: SmtpMode) {
  const messages: string[] = [];
  const sockets = new Set<Socket>();
  const server = createServer(socket => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
    socket.setEncoding('utf8');
    let buffer = '';
    let data = false;
    socket.write('220 localhost ESMTP\r\n');
    socket.on('data', chunk => {
      buffer += chunk;
      while (true) {
        if (data) {
          const end = buffer.indexOf('\r\n.\r\n');
          if (end === -1) return;
          messages.push(buffer.slice(0, end));
          buffer = buffer.slice(end + 5);
          data = false;
          if (mode === 'drop-after-data') {
            socket.destroy();
            return;
          }
          if (mode === 'temp-reject') {
            socket.write('450 4.7.0 try later\r\n');
            continue;
          }
          socket.write('250 2.0.0 queued\r\n');
          continue;
        }
        const end = buffer.indexOf('\r\n');
        if (end === -1) return;
        const line = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        if (/^(EHLO|HELO)/i.test(line)) socket.write('250 localhost\r\n');
        else if (/^MAIL FROM:/i.test(line)) socket.write('250 2.1.0 ok\r\n');
        else if (/^RCPT TO:/i.test(line)) {
          if (mode === 'reject') socket.write('550 5.1.1 unknown recipient\r\n');
          else socket.write('250 2.1.5 ok\r\n');
        } else if (/^DATA$/i.test(line)) {
          data = true;
          socket.write('354 end data with dot\r\n');
        } else if (/^QUIT$/i.test(line)) {
          socket.write('221 bye\r\n');
          socket.end();
        } else socket.write('250 ok\r\n');
      }
    });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('No test SMTP port');
  const close = async () => {
    for (const socket of sockets) socket.destroy();
    await new Promise<void>(resolve => server.close(() => resolve()));
  };
  return { port: address.port, messages, close };
}

test('sends through SMTP, retries explicit refusals and marks lost replies as unknown', async () => {
  const accepted = await fakeSmtp('accept');
  try {
    const sender = mailSender({
      NODE_ENV: 'production', SMTP_HOST: '127.0.0.1', SMTP_PORT: String(accepted.port),
      MAIL_FROM: 'project@example.test', APP_URL: appUrl,
    });
    assert.ok(sender);
    const outgoing = job();
    assert.deepEqual(await sender(outgoing), { ok: true });
    assert.equal(accepted.messages.length, 1);
    const decoded = accepted.messages[0]
      .replace(/=\r\n/g, '')
      .replace(/=([0-9A-F]{2})/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
    assert.match(decoded, new RegExp(`/potwierdz/${token}`));
    assert.match(accepted.messages[0], new RegExp(`Message-ID: <mail-${outgoing.id}@events\\.example\\.test>`, 'i'));
  } finally {
    await accepted.close();
  }

  const temporary = await fakeSmtp('temp-reject');
  try {
    const sender = mailSender({
      NODE_ENV: 'production', SMTP_HOST: '127.0.0.1', SMTP_PORT: String(temporary.port),
      MAIL_FROM: 'project@example.test', APP_URL: appUrl,
    });
    assert.ok(sender);
    const result = await sender(job());
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.equal(result.retry, true);
      assert.equal(Boolean(result.unknown), false);
      assert.match(result.error ?? '', /^smtp:450/);
    }
  } finally {
    await temporary.close();
  }

  const rejected = await fakeSmtp('reject');
  try {
    const sender = mailSender({
      NODE_ENV: 'production', SMTP_HOST: '127.0.0.1', SMTP_PORT: String(rejected.port),
      MAIL_FROM: 'project@example.test', APP_URL: appUrl,
    });
    assert.ok(sender);
    const result = await sender(job());
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.equal(result.retry, false);
      assert.equal(Boolean(result.unknown), false);
      assert.match(result.error ?? '', /^smtp:550/);
    }
  } finally {
    await rejected.close();
  }

  const lost = await fakeSmtp('drop-after-data');
  try {
    const sender = mailSender({
      NODE_ENV: 'production', SMTP_HOST: '127.0.0.1', SMTP_PORT: String(lost.port),
      MAIL_FROM: 'project@example.test', APP_URL: appUrl,
    });
    assert.ok(sender);
    const result = await sender(job());
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.equal(result.retry, true);
      assert.equal(result.unknown, true);
    }
    assert.equal(lost.messages.length, 1);
  } finally {
    await lost.close();
  }
});
