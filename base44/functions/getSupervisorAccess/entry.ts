import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { fetchAll, resolveSupervisor } from '../../shared/supervisor.ts';

/**
 * Tells the app whether the signed-in user is one of the admin-selected
 * supervisors (an active record in SlotSupervisor for their alignment
 * freelancer profile). Used to gate the Supervisor Workspace page.
 */
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const supervisor = await resolveSupervisor(base44, user);
    if (!supervisor) {
      return Response.json({ is_supervisor: false, freelancer_id: null, full_name: null });
    }

    const rows = await fetchAll(base44.asServiceRole.entities.SlotSupervisor, {
      supervisor_id: supervisor.freelancer_id,
      supervisor_status: 'Active',
    });

    return Response.json({
      is_supervisor: rows.length > 0,
      freelancer_id: supervisor.freelancer_id,
      full_name: supervisor.full_name || null,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}