import { useCallback, useEffect, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { ApiErrorCallout, EmptyState, TableSkeleton } from '../components/UiStates';
import { useAuth } from '../context/AuthContext';
import { api, ApiError, NoteCategory, NotesListResponse, NoteSummary } from '../lib/api';
import { CATEGORY_LABELS, formatUtcTimestamp } from '../lib/format';

const CATEGORY_TABS: Array<{ key: '' | NoteCategory; label: string }> = [
  { key: '', label: 'All' },
  { key: 'RUNBOOK', label: 'Runbook' },
  { key: 'ARCHITECTURE', label: 'Architecture' },
  { key: 'INCIDENT', label: 'Incident' },
  { key: 'GENERAL', label: 'General' },
];

export function NotesPage() {
  const { handleAuthError } = useAuth();
  const navigate = useNavigate();

  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'' | NoteCategory>('');
  const [data, setData] = useState<NotesListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ApiError | null>(null);

  const [undoState, setUndoState] = useState<{
    id: string;
    title: string;
    secondsLeft: number;
  } | null>(null);

  const loadNotes = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.notes.list({ q: query, category });
      setData(res);
    } catch (err) {
      if (handleAuthError(err)) {
        navigate('/login?expired=1', { replace: true });
        return;
      }
      setError(
        err instanceof ApiError
          ? err
          : new ApiError(503, 'LOAD_FAILED', 'Unable to load notes', 'req_unknown'),
      );
    } finally {
      setLoading(false);
    }
  }, [query, category, handleAuthError, navigate]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadNotes();
    }, 120);
    return () => window.clearTimeout(timer);
  }, [loadNotes]);

  useEffect(() => {
    if (!undoState) {
      return;
    }
    if (undoState.secondsLeft <= 0) {
      setUndoState(null);
      return;
    }
    const timer = window.setTimeout(() => {
      setUndoState((prev) =>
        prev ? { ...prev, secondsLeft: prev.secondsLeft - 1 } : null,
      );
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [undoState]);

  const handleSoftDelete = async (note: NoteSummary) => {
    try {
      await api.notes.remove(note.id, false);
      setUndoState({ id: note.id, title: note.title, secondsLeft: 8 });
      await loadNotes();
    } catch (err) {
      if (handleAuthError(err)) {
        navigate('/login?expired=1', { replace: true });
        return;
      }
      setError(
        err instanceof ApiError
          ? err
          : new ApiError(500, 'DELETE_FAILED', 'Unable to delete note', 'req_unknown'),
      );
    }
  };

  const handleUndo = async () => {
    if (!undoState) {
      return;
    }
    const targetId = undoState.id;
    setUndoState(null);
    try {
      await api.notes.restore(targetId);
      await loadNotes();
    } catch (err) {
      if (handleAuthError(err)) {
        navigate('/login?expired=1', { replace: true });
        return;
      }
      setError(
        err instanceof ApiError
          ? err
          : new ApiError(500, 'RESTORE_FAILED', 'Unable to restore note', 'req_unknown'),
      );
    }
  };

  const counts = data?.counts ?? {
    all: 0,
    RUNBOOK: 0,
    ARCHITECTURE: 0,
    INCIDENT: 0,
    GENERAL: 0,
  };
  const items = data?.items ?? [];

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-medium text-[#ECEEF1] display-heading">Notes</h1>
          <p className="mt-1 text-sm text-[#9CA3AF]">
            Markdown runbooks, incident postmortems, and architecture notes persisted in PostgreSQL 17.
          </p>
        </div>

        <Link
          to="/notes/new"
          className="min-h-[40px] px-4 py-2 rounded-[4px] bg-[#E6A832] text-[#1C1508] text-sm font-medium inline-flex items-center justify-center gap-1.5 hover:brightness-105 shrink-0"
        >
          <Plus className="w-4 h-4 md:hidden" />
          <span>New note</span>
        </Link>
      </div>

      <div className="mt-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="relative w-full lg:max-w-xs">
          <Search className="w-4 h-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by title or body..."
            aria-label="Filter notes"
            className="w-full h-10 pl-9 pr-3 rounded-[4px] border border-[#2E3138] bg-[#0B0C0E] text-sm text-[#ECEEF1] placeholder:text-[#9CA3AF]"
          />
        </div>

        <div
          role="tablist"
          aria-label="Filter notes by category"
          className="flex items-center gap-5 border-b border-[#2E3138] overflow-x-auto"
        >
          {CATEGORY_TABS.map((tab) => {
            const active = category === tab.key;
            const label = tab.key === '' ? `${tab.label} (${counts.all})` : tab.label;
            return (
              <button
                key={tab.key || 'all'}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setCategory(tab.key)}
                className={`pb-2.5 text-sm whitespace-nowrap border-b-2 cursor-pointer ${
                  active
                    ? 'border-[#6FA8E8] text-[#ECEEF1] font-medium'
                    : 'border-transparent text-[#9CA3AF] hover:text-[#ECEEF1]'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-5">
        {loading ? (
          <TableSkeleton rows={5} />
        ) : error ? (
          <ApiErrorCallout
            title={`Failed to load notes (${error.status})`}
            message={error.message}
            requestId={error.requestId}
            onRetry={() => void loadNotes()}
          />
        ) : items.length === 0 ? (
          query || category ? (
            <EmptyState
              title="No matching notes"
              description="Clear the search filter or category selection to view all notes in PostgreSQL."
              actionLabel="Clear filters"
              onAction={() => {
                setQuery('');
                setCategory('');
              }}
            />
          ) : (
            <EmptyState
              title="No notes in this vault yet"
              description="Create your first runbook or architecture note to populate the PostgreSQL vault."
              actionLabel="Create first note"
              onAction={() => navigate('/notes/new')}
            />
          )
        ) : (
          <>
            <div className="hidden lg:block border border-[#2E3138] bg-[#191B1E] rounded-[4px] overflow-hidden">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#2E3138] text-xs font-medium text-[#9CA3AF]">
                    <th className="py-3 px-4 font-medium">Title</th>
                    <th className="py-3 px-4 font-medium w-36">Category</th>
                    <th className="py-3 px-4 font-medium w-20 text-right">Files</th>
                    <th className="py-3 px-4 font-medium w-48">Updated</th>
                    <th className="py-3 px-4 font-medium w-32 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#2E3138] text-sm">
                  {items.map((note) => (
                    <tr key={note.id} className="hover:bg-[#111214]">
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Link
                            to={`/notes/${note.id}`}
                            className="text-[#ECEEF1] hover:text-[#6FA8E8] truncate font-medium"
                          >
                            {note.title}
                          </Link>
                          {note.pinned ? (
                            <span className="shrink-0 px-2 py-0.5 rounded-[4px] border border-[#2E486B] bg-[#19293D] text-[#6FA8E8] text-[11px] font-medium">
                              Pinned
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-[#C6CBD2]">
                        {CATEGORY_LABELS[note.category]}
                      </td>
                      <td className="py-3.5 px-4 font-mono-data text-[#C6CBD2] text-right">
                        {note.attachmentCount}
                      </td>
                      <td className="py-3.5 px-4 font-mono-data text-xs text-[#C6CBD2]">
                        {formatUtcTimestamp(note.updatedAt)}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="inline-flex items-center gap-3">
                          <Link
                            to={`/notes/${note.id}`}
                            className="text-xs font-medium text-[#6FA8E8] hover:underline"
                          >
                            Open
                          </Link>
                          <button
                            type="button"
                            onClick={() => void handleSoftDelete(note)}
                            className="text-xs text-[#C6CBD2] hover:text-[#E56B63] cursor-pointer"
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

            <div className="hidden md:block lg:hidden border border-[#2E3138] bg-[#191B1E] rounded-[4px] overflow-hidden">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#2E3138] text-xs font-medium text-[#9CA3AF]">
                    <th className="py-3 px-4 font-medium">Title &amp; Category</th>
                    <th className="py-3 px-4 font-medium w-16 text-right">Files</th>
                    <th className="py-3 px-4 font-medium w-44">Updated</th>
                    <th className="py-3 px-4 font-medium w-28 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#2E3138] text-sm">
                  {items.map((note) => (
                    <tr key={note.id}>
                      <td className="py-3.5 px-4">
                        <Link
                          to={`/notes/${note.id}`}
                          className="text-[#ECEEF1] font-medium block"
                        >
                          {note.title}
                        </Link>
                        <div className="mt-1.5 flex items-center gap-2">
                          {note.pinned ? (
                            <span className="px-2 py-0.5 rounded-[4px] border border-[#2E486B] bg-[#19293D] text-[#6FA8E8] text-[11px]">
                              Pinned
                            </span>
                          ) : null}
                          <span
                            className={`px-2 py-0.5 rounded-[4px] border text-[11px] ${
                              note.category === 'INCIDENT'
                                ? 'border-[#E56B63]/50 bg-[#2E1616] text-[#E56B63]'
                                : 'border-[#2E3138] bg-[#111214] text-[#C6CBD2]'
                            }`}
                          >
                            {CATEGORY_LABELS[note.category]}
                          </span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 font-mono-data text-[#C6CBD2] text-right align-top">
                        {note.attachmentCount}
                      </td>
                      <td className="py-3.5 px-4 font-mono-data text-xs text-[#C6CBD2] align-top">
                        {formatUtcTimestamp(note.updatedAt)}
                      </td>
                      <td className="py-3.5 px-4 text-right align-top">
                        <Link
                          to={`/notes/${note.id}`}
                          className="inline-flex items-center px-3 py-1.5 rounded-[4px] border border-[#2E3138] bg-[#111214] text-xs font-medium text-[#ECEEF1]"
                        >
                          Open
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="md:hidden space-y-3">
              {items.map((note) => (
                <article
                  key={note.id}
                  className="border border-[#2E3138] bg-[#191B1E] rounded-[4px] p-4 flex items-start justify-between gap-3"
                >
                  <div className="min-w-0 flex-1">
                    <Link
                      to={`/notes/${note.id}`}
                      className="text-sm font-medium text-[#ECEEF1] leading-snug block"
                    >
                      {note.title}
                    </Link>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-[4px] border text-[11px] ${
                          note.category === 'INCIDENT'
                            ? 'border-[#E56B63]/50 bg-[#2E1616] text-[#E56B63]'
                            : 'border-[#2E3138] bg-[#111214] text-[#C6CBD2]'
                        }`}
                      >
                        {CATEGORY_LABELS[note.category]}
                      </span>
                      {note.pinned ? (
                        <span className="px-2 py-0.5 rounded-[4px] border border-[#2E486B] bg-[#19293D] text-[#6FA8E8] text-[11px]">
                          Pinned
                        </span>
                      ) : null}
                    </div>
                    <div className="mt-2.5 flex flex-wrap items-center gap-3 text-xs font-mono-data text-[#9CA3AF]">
                      <span>
                        {note.attachmentCount} {note.attachmentCount === 1 ? 'file' : 'files'}
                      </span>
                      <span>{formatUtcTimestamp(note.updatedAt)}</span>
                    </div>
                  </div>
                  <div className="flex flex-col gap-2 shrink-0">
                    <Link
                      to={`/notes/${note.id}`}
                      className="min-h-[44px] px-3.5 rounded-[4px] border border-[#2E3138] bg-[#111214] text-xs font-medium text-[#ECEEF1] inline-flex items-center justify-center"
                    >
                      Open
                    </Link>
                    <button
                      type="button"
                      onClick={() => void handleSoftDelete(note)}
                      className="min-h-[44px] px-3.5 rounded-[4px] border border-[#2E3138] bg-[#111214] text-xs text-[#E56B63] cursor-pointer"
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

      {undoState ? (
        <div
          role="status"
          className="fixed bottom-16 md:bottom-6 left-1/2 -translate-x-1/2 z-40 border border-[#4A4F5A] bg-[#191B1E] rounded-[4px] px-4 py-2.5 flex items-center gap-4 text-sm max-w-[92vw]"
        >
          <span className="text-[#ECEEF1] truncate">
            Deleted &lsquo;{undoState.title}&rsquo;
          </span>
          <button
            type="button"
            onClick={() => void handleUndo()}
            className="text-[#6FA8E8] font-medium shrink-0 cursor-pointer hover:underline"
          >
            Undo ({undoState.secondsLeft}s)
          </button>
          <button
            type="button"
            onClick={() => setUndoState(null)}
            className="text-[#9CA3AF] shrink-0 cursor-pointer hover:text-[#ECEEF1]"
          >
            Dismiss
          </button>
        </div>
      ) : null}
    </div>
  );
}
