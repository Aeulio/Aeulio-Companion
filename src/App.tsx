import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Cog,
  Compass,
  Flag,
  Flame,
  Gauge,
  Menu,
  Radio,
  RotateCcw,
  Settings2,
  SlidersHorizontal,
  Stethoscope,
} from 'lucide-react';
import { AlignmentTab } from './components/AlignmentTab';
import { AppSidebar } from './components/AppSidebar';
import { BuildLabTab } from './components/BuildLabTab';
import { EngineTab } from './components/EngineTab';
import { GarageDashboard } from './components/GarageDashboard';
import { MechanicPanel } from './components/MechanicPanel';
import { OnboardingWizard } from './components/OnboardingWizard';
import { OfflineIndicator } from './components/PWAInstallButton';
import { SettingsPage, SettingsSectionFocus } from './components/SettingsPage';
import { SuspensionTab } from './components/SuspensionTab';
import { TelemetryTab } from './components/TelemetryTab';
import { TransmissionTab } from './components/TransmissionTab';
import { TroubleshooterTab } from './components/TroubleshooterTab';
import { useLiveTelemetry } from './hooks/useLiveTelemetry';
import { useI18n } from './i18n/I18nContext';
import {
  ASPIRATION_OPTIONS,
  GOAL_OPTIONS,
  createDefaultPreset,
} from './data/presets';
import {
  AutoTuneEvent,
  BuildGoalType,
  DragLabState,
  DragTimeMetrics,
  GoalBaselineData,
  MainTabId,
  OptimizationState,
  ParsedPcResult,
  PartialTuningPatch,
  TuningState,
  VehicleSetup,
} from './types/tuning';
import { createBlankDragLab } from './utils/dragBenchmark';
import { getGoalLabTabLabel } from './utils/goalBenchmark';
import { evaluateMechanicAdvice } from './utils/mechanicEngine';
import { BEAMNG_LUA_TELEMETRY_SCRIPT } from './data/telemetryScripts';
import {
  GarageStoreState,
  SavedProject,
  createProjectRecord,
  deleteProject,
  duplicateProject,
  loadGarageState,
  saveGarageState,
  sortProjectsByUpdated,
  upsertProject,
} from './utils/projectStore';
import {
  getSavedBeamngLuaFolder,
  installBeamngLuaExtension,
  isTauriRuntime,
} from './utils/tauriBridge';
import { applyTuningPatch } from './utils/tuningMerge';

type AppView = 'garage' | 'workspace' | 'wizard' | 'settings';
type WizardMode = 'create' | 'edit';

const DEFAULT_SETUP: VehicleSetup = {
  carName: 'Hirochi Sunburst',
  aspiration: 'turbo',
  drivetrain: 'awd',
  goal: 'drag',
  dataSource: 'manual',
};

const TABS: {
  id: MainTabId;
  label: string;
  Icon: typeof Gauge;
}[] = [
  { id: 'suspension', label: 'Suspensi & Ban', Icon: SlidersHorizontal },
  { id: 'alignment', label: 'Alignment & Rem', Icon: Compass },
  { id: 'engine', label: 'Mesin & RLS', Icon: Flame },
  { id: 'transmission', label: 'Transmisi & Rasio', Icon: Cog },
  { id: 'drag_lab', label: 'Drag Lab', Icon: Flag },
  { id: 'troubleshooter', label: 'Diagnosa Handling', Icon: Stethoscope },
  { id: 'telemetry', label: 'Live UDP Telemetry', Icon: Radio },
];

function getInitialTab(setup: VehicleSetup): MainTabId {
  if (setup.dataSource === 'udp') return 'telemetry';
  if (setup.goal === 'drag') return 'drag_lab';
  return 'suspension';
}

function getBootState(): {
  initialGarage: GarageStoreState;
  initialView: AppView;
  initialActive: SavedProject | null;
} {
  const autostart =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('autostart') === '1';

  const loaded = loadGarageState();
  if (autostart) {
    if (loaded.projects.length > 0) {
      const active =
        loaded.projects.find((p) => p.id === loaded.activeProjectId) ??
        loaded.projects[0];
      return {
        initialGarage: loaded,
        initialView: 'workspace',
        initialActive: active,
      };
    }
    const seeded = createProjectRecord(DEFAULT_SETUP);
    const nextGarage: GarageStoreState = {
      version: 1,
      activeProjectId: seeded.id,
      projects: [seeded],
    };
    saveGarageState(nextGarage);
    return {
      initialGarage: nextGarage,
      initialView: 'workspace',
      initialActive: seeded,
    };
  }

  const active =
    loaded.projects.find((p) => p.id === loaded.activeProjectId) ??
    loaded.projects[0] ??
    null;

  return {
    initialGarage: loaded,
    initialView: 'garage',
    initialActive: active,
  };
}

