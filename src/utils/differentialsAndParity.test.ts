import assert from 'node:assert/strict';
import test from 'node:test';
import { createDefaultPreset } from '../data/presets';
import { TuningState, VehicleSetup } from '../types/tuning';
import { evaluateMechanicAdvice } from './mechanicEngine';
import { buildObdSnapshot } from './obdAutoTuner';
import { parseBeamNgPcJson } from './pcParser';
import { hydrateTuningState } from './tuningMerge';

function makeSetup(overrides: Partial<VehicleSetup> = {}): VehicleSetup {
  return {
    carName: 'Ibishu Yoru',
    aspiration: 'turbo',
    drivetrain: 'awd',
    goal: 'drag',
    dataSource: 'manual',
    ...overrides,
  };
}

test('Race Differential default availability follows drivetrain (AWD/4WD on, FWD/RWD optional off)', () => {
  assert.equal(createDefaultPreset(makeSetup({ drivetrain: 'awd' })).differentials.hasRaceDiff, true);
  assert.equal(createDefaultPreset(makeSetup({ drivetrain: '4wd' })).differentials.hasRaceDiff, true);
  assert.equal(createDefaultPreset(makeSetup({ drivetrain: 'fwd' })).differentials.hasRaceDiff, false);
  assert.equal(createDefaultPreset(makeSetup({ drivetrain: 'rwd' })).differentials.hasRaceDiff, false);
});

test('hydrateTuningState safely backfills new fields from older localStorage payloads', () => {
  const setup = makeSetup({ drivetrain: 'awd', goal: 'track' });
  const defaults = createDefaultPreset(setup);
  const legacySaved = {
    suspension: {
      springFront: 55000,
      springRear: 72000,
      bumpFront: 4300,
      bumpRear: 4000,
      reboundFront: 12500,
      reboundRear: 11000,
      heightFront: -0.055,
      heightRear: -0.024,
      tirePressureFront: 18.6,
      tirePressureRear: 20,
    },
    alignment: {
      camberFront: -7,
      camberRear: 0,
      upperCamberFront: 0,
      upperCamberRear: 0,
      upperCasterFront: 0,
      toeTrimFront: 0,
      toeTrimRear: 0,
      toeAdjustFront: 0,
      toeAdjustRear: 2,
      brakeForcePct: 100,
    },
  } as unknown as Partial<TuningState>;

  const hydrated = hydrateTuningState(legacySaved, defaults);
  assert.equal(hydrated.suspension.springFront, 55000);
  assert.equal(hydrated.suspension.wheelOffsetFront, 0);
  assert.equal(hydrated.alignment.camberFront, -7);
  assert.equal(hydrated.alignment.brakeBiasFrontPct, defaults.alignment.brakeBiasFrontPct);
  assert.equal(hydrated.alignment.ffbMultiplierPct, 100);
  assert.equal(hydrated.differentials.hasRaceDiff, true);
  assert.equal(hydrated.engine.turboTargetRpm, defaults.engine.turboTargetRpm);
  assert.equal(hydrated.engine.afterfireShiftVolume, defaults.engine.afterfireShiftVolume);
  assert.equal(hydrated.engine.boostByRpm.length, 6);
  assert.equal(hydrated.transmission.reverseRatio, 3.0);
});

test('mechanicEngine advises on brake bias and Race Diff only when hasRaceDiff is enabled', () => {
  const setup = makeSetup({ drivetrain: 'awd', goal: 'drift' });
  const tune = createDefaultPreset(setup);
  tune.alignment.brakeBiasFrontPct = 45;
  tune.differentials.hasRaceDiff = false;
  tune.differentials.centerTorqueSplitPct = 50;
  tune.differentials.rearPowerLockPct = 30;

  const stockAdvice = evaluateMechanicAdvice(setup, tune);
  assert.ok(stockAdvice.some((a) => a.id === 'brake-bias-rear-heavy'));
  assert.ok(!stockAdvice.some((a) => a.id.startsWith('diff-')));

  tune.differentials.hasRaceDiff = true;
  const raceDiffAdvice = evaluateMechanicAdvice(setup, tune);
  assert.ok(raceDiffAdvice.some((a) => a.id === 'diff-center-drift-split'));
  assert.ok(raceDiffAdvice.some((a) => a.id === 'diff-rear-drift-lock'));
});

test('pcParser extracts wheel offset, brake bias, FFB, reverse ratio, and Race Differential variables', () => {
  const pcJson = JSON.stringify({
    model: 'yoru',
    vars: {
      $wheeloffset_F: 0.04,
      $wheeloffset_R: 0.015,
      $brakebias: 0.7,
      $ffbcoef: 1.0,
      $gear_R: -3.0,
      $difftorquesplit_C: 0.65,
      $lsdpreload_R: 100,
      $lsdlockcoef_F: 0.25,
      $lsdlockcoefrev_C: 0.04,
      $turboTargetRPM: 20000,
    },
  });

  const parsed = parseBeamNgPcJson(pcJson, 'yoru.pc');
  assert.equal(parsed.success, true);
  assert.equal(parsed.patch.suspension?.wheelOffsetFront, 0.04);
  assert.equal(parsed.patch.suspension?.wheelOffsetRear, 0.015);
  assert.equal(parsed.patch.alignment?.brakeBiasFrontPct, 70);
  assert.equal(parsed.patch.alignment?.ffbMultiplierPct, 100);
  assert.equal(parsed.patch.transmission?.reverseRatio, 3);
  assert.equal(parsed.patch.differentials?.hasRaceDiff, true);
  assert.equal(parsed.patch.differentials?.centerTorqueSplitPct, 65);
  assert.equal(parsed.patch.differentials?.centerCoastLockPct, 4);
  assert.equal(parsed.patch.differentials?.frontPowerLockPct, 25);
  assert.equal(parsed.patch.differentials?.rearPreloadNm, 100);
  assert.equal(parsed.patch.engine?.turboTargetRpm, 20000);
});

test('obdAutoTuner drivetrain info reflects Race LSD vs Stock differential', () => {
  const setup = makeSetup({ drivetrain: 'awd', goal: 'track' });
  const tune = createDefaultPreset(setup);
  const pkt = {
    rpm: 700,
    maxRpm: 8600,
    speedKmh: 0,
    gear: 0,
    gearLabel: 'N',
    boostBar: 0,
    engineTempC: 65,
    oilTempC: 66,
    fuelPct: 77,
    throttle: 0,
    brake: 0,
    clutch: 0,
    timestamp: Date.now(),
    source: 'demo' as const,
  };

  tune.differentials.hasRaceDiff = true;
  tune.differentials.rearPreloadNm = 135;
  const raceSnap = buildObdSnapshot(pkt, setup, tune);
  assert.match(raceSnap.drivetrainInfo.rearDiff, /Race Adjustable LSD/i);
  assert.equal(raceSnap.drivetrainInfo.rearPreloadNm, 135);

  tune.differentials.hasRaceDiff = false;
  const stockSnap = buildObdSnapshot(pkt, setup, tune);
  assert.match(stockSnap.drivetrainInfo.rearDiff, /Stock Rear Differential/i);
});
