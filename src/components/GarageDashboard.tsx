import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Copy,
  FileJson,
  Gauge,
  Menu,
  Plus,
  Search,
  Settings,
  Sliders,
  Trash2,
  Wand2,
  Wrench,
} from 'lucide-react';
import { ASPIRATION_OPTIONS, GOAL_OPTIONS } from '../data/presets';
import { useI18n } from '../i18n/I18nContext';
import { BuildGoalType, VehicleSetup } from '../types/tuning';
import { evaluateMechanicAdvice } from '../utils/mechanicEngine';
import {
  STARTER_TEMPLATES,
  SavedProject,
} from '../utils/projectStore';
import { SettingsSectionFocus } from './SettingsPage';

interface GarageDashboardProps {
  projects: SavedProject[];
  activeProjectId: string | null;
  onResumeProject: (projectId: string) => void;
  onStartNewWizard: () => void;
  onQuickStartTemplate: (setup: VehicleSetup) => void;
  onDuplicateProject: (projectId: string) => void;
  onDeleteProject: (projectId: string) => void;
  onOpenSidebar: () => void;
  onOpenSettings: (focus?: SettingsSectionFocus) => void;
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

function getKeyMetric(project: SavedProject, lang: 'en' | 'id'): { label: string; value: string } {
  const { setup, tune } = project;
  const locale = lang === 'en' ? 'en-US' : 'id-ID';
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
      label: lang === 'en' ? 'Wastegate' : 'Wastegate / Boost',
      value: `${tune.engine.wastegatePsi.toFixed(0)} PSI`,
    };
  }
  return {
    label: 'RPM Limit',
    value: `${tune.engine.rpmLimit.toLocaleString(locale)} rpm`,
  };
}

const TEMPLATE_ACCENT: Record<string, string> = {
  awd_drag_turbo: 'border-t-orange-500',
  rwd_drift_turbo: 'border-t-amber-400',
  awd_rally_4wd: 'border-t-emerald-500',
  diesel_hauling: 'border-t-sky-400',
};

