import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../context/AuthContext';
import { api } from '../lib/api';
import { NoteEditorPage } from './NoteEditorPage';

describe('NoteEditorPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(api.auth, 'me').mockResolvedValue({
      id: 'u1',
      username: 'ops_tester',
      role: 'Administrator',
      lastLoginAt: '2026-04-12T08:00:00Z',
    });
  });

  it('switches Write/Preview safely, saves changes, and confirms permanent delete', async () => {
    const user = userEvent.setup();
    vi.spyOn(api.notes, 'get').mockResolvedValue({
      id: 'note-1',
      slug: 'pg-backup',
      title: 'PostgreSQL 17 automated backup',
      body: '# Drill\n<script>alert(1)</script>\n\n- Verified',
      category: 'RUNBOOK',
      pinned: true,
      deletedAt: null,
      authorId: 'u1',
      createdAt: '2026-04-12T08:00:00Z',
      updatedAt: '2026-04-12T08:14:00Z',
      attachments: [
        {
          id: 'att-1',
          noteId: 'note-1',
          originalName: 'pg-restore-verify.log',
          storedName: '1-pg-restore-verify.log',
          mimeType: 'text/plain',
          sizeBytes: 4200,
          sha256: 'abc123',
          createdAt: '2026-04-12T08:12:00Z',
        },
      ],
    });
    const updateSpy = vi.spyOn(api.notes, 'update').mockResolvedValue({
      id: 'note-1',
      slug: 'pg-backup',
      title: 'PostgreSQL 17 automated backup v2',
      body: '# Drill\n<script>alert(1)</script>\n\n- Verified',
      category: 'RUNBOOK',
      pinned: true,
      deletedAt: null,
      authorId: 'u1',
      createdAt: '2026-04-12T08:00:00Z',
      updatedAt: '2026-04-12T08:20:00Z',
      attachments: [
        {
          id: 'att-1',
          noteId: 'note-1',
          originalName: 'pg-restore-verify.log',
          storedName: '1-pg-restore-verify.log',
          mimeType: 'text/plain',
          sizeBytes: 4200,
          sha256: 'abc123',
          createdAt: '2026-04-12T08:12:00Z',
        },
      ],
    });
    const removeSpy = vi.spyOn(api.notes, 'remove').mockResolvedValue({
      id: 'note-1',
      title: 'PostgreSQL 17 automated backup v2',
      permanent: true,
      removedFiles: 1,
    });

    render(
      <MemoryRouter initialEntries={['/notes/note-1']}>
        <AuthProvider>
          <Routes>
            <Route path="/notes/:id" element={<NoteEditorPage />} />
            <Route path="/" element={<div>Notes Home</div>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    const titleInput = await screen.findByLabelText('Note title');
    expect(titleInput).toHaveValue('PostgreSQL 17 automated backup');
    expect(screen.getByText('pg-restore-verify.log')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Preview' }));
    const preview = screen.getByTestId('markdown-preview');
    expect(preview.innerHTML).toContain('<h1>Drill</h1>');
    expect(preview.innerHTML).not.toContain('<script');

    await user.clear(titleInput);
    await user.type(titleInput, 'PostgreSQL 17 automated backup v2');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith(
        'note-1',
        expect.objectContaining({ title: 'PostgreSQL 17 automated backup v2' }),
      );
    });

    await user.click(screen.getByRole('button', { name: 'Delete' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText(/unlinks 1 attached file in \/app\/uploads/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Delete permanently' }));
    await waitFor(() => {
      expect(removeSpy).toHaveBeenCalledWith('note-1', true);
    });
    expect(await screen.findByText('Notes Home')).toBeInTheDocument();
  });
});
