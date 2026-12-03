import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { fetchAll } from '../../shared/supervisor.ts';

const ALLOWED_DESIGNATIONS = ['Admin', 'HR Head', 'Senior Manager', 'Assistant Manager'];
const CHUNK = 200;

/**
 * Writes the parts of a standard alignment import that the client cannot write
 * directly (slot attendance and project login mappings). Records are upserted
 * by record_key so re-uploads never duplicate.
 */
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const designation = user?.data?.designation || '';
    if (!ALLOWED_DESIGNATIONS.includes(designation)) {
      return Response.json({ error: 'You are not allowed to import alignment data' }, { status: 403 });
    }

    const { attendance = [], mappings = [] } = await req.json().catch(() => ({}));

    const upsert = async (entity, records) => {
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

    const attendanceResult = await upsert(base44.asServiceRole.entities.SlotAttendance, attendance);
    const mappingResult = await upsert(base44.asServiceRole.entities.FreelancerLoginMapping, mappings);

    return Response.json({ attendance: attendanceResult, mappings: mappingResult });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}