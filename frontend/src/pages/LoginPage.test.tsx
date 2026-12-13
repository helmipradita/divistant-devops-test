import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../context/AuthContext';
import { api } from '../lib/api';
import { LoginPage } from './LoginPage';

describe('LoginPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(api.auth, 'me').mockRejectedValue(new Error('unauthenticated'));
    vi.spyOn(api.auth, 'meta').mockResolvedValue({
      region: 'ap-southeast-2',
      database: 'PostgreSQL 17',
      storage: '/app/uploads',
      edgeTls: "Nginx + Certbot Let's Encrypt",
      authMode: 'JWT HttpOnly Cookie',
    });
  });

  it('renders neutral empty inputs with zero hardcoded credentials and displays spec table', async () => {
    render(
      <MemoryRouter initialEntries={['/login']}>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    const usernameInput = await screen.findByPlaceholderText('Enter username');
    const passwordInput = screen.getByPlaceholderText('Enter password');

    expect(usernameInput).toHaveValue('');
    expect(passwordInput).toHaveValue('');
    expect(screen.getByText('AWS ap-southeast-2')).toBeInTheDocument();
    expect(screen.getByText('PostgreSQL 17')).toBeInTheDocument();
    expect(screen.getByText("Nginx + Certbot Let's Encrypt")).toBeInTheDocument();
    expect(screen.queryByText(/default operator/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/caddy/i)).not.toBeInTheDocument();
  });

  it('shows expired session banner on ?expired=1 and submits login credentials', async () => {
    const user = userEvent.setup();
    const loginSpy = vi.spyOn(api.auth, 'login').mockResolvedValue({
      user: {
        id: 'u1',
        username: 'ops_tester',
        role: 'Administrator',
        lastLoginAt: '2026-04-12T08:00:00Z',
      },
    });

    render(
      <MemoryRouter initialEntries={['/login?expired=1']}>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/" element={<div>Notes Workspace</div>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(
      await screen.findByText('Session expired — sign in again to continue.'),
    ).toBeInTheDocument();

    await user.type(screen.getByLabelText('Username'), 'ops_tester');
    await user.type(screen.getByLabelText('Password'), 'synthetic-test-secret');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => {
      expect(loginSpy).toHaveBeenCalledWith('ops_tester', 'synthetic-test-secret');
    });
    expect(await screen.findByText('Notes Workspace')).toBeInTheDocument();
  });
});
