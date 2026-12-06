/**
 * Named SMEs who may use the Supervisor Workspace even though they are not in
 * the admin-selected SlotSupervisor master list. They see and mark attendance
 * for the freelancers aligned to them as SME.
 */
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
export function smeNameMatcher(user, supervisor) {
  const keys = [];
  const add = (value) => {
    const key = String(value || '').trim().toLowerCase();
    if (key && !keys.includes(key)) keys.push(key);
  };
  add(supervisor?.full_name);
  add(user?.full_name);
  add((supervisor?.email || '').split('@')[0]);
  add((user?.email || '').split('@')[0]);

  return (smeName) => {
    const name = String(smeName || '').trim().toLowerCase();
    if (!name) return false;
    return keys.some(
      (key) => key === name || key.startsWith(`${name} `) || name.startsWith(`${key} `)
    );
  };
}