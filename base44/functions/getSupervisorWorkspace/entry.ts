import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { fetchAll, istToday, resolveSupervisor } from '../../shared/supervisor.ts';
import { isWorkspaceSme, smeKeys, smeNameMatcher } from '../../shared/workspaceAccess.ts';

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const date = body.date || istToday();

    const isSme = isWorkspaceSme(user);
    const supervisor = await resolveSupervisor(base44, user);
    const identityId = supervisor?.freelancer_id || user.email;

    if (!supervisor && !isSme) {
      return Response.json({
        date,
        supervisor: null,
        slots: [],
        active_slot_key: null,
        pending_slots: [],
        stats: { total: 0, marked: 0, present: 0, absent: 0 },
      });
    }

    const mine = await fetchAll(base44.asServiceRole.entities.SlotAssignment, {
      work_date: date,
      supervisor_id: identityId,
    });

    // An SME also sees the freelancers aligned to them as SME, not just the ones
    // they supervise.
    let assignments = mine;
    if (isSme) {
      const matchesSme = smeNameMatcher(user, supervisor);
      const seen = new Set(mine.map((row) => row.record_key));
      const email = String(user?.email || '').trim().toLowerCase();
      const keys = smeKeys(user, supervisor);
      // The workbook writes short names ("Yoginder"), so also match the first
      // word of each key. Names are stored with mixed case, so match them
      // case-insensitively instead of pulling the whole day's sheet.
      const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const nameValues = [...new Set([...keys, ...keys.map((key) => key.split(' ')[0])])];

      const [byEmail, byName] = await Promise.all([
        email
          ? fetchAll(base44.asServiceRole.entities.SlotAssignment, { work_date: date, sme_email: email })
          : [],
        nameValues.length
          ? fetchAll(base44.asServiceRole.entities.SlotAssignment, {
              work_date: date,
              $or: nameValues.map((value) => ({
                sme_name: { $regex: `^${escapeRegex(value)}`, $options: 'i' },
              })),
            })
          : [],
      ]);

      const extra = new Map();
      [...byEmail, ...byName].forEach((row) => {
        const isMineByEmail = email && String(row.sme_email || '').toLowerCase() === email;
        if (!seen.has(row.record_key) && (isMineByEmail || matchesSme(row.sme_name))) {
          extra.set(row.record_key, row);
        }
      });
      assignments = [...mine, ...extra.values()];
    }

    const markKeys = [
      ...new Set(
        assignments.map((row) => `${row.project_id}|${date}|${row.slot_code}|${row.freelancer_id}`)
      ),
    ];

    const [slots, marks, centres] = await Promise.all([
      fetchAll(base44.asServiceRole.entities.WorkSlot, { work_date: date }),
      isSme
        ? markKeys.length
          ? fetchAll(base44.asServiceRole.entities.SlotAttendance, { record_key: { $in: markKeys } })
          : []
        : fetchAll(base44.asServiceRole.entities.SlotAttendance, {
            work_date: date,
            supervisor_id: identityId,
          }),
      fetchAll(base44.asServiceRole.entities.CentreMaster, {}),
    ]);

    const freelancerIds = [...new Set(assignments.map((a) => a.freelancer_id).filter(Boolean))];
    const projectIds = [...new Set(assignments.map((a) => a.project_id).filter(Boolean))];

    const freelancers = freelancerIds.length
      ? await fetchAll(base44.asServiceRole.entities.AlignmentFreelancer, {
          freelancer_id: { $in: freelancerIds },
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
    const freelancerMap = new Map(freelancers.map((f) => [f.freelancer_id, f]));
    const centreMap = new Map(centres.map((c) => [c.centre_id, c.centre_name]));
    const slotMap = new Map(slots.map((s) => [`${s.project_id}|${s.slot_code}`, s]));
    const markMap = new Map(marks.map((m) => [m.record_key, m]));

    const grouped = new Map();
    assignments.forEach((assignment) => {
      const slotKey = `${assignment.project_id}|${assignment.slot_code}`;
      if (!grouped.has(slotKey)) {
        const workSlot = slotMap.get(slotKey) || {};
        grouped.set(slotKey, {
          project_id: assignment.project_id,
          project_name: projectMap.get(assignment.project_id) || assignment.project_id,
          slot_code: assignment.slot_code,
          slot_name: workSlot.slot_name || assignment.slot_code,
          start_time: workSlot.start_time || '',
          end_time: workSlot.end_time || '',
          work_mode: workSlot.work_mode || assignment.work_mode || '',
          freelancers: [],
        });
      }

      const recordKey = `${assignment.project_id}|${date}|${assignment.slot_code}|${assignment.freelancer_id}`;
      const mark = markMap.get(recordKey);
      const freelancer = freelancerMap.get(assignment.freelancer_id) || {};

      grouped.get(slotKey).freelancers.push({
        freelancer_id: assignment.freelancer_id,
        full_name: freelancer.full_name || assignment.freelancer_id,
        mobile: freelancer.mobile || '',
        work_mode: assignment.work_mode || freelancer.work_type || '',
        centre_id: assignment.centre_id || '',
        centre_name: assignment.centre_id ? centreMap.get(assignment.centre_id) || assignment.centre_id : '',
        status: mark?.status || null,
        marked_at: mark?.marked_at || null,
      });
    });

    const slotList = [...grouped.values()].sort((x, y) =>
      (x.start_time || '').localeCompare(y.start_time || '')
    );
    slotList.forEach((slot) =>
      slot.freelancers.sort((x, y) => x.full_name.localeCompare(y.full_name))
    );

    const today = istToday();
    const nowTime = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date());

    // Slot rollover: a slot is past once its end time has passed, live while it
    // is running, and upcoming before it starts.
    slotList.forEach((slot) => {
      slot.pending = slot.freelancers.filter((f) => !f.status).length;
      const started = !!slot.start_time && slot.start_time <= nowTime;
      const ended = !!slot.end_time && slot.end_time <= nowTime;
      if (date < today || (date === today && ended)) slot.state = 'past';
      else if (date === today && started) slot.state = 'live';
      else slot.state = 'upcoming';
    });

    const activeSlot =
      slotList.find((s) => s.state === 'live') ||
      slotList.find((s) => s.state === 'upcoming') ||
      null;

    const pendingSlots = slotList
      .filter((s) => s.state === 'past' && s.pending > 0)
      .map((s) => ({
        project_id: s.project_id,
        slot_code: s.slot_code,
        slot_name: s.slot_name,
        start_time: s.start_time,
        end_time: s.end_time,
        pending: s.pending,
      }));

    const everyone = slotList.flatMap((slot) => slot.freelancers);

    return Response.json({
      date,
      supervisor: {
        freelancer_id: identityId,
        full_name: supervisor?.full_name || user.full_name || user.email,
        email: supervisor?.email || user.email,
      },
      slots: slotList,
      active_slot_key: activeSlot ? `${activeSlot.project_id}|${activeSlot.slot_code}` : null,
      pending_slots: pendingSlots,
      stats: {
        total: everyone.length,
        marked: everyone.filter((f) => f.status).length,
        present: everyone.filter((f) => f.status === 'present').length,
        absent: everyone.filter((f) => f.status === 'absent').length,
      },
    });
  } catch (error) {
    console.error('getSupervisorWorkspace failed:', error?.message || error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}