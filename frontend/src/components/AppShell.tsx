import React, { useEffect, useState } from 'react';
import {
  Activity,
  Cloud,
  FileText,
  Folder,
  LogOut,
  Menu,
  Search,
  Settings,
  X,
} from 'lucide-react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { GRAFANA_URL } from '../lib/api';
import { CommandPalette } from './CommandPalette';

const NAV_ITEMS = [
  { to: '/', label: 'Notes', end: true, icon: FileText },
  { to: '/files', label: 'Files', end: false, icon: Folder },
  { to: '/backups', label: 'Backups', end: false, icon: Cloud },
  { to: '/status', label: 'Status', end: false, icon: Activity },
  { to: '/settings', label: 'Settings', end: false, icon: Settings },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div className="min-h-screen bg-[#111214] text-[#ECEEF1] flex flex-col">
      <header className="sticky top-0 z-30 h-14 bg-[#0B0C0E] border-b border-[#2E3138]">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-6 min-w-0">
            <Link
              to="/"
              className="text-[15px] font-medium text-[#ECEEF1] tracking-tight shrink-0"
            >
              DevNotes
            </Link>

            <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-5">
              {NAV_ITEMS.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    `h-14 inline-flex items-center whitespace-nowrap shrink-0 text-sm border-b-2 transition-none ${
                      isActive
                        ? 'border-[#6FA8E8] text-[#ECEEF1] font-medium'
                        : 'border-transparent text-[#9CA3AF] hover:text-[#ECEEF1]'
                    }`
                  }
                >
                  {item.label}
                </NavLink>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              aria-label="Open search palette"
              className="hidden lg:inline-flex items-center justify-between gap-6 w-48 px-3 py-1.5 rounded-[4px] border border-[#2E3138] bg-[#111214] text-xs text-[#9CA3AF] hover:border-[#4A4F5A] cursor-pointer"
            >
              <span className="inline-flex items-center gap-2">
                <Search className="w-3.5 h-3.5" />
                <span>Search</span>
              </span>
              <span className="font-mono-data text-[11px] px-1.5 py-0.5 border border-[#2E3138] bg-[#191B1E] rounded-[4px] text-[#C6CBD2]">
                ⌘K
              </span>
            </button>

            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              aria-label="Search vault"
              className="lg:hidden min-w-[44px] min-h-[44px] md:min-w-[36px] md:min-h-[36px] inline-flex items-center justify-center rounded-[4px] text-[#C6CBD2] hover:bg-[#191B1E] cursor-pointer"
            >
              <Search className="w-4 h-4" />
            </button>

            <span className="hidden lg:block h-4 w-px bg-[#2E3138]" aria-hidden="true" />

            <a
              href="/api/docs"
              target="_blank"
              rel="noreferrer"
              className="hidden lg:inline-flex text-xs text-[#C6CBD2] hover:text-[#ECEEF1]"
            >
              Swagger
            </a>
            <a
              href={GRAFANA_URL}
              target="_blank"
              rel="noreferrer"
              className="hidden lg:inline-flex text-xs text-[#C6CBD2] hover:text-[#ECEEF1]"
            >
              Grafana
            </a>

            {user ? (
              <span
                data-testid="operator-badge"
                className="px-2.5 py-1 rounded-[4px] bg-[#E6A832] text-[#1C1508] text-xs font-medium truncate max-w-[140px]"
              >
                {user.username}
              </span>
            ) : null}

            <button
              type="button"
              onClick={() => void handleLogout()}
              className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[4px] border border-[#2E3138] bg-[#191B1E] text-xs text-[#ECEEF1] whitespace-nowrap shrink-0 hover:border-[#4A4F5A] cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5 lg:hidden" />
              <span>Sign out</span>
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label="Toggle operator menu"
              className="md:hidden min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-[4px] text-[#ECEEF1] hover:bg-[#191B1E] cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen ? (
          <div className="md:hidden border-b border-[#2E3138] bg-[#0B0C0E] px-4 py-3 flex flex-col gap-2">
            <a
              href="/api/docs"
              target="_blank"
              rel="noreferrer"
              onClick={() => setMobileMenuOpen(false)}
              className="min-h-[44px] px-3 flex items-center rounded-[4px] border border-[#2E3138] bg-[#191B1E] text-sm text-[#ECEEF1]"
            >
              Swagger
            </a>
            <a
              href={GRAFANA_URL}
              target="_blank"
              rel="noreferrer"
              onClick={() => setMobileMenuOpen(false)}
              className="min-h-[44px] px-3 flex items-center rounded-[4px] border border-[#2E3138] bg-[#191B1E] text-sm text-[#ECEEF1]"
            >
              Grafana
            </a>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                void handleLogout();
              }}
              className="min-h-[44px] px-3 flex items-center justify-between rounded-[4px] border border-[#2E3138] bg-[#191B1E] text-sm text-[#ECEEF1] cursor-pointer"
            >
              <span>Sign out</span>
              <LogOut className="w-4 h-4 text-[#9CA3AF]" />
            </button>
          </div>
        ) : null}
      </header>

      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 pt-6 pb-24 md:pb-12">
        {children}
      </main>

      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 h-14 bg-[#0B0C0E] border-t border-[#2E3138] grid grid-cols-5"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[11px] ${
                  isActive
                    ? 'bg-[#19293D] text-[#6FA8E8] font-medium'
                    : 'text-[#9CA3AF] hover:text-[#ECEEF1]'
                }`
              }
            >
              <Icon className="w-4 h-4" />
              <span>{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
}
