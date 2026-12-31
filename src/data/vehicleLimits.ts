import { GoalTargetBands, PartialTuningPatch, RangeBand } from '../types/tuning';

export interface MinMax {
  min: number;
  max: number;
}

export interface VehicleTuningLimits {
  id: string;
  label: string;
  matchPatterns: string[];
  // Suspension & Wheels
  arbFront: MinMax;
  arbRear: MinMax;
  springFront: MinMax;
  springRear: MinMax;
  bumpFront: MinMax;
  bumpRear: MinMax;
  reboundFront: MinMax;
  reboundRear: MinMax;
  heightFront: MinMax;
  heightRear: MinMax;
  tirePressureFront: MinMax;
  tirePressureRear: MinMax;
  wheelOffsetFront: MinMax;
  wheelOffsetRear: MinMax;
  // Brakes & Chassis
  brakeBiasFrontPct: MinMax;
  brakeForcePct: MinMax;
  ffbMultiplierPct: MinMax;
  // Engine & N2O
  rpmLimit: MinMax;
  rpmCutTime: MinMax;
  turboTargetRpm: MinMax;
  wastegatePsi: MinMax;
  n2oMinGear: MinMax;
  n2oBottleLiters: MinMax;
  n2oMinRpm: MinMax;
  // Differentials & Transmission
  centerTorqueSplitPct: MinMax;
  centerPowerLockPct: MinMax;
  centerCoastLockPct: MinMax;
  centerPreloadNm: MinMax;
  frontFinalDrive: MinMax;
  frontPowerLockPct: MinMax;
  frontCoastLockPct: MinMax;
  frontPreloadNm: MinMax;
  rearFinalDrive: MinMax;
  rearPowerLockPct: MinMax;
  rearCoastLockPct: MinMax;
  rearPreloadNm: MinMax;
  gearRatio: MinMax;
}

/**
 * Exact real-world BeamNG.drive Tuning slider bounds captured from the user's
 * Ibishu Yoru build (all MIN & MAX screenshots confirmed).
 * Note: Raw BeamNG Wheel Alignment sliders span -100%..+100%, and some mods
 * label Max Anti-lag Power as 0..5000 s. Those two keep the app's precision
 * scales so sliders remain comfortable to drag.
 */
export const IBISHU_YORU_LIMITS: VehicleTuningLimits = {
  id: 'ibishu-yoru',
  label: 'Ibishu Yoru',
  matchPatterns: ['ibishu yoru', 'yoru'],
  // Suspension & Wheels
  arbFront: { min: 10000, max: 100000 },
  arbRear: { min: 10000, max: 100000 },
  springFront: { min: 20000, max: 120000 },
  springRear: { min: 20000, max: 120000 },
  bumpFront: { min: 500, max: 12500 },
  bumpRear: { min: 500, max: 10000 },
  reboundFront: { min: 500, max: 20000 },
  reboundRear: { min: 500, max: 20000 },
  heightFront: { min: -0.06, max: 0.04 },
  heightRear: { min: -0.06, max: 0.04 },
  tirePressureFront: { min: 0, max: 60 },
  tirePressureRear: { min: 0, max: 60 },
  wheelOffsetFront: { min: -0.02, max: 0.05 },
  wheelOffsetRear: { min: -0.02, max: 0.05 },
  // Brakes & Chassis
  brakeBiasFrontPct: { min: 0, max: 100 },
  brakeForcePct: { min: 20, max: 100 },
  ffbMultiplierPct: { min: 50, max: 150 },
  // Engine & N2O
  rpmLimit: { min: 4000, max: 8600 },
  rpmCutTime: { min: 0.01, max: 0.5 },
  turboTargetRpm: { min: 0, max: 200000 },
  wastegatePsi: { min: 0, max: 80 },
  n2oMinGear: { min: 1, max: 6 },
  n2oBottleLiters: { min: 10, max: 100 },
  n2oMinRpm: { min: 1000, max: 8000 },
  // Differentials & Transmission
  centerTorqueSplitPct: { min: 20, max: 80 },
  centerPowerLockPct: { min: 0, max: 100 },
  centerCoastLockPct: { min: 0, max: 100 },
  centerPreloadNm: { min: 0, max: 250 },
  frontFinalDrive: { min: 2, max: 6 },
  frontPowerLockPct: { min: 0, max: 100 },
  frontCoastLockPct: { min: 0, max: 100 },
  frontPreloadNm: { min: 0, max: 500 },
  rearFinalDrive: { min: 2, max: 6 },
  rearPowerLockPct: { min: 0, max: 100 },
  rearCoastLockPct: { min: 0, max: 100 },
  rearPreloadNm: { min: 0, max: 500 },
  gearRatio: { min: 0.5, max: 5.0 },
};

