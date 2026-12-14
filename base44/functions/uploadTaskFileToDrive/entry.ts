import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { can } from '../../shared/permissions.ts';
import {
  BACKUP_ROOT_FOLDER,
  findOrCreateFolder,
  getDriveToken,
  sanitizeName,
  uploadBytes,
} from '../../shared/drive.ts';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    // Freelancers submit task files — requires project access (projects.view).
    if (!(await can(base44, user, 'projects.view'))) {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { file_url, project_id, project_name, freelancer_name, task_title, file_name } = await req.json();
    if (!file_url) return Response.json({ error: 'file_url is required' }, { status: 400 });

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

    const fileRes = await fetch(file_url);
    if (!fileRes.ok) return Response.json({ error: 'Failed to download file from storage' }, { status: 502 });
    const bytes = new Uint8Array(await fileRes.arrayBuffer());
    const contentType = fileRes.headers.get('content-type') || 'application/octet-stream';

    const extension = (file_name || '').split('.').pop() || 'bin';
    const driveFileName = `${sanitizeName(task_title, 50)}_${sanitizeName(freelancer_name, 50)}.${extension}`;

    const uploaded = await uploadBytes(token, {
      name: driveFileName,
      parentId: projectFolderId,
      bytes,
      contentType,
    });

    return Response.json({
      success: true,
      drive_file_id: uploaded.id,
      drive_url: uploaded.url,
      folder_url: `https://drive.google.com/drive/folders/${projectFolderId}`,
      file_name: driveFileName,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});