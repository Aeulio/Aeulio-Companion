import { useEffect, useMemo, useState } from 'react';
import {
  Cog,
  Compass,
  FileJson,
  Flag,
  Flame,
  Gauge,
  LayoutGrid,
  Radio,
  RefreshCw,
  RotateCcw,
  Settings2,
  SlidersHorizontal,
  Stethoscope,
} from 'lucide-react';
import { AlignmentTab } from './components/AlignmentTab';
import { BuildLabTab } from './components/BuildLabTab';
import { EngineTab } from './components/EngineTab';
import { GarageDashboard } from './components/GarageDashboard';
import { MechanicPanel } from './components/MechanicPanel';
import { OnboardingWizard } from './components/OnboardingWizard';
import { PcImportModal } from './components/PcImportModal';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { SuspensionTab } from './components/SuspensionTab';
import { TelemetryTab } from './components/TelemetryTab';
import { TransmissionTab } from './components/TransmissionTab';
import { TroubleshooterTab } from './components/TroubleshooterTab';
import { UpdateModal } from './components/UpdateModal';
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
  MainTabId,
  ParsedPcResult,
  PartialTuningPatch,
  TuningState,
  VehicleSetup,
} from './types/tuning';
import { APP_VERSION } from './utils/appUpdate';
import { createDefaultDragLab } from './utils/dragBenchmark';
import { getGoalLabTabLabel } from './utils/goalBenchmark';
import { evaluateMechanicAdvice } from './utils/mechanicEngine';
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
import { applyTuningPatch } from './utils/tuningMerge';

