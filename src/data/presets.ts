import {
  AspirationType,
  BuildGoalType,
  DrivetrainType,
  FuelGradeType,
  GearCount,
  GoalTargetBands,
  RangeBand,
  TransmissionType,
  TuningState,
  VehicleSetup,
} from '../types/tuning';
export type { GoalTargetBands, RangeBand };
import { buildHeavyTruckRatios, scaleGearRatios } from '../utils/physics';

export const FUEL_GRADE_OPTIONS: {
  id: FuelGradeType;
  code: string;
  label: string;
  subtitle: string;
  stoichAfr: number;
  requiresUpgrade: boolean;
  safeBoostMaxBar: number;
  noteEn: string;
  noteId: string;
}[] = [
  {
    id: 'regular_87',
    code: '87',
    label: 'REGULAR',
    subtitle: 'E10 blend; 87 AKI',
    stoichAfr: 14.1,
    requiresUpgrade: false,
    safeBoostMaxBar: 1.0,
    noteEn: 'Lowest knock resistance — avoid high boost or aggressive timing.',
    noteId: 'Ketahanan knock paling rendah — hindari boost tinggi atau timing terlalu maju.',
  },
  {
    id: 'premium_93',
    code: '93',
    label: 'PREMIUM',
    subtitle: '93 AKI unleaded',
    stoichAfr: 14.4,
    requiresUpgrade: false,
    safeBoostMaxBar: 1.8,
    noteEn: 'Solid baseline for street turbo and high-compression NA builds.',
    noteId: 'Pilihan aman untuk turbo harian dan mesin NA kompresi tinggi.',
  },
  {
    id: 'e85',
    code: 'E85',
    label: 'E85',
    subtitle: '85% ethanol flex',
    stoichAfr: 9.8,
    requiresUpgrade: true,
    safeBoostMaxBar: 2.8,
    noteEn: 'High octane and cooling; needs higher fuel flow and flex-compatible hardware.',
    noteId: 'Oktan & pendinginan tinggi; butuh suplai bensin & part kompatibel E85.',
  },
  {
    id: 'm100',
    code: 'M100',
    label: 'M100',
    subtitle: '100% methanol',
    stoichAfr: 6.4,
    requiresUpgrade: true,
    safeBoostMaxBar: 3.4,
    noteEn: 'Massive cooling & knock margin; consumes far more fuel per pull.',
    noteId: 'Pendinginan ruang bakar sangat tinggi; konsumsi bahan bakar jauh lebih boros.',
  },
  {
    id: 'n90',
    code: 'N90',
    label: 'NITRO 90',
    subtitle: '90% nitromethane',
    stoichAfr: 1.7,
    requiresUpgrade: true,
    safeBoostMaxBar: 4.0,
    noteEn: 'Extreme drag fuel with huge cylinder pressure — use rich maps and strong internals.',
    noteId: 'Bahan bakar drag ekstrem — wajib campuran kaya & jeroan mesin kuat.',
  },
];

export const ASPIRATION_OPTIONS: {
  id: AspirationType;
  label: string;
  short: string;
  desc: string;
}[] = [
  {
    id: 'na',
    label: 'Naturally Aspirated (NA)',
    short: 'NA',
    desc: 'Tanpa turbo/blower. Fokus di timing pengapian, AFR presisi, dan rasio gigi rapat.',
  },
  {
    id: 'turbo',
    label: 'Turbocharged',
    short: 'Turbo',
    desc: 'Kontrol penuh boost-by-gear, wastegate PSI, anti-lag, boost cut, dan overrun.',
  },
  {
    id: 'supercharged',
    label: 'Supercharged',
    short: 'Supercharger',
    desc: 'Torsi instan dari putaran bawah. Jaga AFR bawah beban & traction gigi 1–2.',
  },
  {
    id: 'diesel',
    label: 'Diesel (Turbo / Non-Turbo)',
    short: 'Diesel',
    desc: 'Torsi badak di RPM rendah, redline pendek. Cocok buat hauling berat atau drag diesel.',
  },
  {
    id: 'ev',
    label: 'Electric / EV',
    short: 'EV',
    desc: 'Tanpa bahan bakar & ignition. Fokus di suspensi, alignment, ban, dan rasio reduksi.',
  },
];

