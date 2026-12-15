const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';

export const DRIVE_FOLDER_MIME = 'application/vnd.google-apps.folder';
export const DRIVE_SPREADSHEET_MIME = 'application/vnd.google-apps.spreadsheet';
export const DRIVE_DOCUMENT_MIME = 'application/vnd.google-apps.document';
export const DRIVE_PRESENTATION_MIME = 'application/vnd.google-apps.presentation';

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  size?: string;
  webViewLink?: string;
  iconLink?: string;
  parents?: string[];
  trashed?: boolean;
}

export interface DriveListResult {
  files: DriveFileItem[];
  nextPageToken?: string;
}

export class DriveApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'DriveApiError';
    this.status = status;
  }
}

async function parseDriveError(res: Response): Promise<DriveApiError> {
  let msg = `Google Drive API error (${res.status})`;
  try {
    const json = (await res.json()) as {
      error?: { message?: string };
    };
    if (json?.error?.message) {
      msg = json.error.message;
    }
  } catch {
    // Fallback to HTTP status
  }
  return new DriveApiError(res.status, msg);
}

function escapeDriveQueryValue(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

const DRIVE_TIMEOUT_MS = 25000;

async function fetchDrive(
  url: string,
  accessToken: string,
  init: RequestInit = {}
): Promise<Response> {
  if (!accessToken?.trim()) {
    throw new DriveApiError(401, 'Google Drive session is required.');
  }
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), DRIVE_TIMEOUT_MS);
  try {
    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${accessToken}`);
    return await fetch(url, {
      ...init,
      headers,
      signal: controller.signal,
    });
  } finally {
    window.clearTimeout(timer);
  }
}

export async function listDriveFiles(
  accessToken: string,
  options?: {
    searchQuery?: string;
    folderId?: string;
    filterType?: 'all' | 'folders' | 'spreadsheets' | 'csv_json';
    pageToken?: string;
    pageSize?: number;
  }
): Promise<DriveListResult> {
  const qParts: string[] = ['trashed = false'];
  const search = options?.searchQuery?.trim();

  if (search) {
    qParts.push(`name contains '${escapeDriveQueryValue(search)}'`);
  } else if (options?.folderId) {
    qParts.push(`'${escapeDriveQueryValue(options.folderId)}' in parents`);
  }

  if (options?.filterType === 'folders') {
    qParts.push(`mimeType = '${DRIVE_FOLDER_MIME}'`);
  } else if (options?.filterType === 'spreadsheets') {
    qParts.push(`mimeType = '${DRIVE_SPREADSHEET_MIME}'`);
  } else if (options?.filterType === 'csv_json') {
    qParts.push(
      `(mimeType = 'text/csv' or mimeType = 'application/json' or name contains '.csv' or name contains '.json')`
    );
  }

  const params = new URLSearchParams({
    q: qParts.join(' and '),
    fields:
      'files(id,name,mimeType,modifiedTime,size,webViewLink,iconLink,parents,trashed),nextPageToken',
    orderBy: 'folder,modifiedTime desc',
    pageSize: String(options?.pageSize ?? 50),
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });

  if (options?.pageToken) {
    params.set('pageToken', options.pageToken);
  }

  const res = await fetchDrive(
    `${DRIVE_API_BASE}/files?${params.toString()}`,
    accessToken
  );

  if (!res.ok) {
    throw await parseDriveError(res);
  }

  const data = (await res.json()) as {
    files?: DriveFileItem[];
    nextPageToken?: string;
  };

  return {
    files: data.files || [],
    nextPageToken: data.nextPageToken,
  };
}

export async function createDriveFolder(
  accessToken: string,
  name: string,
  parentId?: string
): Promise<DriveFileItem> {
  const metadata: Record<string, unknown> = {
    name: name.trim(),
    mimeType: DRIVE_FOLDER_MIME,
  };
  if (parentId && parentId !== 'root') {
    metadata.parents = [parentId];
  }

  const res = await fetchDrive(
    `${DRIVE_API_BASE}/files?fields=id,name,mimeType,modifiedTime,webViewLink,parents`,
    accessToken,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(metadata),
    }
  );

  if (!res.ok) {
    throw await parseDriveError(res);
  }

  return (await res.json()) as DriveFileItem;
}

export async function uploadFileToDrive(
  accessToken: string,
  params: {
    name: string;
    content: Blob | string;
    mimeType: string;
    parentId?: string;
  }
): Promise<DriveFileItem> {
  const metadata: Record<string, unknown> = {
    name: params.name,
    mimeType: params.mimeType,
  };
  if (params.parentId && params.parentId !== 'root') {
    metadata.parents = [params.parentId];
  }

  const boundary = `pukhraj_drive_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  const metaPart =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n`;
  const fileHeader =
    `--${boundary}\r\n` +
    `Content-Type: ${params.mimeType || 'application/octet-stream'}\r\n\r\n`;
  const closing = `\r\n--${boundary}--`;

  const bodyBlob = new Blob([metaPart, fileHeader, params.content, closing]);

  const res = await fetchDrive(
    `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id,name,mimeType,modifiedTime,size,webViewLink,parents`,
    accessToken,
    {
      method: 'POST',
      headers: {
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: bodyBlob,
    }
  );

  if (!res.ok) {
    throw await parseDriveError(res);
  }

  return (await res.json()) as DriveFileItem;
}

export async function downloadDriveFileContent(
  accessToken: string,
  file: DriveFileItem
): Promise<{ blob: Blob; fileName: string }> {
  const isGoogleApp = file.mimeType.startsWith('application/vnd.google-apps.');

  if (isGoogleApp) {
    let exportMime = 'application/pdf';
    let ext = '.pdf';
    if (file.mimeType === DRIVE_SPREADSHEET_MIME) {
      exportMime = 'text/csv';
      ext = '.csv';
    } else if (file.mimeType === DRIVE_DOCUMENT_MIME) {
      exportMime = 'application/pdf';
      ext = '.pdf';
    } else if (file.mimeType === DRIVE_PRESENTATION_MIME) {
      exportMime = 'application/pdf';
      ext = '.pdf';
    }

    const res = await fetchDrive(
      `${DRIVE_API_BASE}/files/${encodeURIComponent(file.id)}/export?mimeType=${encodeURIComponent(exportMime)}`,
      accessToken
    );

    if (!res.ok) {
      throw await parseDriveError(res);
    }

    const blob = await res.blob();
    const safeName = file.name.toLowerCase().endsWith(ext)
      ? file.name
      : `${file.name}${ext}`;
    return { blob, fileName: safeName };
  }

  const res = await fetchDrive(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(file.id)}?alt=media`,
    accessToken
  );

  if (!res.ok) {
    throw await parseDriveError(res);
  }

  const blob = await res.blob();
  return { blob, fileName: file.name };
}

export async function readDriveTextFile(
  accessToken: string,
  file: DriveFileItem
): Promise<string> {
  const { blob } = await downloadDriveFileContent(accessToken, file);
  return await blob.text();
}

export async function renameDriveFile(
  accessToken: string,
  fileId: string,
  newName: string
): Promise<DriveFileItem> {
  const res = await fetchDrive(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?fields=id,name,mimeType,modifiedTime,size,webViewLink,parents`,
    accessToken,
    {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ name: newName.trim() }),
    }
  );

  if (!res.ok) {
    throw await parseDriveError(res);
  }

  return (await res.json()) as DriveFileItem;
}

export async function trashDriveFile(
  accessToken: string,
  fileId: string
): Promise<void> {
  const res = await fetchDrive(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}`,
    accessToken,
    {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ trashed: true }),
    }
  );

  if (!res.ok) {
    throw await parseDriveError(res);
  }
}

export function formatDriveFileSize(sizeStr?: string): string {
  if (!sizeStr) return '—';
  const bytes = Number(sizeStr);
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(1)} MB`;
}
