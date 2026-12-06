import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { fetchAll, istToday, resolveSupervisor } from '../../shared/supervisor.ts';
import { isSheetSme, smeNameMatcher } from '../../shared/workspaceAccess.ts';

/**
 * SME Workspace data: the supervisors reporting to the signed-in SME for a
 * date, with their attendance (present / absent / not marked).
 */
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const date = body.date || istToday();

    const isAdmin =
      String(user?.data?.designation || '').toLowerCase() === 'admin' || user?.role === 'admin';
    const supervisor = await resolveSupervisor(base44, user);
    const authorized = isAdmin || (await isSheetSme(base44, user, supervisor));
    const smeName = supervisor?.full_name || user.full_name || user.email;

    if (!authorized) {
      return Response.json({
        authorized: false,
        date,
        sme_name: smeName,
        rows: [],
        supervisors: [],
        stats: { total: 0, present: 0, absent: 0, not_marked: 0, supervisors: 0 },
      });
    }

    const matches = smeNameMatcher(user, supervisor);
    // A single day can hold several thousand alignments, so read deeper than
    // the default 2000-row window.
    const dayAssignments = await fetchAll(base44.asServiceRole.entities.SlotAssignment, { work_date: date }, 40);
    const mine = isAdmin ? dayAssignments : dayAssignments.filter((row) => matches(row.sme_name));

    const [slots, marks] = await Promise.all([
      fetchAll(base44.asServiceRole.entities.WorkSlot, { work_date: date }),
      fetchAll(base44.asServiceRole.entities.SupervisorAttendance, { work_date: date }),
    ]);

    const supervisorIds = [...new Set(mine.map((row) => row.supervisor_id).filter(Boolean))];
    const projectIds = [...new Set(mine.map((row) => row.project_id).filter(Boolean))];

    const supervisors = supervisorIds.length
      ? await fetchAll(base44.asServiceRole.entities.AlignmentFreelancer, {
          freelancer_id: { $in: supervisorIds },
        })
      : [];

    const projectResults = await Promise.allSettled(
      projectIds.map((id) => base44.asServiceRole.entities.Project.get(id))
    );
    const projectMap = new Map();
    projectResults.forEach((result) => {
      if (result.status === 'fulfilled' && result.value) {
        projectMap.set(result.value.id, result.value.name);
      }
    });

    const supervisorMap = new Map(supervisors.map((s) => [s.freelancer_id, s]));
    const slotMap = new Map(slots.map((s) => [`${s.project_id}|${s.slot_code}`, s]));
    const markMap = new Map(marks.map((m) => [m.record_key, m]));

    const grouped = new Map();
    mine.forEach((assignment) => {
      const supervisorId = assignment.supervisor_id || '';
      const recordKey = `${assignment.project_id}|${date}|${assignment.slot_code}|${supervisorId}`;
      if (!grouped.has(recordKey)) {
        const workSlot = slotMap.get(`${assignment.project_id}|${assignment.slot_code}`) || {};
        const profile = supervisorMap.get(supervisorId) || {};
        grouped.set(recordKey, {
          project_id: assignment.project_id,
          project_name: projectMap.get(assignment.project_id) || assignment.project_id,
          slot_code: assignment.slot_code,
          slot_name: workSlot.slot_name || assignment.slot_code,
          start_time: workSlot.start_time || '',
          end_time: workSlot.end_time || '',
          supervisor_id: supervisorId,
          supervisor_name: profile.full_name || supervisorId || 'Unassigned supervisor',
          supervisor_email: profile.email || '',
          freelancer_count: 0,
          status: markMap.get(recordKey)?.status || null,
          marked_at: markMap.get(recordKey)?.marked_at || null,
        });
      }
      grouped.get(recordKey).freelancer_count += 1;
    });

    const rows = [...grouped.values()].sort(
      (x, y) =>
        (x.start_time || '').localeCompare(y.start_time || '') ||
        x.supervisor_name.localeCompare(y.supervisor_name)
    );

    const bySupervisor = new Map();
    rows.forEach((row) => {
      const key = row.supervisor_id || row.supervisor_name;
      if (!bySupervisor.has(key)) {
        bySupervisor.set(key, {
          supervisor_id: row.supervisor_id,
          supervisor_name: row.supervisor_name,
          supervisor_email: row.supervisor_email,
          total: 0,
          present: 0,
          absent: 0,
          not_marked: 0,
        });
      }
      const entry = bySupervisor.get(key);
      entry.total += 1;
      if (row.status === 'present') entry.present += 1;
      else if (row.status === 'absent') entry.absent += 1;
      else entry.not_marked += 1;
    });

    const stats = {
      total: rows.length,
      present: rows.filter((row) => row.status === 'present').length,
      absent: rows.filter((row) => row.status === 'absent').length,
      not_marked: rows.filter((row) => !row.status).length,
      supervisors: bySupervisor.size,
    };

    return Response.json({
      authorized: true,
      date,
      sme_name: smeName,
      rows,
      supervisors: [...bySupervisor.values()].sort((x, y) =>
        x.supervisor_name.localeCompare(y.supervisor_name)
      ),
      stats,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}