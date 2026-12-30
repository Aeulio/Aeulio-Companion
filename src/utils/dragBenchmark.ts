import {
  DragLabState,
  DragTimeMetrics,
  MechanicAdvice,
  TuningState,
  VehicleSetup,
} from '../types/tuning';
import { buildGearTable } from './physics';

export const QUARTER_MILE_M = 402.336;
export const SIXTY_FT_M = 18.288;

export function createDefaultDragLab(): DragLabState {
  return {
    baseline: {
      quarterMileSec: 10.65,
      trapSpeedKmh: 214,
      sixtyFtSec: 1.76,
      eighthMileSec: 6.82,
      eighthSpeedKmh: 168,
      threeThirtyFtSec: 4.45,
      thousandFtSec: 8.89,
      reactionTimeSec: 0.35,
      zeroToHundredSec: 0,
      notes: 'Initial baseline before tuning (default)',
    },
    runs: [],
    activeRunId: null,
    compareMode: 'estimated',
  };
}

export function createBlankDragLab(): DragLabState {
  return {
    baseline: {
      quarterMileSec: 0,
      trapSpeedKmh: 0,
      sixtyFtSec: 0,
      eighthMileSec: 0,
      eighthSpeedKmh: 0,
      threeThirtyFtSec: 0,
      thousandFtSec: 0,
      reactionTimeSec: 0,
      zeroToHundredSec: 0,
      notes: '',
    },
    runs: [],
    activeRunId: null,
    compareMode: 'estimated',
  };
}

export interface DragEstimateResult {
  metrics: DragTimeMetrics;
  deltaQuarterSec: number; // negative = faster!
  deltaSixtyFtSec: number; // negative = faster!
  deltaZeroHundredSec: number; // negative = faster!
  deltaTrapKmh: number; // positive = faster!
  tractionScore: number; // 0..100
  launchScore: number; // 0..100
  shiftScore: number; // 0..100
  reasons: string[];
}

/**
 * Menghitung estimasi performa 1/4 mile "After Setup" secara offline
 * berdasarkan baseline user + kualitas tuning saat ini (traksi, suspensi, alignment,
 * boost-by-gear, wastegate/anti-lag, & rasio gigi).
 */
