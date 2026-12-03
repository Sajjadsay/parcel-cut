import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, Download, Moon, Sun } from 'lucide-react';
import { WORKSPACE_NAV_ITEMS, WorkspaceViewId } from './SidebarNav';

interface TopBarProps {
  activeView: WorkspaceViewId;
  onSelectView: (view: WorkspaceViewId) => void;
  onExportClick: () => void;
  isExporting: boolean;
  disabledExport: boolean;
  theme: 'light' | 'dark';
  onChangeTheme: (theme: 'light' | 'dark') => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeView,
  onSelectView,
  onExportClick,
  isExporting,
  disabledExport,
  theme,
  onChangeTheme,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMobileMenuOpen(false);
      }
    };
    if (mobileMenuOpen) {
      document.addEventListener('mousedown', handleOutside);
    }
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [mobileMenuOpen]);

  const topCenterLinks: Array<{ id: WorkspaceViewId; label: string }> = [
    { id: 'media', label: 'Studio' },
    { id: 'timeline', label: 'Timeline' },
    { id: 'voice_notes', label: 'AI Tools' },
  ];

  const isTopGroupActive = (id: WorkspaceViewId) => {
    if (id === 'media') return activeView === 'media' || activeView === 'assets';
    if (id === 'timeline') return activeView === 'timeline';
    return (
      activeView === 'voice_notes' ||
      activeView === 'translate' ||
      activeView === 'decide' ||
      activeView === 'analyze_doc' ||
      activeView === 'embed_match'
    );
  };

  return (
    <header className="sticky top-0 z-40 bg-[#f6f7fb]/90 dark:bg-[#07080f]/90 backdrop-blur-md border-b border-slate-200 dark:border-white/[0.07] transition-colors">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Brand Wordmark + Mobile Logo Dropdown Trigger */}
        <div className="relative shrink-0" ref={menuRef}>
          {/* Desktop Logo Link */}
          <a
            href="#media"
            onClick={(e) => {
              e.preventDefault();
              onSelectView('media');
            }}
            className="hidden md:inline-flex items-center gap-2 font-logo text-[32px] font-normal leading-none tracking-normal text-slate-900 dark:text-white whitespace-nowrap pt-0.5"
          >
            <span>ParcelCut</span>
            <svg
              viewBox="0 0 20 20"
              className="w-4 h-4 text-indigo-600 dark:text-[#818cf8]"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M10 2V18M2 10H18M4.3 4.3L15.7 15.7M15.7 4.3L4.3 15.7"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
              />
            </svg>
          </a>

          {/* Mobile Logo Button Dropdown */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-expanded={mobileMenuOpen}
            aria-label="Open ParcelCut navigation menu"
            className="md:hidden inline-flex items-center gap-2 font-logo text-[28px] font-normal leading-none tracking-normal text-slate-900 dark:text-white whitespace-nowrap cursor-pointer py-1"
          >
            <span>ParcelCut</span>
            <svg
              viewBox="0 0 20 20"
              className="w-3.5 h-3.5 text-indigo-600 dark:text-[#818cf8]"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M10 2V18M2 10H18M4.3 4.3L15.7 15.7M15.7 4.3L4.3 15.7"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
              />
            </svg>
            <ChevronDown
              className={`w-4 h-4 text-slate-500 dark:text-slate-400 transition-transform duration-150 ${
                mobileMenuOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {/* Mobile Dropdown Menu anchored directly below "ParcelCut" */}
          {mobileMenuOpen && (
            <div className="md:hidden absolute left-0 top-full mt-2 w-64 rounded-xl bg-white dark:bg-[#10121f] border border-slate-200 dark:border-white/[0.12] shadow-2xl p-2 z-50">
              <div className="space-y-0.5">
                {WORKSPACE_NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeView === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onSelectView(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-indigo-600/10 dark:bg-[#6e74f7]/20 text-indigo-700 dark:text-white'
                          : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06]'
                      }`}
                    >
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          isActive
                            ? 'text-indigo-600 dark:text-[#818cf8]'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="mt-2 pt-2 border-t border-slate-200 dark:border-white/[0.08] grid grid-cols-2 gap-1">
                <button
                  type="button"
                  onClick={() => onChangeTheme('light')}
                  className={`inline-flex items-center justify-center gap-1.5 py-2 text-xs font-medium rounded-lg cursor-pointer ${
                    theme === 'light'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/[0.06]'
                  }`}
                >
                  <Sun className="w-3.5 h-3.5" />
                  <span>Light</span>
                </button>
                <button
                  type="button"
                  onClick={() => onChangeTheme('dark')}
                  className={`inline-flex items-center justify-center gap-1.5 py-2 text-xs font-medium rounded-lg cursor-pointer ${
                    theme === 'dark'
                      ? 'bg-[#6e74f7] text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/[0.06]'
                  }`}
                >
                  <Moon className="w-3.5 h-3.5" />
                  <span>Dark</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Zone 2: Minimal Center Links (matching reference header) */}
        <nav className="hidden md:flex items-center gap-8 text-sm font-medium">
          {topCenterLinks.map((item) => {
            const active = isTopGroupActive(item.id);
            return (
              <a
                key={item.id}
                href={`#${item.id}`}
                onClick={(e) => {
                  e.preventDefault();
                  onSelectView(item.id);
                }}
                className={`whitespace-nowrap shrink-0 py-1 transition-colors ${
                  active
                    ? 'text-slate-950 dark:text-white'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {item.label}
              </a>
            );
          })}
        </nav>

        {/* Zone 3: High-contrast primary CTA matching reference "Download" pill */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onExportClick}
            disabled={disabledExport || isExporting}
            className="inline-flex items-center gap-2 px-5 py-2 text-xs sm:text-sm font-semibold text-white bg-slate-950 hover:bg-slate-800 dark:text-slate-950 dark:bg-white dark:hover:bg-slate-200 rounded-full disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{isExporting ? 'Rendering…' : 'Render Reel'}</span>
          </button>
        </div>
      </div>
    </header>
  );
};
