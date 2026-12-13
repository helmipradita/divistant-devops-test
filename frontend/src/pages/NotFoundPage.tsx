import { Link, useLocation } from 'react-router-dom';

export function NotFoundPage() {
  const location = useLocation();

  return (
    <div className="min-h-screen bg-[#111214] text-[#ECEEF1] flex items-center justify-center p-4">
      <div className="w-full max-w-lg border border-[#2E3138] bg-[#191B1E] rounded-[4px] px-6 py-12 text-center">
        <div className="text-4xl font-mono-data text-[#ECEEF1]">404</div>
        <h1 className="mt-2 text-base font-medium text-[#ECEEF1]">Route not found</h1>
        <div className="mt-4 inline-block px-3 py-1.5 rounded-[4px] border border-[#2E3138] bg-[#0B0C0E] font-mono-data text-xs text-[#C6CBD2]">
          {location.pathname}
        </div>
        <div className="mt-6 flex items-center justify-center gap-3">
          <Link
            to="/"
            className="min-h-[40px] px-4 py-2 rounded-[4px] bg-[#E6A832] text-[#1C1508] text-sm font-medium inline-flex items-center"
          >
            Back to Notes
          </Link>
          <Link
            to="/status"
            className="min-h-[40px] px-4 py-2 rounded-[4px] border border-[#2E3138] bg-[#111214] text-sm text-[#ECEEF1] inline-flex items-center hover:border-[#4A4F5A]"
          >
            Runtime status
          </Link>
        </div>
      </div>
    </div>
  );
}
