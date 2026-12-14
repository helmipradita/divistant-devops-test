import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../App';
import { AuthProvider } from '../context/AuthContext';
import { api, ApiError } from '../lib/api';

describe('Console Pages (Status, Backups, Files, Settings & CommandPalette)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(api.auth, 'me').mockResolvedValue({
      id: 'u1',
      username: 'ops_tester',
      role: 'Administrator',
      lastLoginAt: '2026-04-12T07:32:00Z',
      sessionType: 'JWT HttpOnly Cookie',
    });
  });

  it('displays readiness probe and triggers DRILL_500 trace on /status', async () => {
    const user = userEvent.setup();
    const fullSha = 'e021e19ef78a56f1d823775504877ee2d59125c2';
    vi.spyOn(api.status, 'ready').mockResolvedValue({
      status: 'ok',
      db: 'connected',
      dbLatencyMs: 4,
      uploadsWritable: true,
      uploadsBytes: 4800000,
      version: '1.4.0',
      commitSha: fullSha,
      uptimeSeconds: 26640,
      timestamp: '2026-04-12T08:15:42Z',
    });
    vi.spyOn(api.status, 'drill500').mockRejectedValue(
      new ApiError(500, 'DRILL_500', 'Simulated 500 trace for Loki verification', 'req_9f31c2', {
        logql: '{service="devnotes-api"} |= "DRILL_500"',
      }),
    );

    render(
      <MemoryRouter initialEntries={['/status']}>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByText('4 ms')).toBeInTheDocument();
    expect(screen.getByText('Connected')).toBeInTheDocument();
    expect(screen.getByText('7h 24m')).toBeInTheDocument();
    expect(screen.getByTitle(fullSha)).toHaveTextContent('e021e19');
    expect(screen.getByTestId('readiness-json').textContent).toContain(fullSha);
    expect(screen.getByTestId('operator-badge')).toHaveTextContent('ops_tester');

    await user.click(screen.getByRole('button', { name: /Trigger 500 log/i }));
    await waitFor(() => {
      expect(screen.getByTestId('drill-500-json').textContent).toContain('DRILL_500');
      expect(screen.getByTestId('drill-500-json').textContent).toContain('req_9f31c2');
    });
  });

  it('verifies backup snapshot integrity on /backups and renders file summary on /files', async () => {
    const user = userEvent.setup();
    vi.spyOn(api.backups, 'list').mockResolvedValue({
      policy: {
        schedule: 'Daily 02:00 UTC',
        localRetentionDays: 3,
        remoteRetentionDays: 14,
        remoteArchive: 'AWS S3 (14 days)',
        encryption: 'SSE-S3 AES-256 + SHA-256',
        bucket: 'devnotes-backups',
        region: 'ap-southeast-2',
      },
      snapshots: [
        {
          id: 'b1',
          snapshotId: '2026-04-12T0200Z',
          createdAt: '2026-04-12T02:00:14Z',
          dbDumpBytes: 14200000,
          uploadsBytes: 4800000,
          sha256: '8f4a21c900000000000000000000000000000000000000000000000000000000',
          storeLocation: 'Local + S3',
          status: 'VERIFIED',
          verifiedAt: '2026-04-12T02:00:20Z',
          notes: null,
        },
      ],
    });
    const verifySpy = vi.spyOn(api.backups, 'verify').mockResolvedValue({
      snapshotId: '2026-04-12T0200Z',
      status: 'VERIFIED',
      verified: true,
      sha256: '8f4a21c900000000000000000000000000000000000000000000000000000000',
      verifiedAt: '2026-04-12T08:30:00Z',
      source: 'disk',
    });

    const { unmount } = render(
      <MemoryRouter initialEntries={['/backups']}>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(await screen.findAllByText('2026-04-12T0200Z')).not.toHaveLength(0);
    await user.click(screen.getAllByRole('button', { name: 'Verify' })[0]);
    await waitFor(() => {
      expect(verifySpy).toHaveBeenCalledWith('2026-04-12T0200Z');
    });
    unmount();

    vi.spyOn(api.files, 'list').mockResolvedValue({
      items: [],
      summary: {
        totalFiles: 6,
        totalBytes: 5033164,
        mountPath: '/app/uploads',
      },
    });

    render(
      <MemoryRouter initialEntries={['/files']}>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByText('6')).toBeInTheDocument();
    expect(screen.getByText('4.8 MB')).toBeInTheDocument();
  });

  it('validates password rules on /settings and opens ⌘K Command Palette', async () => {
    const user = userEvent.setup();
    vi.spyOn(api.notes, 'list').mockResolvedValue({
      items: [],
      total: 0,
      counts: { all: 0, RUNBOOK: 0, ARCHITECTURE: 0, INCIDENT: 0, GENERAL: 0 },
    });
    vi.spyOn(api.files, 'list').mockResolvedValue({
      items: [],
      summary: { totalFiles: 0, totalBytes: 0, mountPath: '/app/uploads' },
    });

    render(
      <MemoryRouter initialEntries={['/settings']}>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Operator Account')).toBeInTheDocument();
    expect(screen.queryByText('Change password')).not.toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Security' }));
    expect(screen.queryByText('Operator Account')).not.toBeInTheDocument();
    expect(await screen.findByText('Change password')).toBeInTheDocument();
    expect(screen.getByText('Session & Secret Hygiene')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Current password'), 'old-secret-pass');
    await user.type(screen.getByLabelText('New password'), 'short');
    await user.type(screen.getByLabelText('Confirm new password'), 'short');
    await user.click(screen.getByRole('button', { name: 'Update password' }));

    expect(
      await screen.findByText('New password must be at least 12 characters'),
    ).toBeInTheDocument();

    await user.keyboard('{Control>}k{/Control}');
    expect(
      await screen.findByPlaceholderText('Jump to note, file, or page...'),
    ).toBeInTheDocument();
  });
});