export const DRIVETRAIN_OPTIONS: {
  id: DrivetrainType;
  label: string;
  short: string;
  desc: string;
}[] = [
  {
    id: 'awd',
    label: 'AWD (All-Wheel Drive)',
    short: 'AWD',
    desc: 'Traksi 4 roda permanen (center diff). Tekanan ban depan & belakang harus seimbang.',
  },
  {
    id: '4wd',
    label: '4WD (Part-Time / Transfer Case)',
    short: '4WD',
    desc: 'Transfer case 2H / 4H / 4L + diff lock buat pikap, SUV, off-road, hauling, & drag 4H.',
  },
  {
    id: 'rwd',
    label: 'RWD (Rear-Wheel Drive)',
    short: 'RWD',
    desc: 'Penggerak belakang. Ideal buat drift, drag slicks, dan balance di sirkuit.',
  },
  {
    id: 'fwd',
    label: 'FWD (Front-Wheel Drive)',
    short: 'FWD',
    desc: 'Penggerak depan. Butuh anti-understeer, caster mantap, dan kontrol boost gigi awal.',
  },
];

export const GOAL_OPTIONS: {
  id: BuildGoalType;
  label: string;
  short: string;
  desc: string;
}[] = [
  {
    id: 'drag',
    label: 'Drag Race',
    short: 'Drag',
    desc: 'Fokus launch 402m/800m, transfer bobot, tekanan ban traksi, dan anti-lag.',
  },
  {
    id: 'track',
    label: 'Track / Circuit',
    short: 'Track',
    desc: 'Grip tikungan cepat, pengereman stabil, camber negatif, dan RPM drop rapat.',
  },
  {
    id: 'drift',
    label: 'Drift',
    short: 'Drift',
    desc: 'Sudut counter-steer lebar, ban depan menggigit, belakang bebas tapi terkendali.',
  },
  {
    id: 'rally',
    label: 'Rally / Off-Road',
    short: 'Rally',
    desc: 'Suspensi empuk bertravel panjang, ground clearance tinggi, redaman tahan loncatan.',
  },
  {
    id: 'daily_cargo',
    label: 'Daily / Hauling Kargo',
    short: 'Hauling / Daily',
    desc: 'Nyaman, stabil bawa muatan berat, gigi 1 kuat di tanjakan & gigi atas hemat RPM.',
  },
];

export const TRANSMISSION_TYPE_OPTIONS: {
  id: TransmissionType;
  label: string;
  desc: string;
}[] = [
  { id: 'manual', label: 'Manual', desc: 'Kopling mekanis tradisional.' },
  { id: 'automatic', label: 'Automatic (Torque Converter)', desc: 'Halus buat daily, drag, & beban.' },
  { id: 'dct', label: 'Dual-Clutch / DCT', desc: 'Upshift kilat, minim jeda boost.' },
  { id: 'sequential', label: 'Sequential', desc: 'Rasio rapat motorsport & rally.' },
  { id: 'cvt', label: 'CVT', desc: 'Kontinu tanpa hentakan gigi.' },
  { id: 'heavy_truck', label: 'Heavy Truck Range/Split', desc: 'Truk berat 10–18 speed dengan crawler & range box.' },
];

export const GEAR_COUNT_OPTIONS: GearCount[] = [
  2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 14, 18,
];

