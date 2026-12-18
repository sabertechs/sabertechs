import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { can } from '../../shared/permissions.ts';

// Base44 entity.filter returns an array. Use skip pagination rather than
// expecting an { items, next_cursor } response (which silently dropped data).
async function fetchAllRecords(entity: any, query: Record<string, unknown> = {}, sort = '-created_date') {
  const all: any[] = [];
  const pageSize = 500;
  for (let page = 0; page < 50; page += 1) {
    const batch = await entity.filter(query, sort, pageSize, page * pageSize);
    if (!Array.isArray(batch)) {
      throw new Error('Unexpected response while loading project analytics records.');
    }
    all.push(...batch);
    if (batch.length < pageSize) break;
  }
  return all;
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((error) => error?.status === 401 ? null : Promise.reject(error));
    if (!user?.email) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    // Verify Team Lead designation against the authoritative Employee record.
    // This avoids relying on potentially stale User.data or client-side entity RLS.
    const employeeRows = await base44.asServiceRole.entities.Employee.filter({ email: String(user.email).trim() });
    const isTeamLead = String(user?.data?.designation || '').trim().toLowerCase() === 'team lead'
      || employeeRows.some((employee: any) =>
        String(employee.email || '').trim().toLowerCase() === String(user.email).trim().toLowerCase() &&
        String(employee.status || '').trim().toLowerCase() === 'active' &&
        String(employee.designation || '').trim().toLowerCase() === 'team lead'
      );

    const allowed = user.role === 'admin' || isTeamLead || await can(base44, user, 'projects.analytics') || await can(base44, user, 'projects.view');
    if (!allowed) return Response.json({ error: 'Forbidden' }, { status: 403 });

    // Service-role reads are intentionally confined to this read-only analytics
    // endpoint. No create/update/delete operations are exposed.
    const service = base44.asServiceRole.entities;
    const [projects, applications, tasks, responses] = await Promise.all([
      fetchAllRecords(service.Project),
      fetchAllRecords(service.ProjectApplication),
      fetchAllRecords(service.ProjectTask),
      fetchAllRecords(service.TaskResponse),
    ]);

    return Response.json({ projects, applications, tasks, responses });
  } catch (error) {
    console.error('getProjectAnalyticsData error:', error?.message || error);
    return Response.json({ error: error?.message || String(error) }, { status: 500 });
  }
});