export function estimateDragAfterMetrics(
  baseline: DragTimeMetrics,
  setup: VehicleSetup,
  tune: TuningState,
  adviceList: MechanicAdvice[],
  lang: 'en' | 'id' = 'id'
): DragEstimateResult {
  const en = lang === 'en';
  const { suspension: sus, alignment: aln, engine: eng, transmission: tr } = tune;
  const reasons: string[] = [];

  // 1. Skor traksi ban (tekanan ban & kelurusan camber)
  let traction = 74;
  if (setup.drivetrain === 'awd' || setup.drivetrain === '4wd') {
    const pDiff = Math.abs(sus.tirePressureFront - sus.tirePressureRear);
    const label = setup.drivetrain === '4wd' ? '4WD (4H)' : 'AWD';
    if (pDiff <= 3.5 && sus.tirePressureFront >= 21 && sus.tirePressureFront <= 25 && sus.tirePressureRear >= 19 && sus.tirePressureRear <= 23) {
      traction += 16;
      reasons.push(
        en
          ? `Balanced ${label} tire pressure → straighter launch with less slip`
          : `Tekanan ban ${label} seimbang → launch lebih lurus & minim slip`
      );
    } else if (pDiff >= 7) {
      traction -= 18;
      reasons.push(
        en
          ? `Front/rear PSI split too wide → costs grip and stresses the ${setup.drivetrain === '4wd' ? 'transfer case' : 'center diff'}`
          : `Tekanan ban depan-belakang terlalu timpang → bikin loss traksi & ${setup.drivetrain === '4wd' ? 'transfer case' : 'center diff'} stres`
      );
    }
  } else if (setup.drivetrain === 'rwd') {
    if (sus.tirePressureRear >= 14 && sus.tirePressureRear <= 19) {
      traction += 15;
      reasons.push(
        en
          ? 'Lower rear tire pressure → stronger launch bite'
          : 'Tekanan ban belakang rendah → bite aspal lebih kuat saat start'
      );
    } else if (sus.tirePressureRear > 28) {
      traction -= 14;
      reasons.push(
        en
          ? 'Rear tires too hard → prone to 60ft wheelspin'
          : 'Ban belakang terlalu keras → gampang wheelspin di 60ft'
      );
    }
  } else {
    if (sus.tirePressureFront >= 16 && sus.tirePressureFront <= 21) {
      traction += 14;
      reasons.push(
        en
          ? 'Ideal front tire pressure for FWD launch grip'
          : 'Tekanan ban depan ideal untuk traksi launch FWD'
      );
    } else if (sus.tirePressureFront > 29) {
      traction -= 12;
      reasons.push(
        en
          ? 'Front tires too hard for a FWD launch'
          : 'Ban depan terlalu keras untuk start FWD'
      );
    }
  }

  // Camber lurus = tapak ban maksimal di trek lurus
  const avgAbsCamber = (Math.abs(aln.camberFront) + Math.abs(aln.camberRear)) / 2;
  if (avgAbsCamber <= 0.65) {
    traction += 7;
  } else if (avgAbsCamber >= 2.2) {
    traction -= 10;
    reasons.push(
      en
        ? 'Excess negative camber → smaller straight-line contact patch'
        : 'Camber terlalu miring negatif → tapak ban lurus berkurang'
    );
  }

  // 2. Skor transfer bobot suspensi (launch score)
  let launch = 72;
  if (sus.springRear >= sus.springFront * 1.1) {
    launch += 10;
    reasons.push(
      en
        ? 'Firmer rear springs → cleaner weight transfer on launch'
        : 'Spring belakang lebih kokoh → transfer bobot saat start mantap'
    );
  } else if (sus.springFront > sus.springRear * 1.25) {
    launch -= 9;
  }
  if (sus.reboundFront <= 6800 && sus.reboundRear >= 7200) {
    launch += 9;
  }
  if (setup.aspiration === 'turbo' || setup.aspiration === 'diesel') {
    if (eng.maxAntiLagPower >= 0.45 && eng.maxAntiLagPower <= 0.85) {
      launch += 10;
      reasons.push(
        en
          ? 'Anti-lag active → full boost builds faster off the line'
          : 'Anti-lag aktif → boost cepat penuh sejak lepas garis start'
      );
    } else if (eng.maxAntiLagPower < 0.15) {
      launch -= 5;
    }
  }

  // 3. Skor rasio gigi & drop RPM (shift score)
  const gearTable = buildGearTable(tr);
  let maxDropPct = 0;
  for (const row of gearTable) {
    if (row.rpmDelta !== null && tr.shiftRpm > 0) {
      maxDropPct = Math.max(maxDropPct, row.rpmDelta / tr.shiftRpm);
    }
  }
  let shift = 82;
  if (maxDropPct <= 0.28) {
    shift += 13;
    reasons.push(
      en
        ? 'Tight gear spacing → keeps RPM inside peak power'
        : 'Jarak antar gigi rapat → jarum RPM tetap di puncak tenaga'
    );
  } else if (maxDropPct >= 0.42) {
    shift -= 18;
    reasons.push(
      en
        ? 'Wide upshift RPM drop → power falls off between gears'
        : 'Drop RPM upshift kejauhan → tenaga sempat bolong di perpindahan gigi'
    );
  }
  if (eng.rpmCutTime <= 0.05) {
    shift += 5;
  }

  // Penalty dari peringatan kritis Teman Mekanik
  const critCount = adviceList.filter((a) => a.severity === 'critical').length;
  const warnCount = adviceList.filter((a) => a.severity === 'warning').length;
  const safetyPenalty = critCount * 0.18 + warnCount * 0.05;

  const tractionScore = Math.max(20, Math.min(100, Math.round(traction)));
  const launchScore = Math.max(20, Math.min(100, Math.round(launch)));
  const shiftScore = Math.max(20, Math.min(100, Math.round(shift)));

  // Faktor boost & AFR bonus untuk trap speed
  const isBoosted =
    setup.aspiration === 'turbo' ||
    setup.aspiration === 'supercharged' ||
    (setup.aspiration === 'diesel' && setup.dieselHasTurbo !== false);
  const peakBoost =
    isBoosted && eng.boostByGear.length > 0 ? Math.max(...eng.boostByGear) : 0;
  const afrGood =
    setup.aspiration === 'ev' ||
    (setup.aspiration === 'diesel'
      ? eng.targetAfr >= 15.5 && eng.targetAfr <= 19.5
      : isBoosted
        ? eng.targetAfr >= 11.0 && eng.targetAfr <= 12.1
        : eng.targetAfr >= 12.4 && eng.targetAfr <= 13.2);

  // Hitung delta dari rata-rata skor terhadap baseline netral (75)
  const tractionDelta = (tractionScore - 75) / 100; // -0.55..+0.25
  const launchDelta = (launchScore - 75) / 100;
  const shiftDelta = (shiftScore - 75) / 100;

  const deltaSixtyFt = Number(
    (-(tractionDelta * 0.28 + launchDelta * 0.22) + safetyPenalty * 0.22).toFixed(3)
  );
  const deltaZeroHundred = Number(
    (-(tractionDelta * 0.48 + launchDelta * 0.34 + shiftDelta * 0.18) + safetyPenalty * 0.35).toFixed(2)
  );
  const deltaQuarter = Number(
    (
      -(tractionDelta * 0.72 + launchDelta * 0.48 + shiftDelta * 0.65) -
      (afrGood ? 0.12 : -0.15) -
      Math.max(0, (peakBoost - 1.2) * 0.18) +
      safetyPenalty
    ).toFixed(3)
  );
  const deltaTrap = Number(
    (
      shiftDelta * 14 +
      (afrGood ? 4.5 : -4) +
      Math.max(0, (peakBoost - 1.2) * 9.5) -
      critCount * 6.5
    ).toFixed(1)
  );

  const hasEt = baseline.quarterMileSec > 0;
  const hasTrap = baseline.trapSpeedKmh > 0;
  const hasSixty = baseline.sixtyFtSec > 0;
  const hasZeroHundred = baseline.zeroToHundredSec > 0;
  const baseEighthEt = baseline.eighthMileSec ?? 0;
  const baseEighthSpd = baseline.eighthSpeedKmh ?? 0;
  const baseThreeThirty = baseline.threeThirtyFtSec ?? 0;
  const baseThousand = baseline.thousandFtSec ?? 0;
  const baseRt = baseline.reactionTimeSec ?? 0;

  const metrics: DragTimeMetrics = {
    quarterMileSec: hasEt
      ? Number(Math.max(0.5, baseline.quarterMileSec + deltaQuarter).toFixed(3))
      : 0,
    trapSpeedKmh: hasTrap
      ? Number(Math.max(0, baseline.trapSpeedKmh + deltaTrap).toFixed(1))
      : 0,
    sixtyFtSec: hasSixty
      ? Number(Math.max(0.1, baseline.sixtyFtSec + deltaSixtyFt).toFixed(3))
      : 0,
    eighthMileSec:
      baseEighthEt > 0
        ? Number(Math.max(0.1, baseEighthEt + deltaQuarter * 0.64).toFixed(3))
        : 0,
    eighthSpeedKmh:
      baseEighthSpd > 0
        ? Number(Math.max(0, baseEighthSpd + deltaTrap * 0.8).toFixed(1))
        : 0,
    threeThirtyFtSec:
      baseThreeThirty > 0
        ? Number(Math.max(0.1, baseThreeThirty + deltaQuarter * 0.41).toFixed(3))
        : 0,
    thousandFtSec:
      baseThousand > 0
        ? Number(Math.max(0.1, baseThousand + deltaQuarter * 0.84).toFixed(3))
        : 0,
    reactionTimeSec: baseRt > 0 ? baseRt : 0,
    zeroToHundredSec: hasZeroHundred
      ? Number(Math.max(0.1, baseline.zeroToHundredSec + deltaZeroHundred).toFixed(2))
      : 0,
  };

  return {
    metrics,
    deltaQuarterSec: hasEt
      ? Number((metrics.quarterMileSec - baseline.quarterMileSec).toFixed(3))
      : 0,
    deltaSixtyFtSec: hasSixty
      ? Number((metrics.sixtyFtSec - baseline.sixtyFtSec).toFixed(3))
      : 0,
    deltaZeroHundredSec: hasZeroHundred
      ? Number((metrics.zeroToHundredSec - baseline.zeroToHundredSec).toFixed(2))
      : 0,
    deltaTrapKmh: hasTrap
      ? Number((metrics.trapSpeedKmh - baseline.trapSpeedKmh).toFixed(1))
      : 0,
    tractionScore,
    launchScore,
    shiftScore,
    reasons: reasons.slice(0, 4),
  };
}

