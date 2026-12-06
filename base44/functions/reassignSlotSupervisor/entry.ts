import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { fetchAll, resolveSupervisor } from '../../shared/supervisor.ts';

const isEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

/**
 * Reassign a freelancer's slot assignment to a different supervisor by email.
 * The existing SlotAssignment is moved to the new supervisor (and any attendance
 * already marked follows them), so the freelancer leaves the old supervisor's
 * list and appears under the new one.
 */
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const { project_id, work_date, slot_code, freelancer_id } = body;
    const newEmail = String(body.supervisor_email || '').trim().toLowerCase();

    if (!project_id || !work_date || !slot_code || !freelancer_id) {
      return Response.json(
        { error: 'project_id, work_date, slot_code and freelancer_id are required' },
        { status: 400 }
      );
    }
    if (!isEmail(newEmail)) {
      return Response.json({ error: 'Enter a valid supervisor email' }, { status: 400 });
    }

    const record_key = `${project_id}|${work_date}|${slot_code}|${freelancer_id}`;
    const assignments = await fetchAll(base44.asServiceRole.entities.SlotAssignment, { record_key });
    const assignment = assignments[0];
    if (!assignment) {
      return Response.json({ error: 'This freelancer is not aligned to that slot' }, { status: 404 });
    }

    const isAdmin = user.role === 'admin';
    if (!isAdmin) {
      const me = await resolveSupervisor(base44, user);
      if (!me?.freelancer_id || assignment.supervisor_id !== me.freelancer_id) {
        return Response.json({ error: 'You can only reassign freelancers in your own slot' }, { status: 403 });
      }
    }

    const master = await fetchAll(base44.asServiceRole.entities.AlignmentFreelancer, {});
    const target =
      master.find((row) => (row.email || '').toLowerCase() === newEmail) ||
      master.find((row) => String(row.freelancer_id || '').toLowerCase() === newEmail) ||
      null;

    if (!target) {
      return Response.json({ error: 'No freelancer record found for that email' }, { status: 404 });
    }
    if (target.freelancer_id === assignment.supervisor_id) {
      return Response.json({ error: 'This freelancer is already assigned to that supervisor' }, { status: 409 });
    }

    // Register the new supervisor on the project so the slot shows up in their
    // workspace, then move the assignment across.
    const existingSupervisor = await fetchAll(base44.asServiceRole.entities.SlotSupervisor, {
      project_id,
      supervisor_id: target.freelancer_id,
    });
    if (!existingSupervisor.length) {
      await base44.asServiceRole.entities.SlotSupervisor.create({
        project_id,
        supervisor_id: target.freelancer_id,
        supervisor_mode: 'online',
        supervisor_status: 'Active',
        record_key: `${project_id}|${target.freelancer_id}`,
      });
    }

    const updated = await base44.asServiceRole.entities.SlotAssignment.update(assignment.id, {
      supervisor_id: target.freelancer_id,
    });

    const attendance = await fetchAll(base44.asServiceRole.entities.SlotAttendance, { record_key });
    if (attendance.length) {
      await base44.asServiceRole.entities.SlotAttendance.update(attendance[0].id, {
        supervisor_id: target.freelancer_id,
        supervisor_email: (target.email || newEmail).toLowerCase(),
      });
    }

    return Response.json({
      assignment: updated,
      supervisor: {
        freelancer_id: target.freelancer_id,
        full_name: target.full_name || newEmail,
        email: target.email || newEmail,
      },
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}