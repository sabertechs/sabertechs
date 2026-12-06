import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { can } from '../../shared/permissions.ts';
import { fetchAll, istToday } from '../../shared/supervisor.ts';

const MARKED = ['present', 'absent', 'half_day'];
const pct = (part, whole) => (whole ? Math.round((part / whole) * 1000) / 10 : null);

/**
 * Slot (workforce) attendance overview for one date: requirement, confirmed
 * availability, aligned freelancers, present / absent / half day / not marked
 * per project-slot, plus the same ratio grouped by supervisor.
 * Requirement comes from the matching Project record's total slots.
 */
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const allowed =
      user.role === 'admin' ||
      (await can(base44, user, 'attendance.team.view')) ||
      (await can(base44, user, 'alignment.view'));
    if (!allowed) {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const workDate = body.work_date || istToday();
    const projectId = body.project_id || null;
    const query = projectId
      ? { work_date: workDate, project_id: projectId }
      : { work_date: workDate };

    const [slots, assignments, attendance, availability, freelancers, projects] = await Promise.all([
      fetchAll(base44.asServiceRole.entities.WorkSlot, query, 20),
      fetchAll(base44.asServiceRole.entities.SlotAssignment, query, 60),
      fetchAll(base44.asServiceRole.entities.SlotAttendance, query, 60),
      fetchAll(base44.asServiceRole.entities.SlotAvailability, query, 60),
      fetchAll(base44.asServiceRole.entities.AlignmentFreelancer, {}, 30),
      fetchAll(base44.asServiceRole.entities.Project, {}, 20),
    ]);

    const projectMap = new Map();
    projects.forEach((p) => {
      if (p.project_code) projectMap.set(String(p.project_code).toUpperCase(), p);
    });
    const requirementOf = (id) => projectMap.get(String(id || '').toUpperCase())?.total_slots ?? null;

    const names = new Map(freelancers.map((f) => [f.freelancer_id, f.full_name]));
    const markByKey = new Map(attendance.map((row) => [row.record_key, row.status]));

    const buckets = new Map();
    const ensure = (proj, slot) => {
      const key = `${proj}|${slot}`;
      if (!buckets.has(key)) {
        buckets.set(key, {
          project_id: proj,
          slot_code: slot,
          slot_name: '',
          start_time: '',
          end_time: '',
          requirement: requirementOf(proj),
          aligned: 0,
          available: 0,
          present: 0,
          absent: 0,
          half_day: 0,
          not_marked: 0,
        });
      }
      return buckets.get(key);
    };

    slots.forEach((slot) => {
      const bucket = ensure(slot.project_id, slot.slot_code);
      bucket.slot_name = slot.slot_name || bucket.slot_name;
      bucket.start_time = slot.start_time || bucket.start_time;
      bucket.end_time = slot.end_time || bucket.end_time;
    });

    assignments.forEach((row) => {
      const bucket = ensure(row.project_id, row.slot_code);
      bucket.aligned += 1;
      const status = markByKey.get(row.record_key);
      if (status && MARKED.includes(status)) bucket[status] += 1;
      else bucket.not_marked += 1;
    });

    availability.forEach((row) => {
      if (row.availability !== 'Available') return;
      ensure(row.project_id, row.slot_code).available += 1;
    });

    const rows = [...buckets.values()]
      .map((bucket) => ({
        ...bucket,
        availability_percent: pct(bucket.available, bucket.requirement),
        present_percent: pct(bucket.present, bucket.aligned),
        present_vs_available_percent: pct(bucket.present, bucket.available),
        availability_variance:
          bucket.requirement === null ? null : bucket.available - bucket.requirement,
        present_variance: bucket.requirement === null ? null : bucket.present - bucket.requirement,
      }))
      .sort((a, b) => a.project_id.localeCompare(b.project_id) || a.slot_code.localeCompare(b.slot_code));

    const supMap = new Map();
    assignments.forEach((row) => {
      const id = row.supervisor_id || 'unassigned';
      if (!supMap.has(id)) {
        supMap.set(id, {
          supervisor_id: id,
          supervisor_name: names.get(id) || id,
          aligned: 0,
          present: 0,
          absent: 0,
          half_day: 0,
          not_marked: 0,
        });
      }
      const group = supMap.get(id);
      group.aligned += 1;
      const status = markByKey.get(row.record_key);
      if (status && MARKED.includes(status)) group[status] += 1;
      else group.not_marked += 1;
    });

    const supervisors = [...supMap.values()]
      .map((group) => ({ ...group, present_percent: pct(group.present, group.aligned) }))
      .sort((a, b) => b.aligned - a.aligned);

    // Same attendance split, broken down per SME and project-slot.
    const supSlotMap = new Map();
    assignments.forEach((row) => {
      const id = (row.sme_name || '').trim() || 'No SME';
      const key = `${id}|${row.project_id}|${row.slot_code}`;
      if (!supSlotMap.has(key)) {
        const bucket = buckets.get(`${row.project_id}|${row.slot_code}`);
        supSlotMap.set(key, {
          sme_name: id,
          project_id: row.project_id,
          slot_code: row.slot_code,
          slot_name: bucket?.slot_name || '',
          start_time: bucket?.start_time || '',
          end_time: bucket?.end_time || '',
          aligned: 0,
          present: 0,
          absent: 0,
          half_day: 0,
          not_marked: 0,
        });
      }
      const group = supSlotMap.get(key);
      group.aligned += 1;
      const status = markByKey.get(row.record_key);
      if (status && MARKED.includes(status)) group[status] += 1;
      else group.not_marked += 1;
    });

    const smeRows = [...supSlotMap.values()]
      .map((group) => ({ ...group, present_percent: pct(group.present, group.aligned) }))
      .sort(
        (a, b) =>
          a.sme_name.localeCompare(b.sme_name) ||
          a.project_id.localeCompare(b.project_id) ||
          a.slot_code.localeCompare(b.slot_code)
      );

    // The SME breakup is a live view: only the slot running right now, today.
    const today = istToday();
    const nowTime = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date());

    const runningSlots = [...buckets.values()].filter(
      (bucket) =>
        workDate === today &&
        bucket.start_time &&
        bucket.end_time &&
        bucket.start_time <= nowTime &&
        nowTime < bucket.end_time
    );
    const runningKeys = new Set(runningSlots.map((b) => `${b.project_id}|${b.slot_code}`));

    let smeScope = [];
    let smeNote = null;
    if (workDate !== today) {
      smeNote = "SME breakup shows only the current slot on today's date.";
    } else if (runningKeys.size === 0) {
      smeNote = 'No slot is running right now.';
    } else {
      smeScope = smeRows.filter((row) => runningKeys.has(`${row.project_id}|${row.slot_code}`));
      const current = runningSlots[0];
      smeNote = `Current slot: ${[current.slot_code, current.slot_name].filter(Boolean).join(' ')} (${current.start_time}–${current.end_time})`;
    }

    const totals = rows.reduce(
      (acc, row) => ({
        requirement: acc.requirement + (row.requirement || 0),
        has_requirement: acc.has_requirement || row.requirement !== null,
        available: acc.available + row.available,
        aligned: acc.aligned + row.aligned,
        present: acc.present + row.present,
        absent: acc.absent + row.absent,
        half_day: acc.half_day + row.half_day,
        not_marked: acc.not_marked + row.not_marked,
      }),
      {
        requirement: 0,
        has_requirement: false,
        available: 0,
        aligned: 0,
        present: 0,
        absent: 0,
        half_day: 0,
        not_marked: 0,
      }
    );
    totals.availability_percent = totals.has_requirement ? pct(totals.available, totals.requirement) : null;
    totals.present_percent = pct(totals.present, totals.aligned);
    totals.present_vs_available_percent = pct(totals.present, totals.available);

    return Response.json({
      work_date: workDate,
      rows,
      totals,
      supervisors,
      sme_rows: smeScope,
      sme_note: smeNote,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}