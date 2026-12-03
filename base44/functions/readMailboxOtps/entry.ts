import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { can } from '../../shared/permissions.ts';

// One connector per shared mailbox — kept separate on purpose.
const MAILBOX_CONNECTORS = {
  mettl_otp: { id: '6b1103f96d9a4909ace9c41a', mailbox: 'mettl@sabertechs.com' },
  sabercbt_projects: { id: '6b11041f18836cd933d5cbe7', mailbox: 'sabercbt@gmail.com' },
};

function headerValue(headers, name) {
  const found = (headers || []).find((h) => h.name?.toLowerCase() === name);
  return found?.value || '';
}

function extractOtp(text) {
  if (!text) return null;
  const contextual = text.match(/(?:otp|one[-\s]?time|verification code|code|pin)\D{0,24}(\d{4,8})/i);
  if (contextual) return contextual[1];
  const standalone = text.match(/\b(\d{6})\b/);
  return standalone ? standalone[1] : null;
}

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (!(await can(base44, user, 'system.settings'))) {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { connector = 'mettl_otp', limit = 5, query = '' } = await req.json().catch(() => ({}));
    const target = MAILBOX_CONNECTORS[connector];
    if (!target) {
      return Response.json({ error: 'Unknown mailbox' }, { status: 400 });
    }

    let accessToken;
    try {
      const connection = await base44.asServiceRole.connectors.getCurrentAppUserConnection(target.id);
      accessToken = connection.accessToken;
    } catch {
      return Response.json({ connected: false, mailbox: target.mailbox });
    }

    const safeLimit = Math.min(Math.max(Number(limit) || 5, 1), 10);
    const listUrl =
      `https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=${safeLimit}` +
      (query ? `&q=${encodeURIComponent(query)}` : '');

    const listRes = await fetch(listUrl, {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(15000),
    });

    if (!listRes.ok) {
      return Response.json({
        connected: false,
        mailbox: target.mailbox,
        error: `Gmail rejected the read request (${listRes.status})`,
      });
    }

    const listData = await listRes.json();
    const ids = (listData.messages || []).map((m) => m.id);

    const results = await Promise.allSettled(
      ids.map(async (id) => {
        const url =
          `https://gmail.googleapis.com/gmail/v1/users/me/messages/${id}` +
          '?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date';
        const res = await fetch(url, {
          headers: { Authorization: `Bearer ${accessToken}` },
          signal: AbortSignal.timeout(15000),
        });
        if (!res.ok) return null;
        const msg = await res.json();
        const headers = msg.payload?.headers || [];
        const subject = headerValue(headers, 'subject');
        const snippet = msg.snippet || '';
        return {
          id: msg.id,
          from: headerValue(headers, 'from'),
          subject,
          received_at: msg.internalDate
            ? new Date(Number(msg.internalDate)).toISOString()
            : headerValue(headers, 'date'),
          snippet,
          otp: extractOtp(`${subject} ${snippet}`),
        };
      })
    );

    const messages = results
      .filter((r) => r.status === 'fulfilled' && r.value)
      .map((r) => r.value);

    return Response.json({
      connected: true,
      mailbox: target.mailbox,
      checked_at: new Date().toISOString(),
      message_count: messages.length,
      otp_found: messages.some((m) => m.otp),
      messages,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}