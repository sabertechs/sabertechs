import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { fetchAll, istToday, resolveSupervisor } from '../../shared/supervisor.ts';
import { isSheetSme, smeNameMatcher } from '../../shared/workspaceAccess.ts';

const EMPTY_STATS = { aligned: 0, present: 0, absent: 0, half_day: 0, not_marked: 0, supervisors: 0 };

/**
 * SME Workspace data: the proctors aligned to the signed-in SME's supervisors
 * for a slot, counted per supervisor (present / absent / half day / not marked).
 *
 * Counts come from server-side aggregates instead of loading every alignment
 * and attendance record of the slot, which keeps the call small and fast.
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
    const profile = await resolveSupervisor(base44, user);
    const authorized = isAdmin || (await isSheetSme(base44, user, profile));
    const smeName = profile?.full_name || user.full_name || user.email;

    const empty = (note, currentSlot) =>
      Response.json({
        authorized: true,
        date,
        sme_name: smeName,
        note,
        current_slot: currentSlot,
        supervisors: [],
        stats: EMPTY_STATS,
      });

    if (!authorized) {
      return Response.json({
        authorized: false,
        date,
        sme_name: smeName,
        rows: [],
        supervisors: [],
        note: null,
        current_slot: null,
        stats: EMPTY_STATS,
      });
    }

    const matches = smeNameMatcher(user, profile);

    // The slots of the day decide the live scope, so only the current slot is read.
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
        return empty(note, currentSlot);
      }
    }

    const scopeFilter = slotCodes
      ? { work_date: date, slot_code: { $in: slotCodes } }
      : { work_date: date };

    // Which SME names in this scope belong to the signed-in SME.
    let smeFilter = scopeFilter;
    if (!isAdmin) {
      // A row belongs to this SME when its SME_Email matches the signed-in
      // account, or (for older workbooks without the email column) when its
      // SME name matches.
      const myEmail = String(user?.email || '').trim().toLowerCase();
      const namesResult = await base44.asServiceRole.entities.SlotAssignment.aggregate({
        query: scopeFilter,
        groupBy: 'sme_name',
      });
      const myNames = (namesResult?.rows || [])
        .map((row) => row.sme_name)
        .filter((name) => name && matches(name));
      const mine: Record<string, any>[] = [];
      if (myEmail) mine.push({ sme_email: myEmail });
      if (myNames.length > 0) mine.push({ sme_name: { $in: myNames } });
      if (mine.length === 0) return empty(note, currentSlot);
      smeFilter = mine.length === 1 ? { ...scopeFilter, ...mine[0] } : { ...scopeFilter, $or: mine };
    }

    // Projects and slots actually aligned in this scope.
    const projectResult = await base44.asServiceRole.entities.SlotAssignment.aggregate({
      query: smeFilter,
      groupBy: 'project_id',
    });
    const projectIds = [...new Set((projectResult?.rows || []).map((row) => row.project_id).filter(Boolean))];
    if (projectIds.length === 0) return empty(note, currentSlot);

    const slotAggregates = await Promise.all(
      projectIds.map((projectId) =>
        base44.asServiceRole.entities.SlotAssignment.aggregate({
          query: { ...smeFilter, project_id: projectId },
          groupBy: 'slot_code',
        })
      )
    );
    const pairs = [];
    projectIds.forEach((projectId, index) => {
      (slotAggregates[index]?.rows || []).forEach((row) => {
        if (row.slot_code) pairs.push({ project_id: projectId, slot_code: row.slot_code });
      });
    });
    if (pairs.length === 0) return empty(note, currentSlot);

    const [alignedAggregates, statusAggregates, supervisorMarks, projectRecords] = await Promise.all([
      Promise.all(
        pairs.map((pair) =>
          base44.asServiceRole.entities.SlotAssignment.aggregate({
            query: { ...smeFilter, project_id: pair.project_id, slot_code: pair.slot_code },
            groupBy: 'supervisor_id',
          })
        )
      ),
      Promise.all(
        ['present', 'absent', 'half_day'].map((status) =>
          base44.asServiceRole.entities.SlotAttendance.aggregate({
            query: { ...scopeFilter, status },
            groupBy: 'supervisor_id',
          })
        )
      ),
      fetchAll(base44.asServiceRole.entities.SupervisorAttendance, scopeFilter),
      Promise.all(projectIds.map((id) => base44.asServiceRole.entities.Project.get(id).catch(() => null))),
    ]);

    const supervisorIds = new Set();
    alignedAggregates.forEach((result) => {
      (result?.rows || []).forEach((row) => row.supervisor_id && supervisorIds.add(row.supervisor_id));
    });
    const supervisorProfiles = supervisorIds.size
      ? await fetchAll(base44.asServiceRole.entities.AlignmentFreelancer, {
          freelancer_id: { $in: [...supervisorIds] },
        })
      : [];

    const supervisorMap = new Map(supervisorProfiles.map((row) => [row.freelancer_id, row]));
    const projectMap = new Map();
    projectRecords.forEach((record) => {
      if (record?.id) projectMap.set(record.id, record.name || record.id);
    });
    const slotNameMap = new Map(
      slots.map((slot) => [`${slot.project_id}|${slot.slot_code}`, slot.slot_name || slot.slot_code])
    );
    const markMap = new Map(
      supervisorMarks.map((mark) => [
        `${mark.project_id}|${mark.slot_code}|${mark.supervisor_id}`,
        mark.status,
      ])
    );

    const statusMap = new Map();
    ['present', 'absent', 'half_day'].forEach((status, index) => {
      (statusAggregates[index]?.rows || []).forEach((row) => {
        if (!row.supervisor_id) return;
        const entry = statusMap.get(row.supervisor_id) || { present: 0, absent: 0, half_day: 0 };
        entry[status] = row.count || 0;
        statusMap.set(row.supervisor_id, entry);
      });
    });

    // Supervisor-wise proctor breakup: proctors aligned to the supervisor, how
    // many they marked present / absent / half day, and the ones still unmarked.
    const bySupervisor = new Map();
    alignedAggregates.forEach((result, index) => {
      const pair = pairs[index];
      (result?.rows || []).forEach((row) => {
        const supervisorId = row.supervisor_id || '';
        if (!bySupervisor.has(supervisorId)) {
          const supervisor = supervisorMap.get(supervisorId) || {};
          bySupervisor.set(supervisorId, {
            supervisor_id: supervisorId,
            supervisor_name: supervisor.full_name || supervisorId || 'Unassigned supervisor',
            supervisor_email: supervisor.email || '',
            aligned: 0,
            present: 0,
            absent: 0,
            half_day: 0,
            not_marked: 0,
            present_percent: 0,
            slots: [],
          });
        }
        const entry = bySupervisor.get(supervisorId);
        entry.aligned += row.count || 0;
        entry.slots.push({
          project_id: pair.project_id,
          project_name: projectMap.get(pair.project_id) || pair.project_id,
          slot_code: pair.slot_code,
          slot_name: slotNameMap.get(`${pair.project_id}|${pair.slot_code}`) || pair.slot_code,
          status: markMap.get(`${pair.project_id}|${pair.slot_code}|${supervisorId}`) || null,
        });
      });
    });

    const supervisorRows = [...bySupervisor.values()]
      .map((entry) => {
        const marks = statusMap.get(entry.supervisor_id) || { present: 0, absent: 0, half_day: 0 };
        const notMarked = Math.max(0, entry.aligned - marks.present - marks.absent - marks.half_day);
        return {
          ...entry,
          present: marks.present,
          absent: marks.absent,
          half_day: marks.half_day,
          not_marked: notMarked,
          present_percent: entry.aligned
            ? Math.round((marks.present / entry.aligned) * 1000) / 10
            : 0,
        };
      })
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
      { ...EMPTY_STATS, supervisors: supervisorRows.length }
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