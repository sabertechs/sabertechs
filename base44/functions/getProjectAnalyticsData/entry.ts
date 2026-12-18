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

    const body = await req.json().catch(() => ({}));
    const dateFrom = String(body.dateFrom || '').trim();
    const dateTo = String(body.dateTo || '').trim();
    const datePattern = /^\\d{4}-\\d{2}-\\d{2}$/;
    if (!datePattern.test(dateFrom) || !datePattern.test(dateTo) || dateFrom > dateTo) {
      return Response.json({ error: 'Please provide a valid date range.' }, { status: 400 });
    }

    // Retrieve only projects overlapping the requested period.
    const service = base44.asServiceRole.entities;
    const [startsInRange, endsInRange, spansRange] = await Promise.all([
      fetchAll(service.Project, { start_date: { $gte: dateFrom, $lte: dateTo } }, 25),
      fetchAll(service.Project, { end_date: { $gte: dateFrom, $lte: dateTo } }, 25),
      fetchAll(service.Project, { start_date: { $lte: dateFrom }, end_date: { $gte: dateTo } }, 25),
    ]);
    const projectMap = new Map();
    [...startsInRange, ...endsInRange, ...spansRange].forEach(project => projectMap.set(project.id, project));
    const projects = [...projectMap.values()];
    const projectIds = projects.map(project => project.id);

    // Skip dependent reads if no projects match; otherwise scope them to selected projects.
    const [applications, tasks, responses] = projectIds.length ? await Promise.all([
      fetchAll(service.ProjectApplication, { project_id: { $in: projectIds } }, 25),
      fetchAll(service.ProjectTask, { project_id: { $in: projectIds } }, 25),
      fetchAll(service.TaskResponse, { project_id: { $in: projectIds } }, 25),
    ]) : [[], [], []];

    return Response.json({ projects, applications, tasks, responses, canViewSupervisorPerformance, appliedDateFrom: dateFrom, appliedDateTo: dateTo });
  } catch (error) {
    console.error('getProjectAnalyticsData error:', error?.message || error);
    return Response.json({ error: error?.message || String(error) }, { status: 500 });
  }
});
