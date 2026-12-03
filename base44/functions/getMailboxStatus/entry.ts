import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { can } from '../../shared/permissions.ts';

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

    const { connector } = await req.json().catch(() => ({}));
    const target = MAILBOX_CONNECTORS[connector];
    if (!target) {
      return Response.json({ error: 'Unknown mailbox' }, { status: 400 });
    }

    let accessToken;
    try {
      const connection = await base44.asServiceRole.connectors.getCurrentAppUserConnection(target.id);
      accessToken = connection.accessToken;
    } catch {
      return Response.json({ connected: false, expected: target.mailbox });
    }

    const response = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/profile', {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(10000),
    });

    if (!response.ok) {
      return Response.json({
        connected: false,
        expected: target.mailbox,
        error: `Gmail rejected the connection (${response.status})`,
      });
    }

    const profile = await response.json();
    return Response.json({
      connected: true,
      email: profile.emailAddress,
      expected: target.mailbox,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}