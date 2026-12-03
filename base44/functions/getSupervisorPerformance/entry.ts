import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { can } from '../../shared/permissions.ts';
import { fetchAll, istToday } from '../../shared/supervisor.ts';

/**
 * Supervisor performance for a date range: for every supervisor, how many
 * freelancer-slot assignments they own, how many were marked present / absent /
 * half day, and how many are still unmarked by them.
 * Visible to admins, HR Head / Senior Manager (reports.view) and alignment users.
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
      (await can(base44, user, 'reports.view')) ||
      (await can(base44, user, 'alignment.view'));
    if (!allowed) {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const toDate = body.to_date || istToday();
    const fromDate = body.from_date || toDate;
    if (fromDate > toDate) {
      return Response.json({ error: 'from_date must be on or before to_date' }, { status: 400 });
    }

    const range = { $gte: fromDate, $lte: toDate };

    const [assignments, attendance, freelancers] = await Promise.all([
      fetchAll(base44.asServiceRole.entities.SlotAssignment, { work_date: range }, 60),
      fetchAll(base44.asServiceRole.entities.SlotAttendance, { work_date: range }, 60),
      fetchAll(base44.asServiceRole.entities.AlignmentFreelancer, {}, 30),
    ]);

    const markMap = new Map(attendance.map((row) => [row.record_key, row]));
    const nameMap = new Map(freelancers.map((f) => [f.freelancer_id, f.full_name]));

    const groups = new Map();
    const ensureGroup = (id) => {
      if (!groups.has(id)) {
        groups.set(id, {
          supervisor_id: id,
          supervisor_name: nameMap.get(id) || id,
          projects: new Set(),
          freelancers: new Set(),
          assigned: 0,
          marked: 0,
          present: 0,
          absent: 0,
          half_day: 0,
          unmarked: 0,
        });
      }
      return groups.get(id);
    };

    assignments.forEach((row) => {
      const group = ensureGroup(row.supervisor_id || 'unassigned');
      if (row.project_id) group.projects.add(row.project_id);
      if (row.freelancer_id) group.freelancers.add(row.freelancer_id);
      group.assigned += 1;

      const mark = markMap.get(row.record_key);
      if (mark && ['present', 'absent', 'half_day'].includes(mark.status)) {
        group.marked += 1;
        group[mark.status] += 1;
      } else {
        group.unmarked += 1;
      }
    });

    const rows = [...groups.values()]
      .map((group) => ({
        supervisor_id: group.supervisor_id,
        supervisor_name: group.supervisor_name,
        projects: [...group.projects],
        freelancers: group.freelancers.size,
        assigned: group.assigned,
        marked: group.marked,
        present: group.present,
        absent: group.absent,
        half_day: group.half_day,
        unmarked: group.unmarked,
        marking_percent: group.assigned
          ? Math.round((group.marked / group.assigned) * 1000) / 10
          : 0,
      }))
      .sort((a, b) => b.assigned - a.assigned);

    return Response.json({ from_date: fromDate, to_date: toDate, rows });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}