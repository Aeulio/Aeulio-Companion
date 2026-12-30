import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeUserFeedback } from './feedbackAdvisor';
import { createDefaultPreset } from '../data/presets';

test('parses multi-intent Indonesian feedback: limbung + satset pas belok', () => {
  const setup = {
    carName: 'Sunburst',
    aspiration: 'turbo' as const,
    drivetrain: 'awd' as const,
    goal: 'track' as const,
    dataSource: 'manual' as const,
  };
  const tune = createDefaultPreset(setup);
  const res = analyzeUserFeedback(
    'wah ini mobilnya terlalu limbung nih aku mau mobilnya lebih satset pas belok',
    setup,
    tune
  );

  assert.ok(res.matchedTopics.includes('Anti-Limbung'));
  assert.ok(res.matchedTopics.includes('Belok Satset'));
  assert.ok(res.patch?.suspension?.springFront! > tune.suspension.springFront);
  assert.ok(res.patch?.alignment?.toeAdjustFront! < tune.alignment.toeAdjustFront);
  assert.ok(res.changes.length >= 4);
});

test('parses turbo lag and pops/bangs complaints', () => {
  const setup = {
    carName: 'ETK I-Series',
    aspiration: 'turbo' as const,
    drivetrain: 'rwd' as const,
    goal: 'drift' as const,
    dataSource: 'manual' as const,
  };
  const tune = createDefaultPreset(setup);
  tune.engine.maxAntiLagPower = 0.1;
  const res = analyzeUserFeedback('turbo lag parah, pengen knalpot meletup', setup, tune);

  assert.ok(res.matchedTopics.includes('Respon Turbo & Boost'));
  assert.ok(res.matchedTopics.includes('Pops & Bangs'));
  assert.ok(res.patch?.engine?.maxAntiLagPower! >= 0.58);
  assert.ok(res.patch?.engine?.afterfireInstantAmt! >= 60);
});

import { evaluateMechanicAdvice } from './mechanicEngine';

test('handles launch wheelspin on AWD drag build', () => {
  const setup = {
    carName: 'Sunburst Drag',
    aspiration: 'turbo' as const,
    drivetrain: 'awd' as const,
    goal: 'drag' as const,
    dataSource: 'manual' as const,
  };
  const tune = createDefaultPreset(setup);
  tune.suspension.tirePressureFront = 32;
  tune.suspension.tirePressureRear = 30;
  const res = analyzeUserFeedback('ban selip pas launch nih', setup, tune);

  assert.ok(res.matchedTopics.includes('Grip Launch'));
  assert.equal(res.patch?.suspension?.tirePressureFront, 23.5);
  assert.equal(res.patch?.suspension?.tirePressureRear, 20.5);
});

test('unlocks multi-tab optimization and cross-checks 9.149s baseline toward 8.5s target without em-dashes', () => {
  const setup = {
    carName: 'Ibishu Yoru Roller',
    aspiration: 'turbo' as const,
    drivetrain: 'awd' as const,
    goal: 'drag' as const,
    dataSource: 'manual' as const,
  };
  const tune = createDefaultPreset(setup);
  const res = analyzeUserFeedback('optimalin dong aku mau ngejar 8.5 second', setup, tune, 'id', {
    dragBaseline: {
      quarterMileSec: 9.149,
      trapSpeedKmh: 239.164,
      sixtyFtSec: 1.318,
      zeroToHundredSec: 0,
    },
    optimizationRequested: false,
  });

  assert.equal(res.unlockOptimization?.requested, true);
  assert.ok(res.unlockOptimization?.customBands?.springFront);
  assert.ok(res.unlockOptimization?.customBands?.targetAfr);
  assert.ok(res.unlockOptimization?.customBands?.ignitionTimingDeg);
  assert.ok(res.unlockOptimization?.customBands?.centerTorqueSplitPct);
  assert.ok(res.patch?.suspension);
  assert.ok(res.patch?.alignment);
  assert.ok(res.patch?.engine);
  assert.ok(res.patch?.differentials);
  assert.ok(res.crossCheckNotes && res.crossCheckNotes.length > 0);
  const combinedText = [res.reply, ...(res.crossCheckNotes ?? [])].join('\n');
  assert.ok(combinedText.includes('9.149'));
  assert.ok(combinedText.includes('8.50'));
  assert.equal(combinedText.includes('—'), false);
});

test('evaluateMechanicAdvice skips preset guesses before optimization is requested but still flags safety hazards', () => {
  const setup = {
    carName: 'Input Car',
    aspiration: 'turbo' as const,
    drivetrain: 'awd' as const,
    goal: 'drag' as const,
    dataSource: 'manual' as const,
  };
  const tune = createDefaultPreset(setup);
  tune.suspension.springFront = 120000;
  tune.engine.boostOverride = true;
  tune.engine.boostByGear = [1.4, 1.8, 2.0, 2.0, 2.0, 2.0];
  tune.engine.boostCutBar = 1.5; // hazard below 2.0 Bar target boost

  const unoptimized = evaluateMechanicAdvice(setup, tune, 'id', {
    optimizationRequested: false,
  });
  assert.ok(!unoptimized.some((a) => a.id === 'overall-optimal'));
  assert.ok(!unoptimized.some((a) => a.id === 'spring-front-stiff'));
  assert.ok(unoptimized.some((a) => a.id === 'boost-cut-too-close' && a.severity === 'critical'));
});

