import { createDefaultPreset } from '../data/presets';
import {
  DragLabState,
  GoalBaselineData,
  OptimizationState,
  TuningState,
  VehicleSetup,
} from '../types/tuning';
import { createBlankDragLab } from './dragBenchmark';
import { hydrateTuningState } from './tuningMerge';

export const GARAGE_STORAGE_KEY = 'beamng_rls_garage_v1';
export const LEGACY_STORAGE_KEY = 'beamng_rls_mechanic_companion_v1';

export interface SavedProject {
  id: string;
  setup: VehicleSetup;
  tune: TuningState;
  dragLab: DragLabState;
  goalBaseline?: GoalBaselineData;
  optimization?: OptimizationState;
  createdAt: string;
  updatedAt: string;
}

export interface GarageStoreState {
  version: 1;
  activeProjectId: string | null;
  projects: SavedProject[];
}

export interface StarterTemplate {
  id: string;
  label: string;
  subtitle: string;
  setup: VehicleSetup;
}

export const STARTER_TEMPLATES: StarterTemplate[] = [
  {
    id: 'awd_drag_turbo',
    label: 'AWD Drag Turbo',
    subtitle: 'Hirochi Sunburst · Boost & Race Diff',
    setup: {
      carName: 'Hirochi Sunburst',
      aspiration: 'turbo',
      drivetrain: 'awd',
      goal: 'drag',
      dataSource: 'manual',
    },
  },
  {
    id: 'rwd_drift_turbo',
    label: 'RWD Drift Spec',
    subtitle: 'Ibishu 200BX · Sudut & Throttle',
    setup: {
      carName: 'Ibishu 200BX',
      aspiration: 'turbo',
      drivetrain: 'rwd',
      goal: 'drift',
      dataSource: 'manual',
    },
  },
  {
    id: 'awd_rally_4wd',
    label: '4WD Rally Gravel',
    subtitle: 'Ibishu Covet · Suspensi Empuk & Locking',
    setup: {
      carName: 'Ibishu Covet Rally',
      aspiration: 'turbo',
      drivetrain: '4wd',
      goal: 'rally',
      dataSource: 'manual',
    },
  },
  {
    id: 'diesel_hauling',
    label: 'Diesel Hauling',
    subtitle: 'Gavril T-Series · 18-Speed & Torsi',
    setup: {
      carName: 'Gavril T-Series',
      aspiration: 'diesel',
      dieselHasTurbo: true,
      drivetrain: '4wd',
      goal: 'daily_cargo',
      dataSource: 'manual',
    },
  },
];

interface LegacySavedPayload {
  onboarded?: boolean;
  setup?: VehicleSetup;
  tune?: Partial<TuningState>;
  dragLab?: DragLabState;
}

interface StorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
}

export function createProjectId(nowMs = Date.now()): string {
  const rand = Math.random().toString(36).slice(2, 7);
  return `proj_${nowMs}_${rand}`;
}

