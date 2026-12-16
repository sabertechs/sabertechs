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

// All project-console entity_list reads pass through this lightweight queue.
// It deduplicates identical in-flight reads and spaces requests so several tabs
// cannot burst hundreds of list calls at Base44 at the same time.
const MIN_LIST_REQUEST_GAP_MS = 500;
let listQueue = Promise.resolve();
let lastListRequestAt = 0;
const inFlightLists = new Map();

const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));

async function executeList(payload) {
  const elapsed = Date.now() - lastListRequestAt;
  if (elapsed < MIN_LIST_REQUEST_GAP_MS) {
    await wait(MIN_LIST_REQUEST_GAP_MS - elapsed);
  }
  lastListRequestAt = Date.now();

  try {
    const res = await base44.functions.invoke('manageRecord', { action: 'list', ...payload });
    if (res?.data?.error) throw new Error(res.data.error);
    const data = res?.data?.data;
    if (Array.isArray(data)) return data;
    return data?.items || [];
  } catch (error) {
    const backendMsg = error?.response?.data?.error
      || error?.response?.data?.message
      || error?.data?.error
      || error?.message;
    const isRateLimited = error?.response?.status === 429
      || /rate limit exceeded/i.test(String(backendMsg || ''));

    if (isRateLimited) {
      const retryMatch = String(backendMsg || '').match(/retry after\\s+(\\d+)/i);
      const retryMs = retryMatch ? (Number(retryMatch[1]) + 1) * 1000 : 5000;
      await wait(retryMs);
      lastListRequestAt = Date.now();
      const retry = await base44.functions.invoke('manageRecord', { action: 'list', ...payload });
      if (retry?.data?.error) throw new Error(retry.data.error);
      const retryData = retry?.data?.data;
      return Array.isArray(retryData) ? retryData : (retryData?.items || []);
    }

    if (backendMsg && backendMsg !== error?.message) throw new Error(backendMsg);
    throw error;
  }
}

function callList(payload) {
  const key = JSON.stringify(payload);
  if (inFlightLists.has(key)) return inFlightLists.get(key);

  const request = listQueue.then(() => executeList(payload));
  // Keep the queue alive after a failed request; the caller still receives the error.
  listQueue = request.catch(() => undefined);
  inFlightLists.set(key, request);
  request.finally(() => inFlightLists.delete(key)).catch(() => undefined);
  return request;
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