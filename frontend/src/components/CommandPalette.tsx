import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Activity, Cloud, FileText, Folder, Search, Settings } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { api, AttachmentItem, NoteSummary } from '../lib/api';
import { CATEGORY_LABELS } from '../lib/format';

interface CommandItem {
  id: string;
  group: 'Pages' | 'Notes' | 'Files';
  label: string;
  meta?: string;
  to: string;
}

const STATIC_PAGES: CommandItem[] = [
  { id: 'page-notes', group: 'Pages', label: 'Notes', to: '/' },
  { id: 'page-files', group: 'Pages', label: 'Files', to: '/files' },
  { id: 'page-backups', group: 'Pages', label: 'Backups', to: '/backups' },
  { id: 'page-status', group: 'Pages', label: 'Runtime status', to: '/status' },
  { id: 'page-settings', group: 'Pages', label: 'Settings', to: '/settings' },
];

export function CommandPalette({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [notes, setNotes] = useState<NoteSummary[]>([]);
  const [files, setFiles] = useState<AttachmentItem[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);

  useEffect(() => {
    if (!open) {
      return;
    }
    setQuery('');
    setSelectedIndex(0);
    setTimeout(() => inputRef.current?.focus(), 0);

    let active = true;
    Promise.all([api.notes.list(), api.files.list()])
      .then(([notesRes, filesRes]) => {
        if (!active) {
          return;
        }
        setNotes(notesRes.items.slice(0, 8));
        setFiles(filesRes.items.slice(0, 6));
      })
      .catch(() => {
        // Palette continues functioning for static pages if API fetch fails.
      });

    return () => {
      active = false;
    };
  }, [open]);

  const items = useMemo<CommandItem[]>(() => {
    const q = query.trim().toLowerCase();
    const noteItems: CommandItem[] = notes.map((note) => ({
      id: `note-${note.id}`,
      group: 'Notes',
      label: note.title,
      meta: CATEGORY_LABELS[note.category],
      to: `/notes/${note.id}`,
    }));
    const fileItems: CommandItem[] = files.map((file) => ({
      id: `file-${file.id}`,
      group: 'Files',
      label: file.originalName,
      meta: file.note?.title || 'Vault',
      to: file.noteId ? `/notes/${file.noteId}` : '/files',
    }));

    const combined = [...STATIC_PAGES, ...noteItems, ...fileItems];
    if (!q) {
      return [...STATIC_PAGES, ...noteItems.slice(0, 4)];
    }
    return combined.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        (item.meta && item.meta.toLowerCase().includes(q)),
    );
  }, [query, notes, files]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  if (!open) {
    return null;
  }

  const handleSelect = (item: CommandItem) => {
    onClose();
    navigate(item.to);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setSelectedIndex((prev) => (items.length > 0 ? (prev + 1) % items.length : 0));
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      setSelectedIndex((prev) =>
        items.length > 0 ? (prev - 1 + items.length) % items.length : 0,
      );
      return;
    }
    if (event.key === 'Enter' && items[selectedIndex]) {
      event.preventDefault();
      handleSelect(items[selectedIndex]);
    }
  };

  const renderIcon = (item: CommandItem) => {
    if (item.id === 'page-files' || item.group === 'Files') {
      return <Folder className="w-4 h-4 text-[#9CA3AF]" />;
    }
    if (item.id === 'page-backups') {
      return <Cloud className="w-4 h-4 text-[#9CA3AF]" />;
    }
    if (item.id === 'page-status') {
      return <Activity className="w-4 h-4 text-[#9CA3AF]" />;
    }
    if (item.id === 'page-settings') {
      return <Settings className="w-4 h-4 text-[#9CA3AF]" />;
    }
    return <FileText className="w-4 h-4 text-[#9CA3AF]" />;
  };

  const groups: Array<'Pages' | 'Notes' | 'Files'> = ['Pages', 'Notes', 'Files'];

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0B0C0E]/80 flex items-start justify-center pt-16 sm:pt-24 px-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        className="w-full max-w-xl border border-[#4A4F5A] bg-[#191B1E] rounded-[4px] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3 border-b border-[#2E3138] bg-[#111214]">
          <Search className="w-4 h-4 text-[#9CA3AF] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Jump to note, file, or page..."
            className="w-full bg-transparent text-sm text-[#ECEEF1] placeholder:text-[#9CA3AF] focus:outline-none"
          />
          <div className="hidden sm:flex items-center gap-1.5 shrink-0 text-[11px] font-mono-data text-[#9CA3AF]">
            <span className="px-1.5 py-0.5 border border-[#2E3138] bg-[#191B1E] rounded-[4px]">
              ↑↓
            </span>
            <span className="px-1.5 py-0.5 border border-[#2E3138] bg-[#191B1E] rounded-[4px]">
              ↵
            </span>
            <span className="px-1.5 py-0.5 border border-[#2E3138] bg-[#191B1E] rounded-[4px]">
              Esc
            </span>
          </div>
        </div>

        <div className="max-h-96 overflow-y-auto py-2">
          {items.length === 0 ? (
            <div className="px-4 py-8 text-center text-sm text-[#9CA3AF]">
              No matching pages, notes, or files.
            </div>
          ) : (
            groups.map((group) => {
              const groupItems = items.filter((item) => item.group === group);
              if (groupItems.length === 0) {
                return null;
              }
              return (
                <div key={group} className="mb-1">
                  <div className="px-4 py-1.5 text-xs text-[#9CA3AF]">{group}</div>
                  {groupItems.map((item) => {
                    const globalIdx = items.findIndex((candidate) => candidate.id === item.id);
                    const active = globalIdx === selectedIndex;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleSelect(item)}
                        onMouseEnter={() => setSelectedIndex(globalIdx)}
                        className={`w-full px-4 py-2.5 flex items-center justify-between gap-3 text-left text-sm cursor-pointer ${
                          active
                            ? 'bg-[#19293D] text-[#ECEEF1]'
                            : 'text-[#C6CBD2] hover:bg-[#111214]'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          {renderIcon(item)}
                          <span className="truncate">{item.label}</span>
                        </span>
                        {item.meta ? (
                          <span className="text-xs text-[#9CA3AF] shrink-0">{item.meta}</span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
