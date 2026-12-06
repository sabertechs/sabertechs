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
        note: null,
        current_slot: null,
        stats: { aligned: 0, present: 0, absent: 0, not_marked: 0, supervisors: 0 },
      });
    }

    const matches = smeNameMatcher(user, supervisor);

    // The slots of the day decide the live scope, so only the current slot's
    // alignments are read instead of the whole day (a day can hold thousands).
    const slots = await fetchAll(base44.asServiceRole.entities.WorkSlot, { work_date: date });

    const isToday = date === istToday();
    const nowTime = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date());

    let slotCodes: string[] | null = null;
    let currentSlot = null;
    let note = null;
    if (isToday) {
      const running = slots.filter(
        (slot) => slot.start_time && slot.end_time && slot.start_time <= nowTime && nowTime < slot.end_time
      );
      let scope = running;
      if (running.length === 0) {
        // Nothing running: keep the latest slot that has started, so marking
        // stays possible right after a slot ends.
        const started = slots.filter((slot) => slot.start_time && slot.start_time <= nowTime);
        const latestStart = started.reduce((acc, slot) => (slot.start_time > acc ? slot.start_time : acc), '');
        scope = latestStart ? started.filter((slot) => slot.start_time === latestStart) : [];
      }
      slotCodes = [...new Set(scope.map((slot) => slot.slot_code).filter(Boolean))];
      if (scope.length > 0) {
        const slot = scope[0];
        currentSlot = {
          slot_code: slot.slot_code,
          slot_name: slot.slot_name,
          start_time: slot.start_time,
          end_time: slot.end_time,
        };
        const label = [slot.slot_code, slot.slot_name].filter(Boolean).join(' ');
        note =
          running.length > 0
            ? `Current slot: ${label} (${slot.start_time}–${slot.end_time})`
            : `Latest slot today: ${label} (${slot.start_time}–${slot.end_time})`;
      } else {
        note = 'No slot has started yet today.';
      }
    }

    const scopeFilter = slotCodes
      ? { work_date: date, slot_code: { $in: slotCodes } }
      : { work_date: date };
    const hasScope = !slotCodes || slotCodes.length > 0;

    const [dayAssignments, marks] = hasScope
      ? await Promise.all([
          fetchAll(base44.asServiceRole.entities.SlotAssignment, scopeFilter, 40),
          fetchAll(base44.asServiceRole.entities.SupervisorAttendance, scopeFilter),
        ])
      : [[], []];

    const mine = isAdmin ? dayAssignments : dayAssignments.filter((row) => matches(row.sme_name));

    const supervisorIds = [...new Set(mine.map((row) => row.supervisor_id).filter(Boolean))];
    const projectIds = [...new Set(mine.map((row) => row.project_id).filter(Boolean))];

    // Proctor (freelancer) attendance marked by these supervisors in the same
    // scope, so each supervisor row can show present / absent / not marked.
    const proctorMarks = supervisorIds.length
      ? await fetchAll(
          base44.asServiceRole.entities.SlotAttendance,
          { ...scopeFilter, supervisor_id: { $in: supervisorIds } },
          40
        )
      : [];

    const proctorMap = new Map();
    proctorMarks.forEach((mark) => {
      const key = `${mark.project_id}|${mark.slot_code}|${mark.supervisor_id || ''}`;
      const entry = proctorMap.get(key) || { present: 0, absent: 0, half_day: 0 };
      if (mark.status === 'absent') entry.absent += 1;
      else if (mark.status === 'half_day') entry.half_day += 1;
      else entry.present += 1;
      proctorMap.set(key, entry);
    });

    const supervisorProfiles = supervisorIds.length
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

    const supervisorMap = new Map(supervisorProfiles.map((s) => [s.freelancer_id, s]));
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

    grouped.forEach((row) => {
      const marks = proctorMap.get(`${row.project_id}|${row.slot_code}|${row.supervisor_id}`) || {
        present: 0,
        absent: 0,
        half_day: 0,
      };
      row.proctor_present = marks.present;
      row.proctor_absent = marks.absent;
      row.proctor_half_day = marks.half_day;
      row.proctor_not_marked = Math.max(
        0,
        row.freelancer_count - marks.present - marks.absent - marks.half_day
      );
    });

    const rows = [...grouped.values()].sort(
      (x, y) =>
        (x.start_time || '').localeCompare(y.start_time || '') ||
        x.supervisor_name.localeCompare(y.supervisor_name)
    );

    // Supervisor-wise proctor breakup: proctors aligned to the supervisor, and
    // how many of them the supervisor marked present / absent / half day, plus
    // the ones still unmarked.
    const bySupervisor = new Map();
    rows.forEach((row) => {
      const key = row.supervisor_id || row.supervisor_name;
      if (!bySupervisor.has(key)) {
        bySupervisor.set(key, {
          supervisor_id: row.supervisor_id,
          supervisor_name: row.supervisor_name,
          supervisor_email: row.supervisor_email,
          aligned: 0,
          present: 0,
          absent: 0,
          half_day: 0,
          not_marked: 0,
          present_percent: 0,
          slots: [],
        });
      }
      const entry = bySupervisor.get(key);
      entry.aligned += row.freelancer_count || 0;
      entry.present += row.proctor_present || 0;
      entry.absent += row.proctor_absent || 0;
      entry.half_day += row.proctor_half_day || 0;
      entry.not_marked += row.proctor_not_marked || 0;
      entry.slots.push({
        project_id: row.project_id,
        project_name: row.project_name,
        slot_code: row.slot_code,
        slot_name: row.slot_name,
        status: row.status,
      });
    });

    const supervisorRows = [...bySupervisor.values()]
      .map((entry) => ({
        ...entry,
        present_percent: entry.aligned
          ? Math.round((entry.present / entry.aligned) * 1000) / 10
          : 0,
      }))
      .sort((x, y) => x.supervisor_name.localeCompare(y.supervisor_name));

    const stats = supervisorRows.reduce(
      (acc, entry) => ({
        aligned: acc.aligned + entry.aligned,
        present: acc.present + entry.present,
        absent: acc.absent + entry.absent,
        half_day: acc.half_day + entry.half_day,
        not_marked: acc.not_marked + entry.not_marked,
        supervisors: acc.supervisors,
      }),
      { aligned: 0, present: 0, absent: 0, half_day: 0, not_marked: 0, supervisors: supervisorRows.length }
    );

    return Response.json({
      authorized: true,
      date,
      sme_name: smeName,
      note,
      current_slot: currentSlot,
      supervisors: supervisorRows,
      stats,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}