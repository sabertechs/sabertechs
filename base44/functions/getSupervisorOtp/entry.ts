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
    const supervisor = await resolveSupervisor(base44, user);
    const privileged =
      Boolean(supervisor) || user?.role === 'admin' || (await can(base44, user, 'system.settings'));

    if (!privileged) {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    let accessToken = null;
    let source = null;

    try {
      const shared = await base44.asServiceRole.connectors.getConnection('gmail');
      accessToken = shared.accessToken;
      source = 'shared';
    } catch {
      try {
        const own = await base44.asServiceRole.connectors.getCurrentAppUserConnection(METTL_CONNECTOR_ID);
        accessToken = own.accessToken;
        source = 'account';
      } catch {
        return Response.json({ available: false, reason: 'not_connected' });
      }
    }

    const result = await readOtpMessages(accessToken, { limit: body.limit || 5 });

    if (!result.ok) {
      return Response.json({ available: false, reason: 'read_failed', status: result.status });
    }

    return Response.json({
      available: true,
      source,
      checked_at: new Date().toISOString(),
      otp_found: result.messages.some((m) => m.otp),
      messages: result.messages,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}