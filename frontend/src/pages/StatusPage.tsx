import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, BarChart3, Check, Copy, Play } from 'lucide-react';
import { Link } from 'react-router-dom';
import { AppShell } from '../components/AppShell';
import { useAuth } from '../context/AuthContext';
import { api, ApiError, Drill500Response, GRAFANA_URL, ReadyHealth } from '../lib/api';
import { formatBytes, formatShortSha, formatUptime } from '../lib/format';

const DEFAULT_LOGQL = '{service="devnotes-api"} |= "DRILL_500"';

export function StatusPage() {
  const { user, loading: authLoading } = useAuth();

  const [ready, setReady] = useState<ReadyHealth | null>(null);
  const [readyStatus, setReadyStatus] = useState<number>(200);
  const [readyRaw, setReadyRaw] = useState<Record<string, unknown> | null>(null);
  const [checking, setChecking] = useState(true);

  const [drillPayload, setDrillPayload] = useState<Drill500Response | null>(null);
  const [drillNotice, setDrillNotice] = useState<string | null>(null);
  const [drilling, setDrilling] = useState(false);
  const [copiedLogql, setCopiedLogql] = useState(false);

  const runReadinessCheck = useCallback(async () => {
    setChecking(true);
    try {
      const res = await api.status.ready();
      setReady(res);
      setReadyStatus(200);
      setReadyRaw(res as unknown as Record<string, unknown>);
    } catch (err) {
      if (err instanceof ApiError) {
        setReadyStatus(err.status);
        setReadyRaw(
          Object.keys(err.payload).length > 0
            ? err.payload
            : {
                statusCode: err.status,
                code: err.code,
                message: err.message,
                requestId: err.requestId,
              },
        );
      } else {
        setReadyStatus(503);
        setReadyRaw({ status: 'degraded', message: 'Readiness probe unreachable' });
      }
      setReady(null);
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    void runReadinessCheck();
  }, [runReadinessCheck]);

  const handleTriggerDrill500 = async () => {
    setDrillNotice(null);
    setDrilling(true);
    try {
      const res = await api.status.drill500();
      setDrillPayload(res);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 401) {
          setDrillNotice('Sign in as an operator to trigger a controlled Loki 500 trace.');
        } else {
          setDrillPayload({
            statusCode: err.status,
            code: err.code,
            message: err.message,
            requestId: err.requestId,
            service: 'devnotes-api',
            path: '/api/status/drill-500',
            timestamp: new Date().toISOString(),
            logql:
              typeof err.payload.logql === 'string' ? err.payload.logql : DEFAULT_LOGQL,
          });
        }
      } else {
        setDrillNotice('Unable to reach /api/status/drill-500');
      }
    } finally {
      setDrilling(false);
    }
  };

  const logql = drillPayload?.logql || DEFAULT_LOGQL;

  const handleCopyLogql = async () => {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(logql);
      setCopiedLogql(true);
      window.setTimeout(() => setCopiedLogql(false), 1800);
    }
  };

  const content = (
    <div>
      <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-medium text-[#ECEEF1] display-heading">
              Runtime status
            </h1>
            {ready ? (
              <span className="md:hidden px-2 py-0.5 rounded-[4px] border border-[#2E486B] bg-[#19293D] font-mono-data text-xs text-[#6FA8E8]">
                v{ready.version}
              </span>
            ) : null}
          </div>
          <p className="mt-1 text-sm text-[#9CA3AF]">
            Live container health, PostgreSQL readiness probe, Prometheus metrics, and controlled
            Loki error trace.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={checking}
            onClick={() => void runReadinessCheck()}
            className="w-full sm:w-auto min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-[4px] bg-[#E6A832] text-[#1C1508] text-sm font-medium inline-flex items-center justify-center gap-2 hover:brightness-105 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" />
            <span>{checking ? 'Checking...' : 'Run readiness check'}</span>
          </button>

          <a
            href="/metrics"
            target="_blank"
            rel="noreferrer"
            className="hidden sm:inline-flex min-h-[40px] px-3.5 py-2 rounded-[4px] border border-[#2E3138] bg-[#191B1E] text-sm text-[#ECEEF1] items-center hover:border-[#4A4F5A]"
          >
            Prometheus metrics
          </a>

          <a
            href={GRAFANA_URL}
            target="_blank"
            rel="noreferrer"
            className="flex-1 sm:flex-none min-h-[44px] sm:min-h-[40px] px-3.5 py-2 rounded-[4px] border border-[#2E3138] bg-[#191B1E] text-sm text-[#ECEEF1] inline-flex items-center justify-center gap-2 hover:border-[#4A4F5A]"
          >
            <BarChart3 className="w-4 h-4 sm:hidden" />
            <span>Grafana</span>
          </a>

          <button
            type="button"
            disabled={drilling}
            onClick={() => void handleTriggerDrill500()}
            className="flex-1 sm:flex-none min-h-[44px] sm:min-h-[40px] px-3.5 py-2 rounded-[4px] border border-[#E56B63]/60 bg-[#2E1616] text-sm text-[#ECEEF1] inline-flex items-center justify-center gap-2 hover:border-[#E56B63] disabled:opacity-60 cursor-pointer"
          >
            <AlertTriangle className="w-4 h-4 sm:hidden text-[#E56B63]" />
            <span>{drilling ? 'Triggering...' : 'Trigger 500 log'}</span>
          </button>
        </div>
      </div>

      {drillNotice ? (
        <div
          role="status"
          className="mt-4 border border-[#E6A832]/60 bg-[#2B2110] rounded-[4px] px-4 py-2.5 text-xs text-[#E6A832]"
        >
          {drillNotice}
        </div>
      ) : null}

      <section
        aria-label="Measured runtime readings"
        className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-px border border-[#2E3138] bg-[#2E3138] rounded-[4px] overflow-hidden"
      >
        <div className="bg-[#191B1E] p-4 sm:p-5 min-w-0 flex flex-col justify-between gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-[#9CA3AF]">PostgreSQL 17</span>
            <span
              className={`shrink-0 px-2 py-0.5 rounded-[4px] border text-xs ${
                ready?.db === 'connected'
                  ? 'border-[#49C689]/40 bg-[#142920] text-[#49C689]'
                  : 'border-[#E56B63]/50 bg-[#2E1616] text-[#E56B63]'
              }`}
            >
              {ready?.db === 'connected' ? 'Connected' : 'Disconnected'}
            </span>
          </div>
          <div className="text-2xl font-mono-data text-[#ECEEF1] whitespace-nowrap">
            {ready ? `${ready.dbLatencyMs} ms` : '-- ms'}
          </div>
        </div>

        <div className="bg-[#191B1E] p-4 sm:p-5 min-w-0 flex flex-col justify-between gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-[#9CA3AF]">Persistent Volume</span>
            <span
              className={`shrink-0 px-2 py-0.5 rounded-[4px] border text-xs ${
                ready?.uploadsWritable
                  ? 'border-[#49C689]/40 bg-[#142920] text-[#49C689]'
                  : 'border-[#E56B63]/50 bg-[#2E1616] text-[#E56B63]'
              }`}
            >
              {ready?.uploadsWritable
                ? `Writable (${formatBytes(ready.uploadsBytes)})`
                : 'Unavailable'}
            </span>
          </div>
          <div
            title="/app/uploads"
            className="text-xl sm:text-2xl font-mono-data text-[#ECEEF1] truncate"
          >
            /app/uploads
          </div>
        </div>

        <div className="bg-[#191B1E] p-4 sm:p-5 min-w-0 flex flex-col justify-between gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-[#9CA3AF]">API Uptime</span>
            <div className="flex items-center gap-1.5 shrink-0 font-mono-data text-xs">
              <span className="text-[#6FA8E8]">v{ready?.version || '1.0.0'}</span>
              <span
                title={ready?.commitSha || 'local'}
                className="px-1.5 py-0.5 rounded-[4px] border border-[#2E3138] bg-[#111214] text-[#C6CBD2]"
              >
                {formatShortSha(ready?.commitSha)}
              </span>
            </div>
          </div>
          <div className="text-2xl font-mono-data text-[#ECEEF1] whitespace-nowrap">
            {ready ? formatUptime(ready.uptimeSeconds) : '--'}
          </div>
        </div>
      </section>

      <div className="mt-6 grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <section className="min-w-0 border border-[#2E3138] bg-[#191B1E] rounded-[4px] overflow-hidden">
          <div className="px-4 py-3 border-b border-[#2E3138] flex items-center justify-between gap-2">
            <h2 className="text-sm font-medium text-[#ECEEF1]">
              Readiness probe (<span className="font-mono-data">/api/health/ready</span>)
            </h2>
            <span
              className={`shrink-0 px-2 py-0.5 rounded-[4px] border font-mono-data text-xs ${
                readyStatus === 200
                  ? 'border-[#49C689]/40 bg-[#142920] text-[#49C689]'
                  : 'border-[#E56B63]/50 bg-[#2E1616] text-[#E56B63]'
              }`}
            >
              {readyStatus === 200 ? '200 OK' : `${readyStatus} ERROR`}
            </span>
          </div>
          <pre
            data-testid="readiness-json"
            className="m-3 p-4 rounded-[4px] border border-[#2E3138] bg-[#0B0C0E] font-mono-data text-xs text-[#C6CBD2] overflow-x-auto whitespace-pre-wrap break-words leading-relaxed"
          >
            {JSON.stringify(readyRaw ?? { status: 'checking' }, null, 2)}
          </pre>
        </section>

        <section className="min-w-0 border border-[#2E3138] bg-[#191B1E] rounded-[4px] overflow-hidden">
          <div className="px-4 py-3 border-b border-[#2E3138] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <h2 className="text-sm font-medium text-[#ECEEF1] truncate">
                Loki structured error log
              </h2>
              <span className="shrink-0 px-2 py-0.5 rounded-[4px] border border-[#E56B63]/50 bg-[#2E1616] font-mono-data text-xs text-[#E56B63]">
                500
              </span>
            </div>
            <button
              type="button"
              onClick={() => void handleCopyLogql()}
              className="shrink-0 px-2.5 py-1 rounded-[4px] border border-[#2E3138] bg-[#111214] text-xs text-[#ECEEF1] inline-flex items-center gap-1.5 hover:border-[#4A4F5A] cursor-pointer"
            >
              {copiedLogql ? (
                <Check className="w-3.5 h-3.5 text-[#49C689]" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copiedLogql ? 'Copied' : 'Copy LogQL'}</span>
            </button>
          </div>

          <pre
            data-testid="drill-500-json"
            className="m-3 p-4 rounded-[4px] border border-[#2E3138] bg-[#0B0C0E] font-mono-data text-xs text-[#C6CBD2] overflow-x-auto whitespace-pre-wrap break-words leading-relaxed"
          >
            {JSON.stringify(
              drillPayload ?? {
                hint: 'Click "Trigger 500 log" to emit a controlled DRILL_500 trace into stdout -> Alloy -> Loki.',
                expectedCode: 'DRILL_500',
              },
              null,
              2,
            )}
          </pre>

          <div className="mx-3 mb-3 px-3.5 py-2.5 rounded-[4px] border border-[#2E3138] bg-[#0B0C0E] font-mono-data text-xs text-[#6FA8E8] overflow-x-auto">
            {logql}
          </div>
        </section>
      </div>
    </div>
  );

  if (authLoading || user) {
    return <AppShell>{content}</AppShell>;
  }

  return (
    <div className="min-h-screen bg-[#111214] text-[#ECEEF1] flex flex-col">
      <header className="h-14 bg-[#0B0C0E] border-b border-[#2E3138]">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between">
          <span className="text-[15px] font-medium text-[#ECEEF1]">DevNotes</span>
          <Link
            to="/login"
            className="px-3.5 py-1.5 rounded-[4px] border border-[#2E3138] bg-[#191B1E] text-xs text-[#ECEEF1] hover:border-[#4A4F5A]"
          >
            Operator sign in
          </Link>
        </div>
      </header>
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 py-6">{content}</main>
    </div>
  );
}
