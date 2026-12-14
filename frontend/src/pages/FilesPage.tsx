import { useCallback, useEffect, useRef, useState } from 'react';
import { Search, Upload } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { ApiErrorCallout, EmptyState, TableSkeleton } from '../components/UiStates';
import { useAuth } from '../context/AuthContext';
import { api, ApiError, FilesListResponse } from '../lib/api';
import { formatBytes, formatUtcTimestamp } from '../lib/format';

type FileTypeFilter = 'all' | 'text' | 'image' | 'pdf';

const FILE_TABS: Array<{ key: FileTypeFilter; label: string }> = [
  { key: 'all', label: 'All files' },
  { key: 'text', label: 'Text and logs' },
  { key: 'image', label: 'Images' },
  { key: 'pdf', label: 'PDF' },
];

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export function FilesPage() {
  const { handleAuthError } = useAuth();
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [typeFilter, setTypeFilter] = useState<FileTypeFilter>('all');
  const [query, setQuery] = useState('');
  const [data, setData] = useState<FilesListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const loadFiles = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.files.list({ q: query, type: typeFilter });
      setData(res);
    } catch (err) {
      if (handleAuthError(err)) {
        navigate('/login?expired=1', { replace: true });
        return;
      }
      setError(
        err instanceof ApiError
          ? err
          : new ApiError(503, 'FILES_LOAD_FAILED', 'Unable to load files', 'req_unknown'),
      );
    } finally {
      setLoading(false);
    }
  }, [query, typeFilter, handleAuthError, navigate]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadFiles();
    }, 120);
    return () => window.clearTimeout(timer);
  }, [loadFiles]);

  const handleUpload = async (file: File) => {
    if (file.size > MAX_UPLOAD_BYTES) {
      setActionError('Selected file exceeds the 10 MB maximum upload limit');
      return;
    }
    setActionError(null);
    setUploading(true);
    try {
      await api.files.upload(file);
      await loadFiles();
    } catch (err) {
      if (handleAuthError(err)) {
        navigate('/login?expired=1', { replace: true });
        return;
      }
      setActionError(err instanceof ApiError ? err.message : 'Unable to upload file');
    } finally {
      setUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleDelete = async (id: string) => {
    setActionError(null);
    try {
      await api.files.remove(id);
      await loadFiles();
    } catch (err) {
      if (handleAuthError(err)) {
        navigate('/login?expired=1', { replace: true });
        return;
      }
      setActionError(err instanceof ApiError ? err.message : 'Unable to delete file');
    }
  };

  const summary = data?.summary ?? {
    totalFiles: 0,
    totalBytes: 0,
    mountPath: '/app/uploads',
  };
  const items = data?.items ?? [];

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-medium text-[#ECEEF1] display-heading">Files</h1>
          <p className="mt-1 text-sm text-[#9CA3AF]">
            Persistent Docker volume attachments mounted at{' '}
            <code className="font-mono-data text-[#C6CBD2]">/app/uploads</code> and included in
            daily S3 backups.
          </p>
        </div>

        <div className="shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            aria-label="Choose file to upload"
            className="hidden"
            onChange={(e) => {
              const chosen = e.target.files?.[0];
              if (chosen) {
                void handleUpload(chosen);
              }
            }}
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[40px] px-4 py-2 rounded-[4px] bg-[#E6A832] text-[#1C1508] text-sm font-medium inline-flex items-center gap-2 hover:brightness-105 disabled:opacity-60 cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            <span>{uploading ? 'Uploading...' : 'Upload file'}</span>
          </button>
        </div>
      </div>

      <section
        aria-label="Storage summary"
        className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-px border border-[#2E3138] bg-[#2E3138] rounded-[4px] overflow-hidden"
      >
        <div className="bg-[#191B1E] p-4 sm:p-5 min-w-0">
          <div className="text-xs text-[#9CA3AF]">Stored files</div>
          <div className="mt-2 text-2xl font-mono-data text-[#ECEEF1]">
            {summary.totalFiles}
          </div>
        </div>
        <div className="bg-[#191B1E] p-4 sm:p-5 min-w-0">
          <div className="text-xs text-[#9CA3AF]">Volume usage</div>
          <div className="mt-2 text-2xl font-mono-data text-[#ECEEF1]">
            {formatBytes(summary.totalBytes)}
          </div>
        </div>
        <div className="bg-[#191B1E] p-4 sm:p-5 min-w-0">
          <div className="text-xs text-[#9CA3AF]">Mount path</div>
          <div
            title={summary.mountPath}
            className="mt-2 text-xl sm:text-2xl font-mono-data text-[#6FA8E8] truncate"
          >
            {summary.mountPath}
          </div>
        </div>
      </section>

      <div className="mt-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div
          role="tablist"
          aria-label="Filter files by MIME type"
          className="flex items-center gap-5 border-b border-[#2E3138] overflow-x-auto"
        >
          {FILE_TABS.map((tab) => {
            const active = typeFilter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTypeFilter(tab.key)}
                className={`pb-2.5 text-sm whitespace-nowrap border-b-2 cursor-pointer ${
                  active
                    ? 'border-[#6FA8E8] text-[#ECEEF1] font-medium'
                    : 'border-transparent text-[#9CA3AF] hover:text-[#ECEEF1]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="relative w-full lg:max-w-xs">
          <Search className="w-4 h-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter files by name..."
            aria-label="Filter files"
            className="w-full h-10 pl-9 pr-3 rounded-[4px] border border-[#2E3138] bg-[#0B0C0E] text-sm text-[#ECEEF1] placeholder:text-[#9CA3AF]"
          />
        </div>
      </div>

      {actionError ? (
        <div
          role="alert"
          className="mt-4 border border-[#E56B63] bg-[#2E1616] rounded-[4px] px-4 py-2.5 text-sm text-[#ECEEF1]"
        >
          {actionError}
        </div>
      ) : null}

      <div className="mt-5">
        {loading ? (
          <TableSkeleton rows={4} />
        ) : error ? (
          <ApiErrorCallout
            title={`Failed to load file vault (${error.status})`}
            message={error.message}
            requestId={error.requestId}
            onRetry={() => void loadFiles()}
          />
        ) : items.length === 0 ? (
          <EmptyState
            title="No files in /app/uploads"
            description="Upload runbook logs, architecture diagrams, or configuration snippets up to 10 MB."
            actionLabel="Upload file"
            onAction={() => fileInputRef.current?.click()}
          />
        ) : (
          <>
            <div className="hidden md:block border border-[#2E3138] bg-[#191B1E] rounded-[4px] overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#2E3138] text-xs font-medium text-[#9CA3AF]">
                    <th className="py-3 px-4 font-medium">Filename</th>
                    <th className="py-3 px-4 font-medium">Linked note</th>
                    <th className="py-3 px-4 font-medium">Type</th>
                    <th className="py-3 px-4 font-medium text-right">Size</th>
                    <th className="py-3 px-4 font-medium">Uploaded</th>
                    <th className="py-3 px-4 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#2E3138] text-sm">
                  {items.map((file) => (
                    <tr key={file.id} className="hover:bg-[#111214]">
                      <td
                        title={file.originalName}
                        className="py-3.5 px-4 font-mono-data text-xs text-[#ECEEF1] max-w-[260px] truncate"
                      >
                        {file.originalName}
                      </td>
                      <td className="py-3.5 px-4 text-[#C6CBD2]">
                        {file.note ? (
                          <Link
                            to={`/notes/${file.note.id}`}
                            className="hover:text-[#6FA8E8] hover:underline"
                          >
                            {file.note.title}
                          </Link>
                        ) : (
                          <span className="text-[#9CA3AF]">Unlinked</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 font-mono-data text-xs text-[#C6CBD2]">
                        {file.mimeType}
                      </td>
                      <td className="py-3.5 px-4 font-mono-data text-xs text-[#C6CBD2] text-right">
                        {formatBytes(file.sizeBytes)}
                      </td>
                      <td className="py-3.5 px-4 font-mono-data text-xs text-[#C6CBD2]">
                        {formatUtcTimestamp(file.createdAt)}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="inline-flex items-center gap-3">
                          <a
                            href={api.files.downloadUrl(file.id)}
                            className="text-xs font-medium text-[#6FA8E8] hover:underline"
                          >
                            Download
                          </a>
                          <button
                            type="button"
                            onClick={() => void handleDelete(file.id)}
                            className="text-xs text-[#E56B63] hover:underline cursor-pointer"
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="md:hidden space-y-3">
              {items.map((file) => (
                <article
                  key={file.id}
                  className="border border-[#2E3138] bg-[#191B1E] rounded-[4px] p-4 space-y-2.5"
                >
                  <div className="font-mono-data text-sm text-[#ECEEF1] break-all">
                    {file.originalName}
                  </div>
                  <div className="text-xs text-[#9CA3AF]">
                    {file.note ? (
                      <Link to={`/notes/${file.note.id}`} className="text-[#6FA8E8]">
                        {file.note.title}
                      </Link>
                    ) : (
                      'Unlinked'
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-3 font-mono-data text-xs text-[#C6CBD2]">
                    <span>{file.mimeType}</span>
                    <span>{formatBytes(file.sizeBytes)}</span>
                    <span>{formatUtcTimestamp(file.createdAt)}</span>
                  </div>
                  <div className="pt-2 flex items-center gap-2">
                    <a
                      href={api.files.downloadUrl(file.id)}
                      className="min-h-[44px] flex-1 rounded-[4px] border border-[#2E3138] bg-[#111214] text-xs font-medium text-[#6FA8E8] inline-flex items-center justify-center"
                    >
                      Download
                    </a>
                    <button
                      type="button"
                      onClick={() => void handleDelete(file.id)}
                      className="min-h-[44px] px-4 rounded-[4px] border border-[#2E3138] bg-[#111214] text-xs text-[#E56B63] cursor-pointer"
                    >
                      Delete
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
