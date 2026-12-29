import assert from 'node:assert/strict';
import test from 'node:test';
import { createDefaultPreset } from '../data/presets.ts';
import { VehicleSetup } from '../types/tuning.ts';
import { evaluateGoalBuild, getGoalLabTabLabel } from './goalBenchmark.ts';
import { analyzeUserFeedback, getQuickFeedbackPrompts } from './feedbackAdvisor.ts';

test('getGoalLabTabLabel returns tailored tab labels for every build mode', () => {
  assert.equal(getGoalLabTabLabel('drag'), 'Drag Lab');
  assert.equal(getGoalLabTabLabel('track'), 'Track Lab');
  assert.equal(getGoalLabTabLabel('drift'), 'Drift Lab');
  assert.equal(getGoalLabTabLabel('rally'), 'Rally Lab');
  assert.equal(getGoalLabTabLabel('daily_cargo'), 'Hauling Lab');
});

test('evaluateGoalBuild scores Track, Drift, Rally, and Hauling presets accurately', () => {
  const cases: { setup: VehicleSetup; expectedGoal: string }[] = [
    {
      setup: { carName: 'Track Car', aspiration: 'na', drivetrain: 'rwd', goal: 'track', dataSource: 'manual' },
      expectedGoal: 'track',
    },
    {
      setup: { carName: 'Drift Car', aspiration: 'turbo', drivetrain: 'rwd', goal: 'drift', dataSource: 'manual' },
      expectedGoal: 'drift',
    },
    {
      setup: { carName: 'Rally Car', aspiration: 'turbo', drivetrain: 'awd', goal: 'rally', dataSource: 'manual' },
      expectedGoal: 'rally',
    },
    {
      setup: { carName: 'Truck', aspiration: 'diesel', drivetrain: 'rwd', goal: 'daily_cargo', dataSource: 'manual', dieselHasTurbo: true },
      expectedGoal: 'daily_cargo',
    },
  ];

  for (const { setup, expectedGoal } of cases) {
    const tune = createDefaultPreset(setup);
    const evalRes = evaluateGoalBuild(setup, tune);
    assert.equal(evalRes.goal, expectedGoal);
    assert.equal(evalRes.metrics.length, 4);
    assert.ok(evalRes.overallScore >= 75, `${expectedGoal} default preset should score >=75, got ${evalRes.overallScore}`);
  }
});

test('feedbackAdvisor adapts selip & limbung logic per build goal', () => {
  const trackSetup: VehicleSetup = {
    carName: 'Track',
    aspiration: 'turbo',
    drivetrain: 'rwd',
    goal: 'track',
    dataSource: 'manual',
  };
  const trackTune = createDefaultPreset(trackSetup);
  const trackRes = analyzeUserFeedback('ban selip pas keluar tikungan', trackSetup, trackTune);
  // Should NOT reset track camber to drag -0.2%!
  assert.equal(trackRes.patch?.alignment?.camberFront, undefined);
  assert.ok(trackRes.patch?.engine?.boostByGear !== undefined);

  const cargoSetup: VehicleSetup = {
    carName: 'Cargo Van',
    aspiration: 'diesel',
    drivetrain: 'rwd',
    goal: 'daily_cargo',
    dataSource: 'manual',
  };
  const cargoTune = createDefaultPreset(cargoSetup);
  const cargoRes = analyzeUserFeedback('belakang ambles dan limbung bawa kargo', cargoSetup, cargoTune);
  assert.ok((cargoRes.patch?.suspension?.heightRear ?? 0) > cargoTune.suspension.heightRear);
  assert.ok((cargoRes.patch?.suspension?.springRear ?? 0) > cargoTune.suspension.springRear);

  const prompts = getQuickFeedbackPrompts('rally');
  assert.ok(prompts.some((p) => p.toLowerCase().includes('batu') || p.toLowerCase().includes('keras')));
});
