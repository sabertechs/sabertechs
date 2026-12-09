/**
 * Named SMEs who may use the Supervisor / SME Workspace even though they are
 * not in the admin-selected SlotSupervisor master list. They see and mark
 * attendance for the freelancers and supervisors aligned to them as SME.
 */
import { fetchAll } from './supervisor.ts';

export const WORKSPACE_SME_EMAILS = [
  'alka@sabertechs.com',
  'yoginderkaur4@gmail.com',
  'noor2001jahan01@gmail.com',
  'maimuna1198@gmail.com',
  'mansi1186dean@gmail.com',
  'alka.prasad24@gmail.com',
];

export function isWorkspaceSme(user) {
  const email = (user?.email || '').toLowerCase();
  return !!email && WORKSPACE_SME_EMAILS.includes(email);
}

/**
 * Matches a SlotAssignment.sme_name against the signed-in user. Names in the
 * workbook are written short ("Yoginder", "Mansi grover"), so a full name also
 * matches its leading word.
 */
export function smeKeys(user, supervisor) {
  const keys = [];
  const add = (value) => {
    const key = String(value || '').trim().toLowerCase();
    if (key && !keys.includes(key)) keys.push(key);
  };
  add(supervisor?.full_name);
  add(user?.full_name);
  add((supervisor?.email || '').split('@')[0]);
  add((user?.email || '').split('@')[0]);
  return keys;
}

export function smeNameMatcher(user, supervisor) {
  const keys = smeKeys(user, supervisor);

  return (smeName) => {
    const name = String(smeName || '').trim().toLowerCase();
    if (!name) return false;
    return keys.some(
      (key) => key === name || key.startsWith(`${name} `) || name.startsWith(`${key} `)
    );
  };
}

/**
 * True when the user is allowed to act as an SME: either on the explicit
 * whitelist, or named as the SME of at least one aligned slot in the sheet.
 */
export async function isSheetSme(base44, user, supervisor) {
  if (isWorkspaceSme(user)) return true;

  // The workbook can name the SME by email — that is the strongest match.
  const email = String(user?.email || '').trim().toLowerCase();
  if (email) {
    const byEmail = await base44.asServiceRole.entities.SlotAssignment.filter(
      { sme_email: email },
      '-created_date',
      1
    );
    if ((byEmail || []).length > 0) return true;
  }

  const matches = smeNameMatcher(user, supervisor);

  let names = [];
  try {
    const distinct = await base44.asServiceRole.entities.SlotAssignment.list({ distinct: 'sme_name' });
    names = Array.isArray(distinct?.items) ? distinct.items : [];
  } catch (error) {
    // A distinct scan over a very large sheet can fail; fall back to an exact
    // name lookup instead of failing the whole request.
    const exact = await base44.asServiceRole.entities.SlotAssignment.filter({
      sme_name: { $in: smeKeys(user, supervisor) },
    });
    return (exact || []).some((row) => matches(row.sme_name));
  }
  if (names.length) return names.some((name) => matches(name));

  const assignments = await fetchAll(base44.asServiceRole.entities.SlotAssignment, {});
  return assignments.some((row) => matches(row.sme_name));
}