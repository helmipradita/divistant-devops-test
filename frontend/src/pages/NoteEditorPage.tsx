import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Download, Trash2, X } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ApiErrorCallout } from '../components/UiStates';
import { useAuth } from '../context/AuthContext';
import { api, ApiError, AttachmentItem, NoteCategory } from '../lib/api';
import { formatBytes, formatUtcTime } from '../lib/format';
import { renderSafeMarkdown } from '../lib/markdown';

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export function NoteEditorPage() {
  const { id } = useParams<{ id: string }>();
  const isNew = !id || id === 'new';
  const navigate = useNavigate();
  const { handleAuthError } = useAuth();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [category, setCategory] = useState<NoteCategory>('RUNBOOK');
  const [pinned, setPinned] = useState(false);
  const [attachments, setAttachments] = useState<AttachmentItem[]>([]);
  const [savedAt, setSavedAt] = useState<string | null>(null);

  const [tab, setTab] = useState<'write' | 'preview'>('write');
  const [loading, setLoading] = useState(!isNew);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [loadError, setLoadError] = useState<ApiError | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const loadNote = useCallback(async () => {
    if (isNew || !id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);
    try {
      const note = await api.notes.get(id);
      setTitle(note.title);
      setBody(note.body);
      setCategory(note.category);
      setPinned(note.pinned);
      setAttachments(note.attachments);
      setSavedAt(note.updatedAt);
    } catch (err) {
      if (handleAuthError(err)) {
        navigate('/login?expired=1', { replace: true });
        return;
      }
      setLoadError(
        err instanceof ApiError
          ? err
          : new ApiError(500, 'NOTE_LOAD_ERROR', 'Unable to load note', 'req_unknown'),
      );
    } finally {
      setLoading(false);
    }
  }, [id, isNew, handleAuthError, navigate]);

  useEffect(() => {
    void loadNote();
  }, [loadNote]);

  const handleSave = async () => {
    setActionError(null);
    if (!title.trim()) {
      setActionError('Title is required');
      return;
    }
    setSaving(true);
    try {
      if (isNew) {
        const created = await api.notes.create({
          title: title.trim(),
          body,
          category,
          pinned,
        });
        navigate(`/notes/${created.id}`, { replace: true });
      } else if (id) {
        const updated = await api.notes.update(id, {
          title: title.trim(),
          body,
          category,
          pinned,
        });
        setSavedAt(updated.updatedAt);
        setAttachments(updated.attachments);
      }
    } catch (err) {
      if (handleAuthError(err)) {
        navigate('/login?expired=1', { replace: true });
        return;
      }
      setActionError(err instanceof ApiError ? err.message : 'Unable to save note');
    } finally {
      setSaving(false);
    }
  };

  const handlePermanentDelete = async () => {
    if (!id || isNew) {
      return;
    }
    setDeleting(true);
    try {
      await api.notes.remove(id, true);
      setDeleteDialogOpen(false);
      navigate('/', { replace: true });
    } catch (err) {
      if (handleAuthError(err)) {
        navigate('/login?expired=1', { replace: true });
        return;
      }
      setActionError(err instanceof ApiError ? err.message : 'Unable to delete note');
      setDeleteDialogOpen(false);
    } finally {
      setDeleting(false);
    }
  };

  const handleFileUpload = async (file: File) => {
    if (isNew || !id) {
      setActionError('Save this note first before uploading attachments');
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setActionError('File exceeds the 10 MB upload limit');
      return;
    }
    setActionError(null);
    setUploading(true);
    try {
      const created = await api.files.upload(file, id);
      setAttachments((prev) => [created, ...prev]);
    } catch (err) {
      if (handleAuthError(err)) {
        navigate('/login?expired=1', { replace: true });
        return;
      }
      setActionError(err instanceof ApiError ? err.message : 'File upload failed');
    } finally {
      setUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleRemoveAttachment = async (attachmentId: string) => {
    setActionError(null);
    try {
      await api.files.remove(attachmentId);
      setAttachments((prev) => prev.filter((item) => item.id !== attachmentId));
    } catch (err) {
      if (handleAuthError(err)) {
        navigate('/login?expired=1', { replace: true });
        return;
      }
      setActionError(err instanceof ApiError ? err.message : 'Unable to remove file');
    }
  };

  if (loading) {
    return (
      <div className="border border-[#2E3138] bg-[#191B1E] rounded-[4px] p-6 text-sm text-[#9CA3AF]">
        Loading note from PostgreSQL...
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="space-y-4">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-sm text-[#9CA3AF] hover:text-[#ECEEF1]"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Notes</span>
        </Link>
        <ApiErrorCallout
          title={`Unable to open note (${loadError.status})`}
          message={loadError.message}
          requestId={loadError.requestId}
          onRetry={() => void loadNote()}
        />
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 text-xs text-[#9CA3AF]">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 hover:text-[#ECEEF1] min-h-[36px]"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Notes</span>
          </Link>
          <span>/</span>
          <span className="font-mono-data">
            {savedAt ? `Saved ${formatUtcTime(savedAt)}` : 'New draft'}
          </span>
        </div>

        <div className="flex md:hidden items-center gap-2">
          {!isNew ? (
            <button
              type="button"
              onClick={() => setDeleteDialogOpen(true)}
              aria-label="Delete note"
              className="min-w-[44px] min-h-[44px] rounded-[4px] border border-[#E56B63]/60 bg-[#2E1616] text-[#E56B63] inline-flex items-center justify-center cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          ) : null}
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="min-h-[44px] px-4 rounded-[4px] bg-[#E6A832] text-[#1C1508] text-sm font-medium cursor-pointer"
          >
            {saving ? 'Saving...' : 'Save'}
          </button>
        </div>
      </div>

      <div className="mt-3 flex flex-col lg:flex-row lg:items-center gap-3">
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Enter note title..."
          aria-label="Note title"
          className="flex-1 h-10 px-3.5 rounded-[4px] border border-[#2E3138] bg-[#0B0C0E] text-sm sm:text-base text-[#ECEEF1] placeholder:text-[#9CA3AF]"
        />

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Category"
            value={category}
            onChange={(e) => setCategory(e.target.value as NoteCategory)}
            className="h-10 px-3 rounded-[4px] border border-[#2E3138] bg-[#191B1E] text-sm text-[#ECEEF1]"
          >
            <option value="RUNBOOK">Runbook</option>
            <option value="ARCHITECTURE">Architecture</option>
            <option value="INCIDENT">Incident</option>
            <option value="GENERAL">General</option>
          </select>

          <label className="h-10 px-3 rounded-[4px] border border-[#2E3138] bg-[#191B1E] inline-flex items-center gap-2 text-sm text-[#ECEEF1] cursor-pointer">
            <input
              type="checkbox"
              checked={pinned}
              onChange={(e) => setPinned(e.target.checked)}
              className="accent-[#6FA8E8]"
            />
            <span>Pin note</span>
          </label>

          {!isNew ? (
            <button
              type="button"
              onClick={() => setDeleteDialogOpen(true)}
              className="hidden md:inline-flex items-center gap-1.5 h-10 px-3.5 rounded-[4px] border border-[#E56B63]/60 bg-[#2E1616] text-sm text-[#ECEEF1] hover:border-[#E56B63] cursor-pointer"
            >
              Delete
            </button>
          ) : null}

          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="hidden md:inline-flex items-center justify-center h-10 px-4 rounded-[4px] bg-[#E6A832] text-[#1C1508] text-sm font-medium hover:brightness-105 disabled:opacity-60 cursor-pointer"
          >
            {saving ? 'Saving...' : isNew ? 'Create note' : 'Save changes'}
          </button>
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

      <div className="mt-5 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_340px] gap-6 items-start">
        <section className="border border-[#2E3138] bg-[#191B1E] rounded-[4px] overflow-hidden">
          <div className="px-4 border-b border-[#2E3138] flex items-center justify-between">
            <div role="tablist" aria-label="Editor mode" className="flex items-center gap-5">
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'write'}
                onClick={() => setTab('write')}
                className={`py-3 text-sm border-b-2 cursor-pointer ${
                  tab === 'write'
                    ? 'border-[#6FA8E8] text-[#ECEEF1] font-medium'
                    : 'border-transparent text-[#9CA3AF] hover:text-[#ECEEF1]'
                }`}
              >
                Write
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'preview'}
                onClick={() => setTab('preview')}
                className={`py-3 text-sm border-b-2 cursor-pointer ${
                  tab === 'preview'
                    ? 'border-[#6FA8E8] text-[#ECEEF1] font-medium'
                    : 'border-transparent text-[#9CA3AF] hover:text-[#ECEEF1]'
                }`}
              >
                Preview
              </button>
            </div>
            <span className="text-xs text-[#9CA3AF]">Markdown</span>
          </div>

          {tab === 'write' ? (
            <div className="p-3 bg-[#191B1E]">
              <textarea
                aria-label="Markdown body"
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="# Runbook heading&#10;&#10;Document infrastructure steps, commands, and verification checks..."
                className="w-full min-h-[380px] p-4 rounded-[4px] border border-[#2E3138] bg-[#0B0C0E] font-mono-data text-sm text-[#ECEEF1] placeholder:text-[#9CA3AF] leading-relaxed resize-y"
              />
            </div>
          ) : (
            <div
              data-testid="markdown-preview"
              className="p-5 min-h-[380px] bg-[#111214] devnotes-prose"
              dangerouslySetInnerHTML={{ __html: renderSafeMarkdown(body) }}
            />
          )}
        </section>

        <aside className="border border-[#2E3138] bg-[#191B1E] rounded-[4px] overflow-hidden">
          <div className="px-4 py-3 border-b border-[#2E3138] flex items-center justify-between gap-2">
            <h2 className="text-sm font-medium text-[#ECEEF1]">
              Attachments ({attachments.length})
            </h2>
            <code className="font-mono-data text-xs px-2 py-0.5 rounded-[4px] border border-[#2E3138] bg-[#0B0C0E] text-[#C6CBD2]">
              /app/uploads
            </code>
          </div>

          {attachments.length > 0 ? (
            <ul className="divide-y divide-[#2E3138]">
              {attachments.map((file) => (
                <li
                  key={file.id}
                  className="px-4 py-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="font-mono-data text-xs text-[#ECEEF1] truncate">
                      {file.originalName}
                    </div>
                    <div className="font-mono-data text-[11px] text-[#9CA3AF] mt-0.5">
                      {formatBytes(file.sizeBytes)}
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <a
                      href={api.files.downloadUrl(file.id)}
                      className="text-xs text-[#6FA8E8] hover:underline inline-flex items-center gap-1"
                    >
                      <Download className="w-3.5 h-3.5 md:hidden" />
                      <span>Download</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => void handleRemoveAttachment(file.id)}
                      aria-label={`Remove ${file.originalName}`}
                      className="text-xs text-[#E56B63] hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5 md:hidden" />
                      <span>Remove</span>
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <div className="px-4 py-5 text-xs text-[#9CA3AF]">
              No files attached to this note yet.
            </div>
          )}

          <div
            onDragOver={(e) => {
              e.preventDefault();
            }}
            onDrop={(e) => {
              e.preventDefault();
              const dropped = e.dataTransfer.files?.[0];
              if (dropped) {
                void handleFileUpload(dropped);
              }
            }}
            className="p-4 border-t border-[#2E3138]"
          >
            <input
              ref={fileInputRef}
              type="file"
              aria-label="Upload attachment file"
              className="hidden"
              onChange={(e) => {
                const chosen = e.target.files?.[0];
                if (chosen) {
                  void handleFileUpload(chosen);
                }
              }}
            />
            <button
              type="button"
              disabled={isNew || uploading}
              onClick={() => fileInputRef.current?.click()}
              className="w-full min-h-[56px] px-3 py-3 rounded-[4px] border border-dashed border-[#4A4F5A] bg-[#111214] text-xs text-[#C6CBD2] hover:border-[#6FA8E8] disabled:opacity-50 cursor-pointer"
            >
              {isNew
                ? 'Save note first to attach files to /app/uploads'
                : uploading
                  ? 'Uploading to /app/uploads...'
                  : 'Drop files up to 10 MB or browse'}
            </button>
          </div>
        </aside>
      </div>

      <ConfirmDialog
        open={deleteDialogOpen}
        title="Delete note?"
        description={`This permanently removes '${title || 'this note'}' from PostgreSQL and unlinks ${attachments.length} attached file${attachments.length === 1 ? '' : 's'} in /app/uploads.`}
        confirmLabel="Delete permanently"
        busy={deleting}
        onCancel={() => setDeleteDialogOpen(false)}
        onConfirm={() => void handlePermanentDelete()}
      />
    </div>
  );
}
