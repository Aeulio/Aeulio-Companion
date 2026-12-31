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

test('per-axle Final Drive Gear Ratio hydrates, parses $finaldrive_F/$finaldrive_R, flags AWD mismatch, and reflects in OBD', () => {
  const setup = makeSetup({ drivetrain: 'awd', goal: 'drag' });
  const defaults = createDefaultPreset(setup);
  const hydrated = hydrateTuningState({ differentials: { hasRaceDiff: true } } as unknown as Partial<TuningState>, defaults);
  assert.equal(hydrated.differentials.frontFinalDrive, defaults.transmission.finalDrive);
  assert.equal(hydrated.differentials.rearFinalDrive, defaults.transmission.finalDrive);

  const pcJson = JSON.stringify({
    model: 'sunburst',
    vars: {
      $finaldrive_F: 3.44,
      $finaldrive_R: 3.44,
      $lsdlockcoef_F: 0.65,
      $lsdlockcoefrev_F: 0.04,
      $lsdpreload_F: 100,
      $lsdlockcoef_R: 0.85,
      $lsdlockcoefrev_R: 0.25,
      $lsdpreload_R: 100,
    },
  });
  const parsed = parseBeamNgPcJson(pcJson, 'awd_diff.pc');
  assert.equal(parsed.success, true);
  assert.equal(parsed.patch.differentials?.frontFinalDrive, 3.44);
  assert.equal(parsed.patch.differentials?.rearFinalDrive, 3.44);
  assert.equal(parsed.patch.transmission?.finalDrive, 3.44);

  const mismatched = createDefaultPreset(setup);
  mismatched.differentials.hasRaceDiff = true;
  mismatched.differentials.frontFinalDrive = 3.44;
  mismatched.differentials.rearFinalDrive = 3.92;
  const advice = evaluateMechanicAdvice(setup, mismatched);
  const warning = advice.find((a) => a.id === 'diff-final-drive-mismatch');
  assert.ok(warning);
  assert.equal(warning!.severity, 'critical');
  assert.equal(warning!.patch?.differentials?.rearFinalDrive, 3.44);
  assert.equal(warning!.patch?.transmission?.finalDrive, 3.44);

  const snap = buildObdSnapshot(
    {
      rpm: 1200,
      maxRpm: 8000,
      speedKmh: 0,
      gear: 0,
      gearLabel: 'N',
      boostBar: 0,
      engineTempC: 80,
      oilTempC: 82,
      fuelPct: 80,
      throttle: 0,
      brake: 0,
      clutch: 0,
      timestamp: Date.now(),
      source: 'demo' as const,
    },
    setup,
    mismatched
  );
  assert.equal(snap.drivetrainInfo.frontFinalDrive, 3.44);
  assert.equal(snap.drivetrainInfo.rearFinalDrive, 3.92);
});

test('Nitrous Oxide (N2O) hydrates, parses .pc keys, flags safety hazards, and responds in Mechanic Buddy', async () => {
  const setup = makeSetup({ drivetrain: 'awd', goal: 'drag' });
  const defaults = createDefaultPreset(setup);
  const hydrated = hydrateTuningState({ engine: {} } as unknown as Partial<TuningState>, defaults);
  assert.equal(hydrated.engine.n2oEnabled, false);
  assert.equal(hydrated.engine.n2oMinGear, 2);
  assert.equal(hydrated.engine.n2oBottleLiters, 15);
  assert.equal(hydrated.engine.n2oMinRpm, 2000);

  const pcJson = JSON.stringify({
    model: 'sunburst',
    vars: {
      $n2o_gear: 2,
      $n2o_bottle_liters: 15,
      $n2o_rpm: 2000,
    },
  });
  const parsed = parseBeamNgPcJson(pcJson, 'n2o.pc');
  assert.equal(parsed.success, true);
  assert.equal(parsed.patch.engine?.n2oEnabled, true);
  assert.equal(parsed.patch.engine?.n2oMinGear, 2);
  assert.equal(parsed.patch.engine?.n2oBottleLiters, 15);
  assert.equal(parsed.patch.engine?.n2oMinRpm, 2000);

  const risky = createDefaultPreset(setup);
  risky.engine.n2oEnabled = true;
  risky.engine.n2oMinGear = 1;
  risky.engine.n2oMinRpm = 2000;
  risky.engine.targetAfr = 12.9;
  const advice = evaluateMechanicAdvice(setup, risky);
  assert.ok(advice.some((a) => a.id === 'n2o-lean-afr' && a.severity === 'critical'));
  assert.ok(advice.some((a) => a.id === 'n2o-gear-one-warning'));
  assert.ok(advice.some((a) => a.id === 'n2o-low-rpm-warning'));

  const { analyzeUserFeedback } = await import('./feedbackAdvisor');
  const reply = analyzeUserFeedback('setting nos aman buat drag', setup, createDefaultPreset(setup), 'en');
  assert.equal(reply.patch?.engine?.n2oEnabled, true);
  assert.equal(reply.patch?.engine?.n2oMinRpm, 3000);
});

