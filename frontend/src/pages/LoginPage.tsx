import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, FileText } from 'lucide-react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { api, ApiError, PublicAuthMeta } from '../lib/api';

const FALLBACK_META: PublicAuthMeta = {
  region: 'ap-southeast-2',
  database: 'PostgreSQL 17',
  storage: '/app/uploads',
  edgeTls: "Nginx + Certbot Let's Encrypt",
  authMode: 'JWT HttpOnly Cookie',
};

export function LoginPage() {
  const { user, loading, login } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const sessionExpired = searchParams.get('expired') === '1';

  const [meta, setMeta] = useState<PublicAuthMeta>(FALLBACK_META);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    api.auth
      .meta()
      .then((res) => {
        if (active) {
          setMeta(res);
        }
      })
      .catch(() => {
        // Keep neutral static specification fallback if offline.
      });
    return () => {
      active = false;
    };
  }, []);

  if (!loading && user) {
    return <Navigate to="/" replace />;
  }

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(username.trim(), password);
      navigate('/', { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Unable to sign in. Verify API availability.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#111214] text-[#ECEEF1] flex items-center justify-center px-4 sm:px-6 py-10">
      <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_400px] gap-10 lg:gap-16 items-center">
        <div>
          <div className="inline-flex items-center gap-2.5">
            <span className="w-7 h-7 rounded-[4px] border border-[#E6A832] bg-[#2B2110] text-[#E6A832] inline-flex items-center justify-center">
              <FileText className="w-4 h-4" />
            </span>
            <span className="text-base font-medium text-[#ECEEF1]">DevNotes</span>
          </div>

          <h1 className="mt-6 text-3xl sm:text-[36px] font-medium text-[#ECEEF1] display-heading leading-tight">
            Engineering notes and file vault
          </h1>
          <p className="mt-3 text-sm sm:text-[15px] text-[#9CA3AF] max-w-md leading-relaxed">
            Self-hosted Markdown notes, <code className="font-mono-data text-[#C6CBD2]">/app/uploads</code> file vault, automated S3 backups, and runtime diagnostics.
          </p>

          <dl className="mt-8 border-t border-[#2E3138] divide-y divide-[#2E3138] max-w-md text-sm">
            <div className="py-3 flex items-center justify-between gap-4">
              <dt className="text-[#9CA3AF] shrink-0">Region</dt>
              <dd className="min-w-0 text-right break-words font-mono-data text-[#ECEEF1]">AWS {meta.region}</dd>
            </div>
            <div className="py-3 flex items-center justify-between gap-4">
              <dt className="text-[#9CA3AF] shrink-0">Database</dt>
              <dd className="min-w-0 text-right break-words font-mono-data text-[#ECEEF1]">{meta.database}</dd>
            </div>
            <div className="py-3 flex items-center justify-between gap-4">
              <dt className="text-[#9CA3AF] shrink-0">Storage</dt>
              <dd className="min-w-0 text-right break-words font-mono-data text-[#ECEEF1]">{meta.storage}</dd>
            </div>
            <div className="py-3 flex items-center justify-between gap-4">
              <dt className="text-[#9CA3AF] shrink-0">Edge TLS</dt>
              <dd className="min-w-0 text-right break-words text-[#ECEEF1]">{meta.edgeTls}</dd>
            </div>
            <div className="py-3 flex items-center justify-between gap-4">
              <dt className="text-[#9CA3AF] shrink-0">Session</dt>
              <dd className="min-w-0 text-right break-words text-[#ECEEF1]">{meta.authMode}</dd>
            </div>
          </dl>
        </div>

        <section
          aria-label="Operator sign in"
          className="border border-[#2E3138] bg-[#191B1E] rounded-[4px] p-6 sm:p-7 w-full"
        >
          <h2 className="text-lg font-medium text-[#ECEEF1] display-heading">
            Sign in to DevNotes
          </h2>

          {sessionExpired ? (
            <div
              role="status"
              className="mt-4 border border-[#E6A832]/60 bg-[#2B2110] rounded-[4px] px-3.5 py-2.5 text-xs text-[#E6A832]"
            >
              Session expired — sign in again to continue.
            </div>
          ) : null}

          <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="login-username"
                className="block text-xs text-[#C6CBD2] mb-1.5"
              >
                Username
              </label>
              <input
                id="login-username"
                name="username"
                type="text"
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Enter username"
                required
                className="w-full h-10 px-3 rounded-[4px] border border-[#2E3138] bg-[#0B0C0E] text-sm text-[#ECEEF1] placeholder:text-[#9CA3AF]"
              />
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="block text-xs text-[#C6CBD2] mb-1.5"
              >
                Password
              </label>
              <div className="relative">
                <input
                  id="login-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  required
                  className="w-full h-10 pl-3 pr-10 rounded-[4px] border border-[#2E3138] bg-[#0B0C0E] text-sm text-[#ECEEF1] placeholder:text-[#9CA3AF]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute inset-y-0 right-0 px-3 inline-flex items-center text-[#9CA3AF] hover:text-[#ECEEF1] cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {error ? (
              <div
                role="alert"
                className="border border-[#E56B63] bg-[#2E1616] rounded-[4px] px-3 py-2 text-xs text-[#ECEEF1]"
              >
                {error}
              </div>
            ) : null}

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[40px] rounded-[4px] bg-[#E6A832] text-[#1C1508] text-sm font-medium hover:brightness-105 disabled:opacity-60 cursor-pointer"
            >
              {submitting ? 'Signing in...' : 'Sign in'}
            </button>
          </form>

          <div className="mt-5 pt-4 border-t border-[#2E3138] text-center">
            <Link
              to="/status"
              className="text-xs text-[#6FA8E8] hover:underline"
            >
              Check public runtime status
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
