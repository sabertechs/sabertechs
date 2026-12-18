import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { fetchAll } from '../../shared/supervisor.ts';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((error) => error?.status === 401 ? null : Promise.reject(error));
    if (!user?.email) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    // Verify Team Lead designation against the authoritative Employee record.
    // This avoids relying on potentially stale User.data or client-side entity RLS.
    const employeeRows = await base44.asServiceRole.entities.Employee.filter({ email: String(user.email).trim() });
    const employee = employeeRows.find((row: any) =>
      String(row.email || '').trim().toLowerCase() === String(user.email).trim().toLowerCase() &&
      String(row.status || '').trim().toLowerCase() === 'active'
    );
    const designation = String(user?.data?.designation || employee?.designation || '').trim().toLowerCase();
    const isTeamLead = designation === 'team lead';
    const allowed = user.role === 'admin' || designation === 'admin' || isTeamLead ||
      designation === 'manager' || designation === 'senior manager' || designation === 'hr head';
    if (!allowed) return Response.json({ error: 'Forbidden' }, { status: 403 });

    // The supervisor table is management-only. This flag controls its rendering
    // and local aggregation; Team Leads continue receiving the shared project
    // analytics dataset but do not build or display supervisor-level rankings.
    const canViewSupervisorPerformance = user.role === 'admin' ||
      ['admin', 'manager', 'senior manager', 'hr head'].includes(designation);

    // Service-role reads are intentionally confined to this read-only analytics
    // endpoint. No create/update/delete operations are exposed.
    const service = base44.asServiceRole.entities;
    const [projects, applications, tasks, responses] = await Promise.all([
      fetchAll(service.Project, {}, 50),
      fetchAll(service.ProjectApplication, {}, 50),
      fetchAll(service.ProjectTask, {}, 50),
      fetchAll(service.TaskResponse, {}, 50),
    ]);

    return Response.json({ projects, applications, tasks, responses, canViewSupervisorPerformance });
  } catch (error) {
    console.error('getProjectAnalyticsData error:', error?.message || error);
    return Response.json({ error: error?.message || String(error) }, { status: 500 });
  }
});
