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
  const email = String(user?.email || '').trim();
  if (!email) return null;
  const lower = email.toLowerCase();

  // Targeted lookups only: scanning the whole freelancer master on every page
  // load and every workspace refresh burned through the shared read budget and
  // made the workspace fail intermittently.
  const queries = [{ email }, { email: lower }, { freelancer_id: email }, { freelancer_id: lower }];
  for (const query of queries) {
    const rows = await base44.asServiceRole.entities.AlignmentFreelancer.filter(query, '-created_date', 1);
    if (rows?.length) return rows[0];
  }
  return null;
}