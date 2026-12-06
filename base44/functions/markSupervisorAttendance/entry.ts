import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { fetchAll, resolveSupervisor } from '../../shared/supervisor.ts';
import { isSheetSme, smeNameMatcher } from '../../shared/workspaceAccess.ts';

const ALLOWED_STATUSES = ['present', 'absent', 'unmarked'];

/**
 * Marks (or clears) the attendance of a supervisor for one slot, on behalf of
 * the signed-in SME. Only the SME aligned to that slot may mark it.
 */
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { project_id, work_date, slot_code, supervisor_id, status, notes } =
      await req.json().catch(() => ({}));

    if (
      !project_id ||
      !work_date ||
      !slot_code ||
      supervisor_id === undefined ||
      !ALLOWED_STATUSES.includes(status)
    ) {
      return Response.json(
        { error: 'project_id, work_date, slot_code, supervisor_id and a valid status are required' },
        { status: 400 }
      );
    }

    const isAdmin =
      String(user?.data?.designation || '').toLowerCase() === 'admin' || user?.role === 'admin';
    const supervisor = await resolveSupervisor(base44, user);
    const authorized = isAdmin || (await isSheetSme(base44, user, supervisor));
    if (!authorized) {
      return Response.json({ error: 'Only SMEs named in the alignment sheet can mark supervisors' }, { status: 403 });
    }

    const matches = smeNameMatcher(user, supervisor);
    const assignments = await fetchAll(base44.asServiceRole.entities.SlotAssignment, {
      project_id,
      work_date,
      slot_code,
      supervisor_id,
    });
    const aligned = isAdmin || assignments.some((row) => matches(row.sme_name));
    if (!aligned) {
      return Response.json(
        { error: 'This supervisor is not aligned to you for this slot' },
        { status: 403 }
      );
    }

    const record_key = `${project_id}|${work_date}|${slot_code}|${supervisor_id}`;
    const existing = await fetchAll(base44.asServiceRole.entities.SupervisorAttendance, { record_key });

    if (status === 'unmarked') {
      for (const record of existing) {
        await base44.asServiceRole.entities.SupervisorAttendance.delete(record.id);
      }
      return Response.json({ success: true, status: null, record_key });
    }

    const [profile, workSlot, project] = await Promise.all([
      fetchAll(base44.asServiceRole.entities.AlignmentFreelancer, { freelancer_id: supervisor_id }).then(
        (rows) => rows[0] || {}
      ),
      fetchAll(base44.asServiceRole.entities.WorkSlot, { project_id, work_date, slot_code }).then(
        (rows) => rows[0] || {}
      ),
      base44.asServiceRole.entities.Project.get(project_id).catch(() => null),
    ]);

    const payload = {
      project_id,
      project_name: project?.name || '',
      work_date,
      slot_code,
      slot_name: workSlot.slot_name || slot_code,
      supervisor_id,
      supervisor_name: profile.full_name || supervisor_id,
      supervisor_email: profile.email || '',
      sme_email: user.email,
      status,
      marked_by: user.email,
      marked_at: new Date().toISOString(),
      notes: notes || '',
      record_key,
    };

    const record = existing.length
      ? await base44.asServiceRole.entities.SupervisorAttendance.update(existing[0].id, payload)
      : await base44.asServiceRole.entities.SupervisorAttendance.create(payload);

    return Response.json({ success: true, status, record });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}