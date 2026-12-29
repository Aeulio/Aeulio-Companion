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
