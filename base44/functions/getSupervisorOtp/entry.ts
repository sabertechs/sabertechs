import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { can } from '../../shared/permissions.ts';
import { readOtpMessages } from '../../shared/gmailOtp.ts';
import { fetchAll, istToday, resolveSupervisor } from '../../shared/supervisor.ts';

const METTL_CONNECTOR_ID = '6b1103f96d9a4909ace9c41a';

/**
 * Returns only the OTPs belonging to the signed-in supervisor's own freelancers
 * for the given date: each OTP email's login ID is matched against the
 * FreelancerLoginMapping of the freelancers assigned to that supervisor.
 * Admins / system-settings users see the unfiltered inbox.
 */
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const limit = Math.min(Math.max(Number(body.limit) || 5, 1), 20);
    const date = body.date || istToday();

    const supervisor = await resolveSupervisor(base44, user);
    const privileged =
      Boolean(supervisor) || user?.role === 'admin' || (await can(base44, user, 'system.settings'));

    // login ID (lowercase) -> freelancer it belongs to
    const loginMap = new Map();
    if (supervisor) {
      const assignments = await fetchAll(base44.asServiceRole.entities.SlotAssignment, {
        work_date: date,
        supervisor_id: supervisor.freelancer_id,
      });
      const freelancerIds = [...new Set(assignments.map((a) => a.freelancer_id).filter(Boolean))];

      if (freelancerIds.length) {
        const mappings = await fetchAll(base44.asServiceRole.entities.FreelancerLoginMapping, {
          freelancer_id: { $in: freelancerIds },
        });
        mappings.forEach((mapping) => {
          const login = (mapping.project_login_email || '').toLowerCase();
          if (!login) return;
          loginMap.set(login, {
            freelancer_id: mapping.freelancer_id,
            freelancer_name: mapping.freelancer_name,
            project_id: mapping.project_id,
          });
        });
      }
    }

    const scoped = Boolean(supervisor);
    // Direct OTP search is a temporary facility that switches off on 22 Dec 2026 (IST).
    const searchEnabled =
      new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date()) < '2026-12-22';
    // Optional direct lookup: a supervisor can pull the latest OTP for any login
    // ID (e.g. a replacement freelancer added mid-slot who is not yet in the
    // assignment list).
    const searchKey = searchEnabled ? String(body.search || '').trim().toLowerCase().split('@')[0] : '';
    // Any signed-in user may look up one specific login ID; the unfiltered
    // inbox stays limited to supervisors and privileged users.
    if (!privileged && !searchKey) {
      return Response.json({
        available: true,
        scoped: true,
        search_required: true,
        mapped_count: 0,
        otp_found: false,
        messages: [],
      });
    }
    // Search only the mailbox messages that mention this supervisor's login IDs,
    // so codes are still found when the inbox is busy.
    const loginQuery = loginMap.size
      ? `from:otp.mettl@mercer.com (${[...loginMap.keys()]
          .map((login) => login.split('@')[0])
          .join(' OR ')})`
      : '';
    const query = searchKey ? `from:otp.mettl@mercer.com ${searchKey}` : scoped ? loginQuery : '';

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

      const result = await readOtpMessages(accessToken, {
        limit: Math.max(limit * 3, 15),
        query,
      });
      if (result.ok) {
        const withOtp = result.messages.filter((m) => m.otp && m.login_id);

        let messages;
        if (searchKey) {
          const seen = new Set();
          messages = withOtp
            .filter((m) => {
              const login = m.login_id.toLowerCase();
              if (!login.includes(searchKey) || seen.has(login)) return false;
              seen.add(login);
              return true;
            })
            .map((m) => ({ ...m, ...(loginMap.get(m.login_id.toLowerCase()) || {}) }))
            .slice(0, limit);
        } else if (scoped) {
          const seen = new Set();
          messages = withOtp
            .filter((m) => {
              const login = m.login_id.toLowerCase();
              if (!loginMap.has(login) || seen.has(login)) return false;
              seen.add(login);
              return true;
            })
            .map((m) => ({ ...m, ...loginMap.get(m.login_id.toLowerCase()) }))
            .slice(0, limit);
        } else {
          messages = withOtp.slice(0, limit);
        }

        return Response.json({
          available: true,
          source: source.name,
          checked_at: new Date().toISOString(),
          scoped,
          search: searchKey || null,
          mapped_count: loginMap.size,
          otp_found: messages.length > 0,
          messages,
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