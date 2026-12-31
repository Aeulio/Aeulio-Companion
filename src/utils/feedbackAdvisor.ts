import { getGoalTargetBands } from '../data/presets';
import {
  applyVehicleLimitsToBands,
  clampTuningPatchToLimits,
  getVehicleLimits,
} from '../data/vehicleLimits';
import {
  CustomOptimizationBands,
  DragTimeMetrics,
  GoalBaselineData,
  OptimizationState,
  PartialTuningPatch,
  TelemetrySessionSummary,
  TuningState,
  VehicleSetup,
} from '../types/tuning';
import { buildGearTable } from './physics';

export interface FeedbackChangePreview {
  label: string;
  fromText: string;
  toText: string;
}

export interface AdvisorContext {
  dragBaseline?: DragTimeMetrics;
  goalBaseline?: GoalBaselineData;
  optimizationRequested?: boolean;
  telemetrySession?: TelemetrySessionSummary;
}

export interface FeedbackRecommendation {
  id: string;
  query: string;
  matchedTopics: string[];
  reply: string;
  crossCheckNotes?: string[];
  changes: FeedbackChangePreview[];
  patch?: PartialTuningPatch;
  unlockOptimization?: OptimizationState;
  armTelemetryWatch?: boolean;
  suggestedTab?: 'telemetry' | 'suspension' | 'alignment' | 'engine' | 'transmission' | 'drag_lab';
  createdAt: number;
}

type FeedbackLang = 'en' | 'id';

export const QUICK_FEEDBACK_PROMPTS = [
  'Optimalin dong, mau ngejar 8.5 detik',
  'Mobil terlalu limbung, mau lebih satset pas belok',
  'Ban gampang selip pas launch / start',
  'Turbo lag parah, mau lebih responsif',
];

export function getQuickFeedbackPrompts(goal: VehicleSetup['goal'], lang: FeedbackLang = 'id'): string[] {
  if (lang === 'en') {
    switch (goal) {
      case 'track':
        return [
          'Optimize for faster cornering & lap time',
          'Too much body roll in corners',
          'Brakes lock up on late braking',
        ];
      case 'rally':
        return [
          'Optimize for bumpy gravel stages',
          'Suspension feels harsh and bouncy',
          'Too low, bottoms out on rocks',
        ];
      case 'drift':
        return [
          'Optimize for smooth drift angle',
          'Hard to kick the rear out',
          'Turbo lag feels slow',
        ];
      case 'daily_cargo':
        return [
          'Optimize for heavy cargo hauling',
          'Struggles uphill with cargo',
          'Rear sags and sways when loaded',
        ];
      case 'drag':
      default:
        return [
          'Optimize for an 8.5s 1/4 mile',
          'Wheelspin on launch',
          'Turbo lag feels slow',
        ];
    }
  }
  switch (goal) {
    case 'track':
      return [
        'Optimalin setup buat lap time lebih kenceng',
        'Mobil terlalu limbung, mau lebih satset pas belok',
        'Rem gampang ngunci pas late braking',
      ];
    case 'rally':
      return [
        'Optimalin setup buat stage gravel & loncatan',
        'Suspensi kerasa keras banget & mental-mental',
        'Mobil terlalu ceper, sering mentok batu',
      ];
    case 'drift':
      return [
        'Optimalin setup buat sudut drift stabil',
        'Pantat kurang bebas pas mau masuk drift',
        'Turbo lag parah, mau lebih responsif',
      ];
    case 'daily_cargo':
      return [
        'Optimalin setup buat nanjak bawa kargo berat',
        'Gigi 1 berat banget pas start nanjak bawa kargo',
        'Belakang ambles & limbung bawa muatan',
      ];
    case 'drag':
    default:
      return [
        'Optimalin dong, mau ngejar 8.5 detik',
        'Ban gampang selip pas launch / start',
        'Turbo lag parah, mau lebih responsif',
      ];
  }
}

