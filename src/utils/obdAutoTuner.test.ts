import assert from 'node:assert/strict';
import test from 'node:test';
import { createDefaultPreset } from '../data/presets.ts';
import { VehicleSetup } from '../types/tuning.ts';
import { buildObdSnapshot, evaluateLiveAutoTune } from './obdAutoTuner.ts';
import { createIdleTelemetryPacket, normalizeTelemetryPacket } from './telemetryAnalyzer.ts';

test('buildObdSnapshot flags lean AFR and boost near cut in diagnostics', () => {
  const setup: VehicleSetup = {
    carName: 'Ibishu Yoru',
    aspiration: 'turbo',
    drivetrain: 'awd',
    goal: 'track',
    dataSource: 'udp',
  };
  const tune = createDefaultPreset(setup);
  const idle = createIdleTelemetryPacket(8000);

  const healthy = normalizeTelemetryPacket(
    { source: 'extended', rpm: 700, speedKmh: 0, engineTempC: 65, oilTempC: 66, fuelPct: 77, boostBar: 0 },
    idle,
    8000
  );
  const snapOk = buildObdSnapshot(healthy, setup, tune);
  assert.equal(snapOk.diagnosticHealthy, true);
  assert.equal(snapOk.diagnosticSummary, 'No issues detected');
  assert.equal(snapOk.diagnosticsRows.length, 9);

  const lean = normalizeTelemetryPacket(
    {
      source: 'extended',
      rpm: 6100,
      throttle: 0.95,
      boostBar: tune.engine.boostCutBar - 0.05,
      afr: tune.engine.targetAfr + 1.4,
    },
    idle,
    8000
  );
  const snapBad = buildObdSnapshot(lean, setup, tune);
  assert.equal(snapBad.diagnosticHealthy, false);
  assert.equal(snapBad.diagnosticSummary, 'Action needed');
  assert.ok(snapBad.diagnosticsRows.some((r) => r.label === 'Mixture (AFR)' && r.status === 'critical'));
  assert.ok(snapBad.diagnosticsRows.some((r) => r.label === 'Forced induction' && r.status === 'critical'));
});

test('evaluateLiveAutoTune softens stiff rally suspension and respects cooldown + undoPatch', () => {
  const setup: VehicleSetup = {
    carName: 'Sunburst Rally',
    aspiration: 'turbo',
    drivetrain: 'awd',
    goal: 'rally',
    dataSource: 'udp',
  };
  const tune = createDefaultPreset(setup);
  tune.suspension.springFront = 72000;
  tune.suspension.springRear = 66000;

  const idle = createIdleTelemetryPacket(7500);
  const bumpyStiffPacket = normalizeTelemetryPacket(
    {
      source: 'extended',
      rpm: 4500,
      speedKmh: 82,
      wheels: {
        fl: { suspensionPosMm: 22, suspensionVelMs: 0.42, bottomedOut: false, slipRatio: 0.05, tireTempC: 55 },
        fr: { suspensionPosMm: 20, suspensionVelMs: 0.38, bottomedOut: false, slipRatio: 0.05, tireTempC: 56 },
        rl: { suspensionPosMm: 18, suspensionVelMs: 0.35, bottomedOut: false, slipRatio: 0.05, tireTempC: 54 },
        rr: { suspensionPosMm: 19, suspensionVelMs: 0.36, bottomedOut: false, slipRatio: 0.05, tireTempC: 54 },
      },
    },
    idle,
    7500
  );

  const event = evaluateLiveAutoTune(bumpyStiffPacket, setup, tune, {}, 10000, 7000);
  assert.ok(event !== null);
  assert.equal(event.ruleKey, 'auto-soften-susp');
  assert.ok((event.patch.suspension?.springFront ?? 999999) < tune.suspension.springFront);
  assert.equal(event.undoPatch.suspension?.springFront, 72000);

  // Cooldown suppresses duplicate immediately
  const suppressed = evaluateLiveAutoTune(
    bumpyStiffPacket,
    setup,
    tune,
    { 'auto-soften-susp': 10000 },
    12000,
    7000
  );
  assert.equal(suppressed, null);
});

test('evaluateLiveAutoTune detects heavy roll and bottom-out', () => {
  const setup: VehicleSetup = {
    carName: 'Track Car',
    aspiration: 'turbo',
    drivetrain: 'awd',
    goal: 'track',
    dataSource: 'udp',
  };
  const tune = createDefaultPreset(setup);
  const idle = createIdleTelemetryPacket(7800);

  const bottomed = normalizeTelemetryPacket(
    {
      source: 'extended',
      wheels: {
        fl: { suspensionPosMm: 85, bottomedOut: true, slipRatio: 0.05, tireTempC: 80 },
        fr: { suspensionPosMm: 82, bottomedOut: true, slipRatio: 0.05, tireTempC: 80 },
        rl: { suspensionPosMm: 20, bottomedOut: false, slipRatio: 0.05, tireTempC: 76 },
        rr: { suspensionPosMm: 22, bottomedOut: false, slipRatio: 0.05, tireTempC: 76 },
      },
    },
    idle,
    7800
  );

  const ev = evaluateLiveAutoTune(bottomed, setup, tune, {}, 20000, 7000);
  assert.ok(ev !== null);
  assert.equal(ev.ruleKey, 'auto-bottom-out');
  assert.ok((ev.patch.suspension?.springFront ?? 0) > tune.suspension.springFront);
});

test('buildObdSnapshot renders 4WD transfer case and locking differentials', () => {
  const setup: VehicleSetup = {
    carName: 'Gavril D-Series',
    aspiration: 'diesel',
    dieselHasTurbo: true,
    drivetrain: '4wd',
    goal: 'daily_cargo',
    dataSource: 'udp',
  };
  const tune = createDefaultPreset(setup);
  const idle = createIdleTelemetryPacket(4200);
  const snap = buildObdSnapshot(idle, setup, tune);
  assert.ok(snap.drivetrainInfo.transferCase.includes('4WD'));
  assert.ok(snap.drivetrainInfo.frontDiff.includes('Locking'));
  assert.ok(snap.drivetrainInfo.rearDiff.includes('Locking'));
});

