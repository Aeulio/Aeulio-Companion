import test from 'node:test';
import assert from 'node:assert/strict';
import {
  QUARTER_MILE_M,
  buildAccelerationCurve,
  createDefaultDragLab,
  estimateDragAfterMetrics,
  sampleCoiloverBounce,
  sampleDragRunAtTime,
} from './dragBenchmark';
import { createDefaultPreset } from '../data/presets';
import { evaluateMechanicAdvice } from './mechanicEngine';

test('estimateDragAfterMetrics rewards balanced AWD drag tune over bad tune', () => {
  const setup = {
    carName: 'Sunburst Drag',
    aspiration: 'turbo' as const,
    drivetrain: 'awd' as const,
    goal: 'drag' as const,
    dataSource: 'manual' as const,
  };
  const baseline = createDefaultDragLab().baseline;

  const optimalTune = createDefaultPreset(setup);
  const optimalAdvice = evaluateMechanicAdvice(setup, optimalTune);
  const optimalRes = estimateDragAfterMetrics(baseline, setup, optimalTune, optimalAdvice);

  const badTune = createDefaultPreset(setup);
  badTune.suspension.tirePressureFront = 19.8;
  badTune.suspension.tirePressureRear = 30.0;
  badTune.alignment.camberFront = -3.8;
  badTune.engine.targetAfr = 14.0;
  badTune.engine.maxAntiLagPower = 0.0;
  const badAdvice = evaluateMechanicAdvice(setup, badTune);
  const badRes = estimateDragAfterMetrics(baseline, setup, badTune, badAdvice);

  assert.ok(
    optimalRes.metrics.quarterMileSec < badRes.metrics.quarterMileSec,
    'optimal tune should estimate a faster 1/4 mile ET'
  );
  assert.ok(
    optimalRes.metrics.trapSpeedKmh > badRes.metrics.trapSpeedKmh,
    'optimal tune should have higher trap speed'
  );
  assert.ok(optimalRes.tractionScore > badRes.tractionScore);
});

test('sampleDragRunAtTime starts at 0 and finishes at 402.336m', () => {
  const baseline = createDefaultDragLab().baseline;
  const start = sampleDragRunAtTime(baseline, 0);
  assert.equal(start.distanceM, 0);
  assert.equal(start.speedKmh, 0);
  assert.equal(start.finished, false);

  const end = sampleDragRunAtTime(baseline, baseline.quarterMileSec);
  assert.ok(Math.abs(end.distanceM - QUARTER_MILE_M) < 0.01);
  assert.equal(end.speedKmh, baseline.trapSpeedKmh);
  assert.equal(end.finished, true);

  const curve = buildAccelerationCurve(baseline, 20);
  assert.equal(curve.length, 21);
});

test('sampleCoiloverBounce decays over time', () => {
  const initial = Math.abs(sampleCoiloverBounce(0, 50000, 4500, 6500));
  const settled = Math.abs(sampleCoiloverBounce(1.5, 50000, 4500, 6500));
  assert.ok(initial > 30);
  assert.ok(settled < 5);
});

test('estimateDragAfterMetrics and sampleDragRunAtTime allow 0 and sub-60 km/h baselines cleanly', () => {
  const setup = {
    carName: 'Ibishu Yoru Roller',
    aspiration: 'turbo' as const,
    drivetrain: 'awd' as const,
    goal: 'drag' as const,
    dataSource: 'manual' as const,
  };
  const tune = createDefaultPreset(setup);
  const advice = evaluateMechanicAdvice(setup, tune);

  // Zeroed baseline stays 0 with no NaN
  const zeroBaseline = {
    quarterMileSec: 0,
    trapSpeedKmh: 0,
    sixtyFtSec: 0,
    eighthMileSec: 0,
    eighthSpeedKmh: 0,
    threeThirtyFtSec: 0,
    thousandFtSec: 0,
    reactionTimeSec: 0,
    zeroToHundredSec: 0,
  };
  const zeroRes = estimateDragAfterMetrics(zeroBaseline, setup, tune, advice);
  assert.equal(zeroRes.metrics.quarterMileSec, 0);
  assert.equal(zeroRes.metrics.trapSpeedKmh, 0);
  assert.equal(zeroRes.metrics.eighthMileSec, 0);
  assert.equal(zeroRes.deltaQuarterSec, 0);

  const zeroSample = sampleDragRunAtTime(zeroBaseline, 1.0);
  assert.equal(zeroSample.distanceM, 0);
  assert.equal(zeroSample.speedKmh, 0);
  assert.equal(zeroSample.finished, true);

  // Sub-60 km/h trap speed is never clamped up to 60 or 90
  const slowBaseline = {
    ...zeroBaseline,
    quarterMileSec: 18.5,
    trapSpeedKmh: 45,
    sixtyFtSec: 2.8,
  };
  const slowRes = estimateDragAfterMetrics(slowBaseline, setup, tune, advice);
  assert.ok(slowRes.metrics.trapSpeedKmh < 60 && slowRes.metrics.trapSpeedKmh > 0);
});

