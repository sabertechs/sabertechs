/**
 * Shared Google Drive helpers for project backups.
 *
 * Every Drive call goes through the app's shared `googledrive` connector.
 * Both the project export and the response-file backfill use these helpers so
 * folders, file naming and idempotency stay identical in both paths.
 */

export const BACKUP_ROOT_FOLDER = 'SaberTechs Project Backups';

/** Returns a fresh access token for the connected Google Drive account. */
export async function getDriveToken(base44: any): Promise<string> {
  const connection = await base44.asServiceRole.connectors.getConnection('googledrive');
  const token = connection?.accessToken;
  if (!token) {
    throw new Error('Google Drive is not connected. Reconnect Google Drive and try again.');
  }
  return token;
}

const escapeQueryValue = (value: string) =>
  (value || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");

/** Makes a value safe for a Drive folder/file name. */
export function sanitizeName(value: string, maxLength = 80): string {
  const cleaned = (value || '')
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength)
    .trim();
  return cleaned || 'untitled';
}

/** Finds a folder by name inside a parent, creating it when missing. */
export async function findOrCreateFolder(
  token: string,
  name: string,
  parentId: string | null,
): Promise<string> {
  const query = parentId
    ? `name='${escapeQueryValue(name)}' and mimeType='application/vnd.google-apps.folder' and trashed=false and '${parentId}' in parents`
    : `name='${escapeQueryValue(name)}' and mimeType='application/vnd.google-apps.folder' and trashed=false`;

  const searchRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(query)}&fields=files(id,name)&pageSize=10`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  const searchData = await searchRes.json();
  if (!searchRes.ok) {
    throw new Error(searchData?.error?.message || 'Could not search Google Drive');
  }
  if (searchData.files?.length) return searchData.files[0].id;

  const body: any = { name, mimeType: 'application/vnd.google-apps.folder' };
  if (parentId) body.parents = [parentId];

  const createRes = await fetch('https://www.googleapis.com/drive/v3/files?fields=id', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const created = await createRes.json();
  if (!createRes.ok || !created?.id) {
    throw new Error(created?.error?.message || 'Could not create the Drive folder');
  }
  return created.id;
}

/** Uploads raw bytes to Drive and returns the created file. */
export async function uploadBytes(
  token: string,
  { name, parentId, bytes, contentType }: {
    name: string;
    parentId: string;
    bytes: Uint8Array;
    contentType: string;
  },
): Promise<{ id: string; url: string }> {
  const boundary = 'sabertechs_backup_boundary';
  const metadata = { name, parents: [parentId] };
  const head = new TextEncoder().encode(
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: ${contentType}\r\n\r\n`,
  );
  const tail = new TextEncoder().encode(`\r\n--${boundary}--`);

  const body = new Uint8Array(head.length + bytes.length + tail.length);
  body.set(head, 0);
  body.set(bytes, head.length);
  body.set(tail, head.length + bytes.length);

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': `multipart/related; boundary="${boundary}"`,
      },
      body,
    },
  );
  const data = await res.json();
  if (!res.ok || !data?.id) {
    throw new Error(data?.error?.message || 'Google Drive upload failed');
  }
  return { id: data.id, url: `https://drive.google.com/file/d/${data.id}/view` };
}

/** Reads the file URLs stored on a TaskResponse (JSON array or single URL). */
export function parseResponseUrls(value: string | null | undefined): string[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    if (Array.isArray(parsed)) {
      return parsed
        .map((item: any) => (typeof item === 'string' ? item : item?.url))
        .filter((url: any) => typeof url === 'string' && url && url !== 'null');
    }
    return typeof parsed === 'string' && parsed !== 'null' ? [parsed] : [];
  } catch {
    return value && value !== 'null' ? [value] : [];
  }
}

function extensionFor(url: string, contentType: string): string {
  const fromUrl = url.split('?')[0].split('.').pop();
  if (fromUrl && fromUrl.length <= 5 && /^[a-z0-9]+$/i.test(fromUrl)) return fromUrl.toLowerCase();
  const map: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/gif': 'gif',
    'video/mp4': 'mp4',
    'video/quicktime': 'mov',
    'video/webm': 'webm',
    'application/pdf': 'pdf',
  };
  return map[contentType] || 'bin';
}

