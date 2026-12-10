import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { fetchAll } from '../../shared/supervisor.ts';

// Management designations allowed to save a standard alignment import.
const ALLOWED_DESIGNATIONS = ['admin', 'hr head', 'senior manager', 'assistant manager'];
const CHUNK = 200;

/**
 * Saves a confirmed standard alignment import on behalf of an authorised
 * manager. Freelancers, supervisors, availability and assignments are created
 * only when their record_key does not exist yet. Work slots, attendance and
 * project login mappings are upserted (a corrected re-import updates them).
 */
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const designation = String(user?.data?.designation || '').trim().toLowerCase();
    const isPlatformAdmin = String(user?.role || '').trim().toLowerCase() === 'admin';
    if (!isPlatformAdmin && !ALLOWED_DESIGNATIONS.includes(designation)) {
      return Response.json(
        { error: 'You do not have permission to import alignment data. Ask an Admin, HR Head, Senior Manager or Assistant Manager.' },
        { status: 403 }
      );
    }

    const payload = await req.json().catch(() => ({}));

    const createMissing = async (entity, records = []) => {
      if (!records.length) return { created: 0, skipped: 0 };
      const keys = [...new Set(records.map((rec) => rec.record_key).filter(Boolean))];
      const existing = keys.length ? await fetchAll(entity, { record_key: { $in: keys } }) : [];
      const existingKeys = new Set(existing.map((row) => row.record_key));
      const fresh = records.filter((rec) => !existingKeys.has(rec.record_key));
      for (let i = 0; i < fresh.length; i += CHUNK) {
        await entity.bulkCreate(fresh.slice(i, i + CHUNK));
      }
      return { created: fresh.length, skipped: records.length - fresh.length };
    };

    const upsert = async (entity, records = []) => {
      if (!records.length) return { created: 0, updated: 0 };
      const keys = [...new Set(records.map((rec) => rec.record_key).filter(Boolean))];
      const existing = keys.length ? await fetchAll(entity, { record_key: { $in: keys } }) : [];
      const byKey = new Map(existing.map((row) => [row.record_key, row]));

      const toCreate = [];
      const toUpdate = [];
      records.forEach((rec) => {
        const match = byKey.get(rec.record_key);
        if (match) toUpdate.push({ id: match.id, ...rec });
        else toCreate.push(rec);
      });

      for (let i = 0; i < toUpdate.length; i += CHUNK) {
        await entity.bulkUpdate(toUpdate.slice(i, i + CHUNK));
      }
      for (let i = 0; i < toCreate.length; i += CHUNK) {
        await entity.bulkCreate(toCreate.slice(i, i + CHUNK));
      }
      return { created: toCreate.length, updated: toUpdate.length };
    };

    const entities = base44.asServiceRole.entities;

    // An assignment is identified by project + date + slot + freelancer, so a
    // re-import reconciles exactly that row: the supervisor, SME and other
    // mapping details of its own slot are corrected, and rows of any other slot
    // are never touched. Locked assignments are left as they are.
    const MAPPING_FIELDS = [
      'supervisor_id',
      'sme_name',
      'sme_email',
      'project_login_id',
      'replacement_for_email',
      'notes',
      'work_mode',
      'centre_id',
    ];

    const saveAssignments = async (records = []) => {
      if (!records.length) return { created: 0, skipped: 0, updated: 0, locked: 0 };
      const keys = [...new Set(records.map((rec) => rec.record_key).filter(Boolean))];
      const existing = keys.length
        ? await fetchAll(entities.SlotAssignment, { record_key: { $in: keys } })
        : [];
      const byKey = new Map(existing.map((row) => [row.record_key, row]));
      const toCreate = [];
      const toUpdate = [];
      let locked = 0;
      records.forEach((rec) => {
        const match = byKey.get(rec.record_key);
        if (!match) {
          toCreate.push(rec);
          return;
        }
        if (match.lock_assignment) {
          locked += 1;
          return;
        }
        const patch = { id: match.id };
        let changed = false;
        MAPPING_FIELDS.forEach((field) => {
          const next = rec[field];
          if (next === undefined || next === null || next === '') return;
          if (String(match[field] ?? '') !== String(next)) {
            patch[field] = next;
            changed = true;
          }
        });
        if (changed) toUpdate.push(patch);
      });
      for (let i = 0; i < toUpdate.length; i += CHUNK) {
        await entities.SlotAssignment.bulkUpdate(toUpdate.slice(i, i + CHUNK));
      }
      for (let i = 0; i < toCreate.length; i += CHUNK) {
        await entities.SlotAssignment.bulkCreate(toCreate.slice(i, i + CHUNK));
      }
      return {
        created: toCreate.length,
        skipped: records.length - toCreate.length - toUpdate.length - locked,
        updated: toUpdate.length,
        locked,
      };
    };

    const result = {
      AlignmentFreelancer: await createMissing(entities.AlignmentFreelancer, payload.freelancers),
      // Slots are upserted so a corrected re-import fixes slot timings.
      WorkSlot: await upsert(entities.WorkSlot, payload.slots),
      SlotSupervisor: await createMissing(entities.SlotSupervisor, payload.supervisors),
      SlotAvailability: await createMissing(entities.SlotAvailability, payload.availability),
      SlotAssignment: await saveAssignments(payload.assignments),
      SlotAttendance: await upsert(entities.SlotAttendance, payload.attendance),
      FreelancerLoginMapping: await upsert(entities.FreelancerLoginMapping, payload.mappings),
    };

    return Response.json(result);
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}