export function getGoalTargetBands(
  goal: BuildGoalType,
  drivetrain: DrivetrainType
): GoalTargetBands {
  switch (goal) {
    case 'drag':
      return {
        springFront: { min: 15000, max: 140000, idealMin: 40000, idealMax: 58000 },
        springRear: { min: 15000, max: 140000, idealMin: 56000, idealMax: 78000 },
        bumpFront: { min: 1500, max: 15000, idealMin: 3500, idealMax: 5500 },
        bumpRear: { min: 1500, max: 15000, idealMin: 5000, idealMax: 7800 },
        reboundFront: { min: 2000, max: 20000, idealMin: 3800, idealMax: 6500 },
        reboundRear: { min: 2000, max: 20000, idealMin: 7500, idealMax: 11500 },
        heightFront: { min: -0.1, max: 0.15, idealMin: -0.02, idealMax: 0.02 },
        heightRear: { min: -0.1, max: 0.15, idealMin: -0.02, idealMax: 0.02 },
        tirePressureFront:
          drivetrain === 'awd' || drivetrain === '4wd'
            ? { min: 10, max: 50, idealMin: drivetrain === '4wd' ? 21 : 22, idealMax: drivetrain === '4wd' ? 25 : 25 }
            : drivetrain === 'fwd'
              ? { min: 10, max: 50, idealMin: 16, idealMax: 21 }
              : { min: 10, max: 50, idealMin: 30, idealMax: 36 },
        tirePressureRear:
          drivetrain === 'awd' || drivetrain === '4wd'
            ? { min: 10, max: 50, idealMin: drivetrain === '4wd' ? 19 : 19, idealMax: drivetrain === '4wd' ? 23 : 22 }
            : drivetrain === 'rwd'
              ? { min: 10, max: 50, idealMin: 14, idealMax: 19 }
              : { min: 10, max: 50, idealMin: 30, idealMax: 36 },
        camberFront: { min: -10, max: 5, idealMin: -0.6, idealMax: 0.2 },
        camberRear: { min: -10, max: 5, idealMin: -0.4, idealMax: 0.2 },
        casterFront: { min: -4, max: 8, idealMin: 1.5, idealMax: 3.5 },
        toeAdjustFront: { min: -5, max: 5, idealMin: -0.1, idealMax: 0.1 },
        toeAdjustRear: { min: -5, max: 5, idealMin: 0.0, idealMax: 0.25 },
        brakeBiasFrontPct: { min: 35, max: 85, idealMin: 64, idealMax: 72 },
        brakeForcePct: { min: 50, max: 140, idealMin: 95, idealMax: 112 },
      };
    case 'track':
      return {
        springFront: { min: 20000, max: 180000, idealMin: 78000, idealMax: 105000 },
        springRear: { min: 20000, max: 180000, idealMin: 72000, idealMax: 98000 },
        bumpFront: { min: 2000, max: 18000, idealMin: 6800, idealMax: 9500 },
        bumpRear: { min: 2000, max: 18000, idealMin: 6200, idealMax: 8800 },
        reboundFront: { min: 3000, max: 24000, idealMin: 10500, idealMax: 14500 },
        reboundRear: { min: 3000, max: 24000, idealMin: 9500, idealMax: 13500 },
        heightFront: { min: -0.1, max: 0.12, idealMin: -0.05, idealMax: -0.02 },
        heightRear: { min: -0.1, max: 0.12, idealMin: -0.04, idealMax: -0.01 },
        tirePressureFront: { min: 15, max: 45, idealMin: 27, idealMax: 31 },
        tirePressureRear: { min: 15, max: 45, idealMin: 26, idealMax: 30 },
        camberFront: { min: -10, max: 5, idealMin: -3.2, idealMax: -1.8 },
        camberRear: { min: -10, max: 5, idealMin: -2.2, idealMax: -1.0 },
        casterFront: { min: -4, max: 8, idealMin: 2.0, idealMax: 4.5 },
        toeAdjustFront: { min: -5, max: 5, idealMin: -0.25, idealMax: 0.05 },
        toeAdjustRear: { min: -5, max: 5, idealMin: 0.1, idealMax: 0.35 },
        brakeBiasFrontPct: { min: 35, max: 85, idealMin: 64, idealMax: 72 },
        brakeForcePct: { min: 50, max: 140, idealMin: 96, idealMax: 108 },
      };
    case 'drift':
      return {
        springFront: { min: 20000, max: 160000, idealMin: 68000, idealMax: 92000 },
        springRear: { min: 20000, max: 160000, idealMin: 50000, idealMax: 68000 },
        bumpFront: { min: 2000, max: 16000, idealMin: 6000, idealMax: 8500 },
        bumpRear: { min: 2000, max: 16000, idealMin: 4800, idealMax: 7200 },
        reboundFront: { min: 2500, max: 22000, idealMin: 9000, idealMax: 13000 },
        reboundRear: { min: 2500, max: 22000, idealMin: 7200, idealMax: 10500 },
        heightFront: { min: -0.1, max: 0.12, idealMin: -0.05, idealMax: -0.01 },
        heightRear: { min: -0.1, max: 0.12, idealMin: -0.03, idealMax: 0.01 },
        tirePressureFront: { min: 15, max: 50, idealMin: 28, idealMax: 33 },
        tirePressureRear: { min: 15, max: 55, idealMin: 34, idealMax: 44 },
        camberFront: { min: -10, max: 5, idealMin: -4.2, idealMax: -2.6 },
        camberRear: { min: -10, max: 5, idealMin: -0.8, idealMax: 0.2 },
        casterFront: { min: -4, max: 8, idealMin: 3.0, idealMax: 5.5 },
        toeAdjustFront: { min: -5, max: 5, idealMin: -0.5, idealMax: -0.15 },
        toeAdjustRear: { min: -5, max: 5, idealMin: 0.1, idealMax: 0.4 },
        brakeBiasFrontPct: { min: 35, max: 85, idealMin: 60, idealMax: 68 },
        brakeForcePct: { min: 50, max: 140, idealMin: 95, idealMax: 110 },
      };
    case 'rally':
      return {
        springFront: { min: 15000, max: 130000, idealMin: 42000, idealMax: 48000 },
        springRear: { min: 15000, max: 130000, idealMin: 38000, idealMax: 45000 },
        bumpFront: { min: 1500, max: 15000, idealMin: 4200, idealMax: 6000 },
        bumpRear: { min: 1500, max: 15000, idealMin: 3900, idealMax: 5600 },
        reboundFront: { min: 2000, max: 18000, idealMin: 6500, idealMax: 9200 },
        reboundRear: { min: 2000, max: 18000, idealMin: 6000, idealMax: 8600 },
        heightFront: { min: -0.05, max: 0.18, idealMin: 0.03, idealMax: 0.09 },
        heightRear: { min: -0.05, max: 0.18, idealMin: 0.03, idealMax: 0.09 },
        tirePressureFront: { min: 12, max: 45, idealMin: 22, idealMax: 27 },
        tirePressureRear: { min: 12, max: 45, idealMin: 22, idealMax: 26 },
        camberFront: { min: -10, max: 5, idealMin: -1.8, idealMax: -0.8 },
        camberRear: { min: -10, max: 5, idealMin: -1.4, idealMax: -0.5 },
        casterFront: { min: -4, max: 8, idealMin: 1.5, idealMax: 3.5 },
        toeAdjustFront: { min: -5, max: 5, idealMin: -0.2, idealMax: 0.1 },
        toeAdjustRear: { min: -5, max: 5, idealMin: 0.1, idealMax: 0.35 },
        brakeBiasFrontPct: { min: 35, max: 85, idealMin: 58, idealMax: 66 },
        brakeForcePct: { min: 50, max: 140, idealMin: 88, idealMax: 100 },
      };
    case 'daily_cargo':
    default:
      return {
        springFront: { min: 20000, max: 160000, idealMin: 48000, idealMax: 68000 },
        springRear: { min: 20000, max: 180000, idealMin: 62000, idealMax: 88000 },
        bumpFront: { min: 1500, max: 16000, idealMin: 4500, idealMax: 6800 },
        bumpRear: { min: 1500, max: 18000, idealMin: 5600, idealMax: 8500 },
        reboundFront: { min: 2000, max: 22000, idealMin: 7200, idealMax: 10800 },
        reboundRear: { min: 2000, max: 24000, idealMin: 9000, idealMax: 13200 },
        heightFront: { min: -0.05, max: 0.18, idealMin: 0.0, idealMax: 0.05 },
        heightRear: { min: -0.05, max: 0.18, idealMin: 0.01, idealMax: 0.06 },
        tirePressureFront: { min: 18, max: 95, idealMin: 32, idealMax: 38 },
        tirePressureRear: { min: 18, max: 105, idealMin: 36, idealMax: 46 },
        camberFront: { min: -10, max: 5, idealMin: -0.9, idealMax: -0.1 },
        camberRear: { min: -10, max: 5, idealMin: -0.8, idealMax: 0.0 },
        casterFront: { min: -4, max: 8, idealMin: 1.0, idealMax: 3.0 },
        toeAdjustFront: { min: -5, max: 5, idealMin: 0.0, idealMax: 0.18 },
        toeAdjustRear: { min: -5, max: 5, idealMin: 0.05, idealMax: 0.25 },
        brakeBiasFrontPct: { min: 35, max: 85, idealMin: 60, idealMax: 70 },
        brakeForcePct: { min: 50, max: 140, idealMin: 95, idealMax: 108 },
      };
  }
}