export default function App() {
  const { lang, t } = useI18n();
  const boot = useMemo(() => getBootState(), []);
  const [garage, setGarage] = useState<GarageStoreState>(boot.initialGarage);
  const [view, setView] = useState<AppView>(boot.initialView);
  const [wizardMode, setWizardMode] = useState<WizardMode>('create');
  const [activeProjectId, setActiveProjectId] = useState<string | null>(
    boot.initialActive?.id ?? null
  );

  const [setup, setSetup] = useState<VehicleSetup>(
    boot.initialActive?.setup ?? DEFAULT_SETUP
  );
  const [tune, setTune] = useState<TuningState>(
    boot.initialActive?.tune ?? createDefaultPreset(DEFAULT_SETUP)
  );
  const [dragLab, setDragLab] = useState<DragLabState>(
    boot.initialActive?.dragLab ?? createBlankDragLab()
  );
  const [goalBaseline, setGoalBaseline] = useState<GoalBaselineData | undefined>(
    boot.initialActive?.goalBaseline
  );
  const [optimization, setOptimization] = useState<OptimizationState>(
    boot.initialActive?.optimization ?? { requested: false }
  );
  const [activeTab, setActiveTab] = useState<MainTabId>(
    boot.initialActive ? getInitialTab(boot.initialActive.setup) : 'drag_lab'
  );

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [settingsFocus, setSettingsFocus] = useState<SettingsSectionFocus | undefined>(undefined);
  const [settingsReturnView, setSettingsReturnView] = useState<'garage' | 'workspace'>('garage');
  const [toast, setToast] = useState<string | null>(null);
  const [autoTuneEnabled, setAutoTuneEnabled] = useState(false);
  const [autoTuneLogs, setAutoTuneLogs] = useState<AutoTuneEvent[]>([]);
  const [telemetryAnalyzeSeq, setTelemetryAnalyzeSeq] = useState(0);
  const mechanicInputRef = useRef<HTMLInputElement | null>(null);

  const defaults = useMemo(() => createDefaultPreset(setup), [setup]);
  const adviceList = useMemo(
    () =>
      evaluateMechanicAdvice(setup, tune, lang, {
        optimizationRequested: optimization.requested,
        customBands: optimization.customBands,
      }),
    [setup, tune, lang, optimization]
  );

  const handleAutoTuneEvent = (event: AutoTuneEvent) => {
    setTune((prev) => applyTuningPatch(prev, event.patch));
    setAutoTuneLogs((prev) => [event, ...prev].slice(0, 12));
    setToast(`Auto-Tune: ${event.title}`);
    window.setTimeout(() => {
      setToast((curr) => (curr === `Auto-Tune: ${event.title}` ? null : curr));
    }, 2800);
  };

  const telemetry = useLiveTelemetry({
    setup,
    tune,
    lang,
    autoTuneEnabled,
    onAutoTuneEvent: handleAutoTuneEvent,
  });

  // Simpan daftar proyek garasi setiap berubah
  useEffect(() => {
    saveGarageState(garage);
  }, [garage]);

  // Desktop Windows (.exe): auto-sync rls_telemetry_sender.lua into BeamNG user folder on startup
  useEffect(() => {
    if (!isTauriRuntime()) return;
    const savedLuaDir = getSavedBeamngLuaFolder();
    void installBeamngLuaExtension(BEAMNG_LUA_TELEMETRY_SCRIPT, lang, savedLuaDir);
    // Run once on startup
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sinkron otomatis setiap perubahan di workspace ke proyek aktif
  useEffect(() => {
    if (view !== 'workspace' || !activeProjectId) return;
    setGarage((prev) => {
      const existing = prev.projects.find((p) => p.id === activeProjectId);
      if (!existing) return prev;
      if (
        existing.setup === setup &&
        existing.tune === tune &&
        existing.dragLab === dragLab &&
        existing.goalBaseline === goalBaseline &&
        existing.optimization === optimization &&
        prev.activeProjectId === activeProjectId
      ) {
        return prev;
      }
      const updated: SavedProject = {
        ...existing,
        setup,
        tune,
        dragLab,
        goalBaseline,
        optimization,
        updatedAt: new Date().toISOString(),
      };
      return {
        version: 1,
        activeProjectId,
        projects: upsertProject(prev.projects, updated),
      };
    });
  }, [view, activeProjectId, setup, tune, dragLab, goalBaseline, optimization]);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 2800);
  };

  const focusMechanicChat = () => {
    const el = mechanicInputRef.current;
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    window.setTimeout(() => el.focus(), 120);
  };

  const triggerMechanicTelemetryAnalysis = () => {
    setTelemetryAnalyzeSeq((n) => n + 1);
    focusMechanicChat();
  };

  const openProjectInWorkspace = (project: SavedProject) => {
    setActiveProjectId(project.id);
    setSetup(project.setup);
    setTune(project.tune);
    setDragLab(project.dragLab);
    setGoalBaseline(project.goalBaseline);
    setOptimization(project.optimization ?? { requested: false });
    setAutoTuneLogs([]);
    setActiveTab(getInitialTab(project.setup));
    setGarage((prev) => ({
      ...prev,
      activeProjectId: project.id,
    }));
    setView('workspace');
  };

  const handleResumeProject = (projectId: string) => {
    const target = garage.projects.find((p) => p.id === projectId);
    if (!target) return;
    openProjectInWorkspace(target);
  };

  const handleStartNewWizard = () => {
    setWizardMode('create');
    setView('wizard');
  };

  const handleEditCurrentWizard = () => {
    setWizardMode('edit');
    setView('wizard');
  };

  const handleQuickStartTemplate = (templateSetup: VehicleSetup) => {
    const created = createProjectRecord(templateSetup);
    setGarage((prev) => ({
      version: 1,
      activeProjectId: created.id,
      projects: upsertProject(prev.projects, created),
    }));
    openProjectInWorkspace(created);
    showToast(t.toasts.projectCreated(templateSetup.carName));
  };

  const handleDuplicateProject = (projectId: string) => {
    const res = duplicateProject(garage.projects, projectId);
    if (!res.created) return;
    setGarage((prev) => ({
      ...prev,
      projects: sortProjectsByUpdated(res.projects),
    }));
    showToast(t.toasts.projectDuplicated(res.created.setup.carName));
  };

  const handleDeleteProject = (projectId: string) => {
    const nextList = deleteProject(garage.projects, projectId);
    const nextActive =
      garage.activeProjectId === projectId
        ? nextList[0]?.id ?? null
        : garage.activeProjectId;
    setGarage({
      version: 1,
      activeProjectId: nextActive,
      projects: nextList,
    });
    if (activeProjectId === projectId) {
      setActiveProjectId(nextActive);
    }
    showToast(t.toasts.projectDeleted);
  };

  const handleCompleteWizard = (
    nextSetup: VehicleSetup,
    pcImport?: ParsedPcResult,
    dragBaseline?: DragTimeMetrics & { notes: string },
    nextGoalBaseline?: GoalBaselineData
  ) => {
    const basePreset = createDefaultPreset(nextSetup);
    const nextTune = pcImport?.success
      ? applyTuningPatch(basePreset, pcImport.patch)
      : basePreset;

    if (wizardMode === 'edit' && activeProjectId) {
      const nextDragLab: DragLabState = dragBaseline
        ? { ...dragLab, baseline: { ...dragBaseline } }
        : dragLab;
      const mergedGoalBaseline = nextGoalBaseline ?? goalBaseline;
      const existing = garage.projects.find((p) => p.id === activeProjectId);
      const updated = createProjectRecord(
        nextSetup,
        nextTune,
        nextDragLab,
        new Date().toISOString(),
        activeProjectId,
        mergedGoalBaseline,
        optimization
      );
      if (existing) {
        updated.createdAt = existing.createdAt;
      }
      setGarage((prev) => ({
        version: 1,
        activeProjectId: updated.id,
        projects: upsertProject(prev.projects, updated),
      }));
      openProjectInWorkspace(updated);
    } else {
      const nextDragLab = createBlankDragLab();
      if (dragBaseline) {
        nextDragLab.baseline = { ...dragBaseline };
      }
      const created = createProjectRecord(
        nextSetup,
        nextTune,
        nextDragLab,
        undefined,
        undefined,
        nextGoalBaseline,
        { requested: false }
      );
      setGarage((prev) => ({
        version: 1,
        activeProjectId: created.id,
        projects: upsertProject(prev.projects, created),
      }));
      openProjectInWorkspace(created);
    }

    if (pcImport?.success) {
      showToast(t.toasts.pcLoaded(pcImport.fileName, pcImport.matchedFields.length));
    } else {
      showToast(t.toasts.presetReady(nextSetup.carName));
    }
  };

  const handleApplyPatch = (patch: PartialTuningPatch, label: string) => {
    setTune((prev) => applyTuningPatch(prev, patch));
    showToast(t.toasts.applied(label));
  };

  const handleApplyAllAdvice = () => {
    setTune((prev) => {
      let next = prev;
      for (const item of adviceList) {
        if (item.patch) {
          next = applyTuningPatch(next, item.patch);
        }
      }
      return next;
    });
    showToast(t.toasts.allApplied);
  };

  const handleResetAll = () => {
    setTune(createDefaultPreset(setup));
    setOptimization({ requested: false });
    showToast(t.toasts.resetAll);
  };

  const handleQuickGoalChange = (nextGoal: BuildGoalType) => {
    if (nextGoal === setup.goal) return;
    const nextSetup: VehicleSetup = { ...setup, goal: nextGoal };
    setSetup(nextSetup);
    const goalName = t.goal[nextGoal]?.label ?? nextGoal;
    showToast(t.toasts.goalSwitched(goalName));
  };

  const handleUndoAutoTune = (eventId: string) => {
    const target = autoTuneLogs.find((ev) => ev.id === eventId);
    if (!target || target.undone) return;
    setTune((prev) => applyTuningPatch(prev, target.undoPatch));
    setAutoTuneLogs((prev) =>
      prev.map((ev) => (ev.id === eventId ? { ...ev, undone: true } : ev))
    );
    showToast(t.toasts.undone(target.title));
  };

  const openSettingsPage = (focus?: SettingsSectionFocus) => {
    setSettingsFocus(focus);
    if (view === 'garage' || view === 'workspace') {
      setSettingsReturnView(view);
    }
    setView('settings');
  };

  const handlePcImportApply = (result: ParsedPcResult) => {
    const canApplyToActive =
      Boolean(activeProjectId) &&
      (settingsReturnView === 'workspace' || view === 'workspace');

    if (!canApplyToActive) {
      const nextSetup: VehicleSetup = {
        ...DEFAULT_SETUP,
        carName: result.modelName
          ? result.modelName.toUpperCase()
          : `Import ${result.fileName.replace(/\.pc$/i, '')}`,
        dataSource: 'import_pc',
      };
      const basePreset = createDefaultPreset(nextSetup);
      const created = createProjectRecord(
        nextSetup,
        applyTuningPatch(basePreset, result.patch)
      );
      setGarage((prev) => ({
        version: 1,
        activeProjectId: created.id,
        projects: upsertProject(prev.projects, created),
      }));
      openProjectInWorkspace(created);
      showToast(t.toasts.projectFromPc(result.fileName, result.matchedFields.length));
      return;
    }

    setTune((prev) => applyTuningPatch(prev, result.patch));
    if (result.modelName) {
      setSetup((prev) => ({
        ...prev,
        carName: result.modelName!.toUpperCase(),
        dataSource: 'import_pc',
      }));
    }
    setView('workspace');
    showToast(t.toasts.pcImported(result.fileName, result.matchedFields.length));
  };

  const sortedProjects = useMemo(
    () => sortProjectsByUpdated(garage.projects),
    [garage.projects]
  );

  const toastEl = toast ? (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-md bg-[#121215] border border-emerald-500/60 text-xs font-medium text-emerald-300 shadow-lg"
    >
      {toast}
    </div>
  ) : null;

  const sharedOverlays = (
    <>
      <AppSidebar
        open={sidebarOpen}
        currentView={view === 'wizard' ? 'garage' : view}
        projects={sortedProjects}
        activeProjectId={activeProjectId}
        onClose={() => setSidebarOpen(false)}
        onNavigateGarage={() => setView('garage')}
        onNavigateSettings={() => openSettingsPage()}
        onSelectProject={handleResumeProject}
        onNewProject={handleStartNewWizard}
      />
      {toastEl}
      <OfflineIndicator />
    </>
  );

  if (view === 'wizard') {
    const isEdit = wizardMode === 'edit' && Boolean(activeProjectId);
    return (
      <>
        <div key={`view-wizard-${wizardMode}`} className="animate-page-enter">
          <OnboardingWizard
            initialSetup={isEdit ? setup : { ...DEFAULT_SETUP, carName: '' }}
            initialDragBaseline={isEdit ? dragLab.baseline : undefined}
            initialGoalBaseline={isEdit ? goalBaseline : undefined}
            cancelLabel={isEdit ? t.backToProject : t.backToGarage}
            finishLabel={isEdit ? t.wizard.saveChanges : t.wizard.saveOpen}
            onComplete={handleCompleteWizard}
            onCancel={() => setView(isEdit ? 'workspace' : 'garage')}
          />
        </div>
        {sharedOverlays}
      </>
    );
  }

  if (view === 'settings') {
    const hasActiveInContext =
      Boolean(activeProjectId) && settingsReturnView === 'workspace';
    return (
      <>
        <div key="view-settings" className="animate-page-enter">
          <SettingsPage
            hasActiveProject={hasActiveInContext}
            activeCarName={hasActiveInContext ? setup.carName : undefined}
            initialFocus={settingsFocus}
            onOpenSidebar={() => setSidebarOpen(true)}
            onBack={() =>
              setView(hasActiveInContext ? 'workspace' : 'garage')
            }
            onApplyPcImport={handlePcImportApply}
          />
        </div>
        {sharedOverlays}
      </>
    );
  }

  if (view === 'garage') {
    return (
      <>
        <div key="view-garage" className="animate-page-enter">
          <GarageDashboard
            projects={sortedProjects}
            activeProjectId={garage.activeProjectId}
            onResumeProject={handleResumeProject}
            onStartNewWizard={handleStartNewWizard}
            onQuickStartTemplate={handleQuickStartTemplate}
            onDuplicateProject={handleDuplicateProject}
            onDeleteProject={handleDeleteProject}
            onOpenSidebar={() => setSidebarOpen(true)}
            onOpenSettings={openSettingsPage}
          />
        </div>
        {sharedOverlays}
      </>
    );
  }

  const aspShort =
    t.aspiration[setup.aspiration]?.short ??
    ASPIRATION_OPTIONS.find((a) => a.id === setup.aspiration)?.short ??
    setup.aspiration;
  const goalShort =
    t.goal[setup.goal]?.short ??
    GOAL_OPTIONS.find((g) => g.id === setup.goal)?.short ??
    setup.goal;

  return (
    <div
      key={`view-workspace-${activeProjectId ?? 'default'}`}
      className="min-h-screen pitwall-canvas text-zinc-100 flex flex-col animate-page-enter"
    >
      {/* Minimalistic Workspace Top Bar */}
      <header className="sticky top-0 z-30 bg-[#141418]/95 backdrop-blur-md border-b border-zinc-800/90 px-3 sm:px-4 md:px-6 h-14 flex items-center justify-between gap-2 sm:gap-4 shadow-[0_1px_0_rgba(255,255,255,0.03)]">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            aria-label={lang === 'en' ? 'Open Garage & Settings menu' : 'Buka menu Garasi & Setelan'}
            title={lang === 'en' ? 'Garage & Settings' : 'Garasi & Setelan'}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded border border-zinc-700/90 bg-[#1a1a20] text-zinc-200 hover:border-orange-500 hover:text-orange-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Menu className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{t.garage}</span>
          </button>
          <div className="w-7 h-7 rounded bg-orange-500 flex items-center justify-center text-[#18181b] shrink-0 hidden md:flex">
            <Gauge className="w-4 h-4" />
          </div>
          <span className="font-display font-bold text-sm sm:text-base tracking-wide text-zinc-100 whitespace-nowrap truncate">
            {setup.carName}
          </span>
          <div className="hidden lg:flex items-center gap-2 text-xs text-zinc-400 whitespace-nowrap pl-1">
            <span aria-hidden="true">·</span>
            <span>
              {setup.aspiration === 'diesel'
                ? setup.dieselHasTurbo === false
                  ? 'Diesel NA'
                  : 'Turbo Diesel'
                : aspShort}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">{setup.drivetrain.toUpperCase()}</span>
            <span aria-hidden="true">·</span>
            <span className="text-orange-400">{goalShort}</span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {telemetry.isLiveConnected && (
            <button
              type="button"
              onClick={() => setActiveTab('telemetry')}
              title={lang === 'en' ? 'Open Live Telemetry' : 'Buka Live Telemetry'}
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-mono rounded border border-emerald-500/50 bg-emerald-500/10 text-emerald-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" aria-hidden="true" />
              <span>UDP LIVE</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleResetAll}
            aria-label={t.resetDefaultAria}
            title={t.resetDefaultAria}
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded border border-zinc-700 text-zinc-200 hover:border-zinc-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden md:inline">{t.resetDefault}</span>
          </button>
          <button
            type="button"
            onClick={handleEditCurrentWizard}
            className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 text-xs font-semibold rounded bg-orange-500 text-[#18181b] hover:bg-orange-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Settings2 className="w-3.5 h-3.5" />
            <span>
              Setup<span className="hidden sm:inline"> Wizard</span>
            </span>
          </button>
        </div>
      </header>

      {/* Mobile active setup context strip */}
      <div className="lg:hidden px-4 md:px-6 py-2 bg-[#121215] border-b border-zinc-800 flex items-center gap-2 text-xs text-zinc-400 overflow-x-auto whitespace-nowrap">
        <span>{aspShort}</span>
        <span aria-hidden="true">·</span>
        <span className="font-mono">{setup.drivetrain.toUpperCase()}</span>
        <span aria-hidden="true">·</span>
        <span className="text-orange-400">{goalShort}</span>
      </div>

      {/* Horizontal Tab Bar + 1-click Build Goal Switcher */}
      <nav
        aria-label={t.menuTuningAria}
        className="bg-[#141418]/90 backdrop-blur border-b border-zinc-800/90 px-4 md:px-6"
      >
        <div className="max-w-[1840px] mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-0.5 flex-1 min-w-0 overflow-x-auto">
            {TABS.map(({ id, Icon }) => {
              const active = activeTab === id;
              const displayLabel =
                id === 'drag_lab'
                  ? (t.goalLabLabels[setup.goal] ?? getGoalLabTabLabel(setup.goal))
                  : t.tabs[id];
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 xl:px-3 py-2.5 text-xs md:text-[13px] font-medium border-b-2 transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'border-orange-500 text-zinc-50 bg-orange-500/[0.08]'
                      : 'border-transparent text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/35 hover:border-zinc-700'
                  }`}
                >
                  <Icon className={`w-3.5 h-3.5 ${active ? 'text-orange-400' : 'text-zinc-500'}`} />
                  {displayLabel}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 shrink-0 py-1.5 pl-2 border-l border-zinc-800/80">
            <label htmlFor="quick-goal-select" className="text-[11px] text-zinc-400 whitespace-nowrap hidden xl:inline">
              {t.buildMode}
            </label>
            <select
              id="quick-goal-select"
              aria-label={t.quickGoalAria}
              value={setup.goal}
              onChange={(e) => handleQuickGoalChange(e.target.value as BuildGoalType)}
              className="h-8 px-2.5 rounded bg-[#121215] border border-zinc-700 text-xs font-medium text-orange-300 focus:border-orange-500 outline-none cursor-pointer"
            >
              {GOAL_OPTIONS.map((g) => (
                <option key={g.id} value={g.id}>
                  {t.goal[g.id]?.short ?? g.short}
                </option>
              ))}
            </select>
          </div>
        </div>
      </nav>

      {/* Main Split Cockpit Workspace */}
      <main className="flex-1 w-full max-w-[1600px] mx-auto px-4 md:px-6 py-6">
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          {/* Active Tuning Module */}
          <div key={activeTab} className="lg:col-span-8 min-w-0 animate-tab-enter">
            {activeTab === 'suspension' && (
              <SuspensionTab
                setup={setup}
                values={tune.suspension}
                defaults={defaults.suspension}
                optimization={optimization}
                onAskMechanic={focusMechanicChat}
                onChange={(patch) =>
                  setTune((prev) => ({
                    ...prev,
                    suspension: { ...prev.suspension, ...patch },
                  }))
                }
                onReset={() => {
                  setTune((prev) => ({
                    ...prev,
                    suspension: { ...defaults.suspension },
                  }));
                  showToast(t.toasts.suspReset);
                }}
              />
            )}

            {activeTab === 'alignment' && (
              <AlignmentTab
                setup={setup}
                values={tune.alignment}
                defaults={defaults.alignment}
                optimization={optimization}
                onAskMechanic={focusMechanicChat}
                onChange={(patch) =>
                  setTune((prev) => ({
                    ...prev,
                    alignment: { ...prev.alignment, ...patch },
                  }))
                }
                onReset={() => {
                  setTune((prev) => ({
                    ...prev,
                    alignment: { ...defaults.alignment },
                  }));
                  showToast(t.toasts.alignReset);
                }}
              />
            )}

            {activeTab === 'engine' && (
              <EngineTab
                setup={setup}
                values={tune.engine}
                defaults={defaults.engine}
                gearCount={tune.transmission.gearCount}
                optimization={optimization}
                onAskMechanic={focusMechanicChat}
                onChange={(patch) =>
                  setTune((prev) => applyTuningPatch(prev, { engine: patch }))
                }
                onReset={() => {
                  setTune((prev) => ({
                    ...prev,
                    engine: {
                      ...defaults.engine,
                      boostByGear: [...defaults.engine.boostByGear],
                      boostByRpm: [...defaults.engine.boostByRpm],
                    },
                  }));
                  showToast(t.toasts.engineReset);
                }}
              />
            )}

            {activeTab === 'transmission' && (
              <TransmissionTab
                setup={setup}
                values={tune.transmission}
                defaults={defaults.transmission}
                differentials={tune.differentials}
                defaultDifferentials={defaults.differentials}
                optimization={optimization}
                onAskMechanic={focusMechanicChat}
                onChange={(patch) =>
                  setTune((prev) => applyTuningPatch(prev, { transmission: patch }))
                }
                onChangeDifferentials={(patch) =>
                  setTune((prev) => applyTuningPatch(prev, { differentials: patch }))
                }
                onReset={() => {
                  setTune((prev) => ({
                    ...prev,
                    transmission: {
                      ...defaults.transmission,
                      gearRatios: [...defaults.transmission.gearRatios],
                      heavyTruck: { ...defaults.transmission.heavyTruck },
                    },
                    differentials: { ...defaults.differentials },
                  }));
                  showToast(t.toasts.transReset);
                }}
              />
            )}

            {activeTab === 'drag_lab' && (
              <BuildLabTab
                setup={setup}
                tune={tune}
                adviceList={adviceList}
                dragLab={dragLab}
                goalBaseline={goalBaseline}
                optimization={optimization}
                onAskMechanic={focusMechanicChat}
                onChangeDragLab={setDragLab}
                onChangeGoalBaseline={setGoalBaseline}
                onJumpToTab={setActiveTab}
              />
            )}

            {activeTab === 'troubleshooter' && (
              <TroubleshooterTab
                setup={setup}
                onApplyPatch={handleApplyPatch}
              />
            )}

            {activeTab === 'telemetry' && (
              <TelemetryTab
                setup={setup}
                tune={tune}
                telemetry={telemetry}
                autoTuneEnabled={autoTuneEnabled}
                onToggleAutoTune={setAutoTuneEnabled}
                onOpenSettings={openSettingsPage}
                onAnalyzeTelemetry={triggerMechanicTelemetryAnalysis}
              />
            )}
          </div>

          {/* Live Teman Mekanik Sidebar */}
          <div className="lg:col-span-4">
            <MechanicPanel
              setup={setup}
              tune={tune}
              adviceList={adviceList}
              dragBaseline={dragLab.baseline}
              goalBaseline={goalBaseline}
              optimization={optimization}
              onUnlockOptimization={setOptimization}
              inputRef={mechanicInputRef}
              onApplyPatch={handleApplyPatch}
              onApplyAll={handleApplyAllAdvice}
              onJumpToTab={setActiveTab}
              autoTuneLogs={autoTuneLogs}
              autoTuneEnabled={autoTuneEnabled}
              onUndoAutoTune={handleUndoAutoTune}
              onClearAutoTuneLogs={() => setAutoTuneLogs([])}
              telemetry={telemetry}
              telemetryAnalyzeRequestSeq={telemetryAnalyzeSeq}
            />
          </div>
        </div>
      </main>

      {sharedOverlays}
    </div>
  );
}
