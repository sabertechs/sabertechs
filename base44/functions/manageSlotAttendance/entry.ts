import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { fetchAll, resolveSupervisor } from '../../shared/supervisor.ts';
import { isWorkspaceSme, smeNameMatcher } from '../../shared/workspaceAccess.ts';

const ALLOWED_STATUSES = ['present', 'absent', 'half_day'];

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { project_id, work_date, slot_code, freelancer_id, status, notes } =
      await req.json().catch(() => ({}));

    if (!project_id || !work_date || !slot_code || !freelancer_id || !ALLOWED_STATUSES.includes(status)) {
      return Response.json(
        { error: 'project_id, work_date, slot_code, freelancer_id and a valid status are required' },
        { status: 400 }
      );
    }

    const supervisor = await resolveSupervisor(base44, user);
    const isSme = isWorkspaceSme(user);
    if (!supervisor && !isSme) {
      return Response.json({ error: 'You are not registered as a supervisor' }, { status: 403 });
    }

    const identityId = supervisor?.freelancer_id || user.email;
    const matchesSme = isSme ? smeNameMatcher(user, supervisor) : () => false;
    const rows = await fetchAll(base44.asServiceRole.entities.SlotAssignment, {
      project_id,
      work_date,
      slot_code,
      freelancer_id,
    });
    const assignment = rows.find(
      (row) => row.supervisor_id === identityId || matchesSme(row.sme_name)
    );

    if (!assignment) {
      return Response.json(
        { error: 'You are not the assigned supervisor for this freelancer in this slot' },
        { status: 403 }
      );
    }

    const record_key = `${project_id}|${work_date}|${slot_code}|${freelancer_id}`;
    const existing = await fetchAll(base44.asServiceRole.entities.SlotAttendance, { record_key });
    const freelancer = (
      await fetchAll(base44.asServiceRole.entities.AlignmentFreelancer, { freelancer_id })
    )[0] || {};

    const payload = {
      project_id,
      work_date,
      slot_code,
      freelancer_id,
      freelancer_name: freelancer.full_name || freelancer_id,
      freelancer_email: freelancer.email || '',
      supervisor_id: assignment.supervisor_id || identityId,
      supervisor_email: user.email,
      status,
      marked_by: user.email,
      marked_at: new Date().toISOString(),
      notes: notes || '',
      record_key,
    };

    const record = existing.length
      ? await base44.asServiceRole.entities.SlotAttendance.update(existing[0].id, payload)
      : await base44.asServiceRole.entities.SlotAttendance.create(payload);

    return Response.json({ record });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}