import { useEffect } from 'react';
import {
  Check,
  Gauge,
  LayoutGrid,
  Plus,
  Settings,
  X,
} from 'lucide-react';
import { useI18n } from '../i18n/I18nContext';
import { SavedProject } from '../utils/projectStore';

export type SidebarDestination = 'garage' | 'workspace' | 'settings';

interface AppSidebarProps {
  open: boolean;
  currentView: SidebarDestination;
  projects: SavedProject[];
  activeProjectId: string | null;
  onClose: () => void;
  onNavigateGarage: () => void;
  onNavigateSettings: () => void;
  onSelectProject: (projectId: string) => void;
  onNewProject: () => void;
}

export function AppSidebar({
  open,
  currentView,
  projects,
  activeProjectId,
  onClose,
  onNavigateGarage,
  onNavigateSettings,
  onSelectProject,
  onNewProject,
}: AppSidebarProps) {
  const { lang, t } = useI18n();
  const en = lang === 'en';

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex"
      role="dialog"
      aria-modal="true"
      aria-label={en ? 'Navigation sidebar' : 'Sidebar navigasi'}
    >
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/65 backdrop-blur-[2px] animate-backdrop-in"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Drawer Panel */}
      <aside className="relative z-10 w-72 sm:w-80 max-w-[85vw] h-full bg-[#111114] border-r border-zinc-800/90 flex flex-col shadow-2xl animate-sidebar-in">
        {/* Sidebar Header */}
        <div className="h-14 px-4 border-b border-zinc-800/90 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded bg-orange-500 flex items-center justify-center text-[#101013] shrink-0">
              <Gauge className="w-4 h-4" />
            </div>
            <span className="font-display font-bold text-sm tracking-wide text-zinc-100 truncate">
              {en ? 'Menu' : 'Menu'}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={en ? 'Close menu' : 'Tutup menu'}
            className="p-1.5 rounded text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Primary Destinations: Garage & Settings */}
        <nav className="p-3 space-y-1 border-b border-zinc-800/80 shrink-0" aria-label={en ? 'Main sections' : 'Menu utama'}>
          <button
            type="button"
            onClick={() => {
              onNavigateGarage();
              onClose();
            }}
            className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
              currentView === 'garage'
                ? 'bg-orange-500/15 text-orange-300 border border-orange-500/40'
                : 'text-zinc-200 hover:bg-zinc-800/70 border border-transparent'
            }`}
          >
            <LayoutGrid className={`w-4 h-4 shrink-0 ${currentView === 'garage' ? 'text-orange-400' : 'text-zinc-400'}`} />
            <span>{t.garage}</span>
            <span className="ml-auto font-mono text-[11px] text-zinc-500">
              {projects.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              onNavigateSettings();
              onClose();
            }}
            className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
              currentView === 'settings'
                ? 'bg-orange-500/15 text-orange-300 border border-orange-500/40'
                : 'text-zinc-200 hover:bg-zinc-800/70 border border-transparent'
            }`}
          >
            <Settings className={`w-4 h-4 shrink-0 ${currentView === 'settings' ? 'text-orange-400' : 'text-zinc-400'}`} />
            <span>{t.settings}</span>
            <span className="ml-auto font-mono text-[10px] text-zinc-500 uppercase">
              {lang}
            </span>
          </button>
        </nav>

        {/* Seamless Project Switcher */}
        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          <div className="flex items-center justify-between px-2 pt-1">
            <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
              {en ? 'Switch Project' : 'Pindah Proyek'}
            </span>
            <button
              type="button"
              onClick={() => {
                onNewProject();
                onClose();
              }}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-orange-400 hover:text-orange-300 cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              {en ? 'New' : 'Baru'}
            </button>
          </div>

          {projects.length === 0 ? (
            <div className="px-2 py-4 text-xs text-zinc-500">
              {en ? 'No saved projects yet.' : 'Belum ada proyek tersimpan.'}
            </div>
          ) : (
            <ul className="space-y-1">
              {projects.map((p) => {
                const isActive =
                  currentView === 'workspace' && p.id === activeProjectId;
                const goalShort = t.goal[p.setup.goal]?.short ?? p.setup.goal;
                return (
                  <li key={p.id}>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectProject(p.id);
                        onClose();
                      }}
                      className={`w-full text-left px-3 py-2 rounded-md border transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                        isActive
                          ? 'bg-[#1a1a20] border-orange-500/60 text-zinc-100'
                          : 'bg-transparent border-transparent hover:bg-zinc-800/60 text-zinc-300'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate">
                          {p.setup.carName}
                        </div>
                        <div className="text-[10px] font-mono text-zinc-500 truncate mt-0.5">
                          {p.setup.drivetrain.toUpperCase()} · {goalShort}
                        </div>
                      </div>
                      {isActive && (
                        <Check className="w-3.5 h-3.5 text-orange-400 shrink-0" />
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </aside>
    </div>
  );
}
