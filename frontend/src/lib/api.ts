export type NoteCategory = 'RUNBOOK' | 'ARCHITECTURE' | 'INCIDENT' | 'GENERAL';

export interface UserProfile {
  id: string;
  username: string;
  role: string;
  lastLoginAt: string | null;
  createdAt?: string;
  sessionType?: string;
}

export interface PublicAuthMeta {
  region: string;
  database: string;
  storage: string;
  edgeTls: string;
  authMode: string;
}

export interface AttachmentItem {
  id: string;
  noteId: string | null;
  originalName: string;
  storedName: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  createdAt: string;
  note?: {
    id: string;
    title: string;
  } | null;
}

export interface NoteSummary {
  id: string;
  slug: string;
  title: string;
  category: NoteCategory;
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
  attachmentCount: number;
  excerpt: string;
}

export interface NoteDetail {
  id: string;
  slug: string;
  title: string;
  body: string;
  category: NoteCategory;
  pinned: boolean;
  deletedAt: string | null;
  authorId: string;
  createdAt: string;
  updatedAt: string;
  attachments: AttachmentItem[];
}

export interface NotesListResponse {
  items: NoteSummary[];
  total: number;
  counts: Record<'all' | NoteCategory, number>;
}

export interface FilesListResponse {
  items: AttachmentItem[];
  summary: {
    totalFiles: number;
    totalBytes: number;
    mountPath: string;
  };
}

export interface BackupPolicy {
  schedule: string;
  localRetentionDays: number;
  remoteRetentionDays: number;
  remoteArchive: string;
  encryption: string;
  bucket: string;
  region: string;
}

export interface BackupSnapshot {
  id: string;
  snapshotId: string;
  createdAt: string;
  dbDumpBytes: number;
  uploadsBytes: number;
  sha256: string;
  storeLocation: string;
  status: string;
  verifiedAt: string | null;
  notes: string | null;
}

export interface BackupsListResponse {
  policy: BackupPolicy;
  snapshots: BackupSnapshot[];
}

export interface BackupVerifyResponse {
  snapshotId: string;
  status: string;
  verified: boolean;
  sha256: string;
  verifiedAt: string;
  source: 'disk' | 'manifest';
}

export interface LiveHealth {
  status: string;
  service: string;
  uptimeSeconds: number;
  version: string;
  commitSha: string;
  timestamp: string;
}

export interface ReadyHealth {
  status: string;
  db: string;
  dbLatencyMs: number;
  uploadsWritable: boolean;
  uploadsBytes: number;
  version: string;
  commitSha: string;
  uptimeSeconds: number;
  timestamp: string;
}

export interface Drill500Response {
  statusCode: number;
  code: string;
  message: string;
  requestId: string;
  service: string;
  path: string;
  timestamp: string;
  logql?: string;
}

export interface RuntimeEnvironment {
  nodeVersion: string;
  environment: string;
  region: string;
  appDomain: string;
  grafanaDomain: string;
  uploadsDir: string;
  backupsDir: string;
  s3BackupBucket: string;
  databaseEngine: string;
  tlsMode: string;
  secretsMode: string;
}

export const GRAFANA_URL =
  import.meta.env.VITE_GRAFANA_URL || 'https://divistant-grafana.helmipradita.dev';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId: string;
  readonly payload: Record<string, unknown>;

  constructor(
    status: number,
    code: string,
    message: string,
    requestId: string,
    payload: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.requestId = requestId;
    this.payload = payload;
  }
}

async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');
  if (init.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  let response: Response;
  try {
    response = await fetch(path, {
      ...init,
      headers,
      credentials: 'include',
    });
  } catch {
    throw new ApiError(503, 'NETWORK_UNREACHABLE', 'API endpoint is unreachable', 'req_network');
  }

  const headerReqId = response.headers.get('X-Request-Id') || 'req_unknown';
  let data: unknown = null;
  const contentType = response.headers.get('content-type') || '';

  if (contentType.includes('application/json')) {
    try {
      data = await response.json();
    } catch {
      data = null;
    }
  } else {
    const text = await response.text();
    if (text) {
      data = { message: text };
    }
  }

  if (!response.ok) {
    const payload = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
    const rawMessage = payload.message;
    const message = Array.isArray(rawMessage)
      ? rawMessage.join('; ')
      : typeof rawMessage === 'string' && rawMessage.trim()
        ? rawMessage
        : `Request failed with status ${response.status}`;
    const code = typeof payload.code === 'string' ? payload.code : `HTTP_${response.status}`;
    const requestId = typeof payload.requestId === 'string' ? payload.requestId : headerReqId;

    throw new ApiError(response.status, code, message, requestId, payload);
  }

  return data as T;
}