/**
 * Model kinematika jarak (0..402.336m) & kecepatan (km/h) pada waktu t (detik)
 * agar animasi balap Before vs After dan grafik akselerasi terasa realistis
 * dan melewati titik 60ft dan finish 1/4 mile tepat pada waktunya!
 */
export function sampleDragRunAtTime(
  metrics: DragTimeMetrics,
  tSec: number
): { distanceM: number; speedKmh: number; finished: boolean; progress: number } {
  if (metrics.quarterMileSec <= 0) {
    return {
      distanceM: 0,
      speedKmh: 0,
      finished: true,
      progress: 1,
    };
  }
  const et = Math.max(0.5, metrics.quarterMileSec);
  const clampedT = Math.max(0, Math.min(et, tSec));
  const u = clampedT / et; // 0..1

  // Eksponen kurva jarak disesuaikan agar t = sixtyFtSec mendekati 18.288m
  let exp = 1.78;
  if (metrics.sixtyFtSec > 0) {
    const sixtyRatio = Math.max(0.08, Math.min(0.32, metrics.sixtyFtSec / et));
    const targetFrac = SIXTY_FT_M / QUARTER_MILE_M; // ~0.04545
    const rawExp = Math.log(targetFrac) / Math.log(sixtyRatio);
    exp = Math.max(1.45, Math.min(2.15, rawExp));
  }

  const distanceM = QUARTER_MILE_M * Math.pow(u, exp);
  // Kurva kecepatan eksponensial menuju trapSpeedKmh
  const trap = Math.max(0, metrics.trapSpeedKmh);
  const speedKmh = trap * (1 - Math.pow(1 - u, 2.35));

  return {
    distanceM,
    speedKmh: clampedT >= et ? trap : speedKmh,
    finished: tSec >= et,
    progress: u,
  };
}

