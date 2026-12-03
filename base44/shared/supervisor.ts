/**
 * Shared helpers for the supervisor workspace: identity resolution and
 * paginated reads. Used by getSupervisorWorkspace, manageSlotAttendance and
 * getSupervisorOtp so the supervisor identity logic lives in one place.
 */

export function istToday() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
}

export async function fetchAll(entity, query, maxPages = 10) {
  const rows = [];
  let cursor;
  for (let page = 0; page < maxPages; page += 1) {
    const result = await entity.filter(query, cursor ? { limit: 200, cursor } : { limit: 200 });
    rows.push(...(result?.items || []));
    if (!result?.has_more || !result?.next_cursor) break;
    cursor = result.next_cursor;
  }
  return rows;
}

/**
 * Maps the signed-in user to their AlignmentFreelancer record (supervisors are
 * freelancers, referenced by Freelancer_ID). Returns null when the user has no
 * alignment record.
 */
export async function resolveSupervisor(base44, user) {
  const email = (user?.email || '').toLowerCase();
  if (!email) return null;

  const exact = await base44.asServiceRole.entities.AlignmentFreelancer.filter({ email: user.email });
  if (exact?.length) return exact[0];

  const all = await fetchAll(base44.asServiceRole.entities.AlignmentFreelancer, {});
  return all.find((row) => (row.email || '').toLowerCase() === email) || null;
}