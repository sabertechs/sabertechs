/**
 * Shared User.data ↔ Employee permission sync logic.
 *
 * User.data holds the THREE permission-driving fields that backend RLS and
 * frontend can() checks read: designation, employment_type, department.
 * The Employee entity is the source of truth for these fields. This module
 * keeps them in sync.
 *
 * Used by:
 * - syncUserPermissions function (entity trigger + auth trigger)
 * - reconcileUserPermissions function (daily safety-net scan)
 */

/**
 * Extracts the three permission-driving fields from an Employee record.
 */
export function getEmployeePermissionData(emp, permissionRows = []) {
  const designation = emp.designation || null;
  const employmentType = emp.employment_type || null;
  const hierarchy = [
    { name: "Employee", level: 1 },
    { name: "Assistant Manager", level: 2 },
    { name: "Team Lead", level: 3 },
    { name: "Senior Manager", level: 4 },
    { name: "HR Head", level: 5 },
  ];
  const level = hierarchy.find(x => x.name.toLowerCase() === designation?.toLowerCase())?.level;
  const permissions = level
    ? permissionRows.filter(row => hierarchy.some(h => h.level <= level && h.name.toLowerCase() === row.designation_name?.toLowerCase())).flatMap(row => row.permissions || [])
    : permissionRows.find(row => row.designation_name?.toLowerCase() === designation?.toLowerCase())?.permissions || [];
  const projectAdminAccess = employmentType !== "contractual" && permissions.some(key =>
    ["projects.view", "projects.create", "projects.edit", "projects.delete", "projects.analytics"].includes(key)
  );
  return {
    designation,
    employment_type: employmentType,
    department: emp.department || null,
    // Freelancers are explicitly excluded even if a stale Employee designation
    // accidentally carries Team Lead or another management permission.
    project_admin_access: !!projectAdminAccess,
  };
}

/**
 * Returns true if the User.data permission fields differ from the Employee's.
 * Normalizes null/undefined to '' so a null-vs-empty mismatch doesn't trigger
 * a needless write.
 */
export function needsSync(userData, empData) {
  const cur = userData || {};
  return (
    (cur.designation || "") !== (empData.designation || "") ||
    (cur.employment_type || "") !== (empData.employment_type || "") ||
    (cur.department || "") !== (empData.department || "") ||
    (cur.project_admin_access === true) !== (empData.project_admin_access === true)
  );
}

/**
 * Syncs a single employee's permission data to their matching platform User.
 * Idempotent — only writes when there's an actual mismatch.
 *
 * Returns a status object; never throws on "no user" or "no employee" —
 * those are expected states (user hasn't registered yet, or employee record
 * not yet created).
 */
export async function syncUserFromEmployee(base44, email) {
  const normalizedEmail = email?.toString().trim().toLowerCase();
  if (!normalizedEmail) return { error: "Missing email" };

  // Find the Employee record (source of truth)
  const employees = await base44.asServiceRole.entities.Employee.filter({
    email: normalizedEmail,
  });
  if (employees.length === 0) {
    return { message: "No employee record found", email: normalizedEmail };
  }
  const permissionRows = await base44.asServiceRole.entities.DesignationPermission.list("display_order");
  const empData = getEmployeePermissionData(employees[0], permissionRows);

  // Find the platform User
  const users = await base44.asServiceRole.entities.User.filter({
    email: normalizedEmail,
  });
  if (users.length === 0) {
    // User hasn't registered yet — the auth trigger will sync when they do
    return { message: "No platform user yet, will sync on registration", email: normalizedEmail };
  }
  const user = users[0];

  // Skip if already in sync
  if (!needsSync(user.data, empData)) {
    return { message: "Already in sync", email: normalizedEmail };
  }

  // Sync — preserve all other User.data fields
  const newData = { ...(user.data || {}), ...empData };
  await base44.asServiceRole.entities.User.update(user.id, { data: newData });

  return { success: true, email: normalizedEmail, synced: empData };
}