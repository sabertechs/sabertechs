import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { can } from '../../shared/permissions.ts';
import { readOtpMessages } from '../../shared/gmailOtp.ts';
import { resolveSupervisor } from '../../shared/supervisor.ts';

const METTL_CONNECTOR_ID = '6b1103f96d9a4909ace9c41a';

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const limit = body.limit || 5;

    const supervisor = await resolveSupervisor(base44, user);
    const privileged =
      Boolean(supervisor) || user?.role === 'admin' || (await can(base44, user, 'system.settings'));

    if (!privileged) {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const sources = [
      {
        name: 'shared',
        getToken: async () => (await base44.asServiceRole.connectors.getConnection('gmail')).accessToken,
      },
      {
        name: 'account',
        getToken: async () =>
          (await base44.asServiceRole.connectors.getCurrentAppUserConnection(METTL_CONNECTOR_ID)).accessToken,
      },
    ];

    let lastStatus = null;

    for (const source of sources) {
      let accessToken;
      try {
        accessToken = await source.getToken();
      } catch {
        continue;
      }

      const result = await readOtpMessages(accessToken, { limit: Math.max(limit, 8) });
      if (result.ok) {
        const otps = result.messages.filter((m) => m.otp).slice(0, limit);
        return Response.json({
          available: true,
          source: source.name,
          checked_at: new Date().toISOString(),
          otp_found: otps.length > 0,
          messages: otps,
        });
      }
      lastStatus = result.status;
    }

    if (lastStatus) {
      return Response.json({ available: false, reason: 'read_failed', status: lastStatus });
    }
    return Response.json({ available: false, reason: 'not_connected' });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}