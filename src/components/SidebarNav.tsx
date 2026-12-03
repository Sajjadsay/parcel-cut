import React from 'react';
import {
  Layers,
  Film,
  Table2,
  AudioLines,
  Languages,
  CheckSquare,
  FileText,
  Network,
  Sun,
  Moon,
} from 'lucide-react';

export type WorkspaceViewId =
  | 'media'
  | 'timeline'
  | 'assets'
  | 'voice_notes'
  | 'translate'
  | 'decide'
  | 'analyze_doc'
  | 'embed_match';

export interface WorkspaceNavItem {
  id: WorkspaceViewId;
  label: string;
  group: 'reel' | 'ai';
  icon: React.ComponentType<{ className?: string }>;
}

export const WORKSPACE_NAV_ITEMS: WorkspaceNavItem[] = [
  { id: 'media', label: 'Media & Context', group: 'reel', icon: Layers },
  { id: 'timeline', label: 'Timeline & Cuts', group: 'reel', icon: Film },
  { id: 'assets', label: 'Asset Log', group: 'reel', icon: Table2 },
  { id: 'voice_notes', label: 'Voice Notes', group: 'ai', icon: AudioLines },
  { id: 'translate', label: 'Live Translation', group: 'ai', icon: Languages },
  { id: 'decide', label: 'Sort & Decide', group: 'ai', icon: CheckSquare },
  { id: 'analyze_doc', label: 'Analyze Docs', group: 'ai', icon: FileText },
  { id: 'embed_match', label: 'Smart Match', group: 'ai', icon: Network },
];

interface SidebarNavProps {
  activeView: WorkspaceViewId;
  onSelectView: (view: WorkspaceViewId) => void;
  theme: 'light' | 'dark';
  onChangeTheme: (theme: 'light' | 'dark') => void;
}

export const SidebarNav: React.FC<SidebarNavProps> = ({
  activeView,
  onSelectView,
  theme,
  onChangeTheme,
}) => {
  const reelItems = WORKSPACE_NAV_ITEMS.filter((i) => i.group === 'reel');
  const aiItems = WORKSPACE_NAV_ITEMS.filter((i) => i.group === 'ai');

  return (
    <aside className="hidden md:flex w-56 shrink-0 flex-col justify-between border-r border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#0d0f1a] p-4">
      <div className="space-y-6">
        <div>
          <p className="px-2.5 pb-2 text-[11px] font-medium text-slate-400 dark:text-slate-500">
            Reel Studio
          </p>
          <div className="space-y-1">
            {reelItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectView(item.id)}
                  className={`w-full flex items-center gap-2.5 px-2.5 py-2 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                    isActive
                      ? 'bg-indigo-600/10 dark:bg-[#6e74f7]/15 text-indigo-700 dark:text-white border border-indigo-600/25 dark:border-[#6e74f7]/35'
                      : 'text-slate-600 dark:text-slate-400 border border-transparent hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-200/50 dark:hover:bg-white/[0.04]'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      isActive
                        ? 'text-indigo-600 dark:text-[#818cf8]'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <p className="px-2.5 pb-2 text-[11px] font-medium text-slate-400 dark:text-slate-500">
            AI Workspace
          </p>
          <div className="space-y-1">
            {aiItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectView(item.id)}
                  className={`w-full flex items-center gap-2.5 px-2.5 py-2 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                    isActive
                      ? 'bg-indigo-600/10 dark:bg-[#6e74f7]/15 text-indigo-700 dark:text-white border border-indigo-600/25 dark:border-[#6e74f7]/35'
                      : 'text-slate-600 dark:text-slate-400 border border-transparent hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-200/50 dark:hover:bg-white/[0.04]'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      isActive
                        ? 'text-indigo-600 dark:text-[#818cf8]'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Bottom Theme Switch */}
      <div className="pt-4 border-t border-slate-200 dark:border-white/[0.08]">
        <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-white/[0.04] border border-slate-200 dark:border-white/[0.06]">
          <button
            type="button"
            onClick={() => onChangeTheme('light')}
            aria-pressed={theme === 'light'}
            className={`inline-flex items-center justify-center gap-1.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              theme === 'light'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Sun className="w-3.5 h-3.5" />
            <span>Light</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeTheme('dark')}
            aria-pressed={theme === 'dark'}
            className={`inline-flex items-center justify-center gap-1.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              theme === 'dark'
                ? 'bg-[#1a1d2e] text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Moon className="w-3.5 h-3.5" />
            <span>Dark</span>
          </button>
        </div>
      </div>
    </aside>
  );
};
