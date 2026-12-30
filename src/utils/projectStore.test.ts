import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDefaultPreset } from '../data/presets';
import {
  GARAGE_STORAGE_KEY,
  LEGACY_STORAGE_KEY,
  createProjectRecord,
  deleteProject,
  duplicateProject,
  formatRelativeTimeId,
  loadGarageState,
  migrateLegacyStorage,
  saveGarageState,
  upsertProject,
} from './projectStore';

function createMemoryStorage(initial: Record<string, string> = {}) {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
  };
}

test('migrateLegacyStorage converts old v1 payload into a hydrated SavedProject', () => {
  const setup = {
    carName: 'Sunburst Legacy',
    aspiration: 'turbo' as const,
    drivetrain: 'awd' as const,
    goal: 'drag' as const,
    dataSource: 'manual' as const,
  };
  const legacyTune = createDefaultPreset(setup);
  const migrated = migrateLegacyStorage(
    JSON.stringify({ onboarded: true, setup, tune: legacyTune }),
    '2026-12-29T10:00:00.000Z'
  );
  assert.ok(migrated);
  assert.equal(migrated.setup.carName, 'Sunburst Legacy');
  assert.equal(migrated.updatedAt, '2026-12-29T10:00:00.000Z');
  assert.ok(migrated.tune.differentials);
  assert.equal(migrateLegacyStorage('not-json'), null);
});

test('upsertProject, duplicateProject, and deleteProject manage garage list cleanly', () => {
  const p1 = createProjectRecord(
    {
      carName: 'Car A',
      aspiration: 'turbo',
      drivetrain: 'awd',
      goal: 'drag',
      dataSource: 'manual',
    },
    undefined,
    undefined,
    '2026-12-29T08:00:00.000Z',
    'p1'
  );
  const p2 = createProjectRecord(
    {
      carName: 'Car B',
      aspiration: 'na',
      drivetrain: 'rwd',
      goal: 'drift',
      dataSource: 'manual',
    },
    undefined,
    undefined,
    '2026-12-29T09:00:00.000Z',
    'p2'
  );

  let list = upsertProject([], p1);
  list = upsertProject(list, p2);
  assert.equal(list.length, 2);

  const dup = duplicateProject(list, 'p1', '2026-12-29T10:00:00.000Z', 'p1_copy');
  assert.ok(dup.created);
  assert.equal(dup.created.setup.carName, 'Car A (Salinan)');
  assert.equal(dup.projects.length, 3);

  const afterDel = deleteProject(dup.projects, 'p2');
  assert.equal(afterDel.length, 2);
  assert.ok(!afterDel.some((p) => p.id === 'p2'));
});

test('loadGarageState auto-migrates legacy storage and persists new garage format', () => {
  const setup = {
    carName: 'King Gym',
    aspiration: 'turbo' as const,
    drivetrain: 'awd' as const,
    goal: 'drag' as const,
    dataSource: 'manual' as const,
  };
  const storage = createMemoryStorage({
    [LEGACY_STORAGE_KEY]: JSON.stringify({
      onboarded: true,
      setup,
      tune: createDefaultPreset(setup),
    }),
  });

  const loaded = loadGarageState(storage);
  assert.equal(loaded.projects.length, 1);
  assert.equal(loaded.projects[0].setup.carName, 'King Gym');
  assert.equal(loaded.activeProjectId, loaded.projects[0].id);
  assert.ok(storage.getItem(GARAGE_STORAGE_KEY));

  saveGarageState({ ...loaded, projects: [] }, storage);
  const reloaded = loadGarageState(storage);
  assert.equal(reloaded.projects.length, 0);
});

test('formatRelativeTimeId formats Indonesian relative timestamps', () => {
  const now = Date.parse('2026-12-29T12:00:00.000Z');
  assert.equal(formatRelativeTimeId('2026-12-29T11:59:40.000Z', now), 'Baru saja');
  assert.equal(formatRelativeTimeId('2026-12-29T11:45:00.000Z', now), '15 mnt lalu');
  assert.equal(formatRelativeTimeId('2026-12-29T09:00:00.000Z', now), '3 jam lalu');
  assert.equal(formatRelativeTimeId('2026-12-28T11:00:00.000Z', now), 'Kemarin');
});

test('new projects default to blank 0 drag timeslip and unoptimized state', () => {
  const proj = createProjectRecord({
    carName: 'Ibishu Yoru Roller',
    aspiration: 'turbo',
    drivetrain: 'awd',
    goal: 'drag',
    dataSource: 'manual',
  });
  assert.equal(proj.dragLab.baseline.quarterMileSec, 0);
  assert.equal(proj.dragLab.baseline.trapSpeedKmh, 0);
  assert.equal(proj.optimization?.requested, false);
});

