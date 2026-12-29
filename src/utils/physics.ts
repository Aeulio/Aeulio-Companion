import {
  GearCalcRow,
  GearCount,
  TransmissionTune,
} from '../types/tuning';

export const KMH_TO_MPH = 0.621371;
export const BAR_TO_PSI = 14.5038;

/**
 * Menghitung kecepatan maksimal (km/h) pada RPM tertentu menggunakan rumus fisika rotasi:
 * Speed (km/h) = (RPM × Tire_Circumference_m × 60) / (Gear_Ratio × Final_Drive × 1000)
 */
export function calcMaxSpeedKmh(
  rpm: number,
  tireCircumferenceM: number,
  gearRatio: number,
  finalDrive: number
): number {
  const denom = gearRatio * finalDrive * 1000;
  if (denom <= 0 || rpm <= 0 || tireCircumferenceM <= 0) return 0;
  return (rpm * tireCircumferenceM * 60) / denom;
}

/**
 * Menghitung RPM mesin pada kecepatan tertentu (km/h)
 */
export function calcRpmAtSpeed(
  speedKmh: number,
  tireCircumferenceM: number,
  gearRatio: number,
  finalDrive: number
): number {
  if (tireCircumferenceM <= 0 || speedKmh <= 0) return 0;
  return (speedKmh * gearRatio * finalDrive * 1000) / (tireCircumferenceM * 60);
}

/**
 * Menghitung keliling ban (m) dari ukuran metrik ban (mis. 245/40R18)
 */
export function calcTireCircumferenceFromSpec(
  widthMm: number,
  aspectPct: number,
  rimInches: number
): number {
  const sidewallMm = widthMm * (aspectPct / 100);
  const rimMm = rimInches * 25.4;
  const diameterM = (rimMm + sidewallMm * 2) / 1000;
  return Number((Math.PI * diameterM).toFixed(3));
}

/**
 * Menghitung RPM setelah upshift dari gigi i ke gigi berikutnya (i+1)
 */
export function calcUpshiftRpmDrop(
  shiftRpm: number,
  currentRatio: number,
  nextRatio: number
): { landingRpm: number; rpmDelta: number } {
  if (currentRatio <= 0 || nextRatio <= 0 || shiftRpm <= 0) {
    return { landingRpm: 0, rpmDelta: 0 };
  }
  const landingRpm = Math.round(shiftRpm * (nextRatio / currentRatio));
  return {
    landingRpm,
    rpmDelta: Math.max(0, Math.round(shiftRpm - landingRpm)),
  };
}

/**
 * Membuat deret rasio gigi geometris untuk transmisi 2–18 speed
 */
export function scaleGearRatios(
  gearCount: GearCount,
  profile: 'sport' | 'drag' | 'cargo' = 'sport'
): number[] {
  if (gearCount === 2) {
    return profile === 'drag' ? [1.82, 1.0] : [2.45, 1.05];
  }
  const firstGear =
    profile === 'drag' ? 2.92 : profile === 'cargo' ? 4.35 : 3.45;
  const topGear =
    profile === 'drag' ? 0.92 : profile === 'cargo' ? 0.72 : 0.78;
  const stepRatio = Math.pow(topGear / firstGear, 1 / (gearCount - 1));

  return Array.from({ length: gearCount }, (_, idx) => {
    const raw = firstGear * Math.pow(stepRatio, idx);
    return Number(raw.toFixed(2));
  });
}

/**
 * Membuat rasio transmisi Heavy Truck (10, 12, 14, 18 speed)
 * menyerupai pola Eaton Fuller / gearbox Eropa (step rapat di atas)
 */
export function buildHeavyTruckRatios(gearCount: GearCount): number[] {
  const firstGear =
    gearCount >= 18 ? 14.4 : gearCount >= 14 ? 13.8 : gearCount >= 12 ? 12.9 : 11.4;
  const topGear = gearCount >= 14 ? 0.73 : 0.78;
  const stepRatio = Math.pow(topGear / firstGear, 1 / Math.max(1, gearCount - 1));

  return Array.from({ length: gearCount }, (_, idx) => {
    const val = firstGear * Math.pow(stepRatio, idx);
    return Number(val.toFixed(2));
  });
}

/**
 * Menyesuaikan array rasio gigi ketika user mengubah jumlah gigi
 */
