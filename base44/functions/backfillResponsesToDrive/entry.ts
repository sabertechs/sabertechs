import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { can } from '../../shared/permissions.ts';
import {
  BACKUP_ROOT_FOLDER,
  backupResponseFiles,
  fetchEveryRecord,
  findOrCreateFolder,
  getDriveToken,
} from '../../shared/drive.ts';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const { project_id, response_id, limit } = body;

    // A single response (right after a freelancer submits) needs project access;
    // a project-wide backfill is a management action.
    const permission = response_id ? 'projects.view' : 'projects.export';
    if (!(await can(base44, user, permission))) {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const token = await getDriveToken(base44);
    const rootFolderId = await findOrCreateFolder(token, BACKUP_ROOT_FOLDER, null);

    let responses: any[] = [];
    if (response_id) {
      try {
        const response = await base44.asServiceRole.entities.TaskResponse.get(response_id);
        if (response) responses = [response];
      } catch { /* response was removed */ }
    } else {
      const query: any = { response_type: { $in: ['file', 'image'] } };
      if (project_id) query.project_id = project_id;
      responses = await fetchEveryRecord(
        base44.asServiceRole.entities.TaskResponse,
        query,
        '-submission_date',
      );
    }

    const files = await backupResponseFiles(
      base44,
      token,
      responses,
      rootFolderId,
      Number(limit) > 0 ? Number(limit) : 15,
    );

    return Response.json({
      success: true,
      folder_url: `https://drive.google.com/drive/folders/${rootFolderId}`,
      responses_scanned: responses.length,
      total_files: files.scanned,
      uploaded: files.uploaded,
      failed: files.failed,
      skipped: files.skipped,
      pending: files.pending,
      errors: files.errors.slice(0, 20),
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});