export function createDefaultPreset(setup: VehicleSetup): TuningState {
  const { aspiration, drivetrain, goal } = setup;
  const isDiesel = aspiration === 'diesel';
  const isEv = aspiration === 'ev';
  const isBoosted =
    aspiration === 'turbo' ||
    aspiration === 'supercharged' ||
    (isDiesel && setup.dieselHasTurbo !== false);

  const bands = getGoalTargetBands(goal, drivetrain);
  const mid = (r: RangeBand, digits = 0, step = 0) => {
    const raw = (r.idealMin + r.idealMax) / 2;
    const val = step > 0 ? Math.round(raw / step) * step : raw;
    return Number(val.toFixed(digits));
  };

  let transType: TransmissionType = 'manual';
  let gearCount: GearCount = 6;
  let finalDrive = 3.73;
  let tireCircumferenceM = 2.04;
  let redlineRpm = isDiesel ? 4200 : isEv ? 14000 : 7200;
  let shiftRpm = isDiesel ? 3700 : isEv ? 13000 : 6800;
  let cruiseSpeedKmh = goal === 'daily_cargo' ? 95 : 110;
  let cargoWeightTons = goal === 'daily_cargo' ? (isDiesel ? 18 : 2.2) : 0;

  if (goal === 'drag') {
    transType = isBoosted ? 'dct' : 'automatic';
    gearCount = 6;
    finalDrive = 3.55;
    tireCircumferenceM = 2.18;
    redlineRpm = isDiesel ? 4500 : 7800;
    shiftRpm = isDiesel ? 4100 : 7400;
  } else if (goal === 'track') {
    transType = 'sequential';
    gearCount = 6;
    finalDrive = 3.91;
    tireCircumferenceM = 1.98;
  } else if (goal === 'drift') {
    transType = 'manual';
    gearCount = 5;
    finalDrive = 4.1;
    tireCircumferenceM = 2.01;
  } else if (goal === 'rally') {
    transType = 'sequential';
    gearCount = 6;
    finalDrive = 4.22;
    tireCircumferenceM = 2.08;
  } else if (goal === 'daily_cargo') {
    if (isDiesel) {
      transType = 'heavy_truck';
      gearCount = 12;
      finalDrive = 3.7;
      tireCircumferenceM = 3.22;
      redlineRpm = 2400;
      shiftRpm = 1900;
      cruiseSpeedKmh = 90;
    } else {
      transType = 'manual';
      gearCount = 6;
      finalDrive = 3.9;
      tireCircumferenceM = 2.14;
      cruiseSpeedKmh = 100;
    }
  }

  const baseRatios =
    transType === 'heavy_truck'
      ? buildHeavyTruckRatios(gearCount)
      : scaleGearRatios(gearCount, goal === 'drag' ? 'drag' : goal === 'daily_cargo' ? 'cargo' : 'sport');

  const baseBoost =
    aspiration === 'turbo'
      ? goal === 'drag'
        ? 1.85
        : goal === 'rally'
          ? 1.4
          : 1.25
      : aspiration === 'supercharged'
        ? 0.95
        : isDiesel && setup.dieselHasTurbo !== false
          ? 2.1
          : 0;

  const isAllWheel = drivetrain === 'awd' || drivetrain === '4wd';
  const boostByGear = Array.from({ length: gearCount }, (_, idx) => {
    if (!isBoosted) return 0;
    if (idx === 0) return Number((baseBoost * (isAllWheel ? 0.85 : 0.65)).toFixed(2));
    if (idx === 1) return Number((baseBoost * (isAllWheel ? 0.95 : 0.82)).toFixed(2));
    return Number(baseBoost.toFixed(2));
  });

  const boostByRpm = [0, 0.35, 0.72, 0.95, 1.0, 0.96].map((mult) =>
    isBoosted ? Number((baseBoost * mult).toFixed(2)) : 0
  );

  const targetAfr = isDiesel
    ? 17.5
    : isEv
      ? 14.7
      : isBoosted
        ? goal === 'drag'
          ? 11.4
          : 11.8
        : 12.8;

  const hasRaceDiffDefault = isAllWheel;
  const centerTorqueSplit =
    goal === 'drift'
      ? 80
      : goal === 'rally'
        ? 55
        : goal === 'drag'
          ? 60
          : 65;

  return {
    suspension: {
      springFront: mid(bands.springFront, 0, 1000),
      springRear: mid(bands.springRear, 0, 1000),
      bumpFront: mid(bands.bumpFront, 0, 100),
      bumpRear: mid(bands.bumpRear, 0, 100),
      reboundFront: mid(bands.reboundFront, 0, 100),
      reboundRear: mid(bands.reboundRear, 0, 100),
      heightFront: mid(bands.heightFront, 3, 0.005),
      heightRear: mid(bands.heightRear, 3, 0.005),
      tirePressureFront: mid(bands.tirePressureFront, 1, 0.1),
      tirePressureRear: mid(bands.tirePressureRear, 1, 0.1),
      wheelOffsetFront: 0,
      wheelOffsetRear: 0,
      arbFront: goal === 'track' ? 50000 : goal === 'drift' ? 45000 : goal === 'rally' ? 18000 : 40000,
      arbRear: goal === 'track' ? 35000 : goal === 'drift' ? 28000 : goal === 'rally' ? 15000 : 25000,
    },
    alignment: {
      camberFront: mid(bands.camberFront, 2),
      camberRear: mid(bands.camberRear, 2),
      upperCamberFront: mid(bands.camberFront, 2) * 0.5,
      upperCamberRear: mid(bands.camberRear, 2) * 0.5,
      upperCasterFront: mid(bands.casterFront, 2),
      toeTrimFront: 0,
      toeTrimRear: 0,
      toeAdjustFront: mid(bands.toeAdjustFront, 2),
      toeAdjustRear: mid(bands.toeAdjustRear, 2),
      brakeBiasFrontPct: mid(bands.brakeBiasFrontPct),
      brakeForcePct: mid(bands.brakeForcePct),
      ffbMultiplierPct: 100,
    },
    differentials: {
      hasRaceDiff: hasRaceDiffDefault,
      centerTorqueSplitPct: centerTorqueSplit,
      centerPowerLockPct: goal === 'drag' ? 40 : goal === 'rally' ? 35 : 25,
      centerCoastLockPct: goal === 'rally' ? 12 : 4,
      centerPreloadNm: goal === 'drag' ? 45 : 25,
      frontFinalDrive: finalDrive,
      frontPowerLockPct: goal === 'drag' ? 35 : goal === 'rally' ? 30 : 25,
      frontCoastLockPct: goal === 'rally' ? 10 : 4,
      frontPreloadNm: goal === 'drag' ? 120 : 100,
      rearFinalDrive: finalDrive,
      rearPowerLockPct: goal === 'drift' ? 85 : goal === 'drag' ? 50 : 25,
      rearCoastLockPct: goal === 'drift' ? 75 : 25,
      rearPreloadNm: goal === 'drift' ? 180 : 100,
    },
    engine: {
      targetAfr,
      fuelGrade: isBoosted || goal === 'track' || goal === 'drag' ? 'premium_93' : 'regular_87',
      ignitionTimingDeg: isDiesel ? 14 : isBoosted ? 16 : 26,
      boostOverride: isBoosted,
      boostControlMode: 'per_gear',
      boostByGear,
      boostByRpm,
      boostCutBar: isBoosted ? Number((baseBoost + 0.45).toFixed(2)) : 0,
      wastegatePsi: isBoosted ? Number((baseBoost * 14.5038).toFixed(1)) : 0,
      turboTargetRpm: isBoosted ? 20000 : 0,
      rpmLimit: redlineRpm,
      rpmCutTime: goal === 'drag' ? 0.04 : 0.05,
      decelMode: goal === 'rally' || goal === 'drift' ? 'custom' : 'stock',
      decelExtraFuelPct: goal === 'drift' || goal === 'rally' ? 22 : isBoosted ? 12 : 6,
      decelCutDelay: goal === 'rally' ? 0.35 : 0.5,
      decelKeepFueling: false,
      decelSparkRetard: goal === 'rally' ? -18 : -10,
      afterfireInstantAmt: goal === 'rally' ? 4.5 : goal === 'drift' ? 3.8 : 3.6,
      afterfireSustainedAmt: goal === 'rally' ? 2.2 : 0.9,
      afterfireTime: goal === 'rally' ? 2.4 : 1.8,
      afterfireVolume: goal === 'rally' ? 1.4 : 0.9,
      afterfireShiftVolume: goal === 'rally' ? 3.2 : 2.7,
      afterfireSustainedVolume: goal === 'rally' ? 1.2 : 0.7,
      maxAntiLagPower: goal === 'drag' && isBoosted ? 0.72 : goal === 'rally' && isBoosted ? 0.58 : 0.25,
      exhaustMetallicDb: 0,
      exhaustResonanceDb: 0,
      exhaustTimbreDb: 0,
      n2oEnabled: false,
      n2oMinGear: 2,
      n2oBottleLiters: 15,
      n2oMinRpm: 2000,
    },
    transmission: {
      type: transType,
      gearCount,
      finalDrive,
      reverseRatio: 3.0,
      tireCircumferenceM,
      redlineRpm,
      shiftRpm,
      cruiseSpeedKmh,
      cargoWeightTons,
      gearRatios: baseRatios,
      heavyTruck: {
        rangeMode: 'low',
        splitterMode: 'low',
        rangeRatio: 3.15,
        splitterRatio: 1.24,
        crawlerRatio: 14.4,
        useCrawler: transType === 'heavy_truck',
      },
    },
  };
}

