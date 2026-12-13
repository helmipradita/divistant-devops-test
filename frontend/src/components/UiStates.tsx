import { FileText } from 'lucide-react';

export function TableSkeleton({ rows = 4 }: { rows?: number }) {
  const widths = ['w-56', 'w-44', 'w-64', 'w-48'];
  return (
    <div
      className="border border-[#2E3138] bg-[#191B1E] rounded-[4px] overflow-hidden"
      aria-label="Loading vault data"
    >
      <div className="grid grid-cols-4 gap-4 px-4 py-3 border-b border-[#2E3138] text-xs font-medium text-[#9CA3AF]">
        <span>Title</span>
        <span>Category</span>
        <span>Files</span>
        <span>Updated</span>
      </div>
      <div className="divide-y divide-[#2E3138]">
        {Array.from({ length: rows }).map((_, idx) => (
          <div key={idx} className="grid grid-cols-4 gap-4 px-4 py-3.5 items-center">
            <span className={`h-3 rounded-[4px] bg-[#25282D] ${widths[idx % widths.length]}`} />
            <span className="h-3 w-20 rounded-[4px] bg-[#25282D]" />
            <span className="h-3 w-8 rounded-[4px] bg-[#25282D]" />
            <span className="h-3 w-28 rounded-[4px] bg-[#25282D]" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="border border-[#2E3138] bg-[#191B1E] rounded-[4px] px-6 py-12 flex flex-col items-center text-center">
      <div className="w-9 h-9 rounded-[4px] border border-[#2E3138] bg-[#111214] flex items-center justify-center text-[#9CA3AF] mb-4">
        <FileText className="w-4 h-4" />
      </div>
      <h2 className="text-base font-medium text-[#ECEEF1] mb-1.5">{title}</h2>
      <p className="text-sm text-[#9CA3AF] max-w-md mb-5">{description}</p>
      {actionLabel && onAction ? (
        <button
          type="button"
          onClick={onAction}
          className="min-h-[40px] px-4 py-2 rounded-[4px] bg-[#E6A832] text-[#1C1508] text-sm font-medium hover:brightness-105 cursor-pointer"
        >
          {actionLabel}
        </button>
      ) : null}
    </div>
  );
}

export function ApiErrorCallout({
  title,
  message,
  requestId,
  onRetry,
}: {
  title: string;
  message: string;
  requestId?: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="border border-[#E56B63] bg-[#2E1616] rounded-[4px] p-5 flex flex-col gap-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div>
          <h2 className="text-sm font-medium text-[#ECEEF1]">{title}</h2>
          <p className="text-sm text-[#C6CBD2] mt-1">{message}</p>
        </div>
        {requestId ? (
          <code className="self-start font-mono-data text-xs px-2.5 py-1 rounded-[4px] bg-[#0B0C0E] border border-[#2E3138] text-[#ECEEF1]">
            {requestId}
          </code>
        ) : null}
      </div>
      {onRetry ? (
        <div>
          <button
            type="button"
            onClick={onRetry}
            className="min-h-[40px] px-3.5 py-1.5 rounded-[4px] bg-[#191B1E] border border-[#2E3138] text-xs font-medium text-[#ECEEF1] hover:border-[#4A4F5A] cursor-pointer"
          >
            Retry request
          </button>
        </div>
      ) : null}
    </div>
  );
}