export const KNOWN_VEHICLE_LIMITS: VehicleTuningLimits[] = [IBISHU_YORU_LIMITS];

export function getVehicleLimits(carName?: string): VehicleTuningLimits | undefined {
  if (!carName) return undefined;
  const normalized = carName.trim().toLowerCase();
  if (!normalized) return undefined;
  return KNOWN_VEHICLE_LIMITS.find((profile) =>
    profile.matchPatterns.some((pattern) => normalized.includes(pattern))
  );
}

function clampVal(v: number, bounds: MinMax): number {
  return Math.max(bounds.min, Math.min(bounds.max, v));
}

function overrideBand(band: RangeBand, bounds: MinMax): RangeBand {
  const idealMin = clampVal(band.idealMin, bounds);
  const idealMax = clampVal(Math.max(idealMin, band.idealMax), bounds);
  return {
    min: bounds.min,
    max: bounds.max,
    idealMin,
    idealMax,
  };
}

export function applyVehicleLimitsToBands(
  base: GoalTargetBands,
  limits?: VehicleTuningLimits
): GoalTargetBands {
  if (!limits) return base;
  return {
    ...base,
    springFront: overrideBand(base.springFront, limits.springFront),
    springRear: overrideBand(base.springRear, limits.springRear),
    bumpFront: overrideBand(base.bumpFront, limits.bumpFront),
    bumpRear: overrideBand(base.bumpRear, limits.bumpRear),
    reboundFront: overrideBand(base.reboundFront, limits.reboundFront),
    reboundRear: overrideBand(base.reboundRear, limits.reboundRear),
    heightFront: overrideBand(base.heightFront, limits.heightFront),
    heightRear: overrideBand(base.heightRear, limits.heightRear),
    tirePressureFront: overrideBand(base.tirePressureFront, limits.tirePressureFront),
    tirePressureRear: overrideBand(base.tirePressureRear, limits.tirePressureRear),
    brakeBiasFrontPct: overrideBand(base.brakeBiasFrontPct, limits.brakeBiasFrontPct),
    brakeForcePct: overrideBand(base.brakeForcePct, limits.brakeForcePct),
  };
}