export const SAMPLE_PC_CONFIG = {
  format: 2,
  model: 'sunburst',
  parts: {
    sunburst_engine: 'sunburst_engine_2.0',
    sunburst_intake: 'sunburst_turbo_stage3',
    sunburst_transmission: 'sunburst_transmission_6M_race',
  },
  vars: {
    $spring_F: 72000,
    $spring_R: 68000,
    $damp_bump_F: 5200,
    $damp_bump_R: 4900,
    $damp_rebound_F: 8900,
    $damp_rebound_R: 8100,
    $springheight_F: 0.015,
    $springheight_R: 0.01,
    $tirepressure_F: 19.8,
    $tirepressure_R: 30.0,
    $camber_FR: -2.6,
    $camber_RR: -1.8,
    $caster_FR: 2.8,
    $toe_FR: -0.25,
    $toe_RR: 0.2,
    $brakestrength: 1.04,
    $wastegate_start: 23.5,
    $finaldrive_F: 3.92,
    $gear_1: 3.45,
    $gear_2: 2.28,
    $gear_3: 1.62,
    $gear_4: 1.24,
    $gear_5: 0.98,
    $gear_6: 0.81,
    $revLimiterRPM: 7600,
    $revLimiterCutTime: 0.06,
  },
};

export const PYTHON_UDP_BRIDGE_SCRIPT = `#!/usr/bin/env python3
"""
beamng_udp_bridge.py
Membaca paket OutGauge UDP dari BeamNG.drive (default port 4444)
dan meneruskannya ke WebSocket lokal (ws://localhost:8765)
untuk BeamNG RLS Mechanic Companion (100% offline/lokal).

Instalasi:
    pip install websockets

Cara menjalankan:
    python beamng_udp_bridge.py
"""

import asyncio
import json
import socket
import struct
import time

try:
    import websockets
except ImportError:
    raise SystemExit("Package 'websockets' belum terpasang. Jalankan: pip install websockets")

UDP_IP = "127.0.0.1"
UDP_PORT = 4444
WS_HOST = "127.0.0.1"
WS_PORT = 8765

# Format struct OutGauge BeamNG (96 byte, little-endian)
# I time, 4s car, H flags, B gear, B plid, f speed, f rpm, f turbo,
# f engTemp, f fuel, f oilPressure, f oilTemp, I dashLights, I showLights,
# f throttle, f brake, f clutch, 16s display1, 16s display2, i id
OUTGAUGE_FMT = "<I4sHBBfffffffIIfff16s16si"
OUTGAUGE_SIZE = struct.calcsize(OUTGAUGE_FMT)

CLIENTS = set()


def parse_outgauge(data: bytes) -> dict:
    if len(data) < 92:
        return {}
    unpacked = struct.unpack(OUTGAUGE_FMT, data[:OUTGAUGE_SIZE])
    raw_gear = unpacked[3]  # 0=R, 1=N, 2=1st, 3=2nd, ...
    if raw_gear == 0:
        gear = -1
        gear_label = "R"
    elif raw_gear == 1:
        gear = 0
        gear_label = "N"
    else:
        gear = raw_gear - 1
        gear_label = str(gear)

    speed_ms = unpacked[5]
    return {
        "speedKmh": round(speed_ms * 3.6, 1),
        "rpm": round(unpacked[6], 0),
        "maxRpm": 8000,
        "boostBar": round(unpacked[7], 2),
        "engineTempC": round(unpacked[8], 1),
        "fuelPct": round(max(0.0, min(1.0, unpacked[9])) * 100.0, 1),
        "oilTempC": round(unpacked[11], 1),
        "throttle": round(max(0.0, min(1.0, unpacked[14])), 3),
        "brake": round(max(0.0, min(1.0, unpacked[15])), 3),
        "clutch": round(max(0.0, min(1.0, unpacked[16])), 3),
        "gear": gear,
        "gearLabel": gear_label,
        "timestamp": int(time.time() * 1000),
    }


async def ws_handler(websocket):
    CLIENTS.add(websocket)
    print(f"[WS] Browser terhubung ({len(CLIENTS)} aktif)")
    try:
        async for _ in websocket:
            pass
    finally:
        CLIENTS.discard(websocket)
        print(f"[WS] Browser terputus ({len(CLIENTS)} aktif)")


async def udp_loop():
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    sock.bind((UDP_IP, UDP_PORT))
    sock.setblocking(False)
    loop = asyncio.get_running_loop()
    print(f"[UDP] Mendengarkan OutGauge BeamNG di {UDP_IP}:{UDP_PORT}...")

    while True:
        try:
            data = await loop.sock_recv(sock, 256)
            packet = parse_outgauge(data)
            if packet and CLIENTS:
                msg = json.dumps(packet)
                await asyncio.gather(
                    *(client.send(msg) for client in list(CLIENTS)),
                    return_exceptions=True,
                )
        except Exception:
            await asyncio.sleep(0.01)


async def main():
    print(f"[WS] Menyalakan WebSocket bridge di ws://{WS_HOST}:{WS_PORT}")
    async with websockets.serve(ws_handler, WS_HOST, WS_PORT):
        await udp_loop()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        print("\\nBridge dihentikan.")
`;