export const api = {
  auth: {
    meta: () => apiRequest<PublicAuthMeta>('/api/auth/meta'),
    me: () => apiRequest<UserProfile>('/api/auth/me'),
    login: (username: string, password: string) =>
      apiRequest<{ user: UserProfile }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username, password }),
      }),
    logout: () =>
      apiRequest<{ ok: boolean }>('/api/auth/logout', {
        method: 'POST',
      }),
    changePassword: (currentPassword: string, newPassword: string) =>
      apiRequest<{ ok: boolean; message: string }>('/api/auth/password', {
        method: 'PATCH',
        body: JSON.stringify({ currentPassword, newPassword }),
      }),
  },

  notes: {
    list: (params?: { q?: string; category?: NoteCategory | '' }) => {
      const qs = new URLSearchParams();
      if (params?.q?.trim()) {
        qs.set('q', params.q.trim());
      }
      if (params?.category) {
        qs.set('category', params.category);
      }
      const query = qs.toString();
      return apiRequest<NotesListResponse>(`/api/notes${query ? `?${query}` : ''}`);
    },
    get: (id: string) => apiRequest<NoteDetail>(`/api/notes/${encodeURIComponent(id)}`),
    create: (input: {
      title: string;
      body: string;
      category: NoteCategory;
      pinned: boolean;
    }) =>
      apiRequest<NoteDetail>('/api/notes', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    update: (
      id: string,
      input: Partial<{
        title: string;
        body: string;
        category: NoteCategory;
        pinned: boolean;
      }>,
    ) =>
      apiRequest<NoteDetail>(`/api/notes/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify(input),
      }),
    remove: (id: string, permanent = false) =>
      apiRequest<{ id: string; title: string; permanent: boolean; removedFiles?: number }>(
        `/api/notes/${encodeURIComponent(id)}${permanent ? '?permanent=true' : ''}`,
        { method: 'DELETE' },
      ),
    restore: (id: string) =>
      apiRequest<NoteDetail>(`/api/notes/${encodeURIComponent(id)}/restore`, {
        method: 'POST',
      }),
  },

  files: {
    list: (params?: { q?: string; type?: 'all' | 'text' | 'image' | 'pdf'; noteId?: string }) => {
      const qs = new URLSearchParams();
      if (params?.q?.trim()) {
        qs.set('q', params.q.trim());
      }
      if (params?.type && params.type !== 'all') {
        qs.set('type', params.type);
      }
      if (params?.noteId) {
        qs.set('noteId', params.noteId);
      }
      const query = qs.toString();
      return apiRequest<FilesListResponse>(`/api/files${query ? `?${query}` : ''}`);
    },
    upload: (file: File, noteId?: string) => {
      const formData = new FormData();
      formData.append('file', file);
      if (noteId) {
        formData.append('noteId', noteId);
      }
      return apiRequest<AttachmentItem>('/api/files', {
        method: 'POST',
        body: formData,
      });
    },
    downloadUrl: (id: string) => `/api/files/${encodeURIComponent(id)}/download`,
    remove: (id: string) =>
      apiRequest<{ id: string; originalName: string; deleted: boolean }>(
        `/api/files/${encodeURIComponent(id)}`,
        { method: 'DELETE' },
      ),
  },

  backups: {
    list: () => apiRequest<BackupsListResponse>('/api/backups'),
    verify: (snapshotId: string) =>
      apiRequest<BackupVerifyResponse>(
        `/api/backups/${encodeURIComponent(snapshotId)}/verify`,
        { method: 'POST' },
      ),
  },

  status: {
    live: () => apiRequest<LiveHealth>('/api/health/live'),
    ready: () => apiRequest<ReadyHealth>('/api/health/ready'),
    drill500: () =>
      apiRequest<Drill500Response>('/api/status/drill-500', {
        method: 'POST',
      }),
    environment: () => apiRequest<RuntimeEnvironment>('/api/status/environment'),
  },
};