export function clampTuningPatchToLimits(
  patch: PartialTuningPatch,
  limits?: VehicleTuningLimits
): PartialTuningPatch {
  if (!limits) return patch;
  const next: PartialTuningPatch = { ...patch };

  if (patch.suspension) {
    const s = { ...patch.suspension };
    if (s.arbFront !== undefined) s.arbFront = clampVal(s.arbFront, limits.arbFront);
    if (s.arbRear !== undefined) s.arbRear = clampVal(s.arbRear, limits.arbRear);
    if (s.springFront !== undefined) s.springFront = clampVal(s.springFront, limits.springFront);
    if (s.springRear !== undefined) s.springRear = clampVal(s.springRear, limits.springRear);
    if (s.bumpFront !== undefined) s.bumpFront = clampVal(s.bumpFront, limits.bumpFront);
    if (s.bumpRear !== undefined) s.bumpRear = clampVal(s.bumpRear, limits.bumpRear);
    if (s.reboundFront !== undefined) s.reboundFront = clampVal(s.reboundFront, limits.reboundFront);
    if (s.reboundRear !== undefined) s.reboundRear = clampVal(s.reboundRear, limits.reboundRear);
    if (s.heightFront !== undefined) s.heightFront = clampVal(s.heightFront, limits.heightFront);
    if (s.heightRear !== undefined) s.heightRear = clampVal(s.heightRear, limits.heightRear);
    if (s.tirePressureFront !== undefined) s.tirePressureFront = clampVal(s.tirePressureFront, limits.tirePressureFront);
    if (s.tirePressureRear !== undefined) s.tirePressureRear = clampVal(s.tirePressureRear, limits.tirePressureRear);
    if (s.wheelOffsetFront !== undefined) s.wheelOffsetFront = clampVal(s.wheelOffsetFront, limits.wheelOffsetFront);
    if (s.wheelOffsetRear !== undefined) s.wheelOffsetRear = clampVal(s.wheelOffsetRear, limits.wheelOffsetRear);
    next.suspension = s;
  }

  if (patch.alignment) {
    const a = { ...patch.alignment };
    if (a.brakeBiasFrontPct !== undefined) a.brakeBiasFrontPct = clampVal(a.brakeBiasFrontPct, limits.brakeBiasFrontPct);
    if (a.brakeForcePct !== undefined) a.brakeForcePct = clampVal(a.brakeForcePct, limits.brakeForcePct);
    if (a.ffbMultiplierPct !== undefined) a.ffbMultiplierPct = clampVal(a.ffbMultiplierPct, limits.ffbMultiplierPct);
    next.alignment = a;
  }

  if (patch.engine) {
    const e = { ...patch.engine };
    if (e.rpmLimit !== undefined) e.rpmLimit = clampVal(e.rpmLimit, limits.rpmLimit);
    if (e.rpmCutTime !== undefined) e.rpmCutTime = clampVal(e.rpmCutTime, limits.rpmCutTime);
    if (e.turboTargetRpm !== undefined) e.turboTargetRpm = clampVal(e.turboTargetRpm, limits.turboTargetRpm);
    if (e.wastegatePsi !== undefined) e.wastegatePsi = clampVal(e.wastegatePsi, limits.wastegatePsi);
    if (e.n2oMinGear !== undefined) e.n2oMinGear = clampVal(e.n2oMinGear, limits.n2oMinGear);
    if (e.n2oBottleLiters !== undefined) e.n2oBottleLiters = clampVal(e.n2oBottleLiters, limits.n2oBottleLiters);
    if (e.n2oMinRpm !== undefined) e.n2oMinRpm = clampVal(e.n2oMinRpm, limits.n2oMinRpm);
    next.engine = e;
  }

  if (patch.differentials) {
    const d = { ...patch.differentials };
    if (d.centerTorqueSplitPct !== undefined) d.centerTorqueSplitPct = clampVal(d.centerTorqueSplitPct, limits.centerTorqueSplitPct);
    if (d.centerPowerLockPct !== undefined) d.centerPowerLockPct = clampVal(d.centerPowerLockPct, limits.centerPowerLockPct);
    if (d.centerCoastLockPct !== undefined) d.centerCoastLockPct = clampVal(d.centerCoastLockPct, limits.centerCoastLockPct);
    if (d.centerPreloadNm !== undefined) d.centerPreloadNm = clampVal(d.centerPreloadNm, limits.centerPreloadNm);
    if (d.frontFinalDrive !== undefined) d.frontFinalDrive = clampVal(d.frontFinalDrive, limits.frontFinalDrive);
    if (d.frontPowerLockPct !== undefined) d.frontPowerLockPct = clampVal(d.frontPowerLockPct, limits.frontPowerLockPct);
    if (d.frontCoastLockPct !== undefined) d.frontCoastLockPct = clampVal(d.frontCoastLockPct, limits.frontCoastLockPct);
    if (d.frontPreloadNm !== undefined) d.frontPreloadNm = clampVal(d.frontPreloadNm, limits.frontPreloadNm);
    if (d.rearFinalDrive !== undefined) d.rearFinalDrive = clampVal(d.rearFinalDrive, limits.rearFinalDrive);
    if (d.rearPowerLockPct !== undefined) d.rearPowerLockPct = clampVal(d.rearPowerLockPct, limits.rearPowerLockPct);
    if (d.rearCoastLockPct !== undefined) d.rearCoastLockPct = clampVal(d.rearCoastLockPct, limits.rearCoastLockPct);
    if (d.rearPreloadNm !== undefined) d.rearPreloadNm = clampVal(d.rearPreloadNm, limits.rearPreloadNm);
    next.differentials = d;
  }

  if (patch.transmission) {
    const t = { ...patch.transmission };
    if (t.finalDrive !== undefined) t.finalDrive = clampVal(t.finalDrive, limits.frontFinalDrive);
    if (t.reverseRatio !== undefined) t.reverseRatio = clampVal(t.reverseRatio, limits.gearRatio);
    if (t.gearRatios) t.gearRatios = t.gearRatios.map((g) => clampVal(g, limits.gearRatio));
    next.transmission = t;
  }

  return next;
}
