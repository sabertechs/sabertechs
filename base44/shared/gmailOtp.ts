/**
 * Gmail OTP reading shared by readMailboxOtps (Settings test) and
 * getSupervisorOtp (supervisor workspace). Reads recent messages in metadata
 * form and detects a one-time code in the subject/snippet.
 */

function headerValue(headers, name) {
  const found = (headers || []).find((h) => h.name?.toLowerCase() === name);
  return found?.value || '';
}

export function extractOtp(text) {
  if (!text) return null;
  const contextual = text.match(/(?:otp|one[-\s]?time|verification code|code|pin)\D{0,24}(\d{4,8})/i);
  if (contextual) return contextual[1];
  const standalone = text.match(/\b(\d{6})\b/);
  return standalone ? standalone[1] : null;
}

/** Pulls the "Username <id> is <code>" pairing out of an OTP email. */
export function extractLoginId(text) {
  if (!text) return null;
  const match = text.match(/username\s+(\S+?)\s+is\s+\d{4,8}/i);
  return match ? match[1] : null;
}

export async function readOtpMessages(accessToken, { limit = 5, query = '' } = {}) {
  const safeLimit = Math.min(Math.max(Number(limit) || 5, 1), 30);
  const listUrl =
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=${safeLimit}` +
    (query ? `&q=${encodeURIComponent(query)}` : '');

  const listRes = await fetch(listUrl, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(15000),
  });

  if (!listRes.ok) {
    return { ok: false, status: listRes.status, messages: [] };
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
        login_id: extractLoginId(`${subject} ${snippet}`),
      };
    })
  );

  return {
    ok: true,
    messages: results.filter((r) => r.status === 'fulfilled' && r.value).map((r) => r.value),
  };
}