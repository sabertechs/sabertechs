import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { can } from '../../shared/permissions.ts';
import { readOtpMessages } from '../../shared/gmailOtp.ts';

// One connector per shared mailbox — kept separate on purpose.
const MAILBOX_CONNECTORS = {
  mettl_otp: { id: '6b1103f96d9a4909ace9c41a', mailbox: 'mettl@sabertechs.com' },
  sabercbt_projects: { id: '6b11041f18836cd933d5cbe7', mailbox: 'sabercbt@gmail.com' },
};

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

    const result = await readOtpMessages(accessToken, { limit, query });

    if (!result.ok) {
      return Response.json({
        connected: false,
        mailbox: target.mailbox,
        error: `Gmail rejected the read request (${result.status})`,
      });
    }

    return Response.json({
      connected: true,
      mailbox: target.mailbox,
      checked_at: new Date().toISOString(),
      message_count: result.messages.length,
      otp_found: result.messages.some((m) => m.otp),
      messages: result.messages,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}