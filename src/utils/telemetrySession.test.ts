import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDefaultPreset } from '../data/presets';
import { generateDemoTelemetryPacket } from './telemetryAnalyzer';
import { createEmptyTelemetrySession, updateTelemetrySession } from './telemetrySession';

test('telemetrySession captures launch splits, 0-100, and 1/4 mile run completion cleanly', () => {
  const setup = {
    carName: 'Sunburst Drag',
    aspiration: 'turbo' as const,
    drivetrain: 'awd' as const,
    goal: 'drag' as const,
    dataSource: 'udp' as const,
  };
  const tune = createDefaultPreset(setup);
  let session = createEmptyTelemetrySession();
  let prevTs: number | null = null;
  let completedCount = 0;

  // Simulate a 10-second full-throttle 0->245 km/h pull at 20 Hz
  for (let i = 0; i < 220; i++) {
    const tSec = i * 0.05;
    const speedKmh = Math.min(250, tSec * 28 + 3);
    const ts = 1_700_000_000_000 + Math.round(tSec * 1000);
    const pkt = {
      ...generateDemoTelemetryPacket(tSec, tune.transmission.redlineRpm, tune.engine.targetAfr),
      speedKmh,
      gear: speedKmh < 70 ? 1 : speedKmh < 130 ? 2 : 3,
      throttle: 1,
      brake: 0,
      timestamp: ts,
      source: 'extended' as const,
    };

    const res = updateTelemetrySession(session, pkt, prevTs, tune, 'drag');
    session = res.next;
    prevTs = ts;
    if (res.justCompletedRun) {
      completedCount += 1;
    }
  }

  assert.equal(completedCount, 1);
  assert.equal(session.runCompleted, true);
  assert.ok(session.zeroToHundredSec !== null && session.zeroToHundredSec > 1.5);
  assert.ok(session.sixtyFtSec !== null && session.sixtyFtSec > 0.5);
  assert.ok(session.eighthMileSec !== null && session.eighthMileSec > session.sixtyFtSec);
  assert.ok(session.quarterMileSec !== null && session.quarterMileSec > session.eighthMileSec);
  assert.ok(session.quarterTrapKmh !== null && session.quarterTrapKmh >= 200);
});

test('telemetrySession records peak slip, bottom-outs, boost cut hits, and WOT AFR', () => {
  const setup = {
    carName: 'Track Car',
    aspiration: 'turbo' as const,
    drivetrain: 'awd' as const,
    goal: 'track' as const,
    dataSource: 'udp' as const,
  };
  const tune = createDefaultPreset(setup);
  tune.engine.boostCutBar = 1.8;

  const base = createEmptyTelemetrySession();
  const pkt = {
    ...generateDemoTelemetryPacket(4.5, tune.transmission.redlineRpm, tune.engine.targetAfr),
    throttle: 0.95,
    rpm: 6500,
    speedKmh: 52,
    boostBar: 1.78,
    afr: 12.9,
    rollDeg: 3.4,
    timestamp: 1000,
    source: 'extended' as const,
  };
  pkt.wheels!.rl.slipRatio = 0.38;
  pkt.wheels!.rr.bottomedOut = true;

  const res = updateTelemetrySession(base, pkt, 950, tune, 'track');
  assert.equal(res.next.boostCutHits, 1);
  assert.equal(res.next.maxRearSlipPct, 38);
  assert.equal(res.next.launchSlipPct, 38);
  assert.equal(res.next.rearBottomOuts, 1);
  assert.equal(res.next.maxWotAfr, 12.9);
  assert.equal(res.next.maxRollDeg, 3.4);
});