test('BeamNG 5 fuel grades hydrate, trigger safety warnings, update OBD, and switch via Mechanic Buddy', async () => {
  const setup = makeSetup({ drivetrain: 'awd', goal: 'drag', aspiration: 'turbo' });
  const defaults = createDefaultPreset(setup);
  assert.equal(defaults.engine.fuelGrade, 'premium_93');

  const regTune = createDefaultPreset(setup);
  regTune.engine.fuelGrade = 'regular_87';
  regTune.engine.boostByGear = [1.4, 1.4, 1.4, 1.4, 1.4, 1.4];
  const regAdvice = evaluateMechanicAdvice(setup, regTune);
  assert.ok(regAdvice.some((a) => a.id === 'fuel-87-high-boost' && a.severity === 'critical'));

  const e85Tune = createDefaultPreset(setup);
  e85Tune.engine.fuelGrade = 'e85';
  const snap = buildObdSnapshot(
    {
      rpm: 1000,
      maxRpm: 8000,
      speedKmh: 0,
      gear: 0,
      gearLabel: 'N',
      boostBar: 0,
      engineTempC: 80,
      oilTempC: 82,
      fuelPct: 80,
      throttle: 0,
      brake: 0,
      clutch: 0,
      timestamp: Date.now(),
      source: 'demo' as const,
    },
    setup,
    e85Tune
  );
  const fuelRow = snap.engineSpecRows.find((r) => r.label === 'Fuel in use');
  assert.equal(fuelRow?.value, 'E85 Ethanol');

  const { analyzeUserFeedback } = await import('./feedbackAdvisor');
  const reply = analyzeUserFeedback('ganti fuel ke n90 buat drag', setup, defaults, 'en');
  assert.equal(reply.patch?.engine?.fuelGrade, 'n90');
});

test('Anti-Roll Spring Rate (arbFront/arbRear) hydrates and parses BeamNG .pc keys', () => {
  const setup = makeSetup({ drivetrain: 'awd', goal: 'drag' });
  const defaults = createDefaultPreset(setup);
  const hydrated = hydrateTuningState({ suspension: {} } as unknown as Partial<TuningState>, defaults);
  assert.equal(hydrated.suspension.arbFront, 40000);
  assert.equal(hydrated.suspension.arbRear, 25000);

  const parsed = parseBeamNgPcJson(
    JSON.stringify({
      model: 'yoru',
      vars: {
        $arb_spring_F: 40000,
        $arb_spring_R: 25000,
      },
    }),
    'yoru_arb.pc'
  );
  assert.equal(parsed.success, true);
  assert.equal(parsed.patch.suspension?.arbFront, 40000);
  assert.equal(parsed.patch.suspension?.arbRear, 25000);
});

test('Ibishu Yoru min/max profile clamps Apply Fix patches and bands accurately', async () => {
  const { applyVehicleLimitsToBands, getVehicleLimits } = await import('../data/vehicleLimits');
  const { getGoalTargetBands } = await import('../data/presets');
  const { analyzeUserFeedback } = await import('./feedbackAdvisor');

  const limits = getVehicleLimits('Ibishu Yoru');
  assert.ok(limits);
  assert.deepEqual(limits.springFront, { min: 20000, max: 120000 });
  assert.deepEqual(limits.springRear, { min: 20000, max: 120000 });
  assert.deepEqual(limits.bumpFront, { min: 500, max: 12500 });
  assert.deepEqual(limits.bumpRear, { min: 500, max: 10000 });
  assert.deepEqual(limits.arbFront, { min: 10000, max: 100000 });
  assert.deepEqual(limits.arbRear, { min: 10000, max: 100000 });
  assert.deepEqual(limits.wastegatePsi, { min: 0, max: 80 });
  assert.deepEqual(limits.turboTargetRpm, { min: 0, max: 200000 });
  assert.deepEqual(limits.rpmLimit, { min: 4000, max: 8600 });
  assert.deepEqual(limits.rpmCutTime, { min: 0.01, max: 0.5 });
  assert.deepEqual(limits.centerTorqueSplitPct, { min: 20, max: 80 });
  assert.deepEqual(limits.centerPreloadNm, { min: 0, max: 250 });
  assert.deepEqual(limits.frontPreloadNm, { min: 0, max: 500 });
  assert.deepEqual(limits.rearPreloadNm, { min: 0, max: 500 });
  assert.deepEqual(limits.frontFinalDrive, { min: 2, max: 6 });
  assert.deepEqual(limits.gearRatio, { min: 0.5, max: 5 });

  const dragBands = applyVehicleLimitsToBands(getGoalTargetBands('drag', 'awd'), limits);
  assert.equal(dragBands.springFront.max, 120000);
  assert.equal(dragBands.springRear.max, 120000);
  assert.equal(dragBands.brakeForcePct.max, 100);
  assert.equal(dragBands.tirePressureFront.max, 60);

  const setup = makeSetup({ carName: 'Ibishu Yoru', drivetrain: 'awd', goal: 'drag' });
  const baseTune = createDefaultPreset(setup);
  const userTune: TuningState = {
    ...baseTune,
    suspension: { ...baseTune.suspension, springFront: 137000, springRear: 56000 },
  };
  const rec = analyzeUserFeedback('optimize for 8.5s drag', setup, userTune, 'en');
  assert.ok((rec.patch?.suspension?.springFront ?? 0) <= 120000);
  assert.ok((rec.patch?.suspension?.springRear ?? 0) <= 120000);
  const rearPreview = rec.changes.find((c) => c.label === 'Rear Springs');
  assert.ok(rearPreview && rearPreview.toText.includes('120,000'));
});