function fmt(val: number, decimals = 0, lang: FeedbackLang = 'id'): string {
  return val.toLocaleString(lang === 'en' ? 'en-US' : 'id-ID', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

function roundTo(val: number, step: number): number {
  return Math.round(val / step) * step;
}

function extractTargetQuarterMileSec(q: string): number | undefined {
  // Ignore 60ft / 330ft / 1000ft references so we don't confuse 1.318s 60ft with 1/4 mile ET
  const cleaned = q
    .replace(/\b(60|330|1000)\s*ft\b/gi, ' ')
    .replace(/\b0\s*-\s*100\b/gi, ' ');

  const unitPattern = /(\d{1,2}(?:\.\d{1,3})?)\s*(?:s|sec|secs|second|seconds|detik|dtk)\b/gi;
  let match: RegExpExecArray | null;
  while ((match = unitPattern.exec(cleaned)) !== null) {
    const n = Number(match[1]);
    if (Number.isFinite(n) && n >= 4.0 && n <= 25.0) {
      return Number(n.toFixed(3));
    }
  }

  const intentNumber = /(?:ngejar|kejar|target|tembus|break|run|ke)\s+(\d{1,2}(?:\.\d{1,3})?)\b/gi;
  while ((match = intentNumber.exec(cleaned)) !== null) {
    const n = Number(match[1]);
    if (Number.isFinite(n) && n >= 4.0 && n <= 25.0) {
      return Number(n.toFixed(3));
    }
  }
  return undefined;
}

function extractTargetSpeedKmh(q: string): number | undefined {
  const m = /(\d{3}(?:\.\d+)?)\s*(?:km\/h|kmh|kph)\b/i.exec(q);
  if (!m) return undefined;
  const n = Number(m[1]);
  if (Number.isFinite(n) && n >= 120 && n <= 550) {
    return Math.round(n);
  }
  return undefined;
}

function buildCustomBandsForTune(
  setup: VehicleSetup,
  targetTune: TuningState
): CustomOptimizationBands {
  const vehicleLimits = getVehicleLimits(setup.carName);
  const base = applyVehicleLimitsToBands(
    getGoalTargetBands(setup.goal, setup.drivetrain),
    vehicleLimits
  );
  const { suspension: sus, alignment: aln, engine: eng, differentials: diff } = targetTune;
  const isDiesel = setup.aspiration === 'diesel';
  const isBoosted =
    setup.aspiration === 'turbo' ||
    setup.aspiration === 'supercharged' ||
    (isDiesel && setup.dieselHasTurbo !== false);

  const springBand = (val: number, min: number, max: number) => ({
    idealMin: roundTo(clamp(val * 0.9, min, max), 1000),
    idealMax: roundTo(clamp(val * 1.1, min, max), 1000),
  });
  const dampBand = (val: number, min: number, max: number) => ({
    idealMin: roundTo(clamp(val * 0.88, min, max), 100),
    idealMax: roundTo(clamp(val * 1.12, min, max), 100),
  });
  const symBand = (val: number, halfSpan: number, min: number, max: number, digits = 2) => ({
    idealMin: Number(clamp(val - halfSpan, min, max).toFixed(digits)),
    idealMax: Number(clamp(val + halfSpan, min, max).toFixed(digits)),
  });

  const custom: CustomOptimizationBands = {
    springFront: springBand(sus.springFront, base.springFront.min, base.springFront.max),
    springRear: springBand(sus.springRear, base.springRear.min, base.springRear.max),
    bumpFront: dampBand(sus.bumpFront, base.bumpFront.min, base.bumpFront.max),
    bumpRear: dampBand(sus.bumpRear, base.bumpRear.min, base.bumpRear.max),
    reboundFront: dampBand(sus.reboundFront, base.reboundFront.min, base.reboundFront.max),
    reboundRear: dampBand(sus.reboundRear, base.reboundRear.min, base.reboundRear.max),
    heightFront: symBand(sus.heightFront, 0.02, base.heightFront.min, base.heightFront.max, 3),
    heightRear: symBand(sus.heightRear, 0.02, base.heightRear.min, base.heightRear.max, 3),
    tirePressureFront: symBand(sus.tirePressureFront, 1.5, base.tirePressureFront.min, base.tirePressureFront.max, 1),
    tirePressureRear: symBand(sus.tirePressureRear, 1.5, base.tirePressureRear.min, base.tirePressureRear.max, 1),
    camberFront: symBand(aln.camberFront, 0.4, base.camberFront.min, base.camberFront.max, 2),
    camberRear: symBand(aln.camberRear, 0.4, base.camberRear.min, base.camberRear.max, 2),
    casterFront: symBand(aln.upperCasterFront, 0.8, base.casterFront.min, base.casterFront.max, 2),
    toeAdjustFront: symBand(aln.toeAdjustFront, 0.15, base.toeAdjustFront.min, base.toeAdjustFront.max, 2),
    toeAdjustRear: symBand(aln.toeAdjustRear, 0.15, base.toeAdjustRear.min, base.toeAdjustRear.max, 2),
    brakeBiasFrontPct: symBand(aln.brakeBiasFrontPct, 4, base.brakeBiasFrontPct.min, base.brakeBiasFrontPct.max, 0),
    brakeForcePct: symBand(aln.brakeForcePct, 6, base.brakeForcePct.min, base.brakeForcePct.max, 0),
  };

  if (setup.aspiration !== 'ev') {
    custom.targetAfr = isDiesel
      ? symBand(eng.targetAfr, 1.2, 13, 24, 1)
      : isBoosted
        ? symBand(eng.targetAfr, 0.35, 9.5, 15.5, 2)
        : symBand(eng.targetAfr, 0.35, 9.5, 15.5, 2);
    custom.ignitionTimingDeg = symBand(eng.ignitionTimingDeg, 2.5, -5, 40, 1);
  }

  if (diff.hasRaceDiff) {
    if (setup.drivetrain === 'awd' || setup.drivetrain === '4wd') {
      custom.centerTorqueSplitPct = symBand(diff.centerTorqueSplitPct, 6, 0, 100, 0);
      custom.centerPowerLockPct = symBand(diff.centerPowerLockPct, 10, 0, 100, 0);
    }
    if (setup.drivetrain !== 'fwd') {
      custom.rearPowerLockPct = symBand(diff.rearPowerLockPct, 10, 0, 100, 0);
    }
  }

  return custom;
}

/**
 * Offline handling-feedback & cross-checked target optimizer supporting both English and Bahasa Indonesia queries.
 */
export function analyzeUserFeedback(
  rawQuery: string,
  setup: VehicleSetup,
  tune: TuningState,
  lang: FeedbackLang = 'id',
  context?: AdvisorContext
): FeedbackRecommendation {
  const en = lang === 'en';
  const query = rawQuery.trim();
  const q = query.toLowerCase().replace(/(\d+),(\d+)/g, '$1.$2');
  const { suspension: sus, alignment: aln, differentials: diff, engine: eng, transmission: tr } = tune;

  const isBoosted =
    setup.aspiration === 'turbo' ||
    setup.aspiration === 'supercharged' ||
    (setup.aspiration === 'diesel' && setup.dieselHasTurbo !== false);
  const isEv = setup.aspiration === 'ev';
  const isDiesel = setup.aspiration === 'diesel';
  const isAllWheel = setup.drivetrain === 'awd' || setup.drivetrain === '4wd';

  const nextSus: Partial<TuningState['suspension']> = {};
  const nextAln: Partial<TuningState['alignment']> = {};
  const nextDiff: Partial<TuningState['differentials']> = {};
  const nextEng: Partial<TuningState['engine']> = {};
  const nextTr: Partial<TuningState['transmission']> = {};
  const changes: FeedbackChangePreview[] = [];
  const matchedTopics: string[] = [];
  const replyParts: string[] = [];
  const crossCheckNotes: string[] = [];
  let suggestedTab: FeedbackRecommendation['suggestedTab'] = 'suspension';

  const vehicleLimits = getVehicleLimits(setup.carName);

  const setSus = (
    key: keyof TuningState['suspension'],
    rawVal: number,
    label: string,
    unit: string,
    decimals = 0
  ) => {
    if (nextSus[key] !== undefined) return;
    const bounds = vehicleLimits?.[key as keyof typeof vehicleLimits];
    const val =
      bounds && typeof bounds === 'object' && 'min' in bounds && 'max' in bounds
        ? clamp(rawVal, bounds.min, bounds.max)
        : rawVal;
    if (Math.abs(val - sus[key]) < (decimals === 0 ? 1 : 0.004)) return;
    nextSus[key] = val;
    changes.push({
      label,
      fromText: `${fmt(sus[key], decimals, lang)} ${unit}`,
      toText: `${fmt(val, decimals, lang)} ${unit}`,
    });
  };

  const setAln = (
    key: keyof TuningState['alignment'],
    rawVal: number,
    label: string,
    unit: string,
    decimals = 2
  ) => {
    if (nextAln[key] !== undefined) return;
    const bounds = vehicleLimits?.[key as keyof typeof vehicleLimits];
    const val =
      bounds && typeof bounds === 'object' && 'min' in bounds && 'max' in bounds
        ? clamp(rawVal, bounds.min, bounds.max)
        : rawVal;
    if (Math.abs(val - aln[key]) < 0.02) return;
    nextAln[key] = val;
    changes.push({
      label,
      fromText: `${fmt(aln[key], decimals, lang)}${unit}`,
      toText: `${fmt(val, decimals, lang)}${unit}`,
    });
  };

  const setDiff = (
    key: 'centerTorqueSplitPct' | 'centerPowerLockPct' | 'rearPowerLockPct' | 'rearPreloadNm',
    rawVal: number,
    label: string,
    unit: string
  ) => {
    if (nextDiff[key] !== undefined) return;
    const bounds = vehicleLimits?.[key];
    const val = bounds ? clamp(rawVal, bounds.min, bounds.max) : rawVal;
    if (Math.abs(val - diff[key]) < 1) return;
    nextDiff[key] = val;
    changes.push({
      label,
      fromText: `${fmt(diff[key], 0, lang)}${unit}`,
      toText: `${fmt(val, 0, lang)}${unit}`,
    });
  };

  const setEng = (
    key: 'targetAfr' | 'ignitionTimingDeg' | 'maxAntiLagPower' | 'decelExtraFuelPct' | 'decelSparkRetard' | 'afterfireInstantAmt' | 'boostCutBar' | 'wastegatePsi',
    rawVal: number,
    label: string,
    unit: string,
    decimals = 1
  ) => {
    if (nextEng[key] !== undefined) return;
    const bounds = vehicleLimits?.[key as keyof typeof vehicleLimits];
    const val =
      bounds && typeof bounds === 'object' && 'min' in bounds && 'max' in bounds
        ? clamp(rawVal, bounds.min, bounds.max)
        : rawVal;
    if (Math.abs(val - eng[key]) < 0.02) return;
    nextEng[key] = val;
    changes.push({
      label,
      fromText: `${fmt(eng[key], decimals, lang)}${unit}`,
      toText: `${fmt(val, decimals, lang)}${unit}`,
    });
  };

  const targetQuarterMileSec = extractTargetQuarterMileSec(q);
  const targetSpeedKmh = extractTargetSpeedKmh(q);
  const telemetrySession = context?.telemetrySession;
  const hasTelemetryData = Boolean(telemetrySession && telemetrySession.sampleCount > 0);
  const hasTelemetryIntent =
    /telemetry|telemetri|udp|baca\s*(run|data|live|sensor)|pantau|rekam\s*(run|drag)|lagi\s*(drag|balap|track|drift|rally)|barusan\s*(run|drag|jalan|gas)|habis\s*(run|drag)/.test(
      q
    );

  // If user specifically asks Mechanic Buddy to read live telemetry / watch a run,
  // but no UDP packets have arrived yet, arm live telemetry monitoring honestly without faking data.
  if (hasTelemetryIntent && !hasTelemetryData) {
    return {
      id: `fb-${Date.now()}`,
      query,
      matchedTopics: [en ? 'Live Telemetry Watch' : 'Pantau Telemetry Live'],
      reply: en
        ? `I am ready to read your live BeamNG telemetry! No UDP packets have arrived yet, so I have armed run monitoring for you. Drive your ${setup.goal} pass in BeamNG (with OutGauge and rls_telemetry_sender.lua running) and I will automatically read the run and generate your optimization as soon as you finish.`
        : `Siap Bos, mode pantau telemetry live udah aku aktifkan! Sekarang belum ada paket UDP yang masuk dari BeamNG. Tinggal kamu gas ${setup.goal} di game (pastikan OutGauge & rls_telemetry_sender.lua aktif), nanti begitu run selesai aku otomatis baca datanya dan kasih racikan optimasi.`,
      changes: [],
      armTelemetryWatch: true,
      suggestedTab: 'telemetry',
      createdAt: Date.now(),
    };
  }

  const hasOptimizationIntent =
    /optimal|optimiz|rekomendasi|recommend|saran\s*setup|racik|setting(an)?\s*(terbaik|optimal|pas)|target|ngejar|kejar|tembus|break\s+\d|turun(in|kan)?\s*ke/.test(
      q
    ) ||
    targetQuarterMileSec !== undefined ||
    targetSpeedKmh !== undefined ||
    (hasTelemetryIntent && hasTelemetryData);

  // 0. FULL MULTI-TAB GOAL & TARGET OPTIMIZER (cross-checks baseline + live telemetry + all 4 modules)
  if (hasOptimizationIntent) {
    const targetEt = targetQuarterMileSec;
    const isAggressiveDrag =
      (setup.goal === 'drag' || targetEt !== undefined) &&
      (targetEt !== undefined ? targetEt <= 9.2 : true);

    matchedTopics.push(
      hasTelemetryData && hasTelemetryIntent
        ? en
          ? 'Live Telemetry Run Optimization'
          : 'Optimasi Dari Telemetry Live'
        : targetEt !== undefined
          ? en
            ? `Target ${targetEt.toFixed(2)}s 1/4 Mile`
            : `Target 1/4 Mile ${targetEt.toFixed(2)} detik`
          : targetSpeedKmh !== undefined
            ? en
              ? `Target ${targetSpeedKmh} km/h`
              : `Target ${targetSpeedKmh} km/h`
            : en
              ? 'Full Setup Optimization'
              : 'Optimasi Setup Lengkap'
    );

    const dragBase = context?.dragBaseline;
    const currentEt =
      (dragBase?.quarterMileSec && dragBase.quarterMileSec > 0
        ? dragBase.quarterMileSec
        : telemetrySession?.quarterMileSec ?? 0) || 0;
    const currentTrap =
      (dragBase?.trapSpeedKmh && dragBase.trapSpeedKmh > 0
        ? dragBase.trapSpeedKmh
        : telemetrySession?.quarterTrapKmh ?? telemetrySession?.maxSpeedKmh ?? 0) || 0;
    const currentSixty =
      (dragBase?.sixtyFtSec && dragBase.sixtyFtSec > 0
        ? dragBase.sixtyFtSec
        : telemetrySession?.sixtyFtSec ?? 0) || 0;
    const gearTable = buildGearTable(tr);
    const topGearRow = gearTable[gearTable.length - 1];
    const topGearMaxSpeed = topGearRow?.maxSpeedKmh ?? 0;

    let neededTrapKmh = targetSpeedKmh ?? 0;
    if (targetEt !== undefined) {
      neededTrapKmh = Math.round(clamp(258 * Math.pow(8.5 / targetEt, 0.34), 140, 420));
    }

    if (targetEt !== undefined) {
      const targetSixtyEst =
        setup.drivetrain === 'awd' || setup.drivetrain === '4wd'
          ? targetEt <= 8.6
            ? 1.24
            : 1.32
          : setup.drivetrain === 'rwd'
            ? targetEt <= 8.6
              ? 1.26
              : 1.36
            : 1.58;

      if (currentEt > 0) {
        const deltaEt = Number((currentEt - targetEt).toFixed(3));
        if (deltaEt > 0) {
          crossCheckNotes.push(
            en
              ? `Timeslip cross-check: currently ${currentEt.toFixed(3)}s${currentTrap > 0 ? ` at ${currentTrap.toFixed(1)} km/h` : ''}, target ${targetEt.toFixed(3)}s (need ${deltaEt.toFixed(3)}s gain). Estimated trap needed is ~${neededTrapKmh} km/h with ~${targetSixtyEst.toFixed(2)}s 60ft.`
              : `Crosscheck timeslip: catatan awal ${currentEt.toFixed(3)}s${currentTrap > 0 ? ` (${currentTrap.toFixed(1)} km/h)` : ''}, target ${targetEt.toFixed(3)}s (perlu pangkas ${deltaEt.toFixed(3)} detik). Estimasi trap speed butuh ~${neededTrapKmh} km/h dan 60ft ~${targetSixtyEst.toFixed(2)}s.`
          );
          if (currentSixty > 0 && currentSixty > targetSixtyEst + 0.06) {
            crossCheckNotes.push(
              en
                ? `60ft check: your ${currentSixty.toFixed(3)}s launch leaves time on the table vs ~${targetSixtyEst.toFixed(2)}s target, so front rebound & tire PSI are tuned for weight transfer.`
                : `Cek 60ft: start ${currentSixty.toFixed(3)}s masih bisa dikejar ke ~${targetSixtyEst.toFixed(2)}s lewat tekanan ban, camber lurus, dan rebound depan.`
            );
          }
          if (deltaEt > 1.2) {
            crossCheckNotes.push(
              en
                ? `Honest reality check: cutting ${deltaEt.toFixed(2)}s takes more than slider tuning alone. Pair this tune with higher boost/power, slicks, or weight reduction parts in BeamNG.`
                : `Catatan jujur: pangkas ${deltaEt.toFixed(2)} detik biasanya tidak cukup dari geser slider saja, perlu juga upgrade power/boost, ban slick, atau diet bobot di part BeamNG.`
            );
          }
        } else {
          crossCheckNotes.push(
            en
              ? `Timeslip cross-check: your ${currentEt.toFixed(3)}s run already beats ${targetEt.toFixed(3)}s. Tuning for consistency, cleaner traction, and safe engine headroom.`
              : `Crosscheck timeslip: catatan ${currentEt.toFixed(3)}s kamu sudah lebih cepat dari target ${targetEt.toFixed(3)}s. Racikan difokuskan ke konsistensi start dan keamanan mesin.`
          );
        }
      } else {
        crossCheckNotes.push(
          en
            ? `Your baseline timeslip is still 0, so recommendations are calculated from your current sliders across all 4 tabs. Enter your real 1/4 mile slip in Drag Lab anytime for an exact gap check.`
            : `Catatan timeslip awal masih 0, jadi racikan dihitung langsung dari posisi slider kamu saat ini di 4 tab. Kalau sudah ada data run di BeamNG, isi di Drag Lab biar crosscheck makin presisi.`
        );
      }
    } else if (setup.goal === 'track' && context?.goalBaseline?.track?.bestLapSec) {
      const tb = context.goalBaseline.track;
      crossCheckNotes.push(
        en
          ? `Track cross-check: using your ${tb.bestLapSec.toFixed(2)}s lap benchmark${tb.topSpeedKmh > 0 ? ` (${tb.topSpeedKmh} km/h straight)` : ''} to balance mid-corner grip and braking.`
          : `Crosscheck Track: memakai patokan lap ${tb.bestLapSec.toFixed(2)} detik${tb.topSpeedKmh > 0 ? ` (top speed ${tb.topSpeedKmh} km/h)` : ''} untuk menyeimbangkan grip tikungan dan rem.`
      );
    } else if (setup.goal === 'drift' && context?.goalBaseline?.drift?.bestScorePts) {
      const db = context.goalBaseline.drift;
      crossCheckNotes.push(
        en
          ? `Drift cross-check: tuning around your ${db.bestScorePts.toLocaleString('en-US')} pt benchmark and ${db.peakAngleDeg || 45} deg target slip angle.`
          : `Crosscheck Drift: menyesuaikan sudut dan kontrol selip dari patokan skor ${db.bestScorePts.toLocaleString('id-ID')} poin.`
      );
    } else if (setup.goal === 'rally' && context?.goalBaseline?.rally?.stageTimeSec) {
      const rb = context.goalBaseline.rally;
      crossCheckNotes.push(
        en
          ? `Rally cross-check: tuning travel and damping around your ${rb.stageTimeSec.toFixed(1)}s stage baseline.`
          : `Crosscheck Rally: menyesuaikan travel suspensi dan redaman dari patokan stage ${rb.stageTimeSec.toFixed(1)} detik.`
      );
    } else {
      crossCheckNotes.push(
        en
          ? `Cross-checked your current sliders across Suspension, Alignment/Brakes, Engine/RLS, and Transmission for ${setup.drivetrain.toUpperCase()} ${setup.goal}.`
          : `Crosscheck dilakukan langsung ke angka mobil kamu saat ini di tab Suspensi, Alignment & Rem, Mesin & RLS, serta Transmisi untuk ${setup.drivetrain.toUpperCase()} (${setup.goal}).`
      );
    }

    // Module 1: Suspension & Tires (relative to user's actual sliders + car drivetrain/goal)
    const goalBands = applyVehicleLimitsToBands(
      getGoalTargetBands(setup.goal, setup.drivetrain),
      vehicleLimits
    );
    if (setup.goal === 'drag' || targetEt !== undefined) {
      const targetSf = clamp(roundTo(Math.max(sus.springFront * 0.94, goalBands.springFront.idealMin + 4000), 1000), goalBands.springFront.min, goalBands.springFront.max);
      const targetSr = clamp(roundTo(Math.max(sus.springRear * 1.06, Math.round(targetSf * 1.28), goalBands.springRear.idealMin + 6000), 1000), goalBands.springRear.min, goalBands.springRear.max);
      const targetRf = clamp(roundTo(Math.min(sus.reboundFront, isAggressiveDrag ? 4600 : 5400), 100), goalBands.reboundFront.min, goalBands.reboundFront.max);
      const targetRr = clamp(roundTo(Math.max(sus.reboundRear, isAggressiveDrag ? 9600 : 8600), 100), goalBands.reboundRear.min, goalBands.reboundRear.max);

      setSus('springFront', targetSf, en ? 'Front Springs' : 'Spring Depan', 'N/m');
      setSus('springRear', targetSr, en ? 'Rear Springs' : 'Spring Belakang', 'N/m');
      setSus('reboundFront', targetRf, en ? 'Front Rebound' : 'Rebound Depan', 'N/m/s');
      setSus('reboundRear', targetRr, en ? 'Rear Rebound' : 'Rebound Belakang', 'N/m/s');

      if (setup.drivetrain === 'awd') {
        const pf = isAggressiveDrag && (targetEt ?? 9) <= 8.8 ? 22.0 : 23.0;
        const pr = isAggressiveDrag && (targetEt ?? 9) <= 8.8 ? 19.5 : 20.5;
        setSus('tirePressureFront', pf, en ? 'Front Tire Pressure' : 'Tekanan Ban Depan', 'PSI', 1);
        setSus('tirePressureRear', pr, en ? 'Rear Tire Pressure' : 'Tekanan Ban Belakang', 'PSI', 1);
      } else if (setup.drivetrain === '4wd') {
        setSus('tirePressureFront', 21.5, en ? 'Front Tire Pressure' : 'Tekanan Ban Depan', 'PSI', 1);
        setSus('tirePressureRear', 19.5, en ? 'Rear Tire Pressure' : 'Tekanan Ban Belakang', 'PSI', 1);
      } else if (setup.drivetrain === 'rwd') {
        setSus('tirePressureFront', 33.0, en ? 'Front Tire Pressure' : 'Tekanan Ban Depan', 'PSI', 1);
        setSus('tirePressureRear', isAggressiveDrag ? 15.5 : 17.0, en ? 'Rear Tire Pressure' : 'Tekanan Ban Belakang', 'PSI', 1);
      } else {
        setSus('tirePressureFront', isAggressiveDrag ? 17.0 : 18.5, en ? 'Front Tire Pressure' : 'Tekanan Ban Depan', 'PSI', 1);
        setSus('tirePressureRear', 33.0, en ? 'Rear Tire Pressure' : 'Tekanan Ban Belakang', 'PSI', 1);
      }
    } else {
      const targetMid = (b: { idealMin: number; idealMax: number }, cur: number, step: number, digits = 0) => {
        if (cur >= b.idealMin && cur <= b.idealMax) return cur;
        const mid = (b.idealMin + b.idealMax) / 2;
        return Number((step > 0 ? roundTo(mid, step) : mid).toFixed(digits));
      };
      setSus('springFront', targetMid(goalBands.springFront, sus.springFront, 1000), en ? 'Front Springs' : 'Spring Depan', 'N/m');
      setSus('springRear', targetMid(goalBands.springRear, sus.springRear, 1000), en ? 'Rear Springs' : 'Spring Belakang', 'N/m');
      setSus('bumpFront', targetMid(goalBands.bumpFront, sus.bumpFront, 100), en ? 'Front Bump' : 'Bump Depan', 'N/m/s');
      setSus('reboundFront', targetMid(goalBands.reboundFront, sus.reboundFront, 100), en ? 'Front Rebound' : 'Rebound Depan', 'N/m/s');
      setSus('tirePressureFront', targetMid(goalBands.tirePressureFront, sus.tirePressureFront, 0.5, 1), en ? 'Front Tire Pressure' : 'Tekanan Ban Depan', 'PSI', 1);
      setSus('tirePressureRear', targetMid(goalBands.tirePressureRear, sus.tirePressureRear, 0.5, 1), en ? 'Rear Tire Pressure' : 'Tekanan Ban Belakang', 'PSI', 1);
    }

    // Module 2: Alignment & Brakes
    if (setup.goal === 'drag' || targetEt !== undefined) {
      setAln('camberFront', -0.2, en ? 'Front Camber' : 'Camber Depan', '%', 2);
      setAln('camberRear', -0.15, en ? 'Rear Camber' : 'Camber Belakang', '%', 2);
      setAln('toeAdjustFront', 0.0, en ? 'Front Toe' : 'Toe Depan', '%', 2);
      setAln('toeAdjustRear', 0.1, en ? 'Rear Toe' : 'Toe Belakang', '%', 2);
      setAln('brakeBiasFrontPct', 68, 'Front/Rear Brake Bias', '%', 0);
      setAln('brakeForcePct', clamp(aln.brakeForcePct > 112 ? 105 : Math.max(aln.brakeForcePct, 98), 90, 112), 'Brake Force', '%', 0);
    } else {
      const cfTarget = Number(((goalBands.camberFront.idealMin + goalBands.camberFront.idealMax) / 2).toFixed(2));
      const crTarget = Number(((goalBands.camberRear.idealMin + goalBands.camberRear.idealMax) / 2).toFixed(2));
      const tfTarget = Number(((goalBands.toeAdjustFront.idealMin + goalBands.toeAdjustFront.idealMax) / 2).toFixed(2));
      const trTarget = Number(((goalBands.toeAdjustRear.idealMin + goalBands.toeAdjustRear.idealMax) / 2).toFixed(2));
      setAln('camberFront', cfTarget, en ? 'Front Camber' : 'Camber Depan', '%', 2);
      setAln('camberRear', crTarget, en ? 'Rear Camber' : 'Camber Belakang', '%', 2);
      setAln('toeAdjustFront', tfTarget, en ? 'Front Toe' : 'Toe Depan', '%', 2);
      setAln('toeAdjustRear', trTarget, en ? 'Rear Toe' : 'Toe Belakang', '%', 2);
      setAln('brakeBiasFrontPct', Math.round((goalBands.brakeBiasFrontPct.idealMin + goalBands.brakeBiasFrontPct.idealMax) / 2), 'Front/Rear Brake Bias', '%', 0);
    }

    // Module 3: Engine & RLS
    if (!isEv) {
      if (isBoosted) {
        const targetAfrVal = isDiesel ? 17.0 : isAggressiveDrag ? 11.3 : 11.6;
        setEng('targetAfr', targetAfrVal, 'Target AFR / Mixture', ' AFR', 2);
        const targetTiming = isDiesel ? 14.5 : isAggressiveDrag ? 16.5 : 16.0;
        setEng('ignitionTimingDeg', targetTiming, 'Ignition Timing', '°', 1);

        const curPeakBoost = eng.boostByGear.length > 0 ? Math.max(...eng.boostByGear) : 1.5;
        const boostBump =
          targetEt !== undefined && currentEt > 0 && currentEt > targetEt
            ? clamp((currentEt - targetEt) * 0.35, 0.15, 0.45)
            : isAggressiveDrag
              ? 0.25
              : 0.12;
        const newPeakBoost = Number(clamp(curPeakBoost + boostBump, 0.8, 3.2).toFixed(2));
        if (Math.abs(newPeakBoost - curPeakBoost) >= 0.05) {
          const updatedGears = eng.boostByGear.map((_, idx) => {
            if (idx === 0) return Number((newPeakBoost * (isAllWheel ? 0.86 : 0.68)).toFixed(2));
            if (idx === 1) return Number((newPeakBoost * (isAllWheel ? 0.95 : 0.85)).toFixed(2));
            return newPeakBoost;
          });
          nextEng.boostByGear = updatedGears;
          nextEng.boostOverride = true;
          changes.push({
            label: en ? 'Peak Boost-by-Gear' : 'Boost-by-Gear (Puncak)',
            fromText: `${curPeakBoost.toFixed(2)} Bar`,
            toText: `${newPeakBoost.toFixed(2)} Bar`,
          });
        }
        const activePeak = nextEng.boostByGear ? Math.max(...nextEng.boostByGear) : curPeakBoost;
        const safeCut = Number(clamp(activePeak + 0.4, 0.5, 4.4).toFixed(2));
        if (eng.boostCutBar < activePeak + 0.25) {
          setEng('boostCutBar', safeCut, 'Boost Cut Limit', ' Bar', 2);
        }
        const neededWgPsi = Number(clamp(activePeak * 14.5038 * 0.92, 6, 55).toFixed(1));
        if (eng.wastegatePsi < neededWgPsi - 1.5) {
          setEng('wastegatePsi', neededWgPsi, 'Wastegate Pressure', ' PSI', 1);
        }
        if (setup.goal === 'drag' || targetEt !== undefined) {
          setEng('maxAntiLagPower', clamp(Math.max(eng.maxAntiLagPower, 0.78), 0.55, 0.9), 'Max Anti-lag Power', '', 2);
        } else if (setup.goal === 'rally') {
          setEng('maxAntiLagPower', clamp(Math.max(eng.maxAntiLagPower, 0.6), 0.45, 0.8), 'Max Anti-lag Power', '', 2);
        }
      } else {
        setEng('targetAfr', isDiesel ? 17.5 : 12.8, 'Target AFR / Mixture', ' AFR', 2);
        setEng('ignitionTimingDeg', isDiesel ? 14.0 : 27.0, 'Ignition Timing', '°', 1);
      }
    }

    // Module 4: Transmission & Differentials
    if (neededTrapKmh > 0 && topGearMaxSpeed > 0) {
      const idealTopSpeed = Math.round(neededTrapKmh * 1.12);
      if (topGearMaxSpeed < neededTrapKmh * 1.06) {
        const tallerFd = Number(clamp(tr.finalDrive * (topGearMaxSpeed / idealTopSpeed), 1.8, 6.8).toFixed(2));
        if (Math.abs(tallerFd - tr.finalDrive) >= 0.05) {
          nextTr.finalDrive = tallerFd;
          if (diff.hasRaceDiff) {
            nextDiff.frontFinalDrive = tallerFd;
            nextDiff.rearFinalDrive = tallerFd;
          }
          changes.push({
            label: en ? 'Final Drive (More Headroom)' : 'Final Drive (Napas Top Gear)',
            fromText: tr.finalDrive.toFixed(2),
            toText: tallerFd.toFixed(2),
          });
          crossCheckNotes.push(
            en
              ? `Gearing cross-check: top gear was topping out at ${topGearMaxSpeed.toFixed(0)} km/h vs ~${neededTrapKmh} km/h needed trap speed, so final drive was lengthened to ${tallerFd.toFixed(2)}.`
              : `Crosscheck transmisi: gigi atas mentok di ${topGearMaxSpeed.toFixed(0)} km/h sementara target trap butuh ~${neededTrapKmh} km/h, jadi final drive dipanjangkan ke ${tallerFd.toFixed(2)}.`
          );
        }
      } else if (topGearMaxSpeed > neededTrapKmh * 1.48 && (setup.goal === 'drag' || targetEt !== undefined)) {
        const shorterFd = Number(clamp(tr.finalDrive * Math.min(1.16, topGearMaxSpeed / (neededTrapKmh * 1.24)), 2.2, 6.8).toFixed(2));
        if (Math.abs(shorterFd - tr.finalDrive) >= 0.05) {
          nextTr.finalDrive = shorterFd;
          if (diff.hasRaceDiff) {
            nextDiff.frontFinalDrive = shorterFd;
            nextDiff.rearFinalDrive = shorterFd;
          }
          changes.push({
            label: en ? 'Final Drive (Faster Launch Accel)' : 'Final Drive (Akselerasi Lebih Rapat)',
            fromText: tr.finalDrive.toFixed(2),
            toText: shorterFd.toFixed(2),
          });
          crossCheckNotes.push(
            en
              ? `Gearing cross-check: current top gear stretches to ${topGearMaxSpeed.toFixed(0)} km/h, well beyond ~${neededTrapKmh} km/h trap speed, so final drive was shortened to ${shorterFd.toFixed(2)} for stronger acceleration.`
              : `Crosscheck transmisi: gigi atas terlalu panjang (${topGearMaxSpeed.toFixed(0)} km/h vs target trap ~${neededTrapKmh} km/h), jadi final drive dipendekkan ke ${shorterFd.toFixed(2)} biar akselerasi makin galak.`
          );
        }
      } else {
        crossCheckNotes.push(
          en
            ? `Gearing cross-check: current ${topGearMaxSpeed.toFixed(0)} km/h top gear headroom clears ~${neededTrapKmh} km/h trap speed cleanly.`
            : `Crosscheck transmisi: top speed gigi atas (${topGearMaxSpeed.toFixed(0)} km/h) sudah aman melewati target trap ~${neededTrapKmh} km/h.`
        );
      }
    }

    if (diff.hasRaceDiff) {
      if (isAllWheel) {
        const targetSplit = setup.goal === 'drift' ? 80 : setup.goal === 'rally' ? 55 : 62;
        const targetCenterLock = setup.goal === 'drag' || targetEt !== undefined ? 55 : setup.goal === 'rally' ? 40 : 30;
        setDiff('centerTorqueSplitPct', targetSplit, 'Center Base Torque Split', '%');
        setDiff('centerPowerLockPct', targetCenterLock, 'Center Power Lock Rate', '%');
      }
      if (setup.drivetrain !== 'fwd') {
        const targetRearLock = setup.goal === 'drift' ? 85 : setup.goal === 'drag' || targetEt !== undefined ? 65 : 40;
        setDiff('rearPowerLockPct', targetRearLock, 'Rear Power Lock Rate', '%');
      }
    }

    // Live Telemetry Run Findings (when real UDP / telemetry packets were recorded)
    if (telemetrySession && telemetrySession.sampleCount > 0) {
      const ts = telemetrySession;
      const splitParts: string[] = [];
      if (ts.zeroToHundredSec !== null) splitParts.push(`0-100 ${ts.zeroToHundredSec.toFixed(2)}s`);
      if (ts.sixtyFtSec !== null) splitParts.push(`60ft ${ts.sixtyFtSec.toFixed(2)}s`);
      if (ts.quarterMileSec !== null) {
        splitParts.push(
          `1/4 mile ${ts.quarterMileSec.toFixed(2)}s @ ${(ts.quarterTrapKmh ?? ts.maxSpeedKmh).toFixed(0)} km/h`
        );
      }
      crossCheckNotes.unshift(
        en
          ? `Live UDP readout (${ts.durationSec.toFixed(1)}s, ${ts.sampleCount} samples): Top ${ts.maxSpeedKmh.toFixed(0)} km/h, peak boost ${ts.maxBoostBar >= 0 ? '+' : ''}${ts.maxBoostBar.toFixed(2)} Bar${splitParts.length > 0 ? `, splits: ${splitParts.join(' / ')}` : ''}.`
          : `Hasil Telemetry UDP (${ts.durationSec.toFixed(1)} dtk, ${ts.sampleCount} sampel): Top ${ts.maxSpeedKmh.toFixed(0)} km/h, boost puncak ${ts.maxBoostBar >= 0 ? '+' : ''}${ts.maxBoostBar.toFixed(2)} Bar${splitParts.length > 0 ? `, catatan: ${splitParts.join(' / ')}` : ''}.`
      );

      if (ts.launchSlipPct >= 22) {
        crossCheckNotes.push(
          en
            ? `Telemetry traction: launch slip peaked at ${ts.launchSlipPct}%. Lowered drive tire PSI and tightened launch control / diff lock.`
            : `Telemetry traksi: ban selip sampai ${ts.launchSlipPct}% pas start. Tekanan ban penggerak diturunkan dan diff lock/boost awal dirapikan.`
        );
        if (setup.drivetrain !== 'rwd') {
          const adjPf = Number(clamp(sus.tirePressureFront - 1.5, 16, 40).toFixed(1));
          setSus('tirePressureFront', adjPf, en ? 'Front Tire Pressure (Anti-Slip)' : 'PSI Ban Depan (Anti-Selip)', 'PSI', 1);
        }
        if (setup.drivetrain !== 'fwd') {
          const adjPr = Number(clamp(sus.tirePressureRear - 2.0, 15, 40).toFixed(1));
          setSus('tirePressureRear', adjPr, en ? 'Rear Tire Pressure (Anti-Slip)' : 'PSI Ban Belakang (Anti-Selip)', 'PSI', 1);
        }
        if (isBoosted && eng.boostByGear.length > 0 && eng.boostByGear[0] > 0.7) {
          const baseGear = nextEng.boostByGear ?? eng.boostByGear;
          const trim0 = Number(clamp(baseGear[0] * 0.88, 0.5, 3.0).toFixed(2));
          nextEng.boostByGear = baseGear.map((b, i) => (i === 0 ? trim0 : b));
          nextEng.boostOverride = true;
        }
      }

      if (ts.frontBottomOuts > 0 || ts.rearBottomOuts > 0) {
        crossCheckNotes.push(
          en
            ? `Telemetry suspension: detected bottom-outs (F:${ts.frontBottomOuts}, R:${ts.rearBottomOuts}). Added spring and bump support on the affected axle.`
            : `Telemetry suspensi: terdeteksi mentok bump stop (Depan ${ts.frontBottomOuts}x, Belakang ${ts.rearBottomOuts}x). Spring & bump pada poros tersebut dikokohkan.`
        );
        if (ts.frontBottomOuts > 0) {
          const sfBump = clamp(roundTo(sus.springFront * 1.12, 1000), goalBands.springFront.min, goalBands.springFront.max);
          const bfBump = clamp(roundTo(sus.bumpFront * 1.15, 100), goalBands.bumpFront.min, goalBands.bumpFront.max);
          nextSus.springFront = sfBump;
          nextSus.bumpFront = bfBump;
        }
        if (ts.rearBottomOuts > 0) {
          const srBump = clamp(roundTo(sus.springRear * 1.12, 1000), goalBands.springRear.min, goalBands.springRear.max);
          const brBump = clamp(roundTo(sus.bumpRear * 1.15, 100), goalBands.bumpRear.min, goalBands.bumpRear.max);
          nextSus.springRear = srBump;
          nextSus.bumpRear = brBump;
        }
      }

      if (ts.maxRollDeg >= 2.8) {
        crossCheckNotes.push(
          en
            ? `Telemetry roll: body leaned ${ts.maxRollDeg.toFixed(1)} deg in corners (max ${ts.maxLatG.toFixed(2)}G). Added spring and rebound roll support.`
            : `Telemetry roll: bodi miring hingga ${ts.maxRollDeg.toFixed(1)}° di tikungan (${ts.maxLatG.toFixed(2)}G). Spring & rebound ditambah sedikit biar lebih stabil.`
        );
        const sfRoll = clamp(roundTo((nextSus.springFront ?? sus.springFront) * 1.08, 1000), goalBands.springFront.min, goalBands.springFront.max);
        nextSus.springFront = sfRoll;
      }

      if (!isEv && !isDiesel && ts.maxWotAfr !== null && ts.maxWotAfr > eng.targetAfr + 0.6) {
        const saferAfr = Number(clamp(eng.targetAfr - 0.3, 10.6, 12.6).toFixed(2));
        const saferTiming = Number(clamp(eng.ignitionTimingDeg - 1.5, 8, 28).toFixed(1));
        nextEng.targetAfr = saferAfr;
        nextEng.ignitionTimingDeg = saferTiming;
        crossCheckNotes.push(
          en
            ? `Telemetry AFR: full-throttle AFR hit ${ts.maxWotAfr.toFixed(1)} (lean vs ${eng.targetAfr.toFixed(1)} target). Enriched AFR and backed timing slightly for knock safety.`
            : `Telemetry AFR: saat gas penuh AFR sempat terbaca ${ts.maxWotAfr.toFixed(1)} (lebih kering dari target ${eng.targetAfr.toFixed(1)}). Target AFR ditebalkan dan timing dimundurkan sedikit biar aman dari knocking.`
        );
      }

      if (isBoosted && ts.boostCutHits > 0) {
        const saferCut = Number(clamp(Math.max(ts.maxBoostBar + 0.35, eng.boostCutBar + 0.3), 0.8, 4.4).toFixed(2));
        nextEng.boostCutBar = saferCut;
        crossCheckNotes.push(
          en
            ? `Telemetry boost: brushed Boost Cut ${ts.boostCutHits}x at +${ts.maxBoostBar.toFixed(2)} Bar. Raised Boost Cut headroom to ${saferCut.toFixed(2)} Bar.`
            : `Telemetry boost: sempat nyentuh Boost Cut ${ts.boostCutHits}x di +${ts.maxBoostBar.toFixed(2)} Bar. Batas Boost Cut dinaikkan ke ${saferCut.toFixed(2)} Bar.`
        );
      }
    }

    suggestedTab = hasTelemetryData ? 'telemetry' : setup.goal === 'drag' ? 'drag_lab' : 'suspension';
    replyParts.push(
      hasTelemetryData
        ? en
          ? `I read your live ${setup.carName} telemetry run and combined it with your current sliders across Suspension, Alignment & Brakes, Engine/RLS, and Transmission & Diffs. Recommended slider zones are now unlocked.`
          : `Aku sudah baca rekaman telemetry live ${setup.carName} barusan dan gabungkan dengan setelan kamu di 4 modul (Suspensi & Ban, Alignment & Rem, Mesin & RLS, Transmisi & Diff). Zona rekomendasi di semua slider sekarang sudah aktif.`
        : en
          ? `I cross-checked your current ${setup.carName} numbers and put together a full multi-tab tune across Suspension, Alignment & Brakes, Engine/RLS, and Transmission & Diffs. Recommended slider zones are now unlocked on every tab.`
          : `Aku sudah crosscheck data ${setup.carName} kamu dan meracik setelan lintas 4 tab (Suspensi & Ban, Alignment & Rem, Mesin & RLS, sampai Transmisi & Diff). Rentang rekomendasi per slider di tiap tab sekarang juga aktif buat mobil ini.`
    );
  }

  // 1. BODY ROLL / LIMBUNG / SAGS
  if (/limbung|goyang|miring|ayun|ngelo?yor|body\s*roll|empuk|lemas|ambles|sway|sag|roll/.test(q)) {
    matchedTopics.push(
      en
        ? setup.goal === 'daily_cargo'
          ? 'Cargo Anti-Roll'
          : 'Anti-Roll'
        : setup.goal === 'daily_cargo'
          ? 'Topangan Kargo Anti-Limbung'
          : 'Anti-Limbung'
    );
    const sf = clamp(roundTo(sus.springFront * (setup.goal === 'daily_cargo' ? 1.12 : 1.18), 1000), 20000, 160000);
    const sr = clamp(roundTo(sus.springRear * (setup.goal === 'daily_cargo' ? 1.24 : 1.18), 1000), 20000, 180000);
    const bf = clamp(roundTo(sus.bumpFront * 1.16, 100), 2000, 16000);
    const rf = clamp(roundTo(sus.reboundFront * 1.18, 100), 3000, 22000);
    setSus('springFront', sf, en ? 'Front Springs' : 'Spring Depan', 'N/m');
    setSus('springRear', sr, en ? 'Rear Springs' : 'Spring Belakang', 'N/m');
    setSus('bumpFront', bf, en ? 'Front Bump' : 'Bump Depan', 'N/m/s');
    setSus('reboundFront', rf, en ? 'Front Rebound' : 'Rebound Depan', 'N/m/s');
    if (setup.goal === 'daily_cargo') {
      const hr = Number(clamp(sus.heightRear + 0.02, -0.05, 0.16).toFixed(3));
      setSus('heightRear', hr, en ? 'Rear Height' : 'Tinggi Belakang', 'm', 3);
      replyParts.push(
        en
          ? 'Stiffened the rear springs (+24%), raised rear height to fight sag under load, and added front damping to calm body sway.'
          : 'Spring belakang dikencangkan +24%, tinggi belakang dinaikkan sedikit supaya tidak ambles bawa beban, dan redaman depan ditambah agar bodi stabil.'
      );
    } else if (setup.goal === 'rally') {
      replyParts.push(
        en
          ? 'Firmly bumped springs and damping to trim roll while keeping enough ground clearance for rough surfaces.'
          : 'Spring dan redaman dinaikkan secukupnya untuk mengurangi limbung sambil menjaga ground clearance aman.'
      );
    } else {
      const hf = Number(clamp(sus.heightFront - 0.015, -0.08, 0.14).toFixed(3));
      setSus('heightFront', hf, en ? 'Front Height' : 'Tinggi Depan', 'm', 3);
      replyParts.push(
        en
          ? 'Stiffened springs ~18%, raised front bump and rebound to settle weight transfer, and lowered front height slightly.'
          : 'Spring depan-belakang dikencangkan ~18%, redaman bump/rebound dinaikkan, dan tinggi depan diturunkan sedikit.'
      );
    }
  }

  // 2. TURN-IN / UNDERSTEER
  const isTurnInComplaint =
    /sat\s*set|satset|belok|turn\s*in|understeer|nyelonong|lincah|agresif|responsif\s*setir|push(es)?\s*wide|sharper/.test(q) ||
    (/(nikung|tikung|corner)/.test(q) && !/keluar\s*tikung|exit|rear|pantat/.test(q));
  if (isTurnInComplaint) {
    matchedTopics.push(en ? 'Sharper Turn-In' : 'Belok Satset');
    const cf = Number(clamp(Math.min(aln.camberFront - 0.8, -1.6), -4.5, 0).toFixed(2));
    const tf = Number(clamp(aln.toeAdjustFront - 0.15, -0.8, 0.2).toFixed(2));
    const caster = Number(clamp(aln.upperCasterFront + 0.8, 0, 5.5).toFixed(2));
    const pf = Number(clamp(sus.tirePressureFront - 1.5, 16, 40).toFixed(1));
    setAln('camberFront', cf, en ? 'Front Camber' : 'Camber Depan', '%', 2);
    setAln('toeAdjustFront', tf, en ? 'Front Toe (Toe-Out)' : 'Toe Depan (Sedikit Toe-Out)', '%', 2);
    setAln('upperCasterFront', caster, en ? 'Front Caster' : 'Caster Depan', '%', 2);
    setSus('tirePressureFront', pf, en ? 'Front Tire Pressure' : 'Tekanan Ban Depan', 'PSI', 1);
    if (!matchedTopics.includes('Anti-Limbung') && !matchedTopics.includes('Anti-Roll')) {
      suggestedTab = 'alignment';
    }
    replyParts.push(
      en
        ? 'Added front negative camber, slight toe-out, extra caster for steering feel, and dropped front tire pressure for more bite on entry.'
        : 'Tambah camber negatif depan, sedikit toe-out, extra caster, dan turunkan sedikit PSI ban depan agar hidung lebih tajam masuk tikungan.'
    );
  }

  // 3. HARSH / BOUNCY / STIFF
  if (/keras|kaku|mental|loncat|mantul|sakit\s*pinggang|kasar|stiff|harsh|bounc/.test(q)) {
    matchedTopics.push(en ? 'Softer Ride' : 'Lebih Empuk');
    const sf = clamp(roundTo(sus.springFront * 0.82, 1000), 18000, 140000);
    const sr = clamp(roundTo(sus.springRear * 0.82, 1000), 18000, 140000);
    const bf = clamp(roundTo(sus.bumpFront * 0.84, 100), 1800, 14000);
    const br = clamp(roundTo(sus.bumpRear * 0.84, 100), 1800, 14000);
    setSus('springFront', sf, en ? 'Front Springs' : 'Spring Depan', 'N/m');
    setSus('springRear', sr, en ? 'Rear Springs' : 'Spring Belakang', 'N/m');
    setSus('bumpFront', bf, en ? 'Front Bump' : 'Bump Depan', 'N/m/s');
    setSus('bumpRear', br, en ? 'Rear Bump' : 'Bump Belakang', 'N/m/s');
    replyParts.push(
      en
        ? 'Softened springs and bump damping by ~16% to 18% so the tires stay planted over rough patches instead of skipping.'
        : 'Spring dan bump damping dilunakkan sekitar 16% sampai 18% supaya ban tetap menempel di jalan tidak rata.'
    );
  }

  // 4. OVERSTEER / REAR SNAPS
  if (/oversteer|pantat\s*(nyapu|buang|liar|geser)|ngepot|melintir|ekor|rear\s*(snaps?|steps?|loose|skips?)/.test(q)) {
    matchedTopics.push(en ? 'Rear Stability' : 'Stabilkan Belakang');
    const sr = clamp(roundTo(sus.springRear * 0.88, 1000), 18000, 140000);
    const trRear = Number(clamp(Math.max(aln.toeAdjustRear + 0.15, 0.2), -0.5, 0.6).toFixed(2));
    const pr = Number(clamp(sus.tirePressureRear - 2, 15, 45).toFixed(1));
    const rbRear = clamp(roundTo(sus.reboundRear * 1.12, 100), 3000, 22000);
    setSus('springRear', sr, en ? 'Rear Springs' : 'Spring Belakang', 'N/m');
    setSus('reboundRear', rbRear, en ? 'Rear Rebound' : 'Rebound Belakang', 'N/m/s');
    setAln('toeAdjustRear', trRear, en ? 'Rear Toe (Toe-In)' : 'Toe Belakang (Toe-In)', '%', 2);
    setSus('tirePressureRear', pr, en ? 'Rear Tire Pressure' : 'Tekanan Ban Belakang', 'PSI', 1);
    replyParts.push(
      en
        ? 'Softened rear springs, added rear toe-in (+0.20%), increased rear rebound, and lowered rear tire pressure to keep the tail settled.'
        : 'Spring belakang dilunakkan, ditambah sedikit toe-in belakang (+0.20%), rebound belakang dinaikkan, dan tekanan ban belakang diturunkan.'
    );
  }

  // 5. DRIFT SLIDE vs WHEELSPIN
  if (/kurang\s*(bebas|ngepot|slide|buang)|susah\s*(drift|nyamping)|hard\s*to\s*(kick|slide|drift)/.test(q)) {
    matchedTopics.push(en ? 'Easier Rear Slide' : 'Drift Rear Slide');
    setSus('tirePressureRear', Number(clamp(Math.max(sus.tirePressureRear + 5, 38), 28, 50).toFixed(1)), en ? 'Rear Tire Pressure' : 'Tekanan Ban Belakang', 'PSI', 1);
    setAln('camberRear', -0.3, en ? 'Rear Camber' : 'Camber Belakang', '%', 2);
    setAln('upperCasterFront', Number(clamp(Math.max(aln.upperCasterFront + 0.8, 4.0), 1, 5.8).toFixed(2)), en ? 'Front Caster' : 'Caster Depan', '%', 2);
    replyParts.push(
      en
        ? 'Raised rear tire pressure toward 38 PSI, stood rear camber closer to -0.3%, and added front caster for smooth self-steer.'
        : 'PSI ban belakang dinaikkan ke kisaran 38 PSI, camber belakang ditegakkan ke -0.3%, dan caster depan ditambah agar self-steer lancar.'
    );
  } else if (/selip|slip|spin|launch|start\s*(licin|lambat|berat)|wheelspin|60\s*ft/.test(q)) {
    matchedTopics.push(
      en
        ? setup.goal === 'drag'
          ? 'Launch Grip'
          : 'Driven Traction'
        : setup.goal === 'drag'
          ? 'Grip Launch'
          : 'Traksi Roda Penggerak'
    );
    if (setup.goal === 'drag') {
      if (setup.drivetrain === 'awd') {
        setSus('tirePressureFront', 23.5, en ? 'Front Tire Pressure' : 'Tekanan Ban Depan', 'PSI', 1);
        setSus('tirePressureRear', 20.5, en ? 'Rear Tire Pressure' : 'Tekanan Ban Belakang', 'PSI', 1);
      } else if (setup.drivetrain === '4wd') {
        setSus('tirePressureFront', 23.0, en ? 'Front Tire Pressure' : 'Tekanan Ban Depan', 'PSI', 1);
        setSus('tirePressureRear', 21.0, en ? 'Rear Tire Pressure' : 'Tekanan Ban Belakang', 'PSI', 1);
      } else if (setup.drivetrain === 'rwd') {
        setSus('tirePressureRear', 16.5, en ? 'Rear Tire Pressure' : 'Tekanan Ban Belakang', 'PSI', 1);
      } else {
        setSus('tirePressureFront', 18.5, en ? 'Front Tire Pressure' : 'Tekanan Ban Depan', 'PSI', 1);
      }
      setAln('camberFront', -0.2, en ? 'Front Camber' : 'Camber Depan', '%', 2);
      setAln('camberRear', -0.2, en ? 'Rear Camber' : 'Camber Belakang', '%', 2);
      setSus('reboundFront', clamp(roundTo(Math.min(sus.reboundFront, 5000), 100), 2500, 12000), en ? 'Front Rebound' : 'Rebound Depan', 'N/m/s');
      replyParts.push(
        en
          ? `Squared up camber near -0.2%, matched ${setup.drivetrain.toUpperCase()} drag tire pressures, and freed up front rebound for cleaner weight transfer off the line.`
          : `Camber diluruskan mendekati -0.2%, tekanan ban disesuaikan untuk ${setup.drivetrain.toUpperCase()}, dan rebound depan dibuka sedikit agar transfer bobot lancar.`
      );
    } else {
      const targetRearPsi = setup.goal === 'rally' ? 23.5 : 27.0;
      if (setup.drivetrain !== 'fwd') {
        setSus('tirePressureRear', Number(clamp(sus.tirePressureRear - 2.5, 21, targetRearPsi).toFixed(1)), en ? 'Rear Tire Pressure' : 'Tekanan Ban Belakang', 'PSI', 1);
      }
      if (setup.drivetrain !== 'rwd') {
        setSus('tirePressureFront', Number(clamp(sus.tirePressureFront - 2.0, 22, 28.5).toFixed(1)), en ? 'Front Tire Pressure' : 'Tekanan Ban Depan', 'PSI', 1);
      }
      if (isBoosted && eng.boostByGear.length > 0 && !nextEng.boostByGear) {
        const tamed = eng.boostByGear.map((b, i) => (i === 0 ? Number(clamp(b * 0.82, 0.4, 3.2).toFixed(2)) : b));
        nextEng.boostByGear = tamed;
        changes.push({
          label: en ? '1st Gear Boost' : 'Boost Gigi 1 (Anti-Spin)',
          fromText: `${eng.boostByGear[0].toFixed(2)} Bar`,
          toText: `${tamed[0].toFixed(2)} Bar`,
        });
      }
      replyParts.push(
        en
          ? `Lowered driven tire pressure${isBoosted ? ' and trimmed 1st-gear boost' : ''} to reduce wheelspin without giving up cornering camber.`
          : `Tekanan ban penggerak diturunkan sedikit${isBoosted ? ' dan boost gigi 1 dijinakkan' : ''} agar traksi naik tanpa mengorbankan camber tikungan.`
      );
    }
  }

  // 6. LOW / BOTTOMS OUT
  if (/ceper|mentok|gesrot|nyangkut|batu|tanah|lubang|ground\s*clearance|pendek|bottom(s)?\s*out|too\s*low/.test(q)) {
    matchedTopics.push(en ? 'Raise Ride Height' : 'Naikkan Tinggi Mobil');
    const hf = Number(clamp(sus.heightFront + 0.035, -0.05, 0.16).toFixed(3));
    const hr = Number(clamp(sus.heightRear + 0.035, -0.05, 0.16).toFixed(3));
    setSus('heightFront', hf, en ? 'Front Height' : 'Tinggi Depan', 'm', 3);
    setSus('heightRear', hr, en ? 'Rear Height' : 'Tinggi Belakang', 'm', 3);
    replyParts.push(
      en
        ? 'Raised front and rear ride height by +0.035 m to add ground clearance and shock travel.'
        : 'Tinggi suspensi depan dan belakang dinaikkan +0.035 m untuk menambah ground clearance.'
    );
  }

  // 7. BRAKES
  if (/rem|ngerem|lock|ngunci|pakem|blong|brake/.test(q)) {
    matchedTopics.push(en ? 'Brake Tuning' : 'Setelan Rem');
    suggestedTab = 'alignment';
    if (/ngunci|lock|liar/.test(q)) {
      const bf = clamp(aln.brakeForcePct - 10, 70, 115);
      setAln('brakeForcePct', bf, 'Brake Force', '%', 0);
      setSus('reboundRear', clamp(roundTo(sus.reboundRear * 1.15, 100), 3000, 22000), en ? 'Rear Rebound' : 'Rebound Belakang', 'N/m/s');
      replyParts.push(
        en
          ? 'Dropped brake force slightly and added rear rebound damping to keep weight transfer calm under hard braking.'
          : 'Brake Force diturunkan sedikit dan rebound belakang dikencangkan supaya roda tidak gampang mengunci.'
      );
    } else {
      const bf = clamp(Math.min(aln.brakeForcePct + 8, 112), 80, 115);
      setAln('brakeForcePct', bf, 'Brake Force', '%', 0);
      replyParts.push(
        en
          ? `Raised Brake Force Multiplier to ${bf}% for stronger bite before lock-up.`
          : `Brake Force Multiplier dinaikkan ke ${bf}% agar rem lebih pakem tanpa cepat mengunci.`
      );
    }
  }

  // 8. TURBO LAG
  if (/lag|loyo|jambak|ngos|lemot|lambat\s*naik|boost|turbo|tenaga|spool/.test(q) && isBoosted && !hasOptimizationIntent) {
    matchedTopics.push(en ? 'Turbo Response' : 'Respon Turbo & Boost');
    suggestedTab = 'engine';
    const nextAl = Number(clamp(Math.max(eng.maxAntiLagPower, 0.58), 0, 0.9).toFixed(2));
    setEng('maxAntiLagPower', nextAl, 'Max Anti-lag Power', '', 2);
    const boosted = eng.boostByGear.map((b, i) =>
      i === 0 ? Number(clamp(b + 0.1, 0, 3.6).toFixed(2)) : Number(clamp(b + 0.18, 0, 3.6).toFixed(2))
    );
    const maxB = Math.max(...boosted);
    nextEng.boostByGear = boosted;
    nextEng.boostOverride = true;
    changes.push({
      label: en ? 'Peak Boost-by-Gear' : 'Boost-by-Gear (Puncak)',
      fromText: `${Math.max(...eng.boostByGear).toFixed(2)} Bar`,
      toText: `${maxB.toFixed(2)} Bar`,
    });
    if (maxB >= eng.boostCutBar - 0.25) {
      setEng('boostCutBar', Number((maxB + 0.35).toFixed(2)), 'Boost Cut Limit', ' Bar', 2);
    }
    replyParts.push(
      en
        ? 'Raised anti-lag to keep the turbo spooled, bumped boost-by-gear slightly, and pushed boost cut safely above peak target.'
        : 'Anti-lag dinaikkan agar spool turbo selalu siap, Boost-by-Gear ditambah sedikit, dan Boost Cut disesuaikan di atas puncak.'
    );
  }

  // 9. POPS & BANGS
  if (/letup|meletup|pop|bang|overrun|backfire|knalpot|api|flame/.test(q) && !isEv) {
    matchedTopics.push('Pops & Bangs');
    suggestedTab = 'engine';
    setEng('decelExtraFuelPct', clamp(Math.max(eng.decelExtraFuelPct, 28), 0, 60), 'Decel Extra Fuel', '%', 0);
    setEng('decelSparkRetard', clamp(Math.min(eng.decelSparkRetard, -20), -40, 5), 'Decel Spark Retard', '°', 0);
    setEng('afterfireInstantAmt', clamp(Math.max(eng.afterfireInstantAmt, 60), 0, 100), 'Instant Afterfire', '%', 0);
    replyParts.push(
      en
        ? 'Increased overrun fuel, retarded decel spark further, and raised instant afterfire for sharper pops and bangs.'
        : 'Extra fuel overrun ditambah, spark retard dimundurkan, dan Instant Afterfire dinaikkan untuk letupan knalpot.'
    );
  }

  // 10. GEARING / UPHILL / HIGHWAY RPM
  if (/top\s*speed|mentok|napas|gigi\s*(pendek|panjang)|nanjak|tanjak|kargo|berat|hemat|boros|uphill|highway|rpm\s*too\s*high/.test(q) && !hasOptimizationIntent) {
    matchedTopics.push(en ? 'Gear Ratios' : 'Rasio Gigi');
    suggestedTab = 'transmission';
    if (/nanjak|tanjak|kargo|berat|gigi\s*panjang|uphill|cargo|struggle/.test(q)) {
      const nextFd = Number(clamp(tr.finalDrive + 0.3, 1.5, 7.2).toFixed(2));
      nextTr.finalDrive = nextFd;
      if (diff.hasRaceDiff) {
        nextDiff.frontFinalDrive = nextFd;
        nextDiff.rearFinalDrive = nextFd;
      }
      changes.push({
        label: en ? 'Final Drive (Shorter)' : 'Final Drive (Lebih Pendek)',
        fromText: tr.finalDrive.toFixed(2),
        toText: nextFd.toFixed(2),
      });
      replyParts.push(
        en
          ? 'Shortened the final drive slightly to add wheel torque for steep hills and heavy loads.'
          : 'Final Drive dipendekkan sedikit agar torsi roda lebih kuat di tanjakan dan beban berat.'
      );
    } else {
      const nextFd = Number(clamp(tr.finalDrive - 0.25, 1.5, 7.2).toFixed(2));
      nextTr.finalDrive = nextFd;
      if (diff.hasRaceDiff) {
        nextDiff.frontFinalDrive = nextFd;
        nextDiff.rearFinalDrive = nextFd;
      }
      changes.push({
        label: en ? 'Final Drive (Taller)' : 'Final Drive (Lebih Panjang)',
        fromText: tr.finalDrive.toFixed(2),
        toText: nextFd.toFixed(2),
      });
      replyParts.push(
        en
          ? 'Lengthened the final drive slightly to drop highway RPM and gain top-speed headroom.'
          : 'Final Drive dipanjangkan sedikit agar RPM tol lebih rendah dan napas gigi lebih panjang.'
      );
    }
  }

  // 11. NITROUS OXIDE (N2O / NOS)
  if (/\b(n2o|nos|nitrous|nitro)\b/.test(q) && !hasOptimizationIntent) {
    matchedTopics.push('Nitrous Oxide (N2O)');
    suggestedTab = 'engine';
    nextEng.n2oEnabled = true;
    const safeMinGear = 2;
    const safeMinRpm = setup.goal === 'drag' ? 3000 : 3200;
    if (!eng.n2oEnabled || eng.n2oMinGear < safeMinGear) {
      nextEng.n2oMinGear = safeMinGear;
      changes.push({
        label: 'N2O Minimum Gear',
        fromText: `${eng.n2oMinGear} Gear`,
        toText: `${safeMinGear} Gear`,
      });
    }
    if (!eng.n2oEnabled || eng.n2oMinRpm < 2800) {
      nextEng.n2oMinRpm = safeMinRpm;
      changes.push({
        label: 'N2O Minimum RPM',
        fromText: `${eng.n2oMinRpm} RPM`,
        toText: `${safeMinRpm} RPM`,
      });
    }
    if (!isDiesel && eng.targetAfr > 11.8) {
      nextEng.targetAfr = 11.4;
      changes.push({
        label: 'Target AFR (N2O Safe)',
        fromText: `${eng.targetAfr.toFixed(2)} AFR`,
        toText: '11.40 AFR',
      });
    }
    replyParts.push(
      en
        ? `Enabled Nitrous Oxide with safer thresholds (Gear ${safeMinGear}+, ${safeMinRpm} RPM+) and richened AFR to protect the engine.`
        : `Nitrous Oxide diaktifkan dengan setelan aman (mulai Gigi ${safeMinGear}, minimal ${safeMinRpm} RPM) dan AFR ditebalkan agar mesin aman.`
    );
  }

  // 12. FUEL TYPE (87 / 93 / E85 / M100 / N90)
  if (!isDiesel && /\b(87|regular|93|premium|e85|ethanol|etanol|m100|methanol|metanol|n90|nitro\s*90|nitromethane)\b/.test(q) && !hasOptimizationIntent) {
    matchedTopics.push(en ? 'Fuel Type' : 'Tipe Bahan Bakar');
    suggestedTab = 'engine';
    let nextFuel = eng.fuelGrade;
    let label = '';
    if (/\b(n90|nitro\s*90|nitromethane)\b/.test(q)) {
      nextFuel = 'n90';
      label = 'NITRO 90 (N90)';
    } else if (/\b(m100|methanol|metanol)\b/.test(q)) {
      nextFuel = 'm100';
      label = 'M100 (Methanol)';
    } else if (/\b(e85|ethanol|etanol)\b/.test(q)) {
      nextFuel = 'e85';
      label = 'E85';
    } else if (/\b(93|premium)\b/.test(q)) {
      nextFuel = 'premium_93';
      label = 'PREMIUM 93';
    } else if (/\b(87|regular)\b/.test(q)) {
      nextFuel = 'regular_87';
      label = 'REGULAR 87';
    }
    if (nextFuel !== eng.fuelGrade) {
      nextEng.fuelGrade = nextFuel;
      changes.push({
        label: en ? 'Fuel Type' : 'Tipe Bahan Bakar',
        fromText: eng.fuelGrade.toUpperCase(),
        toText: label,
      });
    }
    if ((nextFuel === 'e85' || nextFuel === 'm100' || nextFuel === 'n90') && eng.targetAfr > 11.6) {
      const targetAfr = nextFuel === 'n90' ? 10.6 : nextFuel === 'm100' ? 11.0 : 11.2;
      nextEng.targetAfr = targetAfr;
      changes.push({
        label: 'Target AFR',
        fromText: `${eng.targetAfr.toFixed(2)} AFR`,
        toText: `${targetAfr.toFixed(2)} AFR`,
      });
    }
    replyParts.push(
      en
        ? `Switched fuel type to ${label}${nextEng.targetAfr ? ' and enriched Target AFR for safety' : ''}.`
        : `Tipe bahan bakar diganti ke ${label}${nextEng.targetAfr ? ' dan Target AFR ditebalkan agar aman' : ''}.`
    );
  }

  const hasPatch =
    Object.keys(nextSus).length > 0 ||
    Object.keys(nextAln).length > 0 ||
    Object.keys(nextDiff).length > 0 ||
    Object.keys(nextEng).length > 0 ||
    Object.keys(nextTr).length > 0;

  if (!hasPatch && !hasOptimizationIntent) {
    return {
      id: `fb-${Date.now()}`,
      query,
      matchedTopics: [],
      reply: en
        ? 'Tell me your target (like "optimize for 8.5s 1/4 mile") or a handling symptom like "body roll in corners", "wheelspin on launch", "suspension feels harsh", or "turbo lag".'
        : 'Bilang aja target kamu (misal "optimalin dong, mau ngejar 8.5 detik") atau gejala mobilnya seperti "limbung pas belok", "ban selip pas start", "suspensi terlalu keras", atau "turbo lag".',
      changes: [],
      createdAt: Date.now(),
    };
  }

  const rawPatch: PartialTuningPatch = {};
  if (Object.keys(nextSus).length > 0) rawPatch.suspension = nextSus;
  if (Object.keys(nextAln).length > 0) rawPatch.alignment = nextAln;
  if (Object.keys(nextDiff).length > 0) rawPatch.differentials = nextDiff;
  if (Object.keys(nextEng).length > 0) rawPatch.engine = nextEng;
  if (Object.keys(nextTr).length > 0) rawPatch.transmission = nextTr;
  const patch = clampTuningPatchToLimits(rawPatch, vehicleLimits);

  const targetTune: TuningState = {
    suspension: { ...tune.suspension, ...nextSus },
    alignment: { ...tune.alignment, ...nextAln },
    differentials: { ...tune.differentials, ...nextDiff },
    engine: { ...tune.engine, ...nextEng },
    transmission: { ...tune.transmission, ...nextTr },
  };

  const unlockOptimization: OptimizationState = {
    requested: true,
    targetSummary:
      matchedTopics.join(' · ') ||
      (targetQuarterMileSec !== undefined
        ? `${targetQuarterMileSec.toFixed(2)}s 1/4 Mile`
        : query),
    targetQuarterMileSec,
    customBands: buildCustomBandsForTune(setup, targetTune),
    updatedAt: new Date().toISOString(),
  };

  return {
    id: `fb-${Date.now()}`,
    query,
    matchedTopics,
    reply: replyParts.join(' '),
    crossCheckNotes: crossCheckNotes.length > 0 ? crossCheckNotes : undefined,
    changes,
    patch: hasPatch ? patch : undefined,
    unlockOptimization,
    suggestedTab,
    createdAt: Date.now(),
  };
}
