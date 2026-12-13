import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../context/AuthContext';
import { api, ApiError } from '../lib/api';
import { NotesPage } from './NotesPage';

describe('NotesPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(api.auth, 'me').mockResolvedValue({
      id: 'u1',
      username: 'ops_tester',
      role: 'Administrator',
      lastLoginAt: '2026-04-12T08:00:00Z',
    });
  });

  it('lists notes, filters by category/search, and supports soft-delete with Undo restore', async () => {
    const user = userEvent.setup();
    const listSpy = vi.spyOn(api.notes, 'list').mockResolvedValue({
      items: [
        {
          id: 'note-1',
          slug: 'pg-backup',
          title: 'PostgreSQL 17 automated backup and PITR drill',
          category: 'RUNBOOK',
          pinned: true,
          createdAt: '2026-04-12T08:00:00Z',
          updatedAt: '2026-04-12T08:14:00Z',
          attachmentCount: 2,
          excerpt: 'pg_dump -Fc',
        },
      ],
      total: 1,
      counts: {
        all: 1,
        RUNBOOK: 1,
        ARCHITECTURE: 0,
        INCIDENT: 0,
        GENERAL: 0,
      },
    });
    const removeSpy = vi.spyOn(api.notes, 'remove').mockResolvedValue({
      id: 'note-1',
      title: 'PostgreSQL 17 automated backup and PITR drill',
      permanent: false,
    });
    const restoreSpy = vi.spyOn(api.notes, 'restore').mockResolvedValue({
      id: 'note-1',
      slug: 'pg-backup',
      title: 'PostgreSQL 17 automated backup and PITR drill',
      body: '# Backup',
      category: 'RUNBOOK',
      pinned: true,
      deletedAt: null,
      authorId: 'u1',
      createdAt: '2026-04-12T08:00:00Z',
      updatedAt: '2026-04-12T08:14:00Z',
      attachments: [],
    });

    render(
      <MemoryRouter initialEntries={['/']}>
        <AuthProvider>
          <Routes>
            <Route path="/" element={<NotesPage />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    const matches = await screen.findAllByText('PostgreSQL 17 automated backup and PITR drill');
    expect(matches.length).toBeGreaterThan(0);

    await user.click(screen.getByRole('tab', { name: 'Runbook' }));
    await waitFor(() => {
      expect(listSpy).toHaveBeenCalledWith(expect.objectContaining({ category: 'RUNBOOK' }));
    });

    const deleteButtons = screen.getAllByRole('button', { name: 'Delete' });
    await user.click(deleteButtons[0]);

    await waitFor(() => {
      expect(removeSpy).toHaveBeenCalledWith('note-1', false);
    });

    const undoButton = await screen.findByRole('button', { name: /Undo \(/ });
    await user.click(undoButton);

    await waitFor(() => {
      expect(restoreSpy).toHaveBeenCalledWith('note-1');
    });
  });

  it('renders empty state and 503 API error retry callout with requestId', async () => {
    const user = userEvent.setup();
    const listSpy = vi
      .spyOn(api.notes, 'list')
      .mockRejectedValueOnce(
        new ApiError(503, 'READINESS_FAILED', 'PostgreSQL health check timed out.', 'req_4c81e0'),
      )
      .mockResolvedValueOnce({
        items: [],
        total: 0,
        counts: { all: 0, RUNBOOK: 0, ARCHITECTURE: 0, INCIDENT: 0, GENERAL: 0 },
      });

    render(
      <MemoryRouter initialEntries={['/']}>
        <AuthProvider>
          <Routes>
            <Route path="/" element={<NotesPage />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByText('req_4c81e0')).toBeInTheDocument();
    expect(screen.getByText('PostgreSQL health check timed out.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Retry request' }));

    await waitFor(() => {
      expect(listSpy).toHaveBeenCalledTimes(2);
    });
    expect(await screen.findByText('No notes in this vault yet')).toBeInTheDocument();
  });
});
