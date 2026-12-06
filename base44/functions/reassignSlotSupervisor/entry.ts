import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { fetchAll, resolveSupervisor } from '../../shared/supervisor.ts';

const isEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

/**
 * Reassign a freelancer's slot assignment.
 *
 * Two modes:
 *  - With a supervisor email: the existing assignment is moved to that
 *    supervisor (admin, or the supervisor who currently owns it).
 *  - With a freelancer email (supervisor adding a freelancer themselves): the
 *    freelancer is matched (or created) in the alignment master and aligned to
 *    the calling supervisor, replacing whoever they were under in that slot.
 */
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const { project_id, work_date, slot_code, freelancer_id, freelancer_name } = body;

    if (!project_id || !work_date || !slot_code) {
      return Response.json(
        { error: 'project_id, work_date and slot_code are required' },
        { status: 400 }
      );
    }

    const newEmail = String(body.supervisor_email || '').trim().toLowerCase();
    const freelancerEmail = String(body.freelancer_email || '').trim().toLowerCase();
    const selfMode = !freelancer_id;

    // Mode 2: the calling supervisor takes this freelancer into their own slot.
    if (selfMode) {
      if (!isEmail(freelancerEmail)) {
        return Response.json({ error: 'Enter a valid freelancer email' }, { status: 400 });
      }

      const supervisor = await resolveSupervisor(base44, user);
      if (!supervisor?.freelancer_id) {
        return Response.json({ error: 'You are not registered as a supervisor' }, { status: 403 });
      }

      const workSlots = await fetchAll(base44.asServiceRole.entities.WorkSlot, {
        project_id,
        work_date,
        slot_code,
      });
      const workMode = workSlots[0]?.work_mode || 'both';

      const master = await fetchAll(base44.asServiceRole.entities.AlignmentFreelancer, {});
      let freelancer =
        master.find((row) => (row.email || '').toLowerCase() === freelancerEmail) ||
        master.find((row) => String(row.freelancer_id || '').toLowerCase() === freelancerEmail) ||
        null;

      const name = String(freelancer_name || '').trim();
      if (!freelancer) {
        freelancer = await base44.asServiceRole.entities.AlignmentFreelancer.create({
          freelancer_id: freelancerEmail,
          full_name: name || freelancerEmail.split('@')[0],
          email: freelancerEmail,
          work_type: workMode,
          status: 'Active',
          record_key: freelancerEmail,
        });
      } else if (name && (!freelancer.full_name || freelancer.full_name === freelancerEmail.split('@')[0])) {
        freelancer = await base44.asServiceRole.entities.AlignmentFreelancer.update(freelancer.id, {
          full_name: name,
        });
      }

      const record_key = `${project_id}|${work_date}|${slot_code}|${freelancer.freelancer_id}`;
      const existing = await fetchAll(base44.asServiceRole.entities.SlotAssignment, { record_key });

      if (existing.length) {
        const current = existing[0];
        if (current.supervisor_id === supervisor.freelancer_id) {
          return Response.json({ assignment: current, freelancer, reassigned: false, already: true });
        }

        const assignment = await base44.asServiceRole.entities.SlotAssignment.update(current.id, {
          supervisor_id: supervisor.freelancer_id,
          lock_assignment: false,
        });

        const attendance = await fetchAll(base44.asServiceRole.entities.SlotAttendance, { record_key });
        if (attendance.length) {
          await base44.asServiceRole.entities.SlotAttendance.update(attendance[0].id, {
            supervisor_id: supervisor.freelancer_id,
            supervisor_email: (supervisor.email || user.email || '').toLowerCase(),
          });
        }

        return Response.json({ assignment, freelancer, reassigned: true });
      }

      const assignment = await base44.asServiceRole.entities.SlotAssignment.create({
        project_id,
        work_date,
        slot_code,
        freelancer_id: freelancer.freelancer_id,
        supervisor_id: supervisor.freelancer_id,
        work_mode: workMode,
        centre_id: '',
        lock_assignment: false,
        record_key,
      });

      return Response.json({ assignment, freelancer, reassigned: false, created: true });
    }

    // Mode 1: move the existing assignment to the supervisor with this email.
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