export function createProjectRecord(
  setup: VehicleSetup,
  tune?: TuningState,
  dragLab?: DragLabState,
  nowIso = new Date().toISOString(),
  id?: string,
  goalBaseline?: GoalBaselineData,
  optimization?: OptimizationState
): SavedProject {
  const defaults = createDefaultPreset(setup);
  return {
    id: id ?? createProjectId(),
    setup: { ...setup },
    tune: tune ? hydrateTuningState(tune, defaults) : defaults,
    dragLab: dragLab ? { ...dragLab } : createBlankDragLab(),
    goalBaseline: goalBaseline
      ? (JSON.parse(JSON.stringify(goalBaseline)) as GoalBaselineData)
      : undefined,
    optimization: optimization
      ? (JSON.parse(JSON.stringify(optimization)) as OptimizationState)
      : { requested: false },
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export function upsertProject(
  projects: SavedProject[],
  project: SavedProject
): SavedProject[] {
  const idx = projects.findIndex((p) => p.id === project.id);
  if (idx === -1) {
    return [project, ...projects];
  }
  const next = projects.slice();
  next[idx] = project;
  return next;
}

export function duplicateProject(
  projects: SavedProject[],
  projectId: string,
  nowIso = new Date().toISOString(),
  newId?: string
): { projects: SavedProject[]; created: SavedProject | null } {
  const source = projects.find((p) => p.id === projectId);
  if (!source) {
    return { projects, created: null };
  }
  const baseName = source.setup.carName.trim() || 'Proyek BeamNG';
  const clonedSetup: VehicleSetup = {
    ...source.setup,
    carName: `${baseName} (Salinan)`,
  };
  const defaults = createDefaultPreset(clonedSetup);
  const created: SavedProject = {
    id: newId ?? createProjectId(),
    setup: clonedSetup,
    tune: hydrateTuningState(
      JSON.parse(JSON.stringify(source.tune)) as Partial<TuningState>,
      defaults
    ),
    dragLab: JSON.parse(JSON.stringify(source.dragLab)) as DragLabState,
    goalBaseline: source.goalBaseline
      ? (JSON.parse(JSON.stringify(source.goalBaseline)) as GoalBaselineData)
      : undefined,
    optimization: source.optimization
      ? (JSON.parse(JSON.stringify(source.optimization)) as OptimizationState)
      : { requested: false },
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  return {
    projects: [created, ...projects],
    created,
  };
}

export function deleteProject(
  projects: SavedProject[],
  projectId: string
): SavedProject[] {
  return projects.filter((p) => p.id !== projectId);
}

export function sortProjectsByUpdated(projects: SavedProject[]): SavedProject[] {
  return [...projects].sort((a, b) => {
    const ta = Date.parse(a.updatedAt) || 0;
    const tb = Date.parse(b.updatedAt) || 0;
    return tb - ta;
  });
}

export function migrateLegacyStorage(
  legacyRaw: string | null,
  nowIso = new Date().toISOString()
): SavedProject | null {
  if (!legacyRaw) return null;
  try {
    const parsed = JSON.parse(legacyRaw) as LegacySavedPayload;
    if (!parsed?.setup || !parsed?.tune) return null;
    const defaults = createDefaultPreset(parsed.setup);
    return {
      id: createProjectId(),
      setup: { ...parsed.setup },
      tune: hydrateTuningState(parsed.tune, defaults),
      dragLab: parsed.dragLab ?? createBlankDragLab(),
      optimization: { requested: false },
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  } catch {
    return null;
  }
}

export function formatRelativeTimeId(
  iso: string,
  nowMs = Date.now()
): string {
  const target = Date.parse(iso);
  if (Number.isNaN(target)) return 'Baru saja';
  const diffSec = Math.max(0, Math.floor((nowMs - target) / 1000));
  if (diffSec < 60) return 'Baru saja';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} mnt lalu`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours} jam lalu`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return 'Kemarin';
  if (diffDays < 7) return `${diffDays} hari lalu`;
  try {
    return new Date(target).toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return `${diffDays} hari lalu`;
  }
}

export function loadGarageState(storage?: StorageLike): GarageStoreState {
  const store =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!store) {
    return { version: 1, activeProjectId: null, projects: [] };
  }

  try {
    const raw = store.getItem(GARAGE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<GarageStoreState>;
      if (Array.isArray(parsed.projects)) {
        const hydrated = parsed.projects
          .filter((p): p is SavedProject => Boolean(p?.id && p?.setup && p?.tune))
          .map((p) => {
            const defaults = createDefaultPreset(p.setup);
            return {
              ...p,
              tune: hydrateTuningState(p.tune, defaults),
              dragLab: p.dragLab ?? createBlankDragLab(),
              optimization: p.optimization ?? { requested: false },
              createdAt: p.createdAt ?? new Date().toISOString(),
              updatedAt: p.updatedAt ?? p.createdAt ?? new Date().toISOString(),
            };
          });
        const sorted = sortProjectsByUpdated(hydrated);
        const activeId =
          parsed.activeProjectId && sorted.some((p) => p.id === parsed.activeProjectId)
            ? parsed.activeProjectId
            : sorted[0]?.id ?? null;
        return {
          version: 1,
          activeProjectId: activeId,
          projects: sorted,
        };
      }
    }
  } catch {
    // Abaikan payload korup, lanjut migrasi legacy jika ada
  }

  try {
    const migrated = migrateLegacyStorage(store.getItem(LEGACY_STORAGE_KEY));
    if (migrated) {
      const next: GarageStoreState = {
        version: 1,
        activeProjectId: migrated.id,
        projects: [migrated],
      };
      saveGarageState(next, store);
      return next;
    }
  } catch {
    // Abaikan error storage
  }

  return { version: 1, activeProjectId: null, projects: [] };
}

export function saveGarageState(
  state: GarageStoreState,
  storage?: StorageLike
): void {
  const store =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!store) return;
  try {
    store.setItem(GARAGE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Abaikan quota error
  }
}