type AppView = 'garage' | 'workspace' | 'wizard';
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
    boot.initialActive?.dragLab ?? createDefaultDragLab()
  );
  const [activeTab, setActiveTab] = useState<MainTabId>(
    boot.initialActive ? getInitialTab(boot.initialActive.setup) : 'drag_lab'
  );

  const [showImportModal, setShowImportModal] = useState(false);
  const [showUpdateModal, setShowUpdateModal] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [autoTuneEnabled, setAutoTuneEnabled] = useState(true);
  const [autoTuneLogs, setAutoTuneLogs] = useState<AutoTuneEvent[]>([]);

  const defaults = useMemo(() => createDefaultPreset(setup), [setup]);
  const adviceList = useMemo(
    () => evaluateMechanicAdvice(setup, tune),
    [setup, tune]
  );

  // Simpan daftar proyek garasi setiap berubah
  useEffect(() => {
    saveGarageState(garage);
  }, [garage]);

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
        prev.activeProjectId === activeProjectId
      ) {
        return prev;
      }
      const updated: SavedProject = {
        ...existing,
        setup,
        tune,
        dragLab,
        updatedAt: new Date().toISOString(),
      };
      return {
        version: 1,
        activeProjectId,
        projects: upsertProject(prev.projects, updated),
      };
    });
  }, [view, activeProjectId, setup, tune, dragLab]);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 2800);
  };

  const openProjectInWorkspace = (project: SavedProject) => {
    setActiveProjectId(project.id);
    setSetup(project.setup);
    setTune(project.tune);
    setDragLab(project.dragLab);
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
    showToast(`Proyek baru "${templateSetup.carName}" dibuat.`);
  };

  const handleDuplicateProject = (projectId: string) => {
    const res = duplicateProject(garage.projects, projectId);
    if (!res.created) return;
    setGarage((prev) => ({
      ...prev,
      projects: sortProjectsByUpdated(res.projects),
    }));
    showToast(`Proyek diduplikasi: ${res.created.setup.carName}`);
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
    showToast('Proyek dihapus dari garasi.');
  };

  const handleCompleteWizard = (
    nextSetup: VehicleSetup,
    pcImport?: ParsedPcResult,
    dragBaseline?: DragTimeMetrics & { notes: string }
  ) => {
    const basePreset = createDefaultPreset(nextSetup);
    const nextTune = pcImport?.success
      ? applyTuningPatch(basePreset, pcImport.patch)
      : basePreset;

    if (wizardMode === 'edit' && activeProjectId) {
      const nextDragLab: DragLabState = dragBaseline
        ? { ...dragLab, baseline: { ...dragBaseline } }
        : dragLab;
      const existing = garage.projects.find((p) => p.id === activeProjectId);
      const updated = createProjectRecord(
        nextSetup,
        nextTune,
        nextDragLab,
        new Date().toISOString(),
        activeProjectId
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
      const nextDragLab = createDefaultDragLab();
      if (dragBaseline) {
        nextDragLab.baseline = { ...dragBaseline };
      }
      const created = createProjectRecord(nextSetup, nextTune, nextDragLab);
      setGarage((prev) => ({
        version: 1,
        activeProjectId: created.id,
        projects: upsertProject(prev.projects, created),
      }));
      openProjectInWorkspace(created);
    }

    if (pcImport?.success) {
      showToast(
        `File ${pcImport.fileName} berhasil dimuat (${pcImport.matchedFields.length} parameter).`
      );
    } else {
      showToast(`Preset default ${nextSetup.carName} siap disetel.`);
    }
  };

  const handleApplyPatch = (patch: PartialTuningPatch, label: string) => {
    setTune((prev) => applyTuningPatch(prev, patch));
    showToast(`Saran diterapkan: ${label}`);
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
    showToast('Semua saran Teman Mekanik sudah diterapkan!');
  };

  const handleResetAll = () => {
    setTune(createDefaultPreset(setup));
    showToast('Semua angka dikembalikan ke nilai default preset.');
  };

  const handleQuickGoalChange = (nextGoal: BuildGoalType) => {
    if (nextGoal === setup.goal) return;
    const nextSetup: VehicleSetup = { ...setup, goal: nextGoal };
    setSetup(nextSetup);
    const goalName = GOAL_OPTIONS.find((g) => g.id === nextGoal)?.label ?? nextGoal;
    showToast(`Mode build: ${goalName} — saran & target langsung menyesuaikan.`);
  };

  const handleAutoTuneEvent = (event: AutoTuneEvent) => {
    setTune((prev) => applyTuningPatch(prev, event.patch));
    setAutoTuneLogs((prev) => [event, ...prev].slice(0, 12));
    showToast(`Auto-Tune: ${event.title}`);
  };

  const handleUndoAutoTune = (eventId: string) => {
    const target = autoTuneLogs.find((ev) => ev.id === eventId);
    if (!target || target.undone) return;
    setTune((prev) => applyTuningPatch(prev, target.undoPatch));
    setAutoTuneLogs((prev) =>
      prev.map((ev) => (ev.id === eventId ? { ...ev, undone: true } : ev))
    );
    showToast(`Dibatalkan: ${target.title}`);
  };

  const handlePcImportApply = (result: ParsedPcResult) => {
    setShowImportModal(false);
    if (view === 'garage') {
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
      showToast(
        `Proyek baru dibuat dari ${result.fileName} (${result.matchedFields.length} variabel).`
      );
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
    showToast(
      `Berhasil impor ${result.matchedFields.length} variabel dari ${result.fileName}.`
    );
  };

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
      {showImportModal && (
        <PcImportModal
          onClose={() => setShowImportModal(false)}
          onApply={handlePcImportApply}
        />
      )}
      {showUpdateModal && (
        <UpdateModal onClose={() => setShowUpdateModal(false)} />
      )}
      {toastEl}
      <OfflineIndicator />
    </>
  );

  if (view === 'wizard') {
    const isEdit = wizardMode === 'edit' && Boolean(activeProjectId);
    return (
      <>
        <OnboardingWizard
          initialSetup={isEdit ? setup : { ...DEFAULT_SETUP, carName: '' }}
          initialDragBaseline={isEdit ? dragLab.baseline : undefined}
          cancelLabel={isEdit ? 'Kembali ke Proyek' : 'Kembali ke Garasi'}
          finishLabel={isEdit ? 'Simpan Perubahan Setup' : 'Simpan & Buka Proyek'}
          onComplete={handleCompleteWizard}
          onCancel={() => setView(isEdit ? 'workspace' : 'garage')}
        />
        {sharedOverlays}
      </>
    );
  }

  if (view === 'garage') {
    return (
      <>
        <GarageDashboard
          projects={sortProjectsByUpdated(garage.projects)}
          activeProjectId={garage.activeProjectId}
          onResumeProject={handleResumeProject}
          onStartNewWizard={handleStartNewWizard}
          onQuickStartTemplate={handleQuickStartTemplate}
          onDuplicateProject={handleDuplicateProject}
          onDeleteProject={handleDeleteProject}
          onOpenImport={() => setShowImportModal(true)}
          onOpenUpdate={() => setShowUpdateModal(true)}
        />
        {sharedOverlays}
      </>
    );
  }

  const aspShort =
    ASPIRATION_OPTIONS.find((a) => a.id === setup.aspiration)?.short ?? setup.aspiration;
  const goalShort =
    GOAL_OPTIONS.find((g) => g.id === setup.goal)?.short ?? setup.goal;

  return (
    <div className="min-h-screen bg-[#18181b] text-zinc-100 flex flex-col">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-[#18181b]/95 backdrop-blur border-b border-zinc-800 px-3 sm:px-4 md:px-6 h-14 flex items-center justify-between gap-2 sm:gap-4">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setView('garage')}
            aria-label="Kembali ke Garasi"
            title="Kembali ke Garasi / daftar proyek"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded border border-zinc-700 text-zinc-200 hover:border-orange-500 hover:text-orange-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Garasi</span>
          </button>
          <div className="w-7 h-7 rounded bg-orange-500 flex items-center justify-center text-[#18181b] shrink-0 hidden md:flex">
            <Gauge className="w-4 h-4" />
          </div>
          <span className="font-display font-bold text-sm sm:text-base md:text-lg tracking-wide text-zinc-100 whitespace-nowrap truncate">
            <span className="hidden lg:inline">BeamNG RLS Mechanic Companion</span>
            <span className="lg:hidden">{setup.carName}</span>
          </span>
          <span className="hidden xl:inline-block font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded bg-zinc-800 border border-zinc-700 text-zinc-400 whitespace-nowrap">
            v{APP_VERSION}
          </span>
        </div>

        <div className="hidden xl:flex items-center gap-2 text-xs text-zinc-400 whitespace-nowrap">
          <span className="text-zinc-200 font-medium">{setup.carName}</span>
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

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <PWAInstallButton />
          <button
            type="button"
            onClick={() => setShowUpdateModal(true)}
            aria-label="Cek update dari GitHub"
            title="Cek update dari GitHub"
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded border border-zinc-700 text-zinc-200 hover:border-emerald-500 hover:text-emerald-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Update</span>
          </button>
          <button
            type="button"
            onClick={() => setShowImportModal(true)}
            aria-label="Import file .pc BeamNG"
            title="Import file .pc BeamNG"
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded border border-zinc-700 text-zinc-200 hover:border-orange-500 hover:text-orange-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileJson className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Import .pc</span>
          </button>
          <button
            type="button"
            onClick={handleResetAll}
            aria-label="Reset semua parameter ke default preset"
            title="Reset semua parameter ke default preset"
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded border border-zinc-700 text-zinc-200 hover:border-zinc-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Reset Default</span>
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

      {/* Mobile / compact active setup context strip */}
      <div className="xl:hidden px-4 md:px-6 py-2 bg-[#121215] border-b border-zinc-800 flex items-center gap-2 text-xs text-zinc-400 overflow-x-auto whitespace-nowrap">
        <span className="text-zinc-100 font-medium">{setup.carName}</span>
        <span aria-hidden="true">·</span>
        <span>{aspShort}</span>
        <span aria-hidden="true">·</span>
        <span className="font-mono">{setup.drivetrain.toUpperCase()}</span>
        <span aria-hidden="true">·</span>
        <span className="text-orange-400">{goalShort}</span>
        <span aria-hidden="true">·</span>
        <span className="text-zinc-500">v{APP_VERSION}</span>
      </div>

      {/* Horizontal Tab Bar + 1-click Build Goal Switcher */}
      <nav
        aria-label="Menu tuning"
        className="bg-[#18181b] border-b border-zinc-800 px-4 md:px-6 overflow-x-auto"
      >
        <div className="max-w-[1600px] mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-1">
            {TABS.map(({ id, label, Icon }) => {
              const active = activeTab === id;
              const displayLabel = id === 'drag_lab' ? getGoalLabTabLabel(setup.goal) : label;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(id)}
                  className={`inline-flex items-center gap-2 px-3.5 py-3 text-xs md:text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'border-orange-500 text-zinc-100'
                      : 'border-transparent text-zinc-400 hover:text-zinc-200 hover:border-zinc-700'
                  }`}
                >
                  <Icon className={`w-4 h-4 ${active ? 'text-orange-400' : 'text-zinc-500'}`} />
                  {displayLabel}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 shrink-0 py-1.5">
            <label htmlFor="quick-goal-select" className="text-[11px] text-zinc-400 whitespace-nowrap hidden md:inline">
              Mode Build:
            </label>
            <select
              id="quick-goal-select"
              aria-label="Ganti mode build cepat"
              value={setup.goal}
              onChange={(e) => handleQuickGoalChange(e.target.value as BuildGoalType)}
              className="h-8 px-2.5 rounded bg-[#121215] border border-zinc-700 text-xs font-medium text-orange-300 focus:border-orange-500 outline-none cursor-pointer"
            >
              {GOAL_OPTIONS.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.short}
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
          <div className="lg:col-span-8 min-w-0">
            {activeTab === 'suspension' && (
              <SuspensionTab
                setup={setup}
                values={tune.suspension}
                defaults={defaults.suspension}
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
                  showToast('Suspensi & Ban direset ke nilai default.');
                }}
              />
            )}

            {activeTab === 'alignment' && (
              <AlignmentTab
                setup={setup}
                values={tune.alignment}
                defaults={defaults.alignment}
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
                  showToast('Alignment & Rem direset ke nilai default.');
                }}
              />
            )}

            {activeTab === 'engine' && (
              <EngineTab
                setup={setup}
                values={tune.engine}
                defaults={defaults.engine}
                gearCount={tune.transmission.gearCount}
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
                  showToast('Mesin & RLS direset ke nilai default.');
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
                  showToast('Transmisi, rasio gigi, & differential direset ke nilai default.');
                }}
              />
            )}

            {activeTab === 'drag_lab' && (
              <BuildLabTab
                setup={setup}
                tune={tune}
                adviceList={adviceList}
                dragLab={dragLab}
                onChangeDragLab={setDragLab}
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
                autoTuneEnabled={autoTuneEnabled}
                onToggleAutoTune={setAutoTuneEnabled}
                onAutoTuneEvent={handleAutoTuneEvent}
              />
            )}
          </div>

          {/* Live Teman Mekanik Sidebar */}
          <div className="lg:col-span-4">
            <MechanicPanel
              setup={setup}
              tune={tune}
              adviceList={adviceList}
              onApplyPatch={handleApplyPatch}
              onApplyAll={handleApplyAllAdvice}
              onJumpToTab={setActiveTab}
              autoTuneLogs={autoTuneLogs}
              autoTuneEnabled={autoTuneEnabled}
              onUndoAutoTune={handleUndoAutoTune}
              onClearAutoTuneLogs={() => setAutoTuneLogs([])}
            />
          </div>
        </div>
      </main>

      {sharedOverlays}
    </div>
  );
}