export function resizeGearRatios(
  existing: number[],
  targetCount: GearCount,
  isHeavyTruck: boolean
): number[] {
  if (existing.length === targetCount) return [...existing];
  if (isHeavyTruck && targetCount >= 10) {
    return buildHeavyTruckRatios(targetCount);
  }
  if (targetCount < existing.length) {
    const first = existing[0] ?? 3.4;
    const last = existing[existing.length - 1] ?? 0.8;
    const step = Math.pow(last / first, 1 / Math.max(1, targetCount - 1));
    return Array.from({ length: targetCount }, (_, i) =>
      Number((first * Math.pow(step, i)).toFixed(2))
    );
  }
  const first = existing[0] ?? 3.5;
  const last = Math.min(existing[existing.length - 1] ?? 0.82, 0.85);
  const step = Math.pow(last / first, 1 / Math.max(1, targetCount - 1));
  return Array.from({ length: targetCount }, (_, i) =>
    Number((first * Math.pow(step, i)).toFixed(2))
  );
}

/**
 * Menghasilkan multiplier efektif untuk mode Heavy Truck Range / Splitter.
 * Untuk kesederhanaan akurat, rasio yang disimpan di tabel dianggap rasio absolut gear,
 * sementara toggle Range Low/High & Splitter Low/High memperlihatkan skenario operasional aktif.
 */
export function getHeavyTruckGearFactor(
  trans: TransmissionTune,
  isCrawler: boolean
): number {
  if (trans.type !== 'heavy_truck' || isCrawler) return 1;
  let factor = 1;
  // Jika user menguji gigi tinggi di Range Low / Splitter, beri indikasi rasio nyata
  if (trans.heavyTruck.rangeMode === 'low') {
    factor *= 1.0;
  } else {
    factor *= 0.86; // High range overdrive shift preview
  }
  if (trans.heavyTruck.splitterMode === 'high') {
    factor *= 0.92;
  }
  return factor;
}

/**
 * Membangun tabel kalkulasi kecepatan maksimal & RPM drop per gigi
 */
export function buildGearTable(trans: TransmissionTune): GearCalcRow[] {
  const rows: GearCalcRow[] = [];
  const factor = getHeavyTruckGearFactor(trans, false);

  if (trans.type === 'heavy_truck' && trans.heavyTruck.useCrawler) {
    const crawlerRatio = Math.max(1, trans.heavyTruck.crawlerRatio);
    const maxKmh = calcMaxSpeedKmh(
      trans.redlineRpm,
      trans.tireCircumferenceM,
      crawlerRatio,
      trans.finalDrive
    );
    const firstRatio = (trans.gearRatios[0] ?? 10) * factor;
    const drop = calcUpshiftRpmDrop(trans.shiftRpm, crawlerRatio, firstRatio);
    rows.push({
      gearLabel: 'C',
      gearNumber: 0,
      isCrawler: true,
      ratio: crawlerRatio,
      effectiveRatio: crawlerRatio,
      maxSpeedKmh: Number(maxKmh.toFixed(1)),
      maxSpeedMph: Number((maxKmh * KMH_TO_MPH).toFixed(1)),
      upshiftDropRpm: drop.landingRpm,
      rpmDelta: drop.rpmDelta,
      wheelSpeedAtCruiseKmh: Number(maxKmh.toFixed(1)),
    });
  }

  for (let i = 0; i < trans.gearCount; i++) {
    const baseRatio = Math.max(0.1, trans.gearRatios[i] ?? 1);
    const effRatio = Number((baseRatio * factor).toFixed(2));
    const maxKmh = calcMaxSpeedKmh(
      trans.redlineRpm,
      trans.tireCircumferenceM,
      effRatio,
      trans.finalDrive
    );
    const nextRatio =
      i < trans.gearCount - 1
        ? Math.max(0.1, (trans.gearRatios[i + 1] ?? 0.8) * factor)
        : null;
    const drop = nextRatio
      ? calcUpshiftRpmDrop(trans.shiftRpm, effRatio, nextRatio)
      : null;

    rows.push({
      gearLabel: String(i + 1),
      gearNumber: i + 1,
      ratio: baseRatio,
      effectiveRatio: effRatio,
      maxSpeedKmh: Number(maxKmh.toFixed(1)),
      maxSpeedMph: Number((maxKmh * KMH_TO_MPH).toFixed(1)),
      upshiftDropRpm: drop ? drop.landingRpm : null,
      rpmDelta: drop ? drop.rpmDelta : null,
    });
  }

  return rows;
}