/**
 * Menghitung array titik (t, distanceM, speedKmh) untuk grafik SVG perbandingan.
 */
export function buildAccelerationCurve(
  metrics: DragTimeMetrics,
  samples = 36
): { t: number; distanceM: number; speedKmh: number }[] {
  const pts: { t: number; distanceM: number; speedKmh: number }[] = [];
  const et = Math.max(0, metrics.quarterMileSec);
  for (let i = 0; i <= samples; i++) {
    const t = (et * i) / samples;
    const s = sampleDragRunAtTime(metrics, t);
    pts.push({ t: Number(t.toFixed(2)), distanceM: s.distanceM, speedKmh: s.speedKmh });
  }
  return pts;
}

/**
 * Fisika pegas teredam sederhana untuk animasi "Test Bump" coilover di tab Suspensi.
 * Mengembalikan simpangan vertikal (mm, -45..+45) pada waktu t detik.
 */
export function sampleCoiloverBounce(
  tSec: number,
  springRateNm: number,
  bumpDamping: number,
  reboundDamping: number,
  cornerMassKg = 340
): number {
  const k = Math.max(10000, springRateNm);
  const c = Math.max(1000, (bumpDamping + reboundDamping) / 2);
  const wn = Math.sqrt(k / cornerMassKg);
  const zeta = c / (2 * Math.sqrt(k * cornerMassKg));
  const A = 38; // mm initial bump impulse

  if (zeta < 1) {
    const wd = wn * Math.sqrt(1 - zeta * zeta);
    return A * Math.exp(-zeta * wn * tSec) * Math.cos(wd * tSec);
  }
  return A * Math.exp(-wn * tSec) * (1 + wn * tSec);
}
