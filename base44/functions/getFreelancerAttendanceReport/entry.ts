import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { can } from '../../shared/permissions.ts';
import { fetchAll, istToday } from '../../shared/supervisor.ts';

/**
 * Freelancer attendance report: combines the Workforce Alignment upload
 * (SlotAssignment = what each freelancer was aligned to) with the attendance
 * supervisors marked (SlotAttendance), per freelancer for a date range.
 *
 * mode: 'summary' (default) returns one row per freelancer.
 * mode: 'details' returns one row per freelancer-slot for the CSV download.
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
      (await can(base44, user, 'alignment.view')) ||
      (await can(base44, user, 'attendance.team.view'));
    if (!allowed) {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const toDate = body.to_date || istToday();
    const fromDate = body.from_date || toDate;
    if (fromDate > toDate) {
      return Response.json({ error: 'from_date must be on or before to_date' }, { status: 400 });
    }

    const projectId = body.project_id && body.project_id !== 'all' ? body.project_id : null;
    const slotCode = body.slot_code && body.slot_code !== 'all' ? String(body.slot_code).toUpperCase() : null;
    const mode = body.mode === 'details' ? 'details' : 'summary';
    const range = { $gte: fromDate, $lte: toDate };

    // Date range + optional project and slot: the report is where previous days
    // and earlier slots are looked at and downloaded.
    const rowQuery = { work_date: range };
    if (projectId) rowQuery.project_id = projectId;
    if (slotCode) rowQuery.slot_code = slotCode;

    const [assignments, attendance, freelancers, slots] = await Promise.all([
      fetchAll(base44.asServiceRole.entities.SlotAssignment, rowQuery, 60),
      fetchAll(base44.asServiceRole.entities.SlotAttendance, rowQuery, 60),
      fetchAll(base44.asServiceRole.entities.AlignmentFreelancer, {}, 30),
      fetchAll(base44.asServiceRole.entities.WorkSlot, { work_date: range }, 20),
    ]);

    const slotNames = new Map();
    slots.forEach((slot) => {
      slotNames.set(`${slot.project_id}|${slot.work_date}|${slot.slot_code}`, slot.slot_name || '');
    });
    const nameOfSlot = (row) =>
      row.slot_name || slotNames.get(`${row.project_id}|${row.work_date}|${row.slot_code}`) || '';

    const profileMap = new Map();
    freelancers.forEach((f) => {
      if (f.freelancer_id) profileMap.set(f.freelancer_id, f);
      if (f.email) profileMap.set(f.email, f);
    });
    const nameOf = (id) => profileMap.get(id)?.full_name || id || '';

    // Filter lists come from the slots of the range, so picking one project or
    // slot never empties the other dropdowns.
    const projects = [
      ...new Set([...slots.map((s) => s.project_id), ...assignments.map((r) => r.project_id)].filter(Boolean)),
    ].sort();
    const slotCodes = [...new Set(slots.map((s) => s.slot_code).filter(Boolean))].sort();

    const scopedAssignments = assignments;
    const scopedAttendance = attendance;

    const markMap = new Map(scopedAttendance.map((row) => [row.record_key, row]));
    const assignmentKeys = new Set(scopedAssignments.map((row) => row.record_key));

    const groups = new Map();
    const ensure = (id) => {
      if (!groups.has(id)) {
        const profile = profileMap.get(id) || {};
        groups.set(id, {
          freelancer_id: id,
          freelancer_name: profile.full_name || id,
          freelancer_email: profile.email || (id.includes('@') ? id : ''),
          projects: new Set(),
          supervisors: new Set(),
          aligned: 0,
          marked: 0,
          present: 0,
          absent: 0,
          half_day: 0,
          not_marked: 0,
        });
      }
      return groups.get(id);
    };

    const istStamp = (iso) => {
      if (!iso) return '';
      const date = new Date(iso);
      if (Number.isNaN(date.getTime())) return '';
      return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Kolkata',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(date);
    };

    const details = [];

    const addDetail = (row, mark) => {
      if (mode !== 'details') return;
      const profile = profileMap.get(row.freelancer_id) || {};
      const supervisorId = row.supervisor_id || mark?.supervisor_id || mark?.supervisor_email || '';
      const freelancerId = row.freelancer_id || '';
      const freelancerEmail =
        mark?.freelancer_email || profile.email || (freelancerId.includes('@') ? freelancerId : '');
      details.push({
        Date: row.work_date || '',
        Project: row.project_id || '',
        Slot_Code: row.slot_code || '',
        Slot_Name: nameOfSlot(row) || mark?.slot_name || '',
        Freelancer_ID: row.freelancer_id || '',
        Freelancer_Name: mark?.freelancer_name || profile.full_name || row.freelancer_id || '',
        Freelancer_Email: freelancerEmail,
        Supervisor_ID: supervisorId,
        Supervisor_Name: nameOf(supervisorId),
        Status: mark?.status || 'not_marked',
        Marked_By: mark?.marked_by || '',
        Marked_At: istStamp(mark?.marked_at),
        Notes: mark?.notes || '',
      });
    };

    scopedAssignments.forEach((row) => {
      const group = ensure(row.freelancer_id || 'unknown');
      if (row.project_id) group.projects.add(row.project_id);
      if (row.supervisor_id) group.supervisors.add(nameOf(row.supervisor_id));
      group.aligned += 1;

      const mark = markMap.get(row.record_key);
      if (mark && ['present', 'absent', 'half_day'].includes(mark.status)) {
        group.marked += 1;
        group[mark.status] += 1;
      } else {
        group.not_marked += 1;
      }
      addDetail(row, mark);
    });

    // Attendance marked without a matching alignment row still belongs in the report.
    scopedAttendance.forEach((mark) => {
      if (assignmentKeys.has(mark.record_key)) return;
      const group = ensure(mark.freelancer_id || mark.freelancer_email || 'unknown');
      if (mark.project_id) group.projects.add(mark.project_id);
      const supervisorId = mark.supervisor_id || mark.supervisor_email || '';
      if (supervisorId) group.supervisors.add(nameOf(supervisorId));
      group.marked += 1;
      if (group[mark.status] !== undefined) group[mark.status] += 1;
      addDetail(
        { ...mark, supervisor_id: supervisorId },
        mark
      );
    });

    const summary = [...groups.values()]
      .map((group) => {
        const basis = group.aligned || group.marked;
        return {
          freelancer_id: group.freelancer_id,
          freelancer_name: group.freelancer_name,
          freelancer_email: group.freelancer_email,
          projects: [...group.projects],
          supervisors: [...group.supervisors].filter(Boolean),
          aligned: group.aligned,
          marked: group.marked,
          present: group.present,
          absent: group.absent,
          half_day: group.half_day,
          not_marked: group.not_marked,
          attendance_percent: basis ? Math.round((group.marked / basis) * 1000) / 10 : 0,
        };
      })
      .sort((a, b) => a.freelancer_name.localeCompare(b.freelancer_name));

    const totals = summary.reduce(
      (acc, row) => ({
        freelancers: acc.freelancers + 1,
        aligned: acc.aligned + row.aligned,
        marked: acc.marked + row.marked,
        present: acc.present + row.present,
        absent: acc.absent + row.absent,
        half_day: acc.half_day + row.half_day,
        not_marked: acc.not_marked + row.not_marked,
      }),
      { freelancers: 0, aligned: 0, marked: 0, present: 0, absent: 0, half_day: 0, not_marked: 0 }
    );

    details.sort(
      (a, b) =>
        a.Date.localeCompare(b.Date) ||
        a.Freelancer_Name.localeCompare(b.Freelancer_Name) ||
        a.Slot_Code.localeCompare(b.Slot_Code)
    );

    return Response.json({
      from_date: fromDate,
      to_date: toDate,
      mode,
      projects,
      slot_codes: slotCodes,
      summary,
      totals,
      details: mode === 'details' ? details : undefined,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}