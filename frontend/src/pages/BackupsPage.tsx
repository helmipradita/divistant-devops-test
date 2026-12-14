import { useCallback, useEffect, useState } from 'react';
import { Check, Copy, RefreshCw } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { ApiErrorCallout, EmptyState, TableSkeleton } from '../components/UiStates';
import { useAuth } from '../context/AuthContext';
import { api, ApiError, BackupsListResponse, BackupVerifyResponse } from '../lib/api';
import { formatBytes, formatUtcTimestamp } from '../lib/format';

export function BackupsPage() {
  const { handleAuthError } = useAuth();
  const navigate = useNavigate();

  const [data, setData] = useState<BackupsListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ApiError | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [verifyResult, setVerifyResult] = useState<BackupVerifyResponse | null>(null);
  const [copiedCmd, setCopiedCmd] = useState(false);

  const loadBackups = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.backups.list();
      setData(res);
    } catch (err) {
      if (handleAuthError(err)) {
        navigate('/login?expired=1', { replace: true });
        return;
      }
      setError(
        err instanceof ApiError
          ? err
          : new ApiError(503, 'BACKUPS_LOAD_FAILED', 'Unable to load backup ledger', 'req_unknown'),
      );
    } finally {
      setLoading(false);
    }
  }, [handleAuthError, navigate]);

  useEffect(() => {
    void loadBackups();
  }, [loadBackups]);

  const handleVerify = async (snapshotId: string) => {
    setVerifyingId(snapshotId);
    try {
      const result = await api.backups.verify(snapshotId);
      setVerifyResult(result);
      await loadBackups();
    } catch (err) {
      if (handleAuthError(err)) {
        navigate('/login?expired=1', { replace: true });
        return;
      }
      setError(
        err instanceof ApiError
          ? err
          : new ApiError(500, 'VERIFY_FAILED', 'Unable to verify snapshot', 'req_unknown'),
      );
    } finally {
      setVerifyingId(null);
    }
  };

  const policy = data?.policy ?? {
    schedule: 'Daily 02:00 UTC',
    localRetentionDays: 3,
    remoteRetentionDays: 14,
    remoteArchive: 'AWS S3 (14 days)',
    encryption: 'SSE-S3 AES-256 + SHA-256',
    bucket: 'devnotes-backups',
    region: 'ap-southeast-2',
  };
  const snapshots = data?.snapshots ?? [];
  const latestId = snapshots[0]?.snapshotId || '<snapshot-id>';
  const drillCommand = `./scripts/restore-drill.sh --snapshot ${latestId} --verify-checksum`;

  const handleCopyCommand = async () => {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(drillCommand);
      setCopiedCmd(true);
      window.setTimeout(() => setCopiedCmd(false), 1800);
    }
  };

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-medium text-[#ECEEF1] display-heading">Backups</h1>
          <p className="mt-1 text-sm text-[#9CA3AF]">
            Scheduled PostgreSQL 17 dumps and{' '}
            <code className="font-mono-data text-[#C6CBD2]">/app/uploads</code> archives synced
            to AWS S3 with SHA-256 verification.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => void loadBackups()}
            className="min-h-[40px] px-3.5 py-2 rounded-[4px] border border-[#2E3138] bg-[#191B1E] text-sm text-[#ECEEF1] inline-flex items-center gap-2 hover:border-[#4A4F5A] cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh status</span>
          </button>
          <button
            type="button"
            onClick={() => setGuideOpen((prev) => !prev)}
            className="min-h-[40px] px-4 py-2 rounded-[4px] bg-[#E6A832] text-[#1C1508] text-sm font-medium hover:brightness-105 cursor-pointer"
          >
            {guideOpen ? 'Hide restore guide' : 'Restore guide'}
          </button>
        </div>
      </div>

      {guideOpen ? (
        <section
          aria-label="Restore drill instructions"
          className="mt-5 border border-[#4A4F5A] bg-[#191B1E] rounded-[4px] p-5 space-y-3 text-sm text-[#C6CBD2]"
        >
          <h2 className="text-base font-medium text-[#ECEEF1]">
            Isolated PostgreSQL &amp; Uploads Restore Procedure
          </h2>
          <ol className="list-decimal pl-5 space-y-1.5">
            <li>
              Fetch the target snapshot archive and manifest from{' '}
              <code className="font-mono-data text-[#ECEEF1]">s3://{policy.bucket}</code> via
              the EC2 IAM Instance Profile.
            </li>
            <li>
              Validate file integrity against the recorded{' '}
              <code className="font-mono-data text-[#ECEEF1]">sha256sum</code> digest before
              restoring.
            </li>
            <li>
              Run <code className="font-mono-data text-[#ECEEF1]">scripts/restore-drill.sh</code>{' '}
              to restore the dump into a temporary isolated PostgreSQL 17 container and verify
              row counts and attachment hashes without touching live production data.
            </li>
          </ol>
        </section>
      ) : null}

      <section
        aria-label="Backup retention policy"
        className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-px border border-[#2E3138] bg-[#2E3138] rounded-[4px] overflow-hidden"
      >
        <div className="bg-[#191B1E] p-4 min-w-0">
          <div className="text-xs text-[#9CA3AF]">Schedule</div>
          <div className="mt-1.5 font-mono-data text-sm text-[#ECEEF1]">{policy.schedule}</div>
        </div>
        <div className="bg-[#191B1E] p-4 min-w-0">
          <div className="text-xs text-[#9CA3AF]">Local retention</div>
          <div className="mt-1.5 font-mono-data text-sm text-[#ECEEF1]">
            {policy.localRetentionDays} days
          </div>
        </div>
        <div className="bg-[#191B1E] p-4 min-w-0">
          <div className="text-xs text-[#9CA3AF]">Remote archive</div>
          <div className="mt-1.5 font-mono-data text-sm text-[#ECEEF1]">
            {policy.remoteArchive}
          </div>
        </div>
        <div className="bg-[#191B1E] p-4 min-w-0">
          <div className="text-xs text-[#9CA3AF]">Encryption &amp; check</div>
          <div className="mt-1.5 font-mono-data text-sm text-[#ECEEF1]">
            {policy.encryption}
          </div>
        </div>
      </section>

      {verifyResult ? (
        <div
          role="status"
          className={`mt-4 border rounded-[4px] px-4 py-3 text-xs flex flex-wrap items-center justify-between gap-2 ${
            verifyResult.verified
              ? 'border-[#49C689]/50 bg-[#142920] text-[#49C689]'
              : 'border-[#E56B63] bg-[#2E1616] text-[#E56B63]'
          }`}
        >
          <span>
            Snapshot <span className="font-mono-data">{verifyResult.snapshotId}</span>{' '}
            {verifyResult.verified ? 'verified' : 'failed checksum check'} ({verifyResult.source})
          </span>
          <code className="font-mono-data text-[#ECEEF1]">{verifyResult.sha256.slice(0, 16)}...</code>
        </div>
      ) : null}

      <div className="mt-5">
        {loading ? (
          <TableSkeleton rows={4} />
        ) : error ? (
          <ApiErrorCallout
            title={`Failed to load backup snapshots (${error.status})`}
            message={error.message}
            requestId={error.requestId}
            onRetry={() => void loadBackups()}
          />
        ) : snapshots.length === 0 ? (
          <EmptyState
            title="No backup snapshots recorded yet"
            description="Run scripts/backup.sh or wait for the 02:00 UTC cron schedule to create the first PostgreSQL and /app/uploads snapshot."
          />
        ) : (
          <>
            <div className="hidden md:block border border-[#2E3138] bg-[#191B1E] rounded-[4px] overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#2E3138] text-xs font-medium text-[#9CA3AF]">
                    <th className="py-3 px-4 font-medium">Snapshot ID</th>
                    <th className="py-3 px-4 font-medium">Created (UTC)</th>
                    <th className="py-3 px-4 font-medium text-right">DB Dump</th>
                    <th className="py-3 px-4 font-medium text-right">Uploads</th>
                    <th className="py-3 px-4 font-medium">SHA-256</th>
                    <th className="py-3 px-4 font-medium">Store</th>
                    <th className="py-3 px-4 font-medium">Status</th>
                    <th className="py-3 px-4 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#2E3138] text-sm">
                  {snapshots.map((snap) => {
                    const isVerified = snap.status.toUpperCase() === 'VERIFIED';
                    return (
                      <tr key={snap.id} className="hover:bg-[#111214]">
                        <td className="py-3.5 px-4 font-mono-data text-xs text-[#ECEEF1]">
                          {snap.snapshotId}
                        </td>
                        <td className="py-3.5 px-4 font-mono-data text-xs text-[#C6CBD2]">
                          {formatUtcTimestamp(snap.createdAt)}
                        </td>
                        <td className="py-3.5 px-4 font-mono-data text-xs text-[#C6CBD2] text-right">
                          {formatBytes(snap.dbDumpBytes)}
                        </td>
                        <td className="py-3.5 px-4 font-mono-data text-xs text-[#C6CBD2] text-right">
                          {formatBytes(snap.uploadsBytes)}
                        </td>
                        <td
                          title={snap.sha256}
                          className="py-3.5 px-4 font-mono-data text-xs text-[#9CA3AF]"
                        >
                          {snap.sha256.slice(0, 8)}...
                        </td>
                        <td className="py-3.5 px-4">
                          <span className="px-2 py-0.5 rounded-[4px] border border-[#2E3138] bg-[#111214] text-xs text-[#C6CBD2]">
                            {snap.storeLocation}
                          </span>
                        </td>
                        <td className="py-3.5 px-4">
                          <span
                            className={`px-2 py-0.5 rounded-[4px] border text-xs ${
                              isVerified
                                ? 'border-[#49C689]/40 bg-[#142920] text-[#49C689]'
                                : 'border-[#E56B63]/50 bg-[#2E1616] text-[#E56B63]'
                            }`}
                          >
                            {isVerified ? 'Verified' : snap.status}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <button
                            type="button"
                            disabled={verifyingId === snap.snapshotId}
                            onClick={() => void handleVerify(snap.snapshotId)}
                            className="px-3 py-1 rounded-[4px] border border-[#2E3138] bg-[#111214] text-xs text-[#ECEEF1] hover:border-[#4A4F5A] disabled:opacity-50 cursor-pointer"
                          >
                            {verifyingId === snap.snapshotId ? 'Verifying...' : 'Verify'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="md:hidden space-y-3">
              {snapshots.map((snap) => {
                const isVerified = snap.status.toUpperCase() === 'VERIFIED';
                return (
                  <article
                    key={snap.id}
                    className="border border-[#2E3138] bg-[#191B1E] rounded-[4px] p-4 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-data text-sm text-[#ECEEF1]">
                        {snap.snapshotId}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-[4px] border text-xs ${
                          isVerified
                            ? 'border-[#49C689]/40 bg-[#142920] text-[#49C689]'
                            : 'border-[#E56B63]/50 bg-[#2E1616] text-[#E56B63]'
                        }`}
                      >
                        {isVerified ? 'Verified' : snap.status}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-3 font-mono-data text-xs text-[#C6CBD2]">
                      <span>{formatUtcTimestamp(snap.createdAt)}</span>
                      <span>DB {formatBytes(snap.dbDumpBytes)}</span>
                      <span>Uploads {formatBytes(snap.uploadsBytes)}</span>
                    </div>
                    <div className="flex items-center justify-between pt-1">
                      <span className="text-xs text-[#9CA3AF]">{snap.storeLocation}</span>
                      <button
                        type="button"
                        disabled={verifyingId === snap.snapshotId}
                        onClick={() => void handleVerify(snap.snapshotId)}
                        className="min-h-[44px] px-4 rounded-[4px] border border-[#2E3138] bg-[#111214] text-xs text-[#ECEEF1] cursor-pointer"
                      >
                        {verifyingId === snap.snapshotId ? 'Verifying...' : 'Verify'}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </>
        )}
      </div>

      <section className="mt-6 border border-[#2E3138] bg-[#191B1E] rounded-[4px] p-4 sm:p-5">
        <div className="text-xs text-[#9CA3AF] mb-2.5">Isolated restore drill command</div>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-3.5 py-2.5 rounded-[4px] border border-[#2E3138] bg-[#0B0C0E]">
          <code className="min-w-0 font-mono-data text-xs text-[#ECEEF1] overflow-x-auto">
            {drillCommand}
          </code>
          <button
            type="button"
            onClick={() => void handleCopyCommand()}
            className="min-h-[36px] px-3 py-1.5 rounded-[4px] border border-[#2E3138] bg-[#191B1E] text-xs text-[#ECEEF1] inline-flex items-center justify-center gap-1.5 hover:border-[#4A4F5A] shrink-0 cursor-pointer"
          >
            {copiedCmd ? <Check className="w-3.5 h-3.5 text-[#49C689]" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedCmd ? 'Copied' : 'Copy command'}</span>
          </button>
        </div>
      </section>
    </div>
  );
}