export function GarageDashboard({
  projects,
  activeProjectId,
  onResumeProject,
  onStartNewWizard,
  onQuickStartTemplate,
  onDuplicateProject,
  onDeleteProject,
  onOpenSidebar,
  onOpenSettings,
}: GarageDashboardProps) {
  const { lang, t, formatRelativeTime } = useI18n();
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
    <div className="min-h-screen pitwall-grid text-zinc-100 flex flex-col">
      {/* Clean Top Bar: Brand Title appears only on initial Garage screen */}
      <header className="sticky top-0 z-30 bg-[#141418]/95 backdrop-blur-md border-b border-zinc-800/90 px-3 sm:px-4 md:px-6 h-14 flex items-center justify-between gap-2 sm:gap-4 shadow-[0_1px_0_rgba(255,255,255,0.03)]">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onOpenSidebar}
            aria-label={lang === 'en' ? 'Open menu' : 'Buka menu'}
            className="inline-flex items-center justify-center w-8 h-8 rounded border border-zinc-700/90 bg-[#1a1a20] text-zinc-200 hover:border-orange-500 hover:text-orange-300 transition-colors cursor-pointer shrink-0"
          >
            <Menu className="w-4 h-4" />
          </button>
          <div className="w-7 h-7 rounded bg-orange-500 flex items-center justify-center text-[#101013] shrink-0 shadow-[0_0_16px_rgba(249,115,22,0.28)]">
            <Gauge className="w-4 h-4" />
          </div>
          <span className="font-display font-bold text-sm sm:text-base md:text-lg tracking-wide text-zinc-100 whitespace-nowrap truncate">
            <span className="hidden sm:inline">BeamNG RLS Mechanic Companion</span>
            <span className="sm:hidden">BeamNG RLS</span>
          </span>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onOpenSettings()}
            aria-label={t.settings}
            title={t.settings}
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded border border-zinc-700/90 bg-[#1a1a20] text-zinc-200 hover:border-orange-500 hover:text-orange-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{t.settings}</span>
          </button>
          <button
            type="button"
            onClick={onStartNewWizard}
            className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 text-xs font-semibold rounded bg-orange-500 text-[#101013] hover:bg-orange-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-[0_0_20px_rgba(249,115,22,0.22)]"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{t.newProjectShort}</span>
          </button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 md:px-6 py-8 space-y-7">
        {/* Heading + Projects Counter */}
        <section className="flex flex-wrap items-end justify-between gap-6 border-b border-zinc-800/90 pb-6">
          <div className="space-y-1.5">
            <div className="font-mono text-[11px] uppercase tracking-[0.18em] text-orange-400">
              {lang === 'en' ? 'Pit-Wall Workspace · RLS Career' : 'Meja Kerja Pit-Wall · Karir RLS'}
            </div>
            <h1 className="font-display text-3xl md:text-4xl font-bold text-zinc-50 tracking-tight">
              {t.garageView.title}
            </h1>
            <p className="text-sm text-zinc-400 max-w-2xl leading-relaxed">
              {t.garageView.subtitlePrefix}
              <code className="font-mono text-zinc-200">.pc</code>
              {t.garageView.subtitleSuffix}
            </p>
          </div>

          <div className="cockpit-well flex items-center px-5 py-3 text-xs font-mono shrink-0">
            <div>
              <div className="text-[10px] uppercase tracking-wider text-zinc-500 font-sans">
                {t.garageView.savedProjects}
              </div>
              <div className="text-2xl font-bold text-zinc-50 tabular-nums leading-tight mt-0.5">
                {projects.length}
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
                {t.garageView.allFilter} ({projects.length})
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
                    {t.goal[g.id]?.short ?? g.short} ({count})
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
                  placeholder={t.garageView.searchPlaceholder}
                  aria-label={t.garageView.searchAria}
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
              const isOptimized = Boolean(project.optimization?.requested);
              const advice = evaluateMechanicAdvice(project.setup, project.tune, lang, {
                optimizationRequested: isOptimized,
                customBands: project.optimization?.customBands,
              });
              const issuesCount = advice.filter(
                (a) => a.severity === 'critical' || a.severity === 'warning'
              ).length;
              const hasCritical = advice.some((a) => a.severity === 'critical');
              const keyMetric = getKeyMetric(project, lang);
              const isConfirmingDelete = confirmDeleteId === project.id;

              return (
                <article
                  key={project.id}
                  className={`group cockpit-card flex flex-col justify-between transition-all ${
                    isLastActive
                      ? '!border-orange-500/60 hover:!border-orange-400'
                      : 'hover:!border-zinc-500'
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
                            {t.goal[project.setup.goal]?.short ?? getGoalShort(project.setup.goal)}
                          </span>
                        </p>
                      </div>

                      {issuesCount === 0 && !isOptimized ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-400 whitespace-nowrap shrink-0">
                          <Sliders className="w-3.5 h-3.5" />
                          {t.garageView.inputMode}
                        </span>
                      ) : issuesCount === 0 ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-400 whitespace-nowrap shrink-0">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {t.garageView.optimal}
                        </span>
                      ) : (
                        <span
                          className={`inline-flex items-center gap-1 text-[11px] font-medium whitespace-nowrap shrink-0 ${
                            hasCritical ? 'text-red-400' : 'text-amber-400'
                          }`}
                        >
                          <AlertTriangle className="w-3.5 h-3.5" />
                          {issuesCount} {t.garageView.needsCheck}
                        </span>
                      )}
                    </div>

                    <div className="cockpit-well grid grid-cols-3 gap-2 p-3 text-xs font-mono">
                      <div>
                        <div className="text-[11px] text-zinc-400 font-sans">{t.garageView.springFR}</div>
                        <div className="text-zinc-100 font-semibold tabular-nums truncate mt-0.5">
                          {Math.round(project.tune.suspension.springFront / 1000)}k /{' '}
                          {Math.round(project.tune.suspension.springRear / 1000)}k
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-zinc-400 font-sans">{keyMetric.label}</div>
                        <div className="text-zinc-100 font-semibold tabular-nums truncate mt-0.5">
                          {keyMetric.value}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-zinc-400 font-sans">{t.garageView.transmission}</div>
                        <div className="text-zinc-100 font-semibold tabular-nums truncate mt-0.5">
                          {project.tune.transmission.gearCount}-spd
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-zinc-400">
                      <span>
                        {t.garageView.updated} {formatRelativeTime(project.updatedAt)}
                      </span>
                      {isLastActive && (
                        <span className="text-orange-400 font-medium">
                          {t.garageView.lastOpened}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="px-5 py-3 border-t border-zinc-800/90 bg-[#141418] rounded-b-[7px] flex items-center justify-between gap-2">
                    {isConfirmingDelete ? (
                      <div className="flex items-center gap-2 text-xs">
                        <span className="text-red-300 font-medium">{t.garageView.deleteConfirm}</span>
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteProject(project.id);
                            setConfirmDeleteId(null);
                          }}
                          className="px-2 py-1 rounded bg-red-600 text-white font-semibold hover:bg-red-500 cursor-pointer"
                        >
                          {t.garageView.yes}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-1 rounded border border-zinc-600 text-zinc-300 hover:border-zinc-400 cursor-pointer"
                        >
                          {t.garageView.cancel}
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onDuplicateProject(project.id)}
                          aria-label={`${t.garageView.duplicateAria} ${project.setup.carName}`}
                          title={t.garageView.duplicateAria}
                          className="inline-flex items-center gap-1 px-2 py-1.5 rounded text-xs text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">{t.garageView.duplicate}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(project.id)}
                          aria-label={`${t.garageView.deleteAria} ${project.setup.carName}`}
                          title={t.garageView.deleteAria}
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
                      {t.garageView.resume}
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
              className="min-h-[210px] rounded-lg border border-dashed border-zinc-700 hover:border-orange-500 bg-[#141418]/70 hover:bg-[#1a1a20] p-6 flex flex-col items-center justify-center text-center gap-3 transition-all cursor-pointer group"
            >
              <div className="w-11 h-11 rounded-md bg-zinc-900 border border-zinc-700 group-hover:border-orange-500/60 group-hover:bg-orange-500/15 flex items-center justify-center transition-colors">
                <Wand2 className="w-5 h-5 text-orange-400" />
              </div>
              <div>
                <div className="font-display font-bold text-base text-zinc-100">
                  {t.garageView.addProjectTitle}
                </div>
                <p className="text-xs text-zinc-400 mt-1 max-w-[220px]">
                  {t.garageView.addProjectDesc}
                </p>
              </div>
            </button>
          </section>
        ) : (
          /* Empty Garage State */
          <section className="cockpit-card p-8 md:p-10 text-center space-y-5">
            <div className="w-12 h-12 mx-auto rounded-md bg-orange-500/15 border border-orange-500/40 flex items-center justify-center">
              <Wrench className="w-6 h-6 text-orange-400" />
            </div>
            <div className="space-y-1.5 max-w-xl mx-auto">
              <h2 className="font-display text-2xl font-bold text-zinc-100">
                {t.garageView.emptyTitle}
              </h2>
              <p className="text-sm text-zinc-400">
                {t.garageView.emptyDescPrefix}
                <code className="font-mono text-zinc-200">.pc</code>
                {t.garageView.emptyDescSuffix}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <button
                type="button"
                onClick={onStartNewWizard}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded bg-orange-500 text-[#18181b] text-sm font-semibold hover:bg-orange-400 transition-colors cursor-pointer"
              >
                <Wand2 className="w-4 h-4" />
                {t.garageView.startWizardBtn}
              </button>
              <button
                type="button"
                onClick={() => onOpenSettings('import')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded border border-zinc-600 text-zinc-200 text-sm font-medium hover:border-orange-500 hover:text-orange-300 transition-colors cursor-pointer"
              >
                <FileJson className="w-4 h-4" />
                {t.garageView.importFileBtn}
              </button>
            </div>
          </section>
        )}

        {projects.length > 0 && filteredProjects.length === 0 && (
          <div className="rounded-md border border-zinc-800 bg-[#121215] p-6 text-center text-xs text-zinc-400">
            {t.garageView.noMatch}
          </div>
        )}

        {/* Quick Start Templates */}
        <section className="space-y-3 pt-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display font-semibold text-sm text-zinc-300">
              {t.garageView.quickStartTitle}
            </h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {STARTER_TEMPLATES.map((tpl) => {
              const loc = t.starterTemplates[tpl.id];
              const accentBorder = TEMPLATE_ACCENT[tpl.id] ?? 'border-t-orange-500';
              return (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => onQuickStartTemplate(tpl.setup)}
                  className={`cockpit-card border-t-2 ${accentBorder} text-left hover:!border-zinc-500 p-4 transition-all cursor-pointer group`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display font-bold text-sm text-zinc-100 group-hover:text-orange-300 transition-colors">
                      {loc?.label ?? tpl.label}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 text-zinc-500 group-hover:text-orange-400 group-hover:translate-x-0.5 transition-all shrink-0" />
                  </div>
                  <p className="text-[11px] text-zinc-400 mt-1.5">{loc?.subtitle ?? tpl.subtitle}</p>
                </button>
              );
            })}
          </div>
        </section>
      </main>
    </div>
  );
}
