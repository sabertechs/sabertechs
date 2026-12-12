/**
 * Authorized entity reads.
 *
 * The project entities (applications, groups, tasks, responses) are gated by
 * row-level rules that cannot express "this designation manages projects", so a
 * direct SDK read returns only the caller's own records for managers. Reads for
 * the project console therefore go through the `manageRecord` backend function,
 * which checks the caller's Designation Access permission and then reads with
 * the service role — exactly like the writes in `entityMutations`.
 *
 * Usage:
 *   await listEntities('ProjectTask', { project_id: id });
 *   await listAllEntities('TaskResponse', { project_id: id }, '-created_date');
 */

import { base44 } from '@/api/base44Client';

async function callList(payload) {
  try {
    const res = await base44.functions.invoke('manageRecord', { action: 'list', ...payload });
    if (res?.data?.error) throw new Error(res.data.error);
    const data = res?.data?.data;
    if (Array.isArray(data)) return data;
    return data?.items || [];
  } catch (error) {
    const backendMsg = error?.response?.data?.error
      || error?.response?.data?.message
      || error?.data?.error;
    if (backendMsg) throw new Error(backendMsg);
    throw error;
  }
}

export function listEntities(entity, filter = {}, sort, limit, skip) {
  return callList({ entity, filter, sort, limit, skip });
}

// Reads every page of a filtered set — project task/response sets routinely
// exceed one page of 1000.
export async function listAllEntities(entity, filter = {}, sort = 'created_date', pageSize = 1000) {
  const all = [];
  let skip = 0;
  while (true) {
    const batch = await listEntities(entity, filter, sort, pageSize, skip);
    all.push(...batch);
    if (batch.length < pageSize) break;
    skip += pageSize;
  }
  return all;
}