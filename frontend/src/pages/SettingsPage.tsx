import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ApiErrorCallout } from '../components/UiStates';
import { useAuth } from '../context/AuthContext';
import { api, ApiError, RuntimeEnvironment } from '../lib/api';
import { formatUtcTimestamp } from '../lib/format';

type SettingsTab = 'account' | 'security' | 'environment';

export function SettingsPage() {
  const { user, logout, handleAuthError } = useAuth();
  const navigate = useNavigate();

  const [tab, setTab] = useState<SettingsTab>('account');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);

  const [envData, setEnvData] = useState<RuntimeEnvironment | null>(null);
  const [envError, setEnvError] = useState<ApiError | null>(null);

  useEffect(() => {
    if (tab !== 'environment' || envData) {
      return;
    }
    api.status
      .environment()
      .then((res) => setEnvData(res))
      .catch((err) => {
        if (handleAuthError(err)) {
          navigate('/login?expired=1', { replace: true });
          return;
        }
        setEnvError(
          err instanceof ApiError
            ? err
            : new ApiError(500, 'ENV_LOAD_ERROR', 'Unable to load environment metadata', 'req_unknown'),
        );
      });
  }, [tab, envData, handleAuthError, navigate]);

  const handleUpdatePassword = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPasswordError(null);
    setPasswordSuccess(null);

    if (newPassword.length < 12) {
      setPasswordError('New password must be at least 12 characters');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('New password and confirmation do not match');
      return;
    }

    setSavingPassword(true);
    try {
      const res = await api.auth.changePassword(currentPassword, newPassword);
      setPasswordSuccess(res.message || 'Password updated');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      if (handleAuthError(err)) {
        navigate('/login?expired=1', { replace: true });
        return;
      }
      setPasswordError(err instanceof ApiError ? err.message : 'Unable to update password');
    } finally {
      setSavingPassword(false);
    }
  };

  const handleSignOut = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div>
      <h1 className="text-2xl font-medium text-[#ECEEF1] display-heading">Settings</h1>

      <div
        role="tablist"
        aria-label="Settings sections"
        className="mt-4 flex items-center gap-6 border-b border-[#2E3138]"
      >
        {(
          [
            { key: 'account', label: 'Account' },
            { key: 'security', label: 'Security' },
            { key: 'environment', label: 'Environment' },
          ] as Array<{ key: SettingsTab; label: string }>
        ).map((item) => {
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(item.key)}
              className={`pb-2.5 text-sm border-b-2 cursor-pointer ${
                active
                  ? 'border-[#6FA8E8] text-[#ECEEF1] font-medium'
                  : 'border-transparent text-[#9CA3AF] hover:text-[#ECEEF1]'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {tab === 'environment' ? (
        <section
          role="tabpanel"
          aria-label="Environment"
          className="mt-6 border border-[#2E3138] bg-[#191B1E] rounded-[4px] p-5 max-w-3xl"
        >
          <h2 className="text-base font-medium text-[#ECEEF1]">Runtime Environment</h2>
          {envError ? (
            <div className="mt-4">
              <ApiErrorCallout
                title="Unable to fetch environment metadata"
                message={envError.message}
                requestId={envError.requestId}
              />
            </div>
          ) : !envData ? (
            <div className="mt-4 text-sm text-[#9CA3AF]">Loading runtime metadata...</div>
          ) : (
            <dl className="mt-4 border-t border-[#2E3138] divide-y divide-[#2E3138] text-sm">
              {[
                ['Region', envData.region],
                ['Application domain', envData.appDomain],
                ['Grafana domain', envData.grafanaDomain],
                ['Database engine', envData.databaseEngine],
                ['Edge TLS', envData.tlsMode],
                ['Secrets mode', envData.secretsMode],
                ['Uploads path', envData.uploadsDir],
                ['Backups path', envData.backupsDir],
                ['S3 backup bucket', envData.s3BackupBucket],
                ['Node.js runtime', envData.nodeVersion],
              ].map(([label, val]) => (
                <div
                  key={label}
                  className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 sm:gap-4"
                >
                  <dt className="text-[#9CA3AF] shrink-0">{label}</dt>
                  <dd className="min-w-0 font-mono-data text-xs sm:text-sm text-[#ECEEF1] break-words sm:text-right">
                    {val}
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </section>
      ) : tab === 'account' ? (
        <section
          role="tabpanel"
          aria-label="Account"
          className="mt-6 border border-[#2E3138] bg-[#191B1E] rounded-[4px] p-5 max-w-3xl"
        >
          <h2 className="text-base font-medium text-[#ECEEF1]">Operator Account</h2>
          <p className="mt-1 text-xs text-[#9CA3AF]">
            Active session identity loaded from <code className="font-mono-data">/api/auth/me</code>.
          </p>
          <dl className="mt-4 border-t border-[#2E3138] divide-y divide-[#2E3138] text-sm">
            <div className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 sm:gap-4">
              <dt className="text-[#9CA3AF] shrink-0">Username</dt>
              <dd className="min-w-0 break-words sm:text-right text-[#ECEEF1]">
                {user?.username || '—'}
              </dd>
            </div>
            <div className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 sm:gap-4">
              <dt className="text-[#9CA3AF] shrink-0">Role</dt>
              <dd className="min-w-0 break-words sm:text-right text-[#ECEEF1]">
                {user?.role || 'Administrator'}
              </dd>
            </div>
            <div className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 sm:gap-4">
              <dt className="text-[#9CA3AF] shrink-0">Session</dt>
              <dd className="min-w-0 break-words sm:text-right text-[#ECEEF1]">
                {user?.sessionType || 'JWT HttpOnly Cookie'}
              </dd>
            </div>
            <div className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 sm:gap-4">
              <dt className="text-[#9CA3AF] shrink-0">Account created</dt>
              <dd className="min-w-0 font-mono-data text-xs text-[#ECEEF1] break-words sm:text-right">
                {user?.createdAt ? formatUtcTimestamp(user.createdAt) : '—'}
              </dd>
            </div>
            <div className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 sm:gap-4">
              <dt className="text-[#9CA3AF] shrink-0">Last sign-in</dt>
              <dd className="min-w-0 font-mono-data text-xs text-[#ECEEF1] break-words sm:text-right">
                {formatUtcTimestamp(user?.lastLoginAt)}
              </dd>
            </div>
          </dl>

          <div className="mt-5 pt-4 border-t border-[#2E3138] flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setTab('security')}
              className="min-h-[40px] px-4 py-2 rounded-[4px] border border-[#2E3138] bg-[#111214] text-sm text-[#ECEEF1] hover:border-[#4A4F5A] cursor-pointer"
            >
              Manage password
            </button>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="min-h-[40px] px-4 py-2 rounded-[4px] border border-[#E56B63]/60 bg-[#2E1616] text-sm text-[#ECEEF1] hover:border-[#E56B63] cursor-pointer"
            >
              Sign out
            </button>
          </div>
        </section>
      ) : (
        <div
          role="tabpanel"
          aria-label="Security"
          className="mt-6 grid grid-cols-1 lg:grid-cols-2 gap-6 items-start"
        >
          <section className="border border-[#2E3138] bg-[#191B1E] rounded-[4px] p-5">
            <h2 className="text-base font-medium text-[#ECEEF1]">Change password</h2>
            <form onSubmit={(e) => void handleUpdatePassword(e)} className="mt-4 space-y-4">
              <div>
                <label
                  htmlFor="current-password"
                  className="block text-xs text-[#C6CBD2] mb-1.5"
                >
                  Current password
                </label>
                <input
                  id="current-password"
                  type="password"
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Enter current password"
                  required
                  className="w-full h-10 px-3 rounded-[4px] border border-[#2E3138] bg-[#0B0C0E] text-sm text-[#ECEEF1] placeholder:text-[#9CA3AF]"
                />
              </div>

              <div>
                <label
                  htmlFor="new-password"
                  className="block text-xs text-[#C6CBD2] mb-1.5"
                >
                  New password
                </label>
                <input
                  id="new-password"
                  type="password"
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Enter new password"
                  required
                  className="w-full h-10 px-3 rounded-[4px] border border-[#2E3138] bg-[#0B0C0E] text-sm text-[#ECEEF1] placeholder:text-[#9CA3AF]"
                />
                <p className="mt-1.5 text-xs text-[#9CA3AF]">Minimum 12 characters</p>
              </div>

              <div>
                <label
                  htmlFor="confirm-password"
                  className="block text-xs text-[#C6CBD2] mb-1.5"
                >
                  Confirm new password
                </label>
                <input
                  id="confirm-password"
                  type="password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter new password"
                  required
                  className="w-full h-10 px-3 rounded-[4px] border border-[#2E3138] bg-[#0B0C0E] text-sm text-[#ECEEF1] placeholder:text-[#9CA3AF]"
                />
              </div>

              {passwordError ? (
                <div
                  role="alert"
                  className="border border-[#E56B63] bg-[#2E1616] rounded-[4px] px-3 py-2 text-xs text-[#ECEEF1]"
                >
                  {passwordError}
                </div>
              ) : null}

              {passwordSuccess ? (
                <div
                  role="status"
                  className="border border-[#49C689]/40 bg-[#142920] rounded-[4px] px-3 py-2 text-xs text-[#49C689]"
                >
                  {passwordSuccess}
                </div>
              ) : null}

              <button
                type="submit"
                disabled={savingPassword}
                className="min-h-[40px] px-4 py-2 rounded-[4px] bg-[#E6A832] text-[#1C1508] text-sm font-medium hover:brightness-105 disabled:opacity-60 cursor-pointer"
              >
                {savingPassword ? 'Updating...' : 'Update password'}
              </button>
            </form>
          </section>

          <section className="border border-[#2E3138] bg-[#191B1E] rounded-[4px] p-5">
            <h2 className="text-base font-medium text-[#ECEEF1]">Session &amp; Secret Hygiene</h2>
            <p className="mt-1 text-xs text-[#9CA3AF]">
              Runtime authentication and credential safeguards enforced across the stack.
            </p>
            <dl className="mt-4 border-t border-[#2E3138] divide-y divide-[#2E3138] text-sm">
              {[
                ['Session cookie', 'HttpOnly JWT (SameSite=Lax)'],
                ['Password hashing', 'bcrypt (10 rounds)'],
                ['Secret delivery', 'Docker file-based (*_FILE)'],
                ['Registration', 'Disabled (single operator)'],
              ].map(([label, val]) => (
                <div
                  key={label}
                  className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 sm:gap-4"
                >
                  <dt className="text-[#9CA3AF] shrink-0">{label}</dt>
                  <dd className="min-w-0 font-mono-data text-xs sm:text-sm text-[#ECEEF1] break-words sm:text-right">
                    {val}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        </div>
      )}
    </div>
  );
}
