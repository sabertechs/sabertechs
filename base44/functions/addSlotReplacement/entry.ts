import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { fetchAll, resolveSupervisor } from '../../shared/supervisor.ts';

const normalizeMobile = (value) => {
  const digits = String(value || '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1);
  return digits;
};

const isEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

/**
 * Supervisor adds a replacement freelancer to their slot: the freelancer is
 * matched in the alignment master by email (or created from it) and aligned to
 * the slot, so attendance can be marked for them immediately.
 */
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { project_id, work_date, slot_code, email, mobile } = await req.json().catch(() => ({}));
    if (!project_id || !work_date || !slot_code) {
      return Response.json({ error: 'project_id, work_date and slot_code are required' }, { status: 400 });
    }

    const normalizedEmail = String(email || '').trim().toLowerCase();
    if (!isEmail(normalizedEmail)) {
      return Response.json({ error: 'A valid freelancer email is required' }, { status: 400 });
    }

    const phone = normalizeMobile(mobile);
    if (phone.length !== 10) {
      return Response.json({ error: 'A 10-digit phone number is required' }, { status: 400 });
    }

    const supervisor = await resolveSupervisor(base44, user);
    if (!supervisor) {
      return Response.json({ error: 'You are not registered as a supervisor' }, { status: 403 });
    }

    const [supervisorRecords, myAssignments, workSlots] = await Promise.all([
      fetchAll(base44.asServiceRole.entities.SlotSupervisor, {
        project_id,
        supervisor_id: supervisor.freelancer_id,
      }),
      fetchAll(base44.asServiceRole.entities.SlotAssignment, {
        project_id,
        work_date,
        slot_code,
        supervisor_id: supervisor.freelancer_id,
      }),
      fetchAll(base44.asServiceRole.entities.WorkSlot, { project_id, work_date, slot_code }),
    ]);

    if (!supervisorRecords.length && !myAssignments.length) {
      return Response.json({ error: 'You are not assigned to this project' }, { status: 403 });
    }

    const workSlot = workSlots[0] || {};
    const workMode = workSlot.work_mode || 'both';

    const master = await fetchAll(base44.asServiceRole.entities.AlignmentFreelancer, {});
    let freelancer =
      master.find((row) => (row.email || '').toLowerCase() === normalizedEmail) ||
      master.find((row) => String(row.freelancer_id || '').toLowerCase() === normalizedEmail) ||
      null;

    if (!freelancer) {
      freelancer = await base44.asServiceRole.entities.AlignmentFreelancer.create({
        freelancer_id: normalizedEmail,
        full_name: normalizedEmail.split('@')[0],
        email: normalizedEmail,
        mobile: phone,
        work_type: workMode,
        status: 'Active',
        record_key: normalizedEmail,
      });
    } else if (!freelancer.mobile) {
      freelancer = await base44.asServiceRole.entities.AlignmentFreelancer.update(freelancer.id, {
        mobile: phone,
      });
    }

    const record_key = `${project_id}|${work_date}|${slot_code}|${freelancer.freelancer_id}`;
    const existing = await fetchAll(base44.asServiceRole.entities.SlotAssignment, { record_key });

    if (existing.length) {
      const current = existing[0];
      if (current.supervisor_id && current.supervisor_id !== supervisor.freelancer_id) {
        return Response.json(
          { error: 'This freelancer is already aligned to another supervisor in this slot' },
          { status: 409 }
        );
      }
      return Response.json({ assignment: current, freelancer, created: false, already: true });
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

    return Response.json({ assignment, freelancer, created: true });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}