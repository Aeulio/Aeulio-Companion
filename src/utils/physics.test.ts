import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildGearTable,
  buildHeavyTruckRatios,
  calcMaxSpeedKmh,
  calcRpmAtSpeed,
  calcUpshiftRpmDrop,
  resizeGearRatios,
} from './physics';
import { createDefaultPreset, SAMPLE_PC_CONFIG } from '../data/presets';
import { evaluateMechanicAdvice } from './mechanicEngine';
import { parseBeamNgPcJson } from './pcParser';
import { applyTuningPatch } from './tuningMerge';

test('rotational speed formula matches specification accurately', () => {
  // Speed (km/h) = (RPM * Circumference * 60) / (Gear * FinalDrive * 1000)
  const speed = calcMaxSpeedKmh(7000, 2.0, 1.0, 4.0);
  // (7000 * 2 * 60) / 4000 = 210 km/h
  assert.equal(speed, 210);

  const rpmBack = calcRpmAtSpeed(210, 2.0, 1.0, 4.0);
  assert.equal(Math.round(rpmBack), 7000);
});

test('upshift RPM drop calculates landing RPM and delta', () => {
  const drop = calcUpshiftRpmDrop(7000, 3.0, 2.0);
  assert.equal(drop.landingRpm, 4667);
  assert.equal(drop.rpmDelta, 2333);
});

test('heavy truck 18-speed ratio builder and crawler row work', () => {
  const ratios = buildHeavyTruckRatios(18);
  assert.equal(ratios.length, 18);
  assert.ok(ratios[0] > 12, '1st gear should be deep for heavy truck');
  assert.ok(ratios[17] < 1, 'top gear should be overdrive');

  const preset = createDefaultPreset({
    carName: 'T-Series',
    aspiration: 'diesel',
    drivetrain: 'rwd',
    goal: 'daily_cargo',
    dataSource: 'manual',
    dieselHasTurbo: true,
  });
  preset.transmission.type = 'heavy_truck';
  preset.transmission.gearCount = 18;
  preset.transmission.gearRatios = ratios;
  preset.transmission.heavyTruck.useCrawler = true;

  const table = buildGearTable(preset.transmission);
  assert.equal(table.length, 19); // 1 crawler + 18 forward gears
  assert.equal(table[0].gearLabel, 'C');
  assert.ok(table[18].maxSpeedKmh > table[1].maxSpeedKmh);
});

test('resizeGearRatios handles scaling between 2 and 14 speeds', () => {
  const twoSpeed = resizeGearRatios([3.4, 2.1, 1.4, 1.0, 0.8], 2, false);
  assert.equal(twoSpeed.length, 2);
  const fourteenSpeed = resizeGearRatios(twoSpeed, 14, true);
  assert.equal(fourteenSpeed.length, 14);
});

test('Teman Mekanik catches rally stiff front spring and fixes it on apply', () => {
  const setup = {
    carName: 'Vivace Rally',
    aspiration: 'turbo' as const,
    drivetrain: 'awd' as const,
    goal: 'rally' as const,
    dataSource: 'manual' as const,
  };
  const tune = createDefaultPreset(setup);
  tune.suspension.springFront = 70000;

  const advice = evaluateMechanicAdvice(setup, tune);
  const springIssue = advice.find((a) => a.id === 'spring-front-stiff');
  assert.ok(springIssue, 'should warn about 70,000 N/m rally front spring');
  assert.match(springIssue.message, /70\.000/);
  assert.ok(springIssue.patch, 'should include one-click fix patch');

  const fixed = applyTuningPatch(tune, springIssue.patch!);
  assert.ok(fixed.suspension.springFront >= 42000 && fixed.suspension.springFront <= 48000);
});

test('Teman Mekanik catches AWD drag uneven tire pressure (19.8 vs 30 PSI)', () => {
  const setup = {
    carName: 'Sunburst Drag',
    aspiration: 'turbo' as const,
    drivetrain: 'awd' as const,
    goal: 'drag' as const,
    dataSource: 'manual' as const,
  };
  const tune = createDefaultPreset(setup);
  tune.suspension.tirePressureFront = 19.8;
  tune.suspension.tirePressureRear = 30.0;

  const advice = evaluateMechanicAdvice(setup, tune);
  const tireIssue = advice.find((a) => a.id === 'tire-awd-drag-imbalance');
  assert.ok(tireIssue, 'should warn about uneven AWD drag tire pressure');
  assert.match(tireIssue.message, /19\.8/);
  assert.match(tireIssue.message, /30\.0/);

  const fixed = applyTuningPatch(tune, tireIssue.patch!);
  assert.ok(fixed.suspension.tirePressureFront >= 22 && fixed.suspension.tirePressureFront <= 25);
  assert.ok(fixed.suspension.tirePressureRear >= 19 && fixed.suspension.tirePressureRear <= 22);
});

test('Teman Mekanik evaluates cargo hauling 1st gear and top gear cruise RPM', () => {
  const setup = {
    carName: 'D-Series Cargo',
    aspiration: 'na' as const,
    drivetrain: 'rwd' as const,
    goal: 'daily_cargo' as const,
    dataSource: 'manual' as const,
  };
  const tune = createDefaultPreset(setup);
  tune.transmission.cargoWeightTons = 3.5;
  // Buat gigi 1 terlalu panjang & gigi atas terlalu pendek
  tune.transmission.gearRatios = [2.2, 1.8, 1.5, 1.3, 1.15, 1.05];
  tune.transmission.finalDrive = 3.5;

  const advice = evaluateMechanicAdvice(setup, tune);
  assert.ok(
    advice.some((a) => a.id === 'cargo-first-too-tall'),
    'should flag tall 1st gear for cargo hill start'
  );
  assert.ok(
    advice.some((a) => a.id === 'cargo-cruise-rpm-high'),
    'should flag high top-gear cruising RPM'
  );
});

test('BeamNG .pc parser maps vars and rejects invalid JSON', () => {
  const ok = parseBeamNgPcJson(JSON.stringify(SAMPLE_PC_CONFIG), 'sunburst.pc');
  assert.equal(ok.success, true);
  assert.equal(ok.modelName, 'sunburst');
  assert.equal(ok.patch.suspension?.springFront, 72000);
  assert.equal(ok.patch.suspension?.tirePressureFront, 19.8);
  assert.equal(ok.patch.transmission?.gearCount, 6);
  assert.equal(ok.patch.transmission?.gearRatios?.[0], 3.45);
  assert.ok(ok.matchedFields.length >= 15);

  const bad = parseBeamNgPcJson('{not-json}', 'broken.pc');
  assert.equal(bad.success, false);
  assert.ok(bad.error);
});
