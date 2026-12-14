import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import ExcelJS from 'npm:exceljs@4.4.0';
import { can } from '../../shared/permissions.ts';
import {
  BACKUP_ROOT_FOLDER,
  backupResponseFiles,
  fetchEveryRecord,
  findOrCreateFolder,
  getDriveToken,
  uploadBytes,
} from '../../shared/drive.ts';

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (!(await can(base44, user, 'projects.export'))) {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const token = await getDriveToken(base44);

    // Read every record — the SDK defaults to a single page, which silently
    // dropped data from larger projects.
    const [projects, applications, tasks, responses] = await Promise.all([
      fetchEveryRecord(base44.asServiceRole.entities.Project),
      fetchEveryRecord(base44.asServiceRole.entities.ProjectApplication),
      fetchEveryRecord(base44.asServiceRole.entities.ProjectTask),
      fetchEveryRecord(base44.asServiceRole.entities.TaskResponse, {}, '-submission_date'),
    ]);

    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'SaberTechs';
    workbook.created = new Date();

    const headerFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF3730A3' } };
    const headerFont = { bold: true, color: { argb: 'FFFFFFFF' } };

    const addSheet = (name, columns, rows) => {
      const sheet = workbook.addWorksheet(name);
      sheet.columns = columns.map((c) => ({ header: c.header, key: c.key, width: c.width || 20 }));
      sheet.getRow(1).eachCell((cell) => {
        cell.font = headerFont;
        cell.fill = headerFill;
        cell.alignment = { horizontal: 'center' };
      });
      rows.forEach((row) => sheet.addRow(row));
    };

    const projectNames = new Map(projects.map((p) => [p.id, p.name]));

    addSheet('Projects', [
      { header: 'Project ID', key: 'id', width: 15 },
      { header: 'Code', key: 'project_code', width: 15 },
      { header: 'Name', key: 'name', width: 30 },
      { header: 'Status', key: 'status', width: 15 },
      { header: 'Priority', key: 'priority', width: 12 },
      { header: 'Work Mode', key: 'work_mode', width: 15 },
      { header: 'Location', key: 'location', width: 25 },
      { header: 'Payout', key: 'payout', width: 15 },
      { header: 'Start Date', key: 'start_date', width: 15 },
      { header: 'End Date', key: 'end_date', width: 15 },
      { header: 'Total Slots', key: 'total_slots', width: 12 },
      { header: 'Filled Slots', key: 'filled_slots', width: 12 },
      { header: 'Supervisor', key: 'supervisor_name', width: 20 },
      { header: 'Description', key: 'description', width: 40 },
      { header: 'Created At', key: 'created_date', width: 22 },
    ], projects.map((p) => ({
      id: p.id?.slice(-8),
      project_code: p.project_code || '',
      name: p.name,
      status: p.status,
      priority: p.priority,
      work_mode: p.work_mode,
      location: p.location,
      payout: p.payout,
      start_date: p.start_date,
      end_date: p.end_date,
      total_slots: p.total_slots || '',
      filled_slots: p.filled_slots || 0,
      supervisor_name: p.supervisor_name || '',
      description: p.description,
      created_date: p.created_date ? new Date(p.created_date).toLocaleString() : '',
    })));

    addSheet('Applications', [
      { header: 'Application ID', key: 'id', width: 15 },
      { header: 'Project Name', key: 'project_name', width: 30 },
      { header: 'Freelancer Name', key: 'freelancer_name', width: 25 },
      { header: 'Freelancer Email', key: 'freelancer_email', width: 30 },
      { header: 'Freelancer Phone', key: 'freelancer_phone', width: 18 },
      { header: 'Status', key: 'status', width: 15 },
      { header: 'Rating', key: 'rating', width: 10 },
      { header: 'Notes', key: 'notes', width: 30 },
      { header: 'Applied At', key: 'created_date', width: 22 },
    ], applications.map((a) => ({
      id: a.id?.slice(-8),
      project_name: a.project_name || projectNames.get(a.project_id) || '',
      freelancer_name: a.freelancer_name,
      freelancer_email: a.freelancer_email,
      freelancer_phone: a.freelancer_phone || '',
      status: a.status,
      rating: a.rating || '',
      notes: a.notes || '',
      created_date: a.created_date ? new Date(a.created_date).toLocaleString() : '',
    })));

    addSheet('Tasks', [
      { header: 'Task ID', key: 'id', width: 15 },
      { header: 'Project Name', key: 'project_name', width: 30 },
      { header: 'Title', key: 'title', width: 30 },
      { header: 'Task Type', key: 'task_type', width: 15 },
      { header: 'Assigned To', key: 'assigned_to', width: 25 },
      { header: 'Status', key: 'status', width: 15 },
      { header: 'Priority', key: 'priority', width: 12 },
      { header: 'Due Date', key: 'due_date', width: 15 },
      { header: 'Required', key: 'is_required', width: 10 },
      { header: 'Description', key: 'description', width: 40 },
    ], tasks.map((t) => ({
      id: t.id?.slice(-8),
      project_name: t.project_name || projectNames.get(t.project_id) || '',
      title: t.title,
      task_type: t.task_type,
      assigned_to: t.assigned_to_name || t.assigned_to || '',
      status: t.status,
      priority: t.priority,
      due_date: t.due_date || '',
      is_required: t.is_required ? 'Yes' : 'No',
      description: t.description || '',
    })));

    addSheet('Task Responses', [
      { header: 'Response ID', key: 'id', width: 15 },
      { header: 'Project Name', key: 'project_name', width: 30 },
      { header: 'Task ID', key: 'task_id', width: 15 },
      { header: 'Freelancer Name', key: 'freelancer_name', width: 25 },
      { header: 'Freelancer Email', key: 'freelancer_email', width: 30 },
      { header: 'Response Type', key: 'response_type', width: 15 },
      { header: 'Response Value', key: 'response_value', width: 40 },
      { header: 'Latitude', key: 'latitude', width: 12 },
      { header: 'Longitude', key: 'longitude', width: 12 },
      { header: 'Status', key: 'status', width: 15 },
      { header: 'Admin Notes', key: 'admin_notes', width: 30 },
      { header: 'Drive Files', key: 'drive_links', width: 40 },
      { header: 'Submitted At', key: 'submission_date', width: 22 },
    ], responses.map((r) => ({
      id: r.id?.slice(-8),
      project_name: projectNames.get(r.project_id) || '',
      task_id: r.task_id?.slice(-8),
      freelancer_name: r.freelancer_name,
      freelancer_email: r.freelancer_email,
      response_type: r.response_type,
      response_value: r.response_value || '',
      latitude: r.latitude ?? '',
      longitude: r.longitude ?? '',
      status: r.status,
      admin_notes: r.admin_notes || '',
      drive_links: (r.drive_file_urls || []).join('\n'),
      submission_date: r.submission_date ? new Date(r.submission_date).toLocaleString() : '',
    })));

    const buffer = await workbook.xlsx.writeBuffer();
    const bytes = new Uint8Array(buffer);

    // Root backup folder → workbook + one folder per project (attachments).
    const rootFolderId = await findOrCreateFolder(token, BACKUP_ROOT_FOLDER, null);
    const fileName = `Projects_Export_${new Date().toISOString().slice(0, 10)}.xlsx`;
    const file = await uploadBytes(token, {
      name: fileName,
      parentId: rootFolderId,
      bytes,
      contentType: XLSX_MIME,
    });

    // Bounded per run so the export stays inside the function time limit;
    // any remainder is picked up by the next run / Sync Old Files.
    const files = await backupResponseFiles(base44, token, responses, rootFolderId, 15);

    return Response.json({
      success: true,
      file_name: fileName,
      file_url: file.url,
      folder_url: `https://drive.google.com/drive/folders/${rootFolderId}`,
      folder_id: rootFolderId,
      counts: {
        projects: projects.length,
        applications: applications.length,
        tasks: tasks.length,
        responses: responses.length,
      },
      files,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});