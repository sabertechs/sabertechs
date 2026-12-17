import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { fetchAll } from '../../shared/supervisor.ts';
import { can } from '../../shared/permissions.ts';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((error) => error?.status === 401 ? null : Promise.reject(error));
    if (!user?.email) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    // Verify Team Lead designation against the authoritative Employee record.
    // This avoids relying on potentially stale User.data or client-side entity RLS.
    const employeeRows = await base44.asServiceRole.entities.Employee.filter({ email: String(user.email).trim() });
    const isTeamLead = employeeRows.some((employee: any) =>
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
      fetchAll(service.Project, {}, 25),
      fetchAll(service.ProjectApplication, {}, 25),
      fetchAll(service.ProjectTask, {}, 25),
      fetchAll(service.TaskResponse, {}, 25),
    ]);

    return Response.json({ projects, applications, tasks, responses });
  } catch (error) {
    console.error('getProjectAnalyticsData error:', error?.message || error);
    return Response.json({ error: error?.message || String(error) }, { status: 500 });
  }
});
