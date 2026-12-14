import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { can } from '../../shared/permissions.ts';
import {
  BACKUP_ROOT_FOLDER,
  findOrCreateFolder,
  getDriveToken,
  sanitizeName,
} from '../../shared/drive.ts';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (!(await can(base44, user, 'projects.view'))) {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { project_id, project_name } = await req.json();

    let projectName = project_name || 'Unassigned Project';
    if (!project_name && project_id) {
      try {
        const project = await base44.asServiceRole.entities.Project.get(project_id);
        if (project?.name) projectName = project.name;
      } catch { /* keep default */ }
    }

    const token = await getDriveToken(base44);
    const rootFolderId = await findOrCreateFolder(token, BACKUP_ROOT_FOLDER, null);
    const projectFolderId = await findOrCreateFolder(token, sanitizeName(projectName), rootFolderId);

    return Response.json({
      success: true,
      folder_url: `https://drive.google.com/drive/folders/${projectFolderId}`,
      folder_id: projectFolderId,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});