export interface BackupResult {
  scanned: number;
  uploaded: number;
  failed: number;
  skipped: number;
  pending: number;
  errors: string[];
}

/**
 * Copies response attachments (images, videos, files) into their project's
 * Drive folder and records the Drive file ids on each response, so repeated
 * runs never upload the same file twice.
 */
export async function backupResponseFiles(
  base44: any,
  token: string,
  responses: any[],
  rootFolderId: string,
  maxFiles = 50,
): Promise<BackupResult> {
  const result: BackupResult = { scanned: 0, uploaded: 0, failed: 0, skipped: 0, pending: 0, errors: [] };
  const projectFolders = new Map<string, string>();
  const taskTitles = new Map<string, string>();
  let budgetUsed = 0;

  for (const response of responses) {
    if (response.response_type !== 'file' && response.response_type !== 'image') continue;

    const urls = parseResponseUrls(response.response_value);
    if (!urls.length) continue;

    result.scanned++;
    const recordedIds: string[] = Array.isArray(response.drive_file_ids) ? response.drive_file_ids : [];
    if (recordedIds.length >= urls.length) {
      result.skipped++;
      continue;
    }
    if (budgetUsed >= maxFiles) {
      result.pending++;
      continue;
    }

    let folderId = projectFolders.get(response.project_id || '');
    if (!folderId) {
      let projectName = 'Unassigned Project';
      if (response.project_id) {
        try {
          const project = await base44.asServiceRole.entities.Project.get(response.project_id);
          projectName = project?.name || projectName;
        } catch { /* keep default */ }
      }
      folderId = await findOrCreateFolder(token, sanitizeName(projectName), rootFolderId);
      projectFolders.set(response.project_id || '', folderId);
    }

    let taskTitle = taskTitles.get(response.task_id || '');
    if (taskTitle === undefined) {
      try {
        const task = await base44.asServiceRole.entities.ProjectTask.get(response.task_id);
        taskTitle = task?.title || 'task';
      } catch {
        taskTitle = 'task';
      }
      taskTitles.set(response.task_id || '', taskTitle);
    }

    const fileIds = [...recordedIds];
    const fileUrls: string[] = Array.isArray(response.drive_file_urls) ? [...response.drive_file_urls] : [];
    const baseName = `${sanitizeName(taskTitle, 40)}_${sanitizeName(response.freelancer_name, 40)}`;

    for (let i = fileIds.length; i < urls.length; i++) {
      if (budgetUsed >= maxFiles) {
        result.pending++;
        break;
      }
      budgetUsed++;
      try {
        const fileRes = await fetch(urls[i]);
        if (!fileRes.ok) throw new Error(`download failed (${fileRes.status})`);
        const bytes = new Uint8Array(await fileRes.arrayBuffer());
        const contentType = fileRes.headers.get('content-type') || 'application/octet-stream';
        const uploaded = await uploadBytes(token, {
          name: `${baseName}_${i + 1}.${extensionFor(urls[i], contentType)}`,
          parentId: folderId,
          bytes,
          contentType,
        });
        fileIds.push(uploaded.id);
        fileUrls.push(uploaded.url);
        result.uploaded++;
      } catch (error: any) {
        result.failed++;
        result.errors.push(`${baseName}_${i + 1}: ${error?.message || 'upload failed'}`);
        // Keep ids aligned with urls so a later run retries this exact file.
        break;
      }
    }

    if (fileIds.length > recordedIds.length) {
      await base44.asServiceRole.entities.TaskResponse.update(response.id, {
        drive_file_ids: fileIds,
        drive_file_urls: fileUrls,
        drive_folder_url: `https://drive.google.com/drive/folders/${folderId}`,
        drive_backed_up_at: new Date().toISOString(),
      });
    }
  }

  return result;
}

/** Pages through an entity until every record is read. */
export async function fetchEveryRecord(entityApi: any, query: any = {}, sort = 'created_date'): Promise<any[]> {
  const pageSize = 500;
  const records: any[] = [];
  let skip = 0;
  while (true) {
    const batch = await entityApi.filter(query, sort, pageSize, skip);
    if (!batch?.length) break;
    records.push(...batch);
    if (batch.length < pageSize) break;
    skip += pageSize;
  }
  return records;
}