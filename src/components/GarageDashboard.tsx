import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Copy,
  FileJson,
  Gauge,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react';
import { ASPIRATION_OPTIONS, GOAL_OPTIONS } from '../data/presets';
import { BuildGoalType, VehicleSetup } from '../types/tuning';
import { APP_VERSION } from '../utils/appUpdate';
import { evaluateMechanicAdvice } from '../utils/mechanicEngine';
import {
  STARTER_TEMPLATES,
  SavedProject,
  formatRelativeTimeId,
} from '../utils/projectStore';
import { PWAInstallButton } from './PWAInstallButton';

interface GarageDashboardProps {
  projects: SavedProject[];
  activeProjectId: string | null;
  onResumeProject: (projectId: string) => void;
  onStartNewWizard: () => void;
  onQuickStartTemplate: (setup: VehicleSetup) => void;
  onDuplicateProject: (projectId: string) => void;
  onDeleteProject: (projectId: string) => void;
  onOpenImport: () => void;
  onOpenUpdate: () => void;
}

function getAspShort(setup: VehicleSetup): string {
  if (setup.aspiration === 'diesel') {
    return setup.dieselHasTurbo === false ? 'Diesel NA' : 'Turbo Diesel';
  }
  return (
    ASPIRATION_OPTIONS.find((a) => a.id === setup.aspiration)?.short ??
    setup.aspiration
  );
}

function getGoalShort(goal: BuildGoalType): string {
  return GOAL_OPTIONS.find((g) => g.id === goal)?.short ?? goal;
}

function getKeyMetric(project: SavedProject): { label: string; value: string } {
  const { setup, tune } = project;
  if (setup.aspiration === 'ev') {
    return {
      label: 'Final Drive',
      value: `${tune.transmission.finalDrive.toFixed(2)}:1`,
    };
  }
  if (
    setup.aspiration === 'turbo' ||
    setup.aspiration === 'supercharged' ||
    (setup.aspiration === 'diesel' && setup.dieselHasTurbo !== false)
  ) {
    return {
      label: 'Wastegate / Boost',
      value: `${tune.engine.wastegatePsi.toFixed(0)} PSI`,
    };
  }
  return {
    label: 'RPM Limit',
    value: `${tune.engine.rpmLimit.toLocaleString('id-ID')} rpm`,
  };
}

export function GarageDashboard({
  projects,
  activeProjectId,
  onResumeProject,
  onStartNewWizard,
  onQuickStartTemplate,
  onDuplicateProject,
  onDeleteProject,
  onOpenImport,
  onOpenUpdate,
}: GarageDashboardProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [goalFilter, setGoalFilter] = useState<'all' | BuildGoalType>('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return projects.filter((p) => {
      if (goalFilter !== 'all' && p.setup.goal !== goalFilter) return false;
      if (!q) return true;
      const hay = `${p.setup.carName} ${p.setup.drivetrain} ${p.setup.aspiration} ${p.setup.goal}`.toLowerCase();
      return hay.includes(q);
    });
  }, [projects, searchQuery, goalFilter]);

  return (
    <div className="min-h-screen bg-[#18181b] text-zinc-100 flex flex-col">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-[#18181b]/95 backdrop-blur border-b border-zinc-800 px-3 sm:px-4 md:px-6 h-14 flex items-center justify-between gap-2 sm:gap-4">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded bg-orange-500 flex items-center justify-center text-[#18181b] shrink-0">
            <Gauge className="w-4 h-4" />
          </div>
          <span className="font-display font-bold text-sm sm:text-base md:text-lg tracking-wide text-zinc-100 whitespace-nowrap">
            <span className="hidden sm:inline">BeamNG RLS Mechanic Companion</span>
            <span className="sm:hidden">BeamNG RLS</span>
          </span>
          <span className="hidden md:inline-block font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded bg-zinc-800 border border-zinc-700 text-zinc-400 whitespace-nowrap">
            v{APP_VERSION}
          </span>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <PWAInstallButton />
          <button
            type="button"
            onClick={onOpenUpdate}
            aria-label="Cek update dari GitHub"
            title="Cek update dari GitHub"
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded border border-zinc-700 text-zinc-200 hover:border-emerald-500 hover:text-emerald-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Update</span>
          </button>
          <button
            type="button"
            onClick={onOpenImport}
            aria-label="Import file .pc BeamNG"
            title="Import file .pc BeamNG"
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded border border-zinc-700 text-zinc-200 hover:border-orange-500 hover:text-orange-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileJson className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Import .pc</span>
          </button>
          <button
            type="button"
            onClick={onStartNewWizard}
            className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 text-xs font-semibold rounded bg-orange-500 text-[#18181b] hover:bg-orange-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>
              Proyek Baru<span className="hidden sm:inline"> (Wizard)</span>
            </span>
          </button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 md:px-6 py-7 space-y-6">
        {/* Heading + Stats */}
        <section className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-800 pb-5">
          <div>
            <h1 className="font-display text-2xl md:text-3xl font-bold text-zinc-100">
              Garasi &amp; Proyek Tuning
            </h1>
            <p className="text-sm text-zinc-400 mt-1 max-w-2xl">
              Pilih mobil untuk langsung melanjutkan tuning terakhir, impor file{' '}
              <code className="font-mono text-zinc-300">.pc</code>, atau mulai rakitan baru lewat Setup Wizard.
            </p>
          </div>

          <div className="flex items-center gap-5 text-xs font-mono shrink-0">
            <div>
              <div className="text-zinc-500">Proyek tersimpan</div>
              <div className="text-lg font-bold text-zinc-100 tabular-nums">
                {projects.length}
              </div>
            </div>
            <div className="h-8 w-px bg-zinc-800" aria-hidden="true" />
            <div>
              <div className="text-zinc-500">Penyimpanan</div>
              <div className="text-xs font-semibold text-emerald-400 mt-1">
                100% Offline (Lokal)
              </div>
            </div>
          </div>
        </section>

        {/* Search & Goal Filter Toolbar */}
        {projects.length > 0 && (
          <section className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              <button
                type="button"
                aria-pressed={goalFilter === 'all'}
                onClick={() => setGoalFilter('all')}
                className={`px-3 py-1.5 text-xs font-medium rounded border transition-colors whitespace-nowrap cursor-pointer ${
                  goalFilter === 'all'
                    ? 'bg-orange-500 border-orange-500 text-[#18181b] font-semibold'
                    : 'bg-[#121215] border-zinc-800 text-zinc-300 hover:border-zinc-600'
                }`}
              >
                Semua ({projects.length})
              </button>
              {GOAL_OPTIONS.map((g) => {
                const count = projects.filter((p) => p.setup.goal === g.id).length;
                if (count === 0) return null;
                const active = goalFilter === g.id;
                return (
                  <button
                    key={g.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setGoalFilter(g.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded border transition-colors whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-orange-500 border-orange-500 text-[#18181b] font-semibold'
                        : 'bg-[#121215] border-zinc-800 text-zinc-300 hover:border-zinc-600'
                    }`}
                  >
                    {g.short} ({count})
                  </button>
                );
              })}
            </div>

            {projects.length > 1 && (
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari nama mobil / drivetrain..."
                  aria-label="Cari proyek mobil"
                  className="w-full h-9 pl-8 pr-3 rounded bg-[#121215] border border-zinc-800 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-orange-500 outline-none"
                />
              </div>
            )}
          </section>
        )}

        {/* Saved Projects Grid OR Empty State */}
        {projects.length > 0 ? (
          <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredProjects.map((project) => {
              const isLastActive = project.id === activeProjectId;
              const advice = evaluateMechanicAdvice(project.setup, project.tune);
              const issuesCount = advice.filter(
                (a) => a.severity === 'critical' || a.severity === 'warning'
              ).length;
              const hasCritical = advice.some((a) => a.severity === 'critical');
              const keyMetric = getKeyMetric(project);
              const isConfirmingDelete = confirmDeleteId === project.id;

              return (
                <article
                  key={project.id}
                  className={`group rounded-md border bg-[#27272a] flex flex-col justify-between transition-colors ${
                    isLastActive
                      ? 'border-orange-500/60 hover:border-orange-400'
                      : 'border-zinc-700 hover:border-zinc-500'
                  }`}
                >
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => onResumeProject(project.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onResumeProject(project.id);
                      }
                    }}
                    className="p-5 space-y-4 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 rounded-t-md"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <h2 className="font-display font-bold text-lg text-zinc-100 truncate">
                            {project.setup.carName}
                          </h2>
                        </div>
                        <p className="text-xs text-zinc-400 mt-0.5 font-mono truncate">
                          {getAspShort(project.setup)} ·{' '}
                          {project.setup.drivetrain.toUpperCase()} ·{' '}
                          <span className="text-orange-400">
                            {getGoalShort(project.setup.goal)}
                          </span>
                        </p>
                      </div>

                      {issuesCount === 0 ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-400 whitespace-nowrap shrink-0">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Optimal
                        </span>
                      ) : (
                        <span
                          className={`inline-flex items-center gap-1 text-[11px] font-medium whitespace-nowrap shrink-0 ${
                            hasCritical ? 'text-red-400' : 'text-amber-400'
                          }`}
                        >
                          <AlertTriangle className="w-3.5 h-3.5" />
                          {issuesCount} perlu cek
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-3 gap-2 rounded bg-[#121215] border border-zinc-800 p-3 text-xs font-mono">
                      <div>
                        <div className="text-[10px] text-zinc-500">Spring F/R</div>
                        <div className="text-zinc-200 font-semibold tabular-nums truncate">
                          {Math.round(project.tune.suspension.springFront / 1000)}k /{' '}
                          {Math.round(project.tune.suspension.springRear / 1000)}k
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-zinc-500">{keyMetric.label}</div>
                        <div className="text-zinc-200 font-semibold tabular-nums truncate">
                          {keyMetric.value}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-zinc-500">Transmisi</div>
                        <div className="text-zinc-200 font-semibold tabular-nums truncate">
                          {project.tune.transmission.gearCount}-spd
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-zinc-500">
                      <span>
                        Diubah {formatRelativeTimeId(project.updatedAt)}
                      </span>
                      {isLastActive && (
                        <span className="text-orange-400 font-medium">
                          Terakhir dibuka
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="px-5 py-3 border-t border-zinc-800/90 bg-[#1f1f23] rounded-b-md flex items-center justify-between gap-2">
                    {isConfirmingDelete ? (
                      <div className="flex items-center gap-2 text-xs">
                        <span className="text-red-300 font-medium">Hapus proyek?</span>
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteProject(project.id);
                            setConfirmDeleteId(null);
                          }}
                          className="px-2 py-1 rounded bg-red-600 text-white font-semibold hover:bg-red-500 cursor-pointer"
                        >
                          Ya
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-1 rounded border border-zinc-600 text-zinc-300 hover:border-zinc-400 cursor-pointer"
                        >
                          Batal
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onDuplicateProject(project.id)}
                          aria-label={`Duplikat proyek ${project.setup.carName}`}
                          title="Duplikat proyek"
                          className="inline-flex items-center gap-1 px-2 py-1.5 rounded text-xs text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">Duplikat</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(project.id)}
                          aria-label={`Hapus proyek ${project.setup.carName}`}
                          title="Hapus proyek"
                          className="inline-flex items-center gap-1 px-2 py-1.5 rounded text-xs text-zinc-400 hover:text-red-400 hover:bg-zinc-800 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => onResumeProject(project.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-orange-500 text-[#18181b] text-xs font-semibold hover:bg-orange-400 transition-colors shrink-0 cursor-pointer"
                    >
                      Lanjutkan
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </article>
              );
            })}

            {/* Add New Project Card */}
            <button
              type="button"
              onClick={onStartNewWizard}
              className="min-h-[210px] rounded-md border border-dashed border-zinc-700 hover:border-orange-500 bg-[#121215]/60 hover:bg-[#1f1f23] p-6 flex flex-col items-center justify-center text-center gap-3 transition-colors cursor-pointer group"
            >
              <div className="w-11 h-11 rounded-md bg-zinc-800 border border-zinc-700 group-hover:border-orange-500/60 group-hover:bg-orange-500/15 flex items-center justify-center transition-colors">
                <Wand2 className="w-5 h-5 text-orange-400" />
              </div>
              <div>
                <div className="font-display font-bold text-base text-zinc-100">
                  Tambah Proyek Baru
                </div>
                <p className="text-xs text-zinc-400 mt-1 max-w-[220px]">
                  Jalankan Setup Wizard 4 langkah untuk racikan mobil berikutnya.
                </p>
              </div>
            </button>
          </section>
        ) : (
          /* Empty Garage State */
          <section className="rounded-lg border border-zinc-700 bg-[#27272a] p-8 md:p-10 text-center space-y-5">
            <div className="w-12 h-12 mx-auto rounded-md bg-orange-500/15 border border-orange-500/40 flex items-center justify-center">
              <Sparkles className="w-6 h-6 text-orange-400" />
            </div>
            <div className="space-y-1.5 max-w-xl mx-auto">
              <h2 className="font-display text-2xl font-bold text-zinc-100">
                Garasi masih kosong
              </h2>
              <p className="text-sm text-zinc-400">
                Mulai proyek pertama lewat Setup Wizard 4 langkah, impor file{' '}
                <code className="font-mono text-zinc-200">.pc</code> dari BeamNG, atau pilih preset cepat di bawah.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <button
                type="button"
                onClick={onStartNewWizard}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded bg-orange-500 text-[#18181b] text-sm font-semibold hover:bg-orange-400 transition-colors cursor-pointer"
              >
                <Wand2 className="w-4 h-4" />
                Mulai Setup Wizard
              </button>
              <button
                type="button"
                onClick={onOpenImport}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded border border-zinc-600 text-zinc-200 text-sm font-medium hover:border-orange-500 hover:text-orange-300 transition-colors cursor-pointer"
              >
                <FileJson className="w-4 h-4" />
                Import File .pc
              </button>
            </div>
          </section>
        )}

        {projects.length > 0 && filteredProjects.length === 0 && (
          <div className="rounded-md border border-zinc-800 bg-[#121215] p-6 text-center text-xs text-zinc-400">
            Tidak ada proyek yang cocok dengan pencarian atau filter ini.
          </div>
        )}

        {/* Quick Start Templates */}
        <section className="space-y-3 pt-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display font-semibold text-sm uppercase tracking-wider text-zinc-400">
              Mulai Cepat dari Template
            </h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {STARTER_TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => onQuickStartTemplate(tpl.setup)}
                className="text-left rounded-md border border-zinc-800 hover:border-orange-500/70 bg-[#121215] hover:bg-[#1f1f23] p-4 transition-colors cursor-pointer group"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display font-semibold text-sm text-zinc-100 group-hover:text-orange-300 transition-colors">
                    {tpl.label}
                  </span>
                  <Plus className="w-3.5 h-3.5 text-zinc-500 group-hover:text-orange-400 shrink-0" />
                </div>
                <p className="text-[11px] text-zinc-400 mt-1">{tpl.subtitle}</p>
              </button>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
