import { getGoalTargetBands } from '../data/presets';
import { applyVehicleLimitsToBands, getVehicleLimits } from '../data/vehicleLimits';
import {
  AutoTuneChangeItem,
  AutoTuneEvent,
  PartialTuningPatch,
  TelemetryPacket,
  TuningState,
  VehicleSetup,
} from '../types/tuning';

export interface ObdStatusRow {
  label: string;
  value: string;
  status: 'normal' | 'warning' | 'critical' | 'neutral';
}

export interface ObdSnapshot {
  vehicleName: string;
  connectionLabel: string;
  isConnected: boolean;
  ignitionLabel: string;
  engineLoadPct: number;
  diagnosticSummary: string;
  diagnosticHealthy: boolean;
  engineSpecRows: { label: string; value: string }[];
  diagnosticsRows: ObdStatusRow[];
  drivetrainInfo: {
    forwardGears: number;
    transferCase: string;
    shiftResponse: string;
    clutchCondition: string;
    clutchTempC: number;
    fluidQualityPct: number;
    fluidLevelPct: number;
    frontDiff: string;
    frontFinalDrive: number;
    rearDiff: string;
    rearFinalDrive: number;
    rearPreloadNm: number;
    transmissionCondition: string;
  };
}

function fmt(val: number, decimals = 0, lang: 'en' | 'id' = 'id'): string {
  return val.toLocaleString(lang === 'en' ? 'en-US' : 'id-ID', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function roundTo(v: number, step: number): number {
  return Math.round(v / step) * step;
}

export function buildObdSnapshot(
  packet: TelemetryPacket,
  setup: VehicleSetup,
  tune: TuningState,
  lang: 'en' | 'id' = 'id'
): ObdSnapshot {
  const en = lang === 'en';
  const isEv = setup.aspiration === 'ev';
  const isBoosted =
    setup.aspiration === 'turbo' ||
    setup.aspiration === 'supercharged' ||
    (setup.aspiration === 'diesel' && setup.dieselHasTurbo !== false);

  const isConnected =
    packet.source === 'extended' || packet.source === 'outgauge' || packet.source === 'demo';
  const vehicleName = packet.vehicleName || setup.carName || (en ? 'BeamNG Vehicle' : 'Kendaraan BeamNG');
  const engineRunning = packet.engineRunning ?? packet.rpm > 350;
  const engineLoadPct = Math.round(
    clamp(
      packet.engineLoadPct ??
        (engineRunning
          ? 18 + packet.throttle * 78 + Math.max(0, packet.boostBar) * 14
          : 0),
      0,
      100
    )
  );

  // Live diagnostics computed from actual live telemetry + tune limits
  const leanUnderBoost =
    !isEv &&
    packet.afr !== null &&
    packet.afr !== undefined &&
    packet.throttle > 0.6 &&
    packet.boostBar > 0.35 &&
    packet.afr > tune.engine.targetAfr + 0.8;

  const richBog =
    !isEv &&
    packet.afr !== null &&
    packet.afr !== undefined &&
    packet.throttle > 0.6 &&
    packet.afr < 10.6;

  const boostNearCut =
    isBoosted &&
    tune.engine.boostCutBar > 0 &&
    packet.boostBar >= tune.engine.boostCutBar - 0.12;

  const coolantHot = packet.engineTempC > 103;
  const oilHot = packet.oilTempC > 125;
  const oilLow =
    packet.oilPressureBar !== null &&
    packet.oilPressureBar !== undefined &&
    packet.oilPressureBar > 0 &&
    packet.rpm > 2000 &&
    packet.oilPressureBar < 1.2;

  const hasCritical = leanUnderBoost || coolantHot || oilLow || boostNearCut;
  const hasWarning = richBog || oilHot;

  const diagnosticsRows: ObdStatusRow[] = [
    {
      label: 'Output restriction',
      value: packet.diagnostics?.outputRestriction ?? 'None',
      status: 'normal',
    },
    {
      label: 'Forced induction',
      value: boostNearCut
        ? (en ? 'Near Boost Cut' : 'Mepet Boost Cut')
        : packet.diagnostics?.forcedInduction ?? (isBoosted ? 'Normal' : 'N/A (NA)'),
      status: boostNearCut ? 'critical' : isBoosted ? 'normal' : 'neutral',
    },
    {
      label: 'Combustion stability',
      value: leanUnderBoost
        ? 'Unstable (Lean)'
        : packet.diagnostics?.combustionStability ?? 'Normal',
      status: leanUnderBoost ? 'critical' : 'normal',
    },
    {
      label: 'Idle stability',
      value: packet.diagnostics?.idleStability ?? 'Normal',
      status: 'normal',
    },
    {
      label: 'Estimated misfire risk',
      value: leanUnderBoost || richBog ? 'Elevated' : packet.diagnostics?.misfireRisk ?? 'Normal',
      status: leanUnderBoost ? 'critical' : richBog ? 'warning' : 'normal',
    },
    {
      label: 'Mixture (AFR)',
      value: leanUnderBoost
        ? `Lean (${packet.afr?.toFixed(1)})`
        : richBog
          ? `Rich (${packet.afr?.toFixed(1)})`
          : packet.diagnostics?.mixture ?? 'On target',
      status: leanUnderBoost ? 'critical' : richBog ? 'warning' : 'normal',
    },
    {
      label: 'Knock',
      value: leanUnderBoost ? 'High Risk' : packet.diagnostics?.knock ?? 'Normal',
      status: leanUnderBoost ? 'critical' : 'normal',
    },
    {
      label: 'Fuel delivery',
      value:
        packet.fuelPct < 10
          ? 'Low Fuel'
          : packet.diagnostics?.fuelDelivery ?? 'Normal',
      status: packet.fuelPct < 10 ? 'warning' : 'normal',
    },
    {
      label: 'Engine condition',
      value: coolantHot
        ? `Overheat (${packet.engineTempC.toFixed(0)}°C)`
        : oilLow
          ? 'Low Oil Pressure'
          : oilHot
            ? `Hot Oil (${packet.oilTempC.toFixed(0)}°C)`
            : packet.diagnostics?.engineCondition ?? 'Normal',
      status: coolantHot || oilLow ? 'critical' : oilHot ? 'warning' : 'normal',
    },
  ];

  const engineSpecRows = [
    {
      label: 'Engine',
      value:
        packet.engineSpec?.engineName ??
        (isEv
          ? 'Electric Drive Unit'
          : setup.aspiration === 'diesel'
            ? 'Turbo Diesel Engine'
            : `${setup.carName} Engine`),
    },
    {
      label: 'Forced induction',
      value:
        packet.engineSpec?.forcedInduction ??
        (setup.aspiration === 'turbo'
          ? 'Adjustable Aftermarket Turbocharger'
          : setup.aspiration === 'supercharged'
            ? 'Supercharger'
            : setup.aspiration === 'diesel' && setup.dieselHasTurbo !== false
              ? 'Heavy Turbocharger'
              : 'Naturally Aspirated'),
    },
    {
      label: 'Target idle speed',
      value: `${fmt(packet.engineSpec?.targetIdleRpm ?? (setup.aspiration === 'diesel' ? 680 : 750), 0, lang)} rpm`,
    },
    {
      label: 'Rev limiter',
      value: `${fmt(packet.engineSpec?.revLimiterRpm ?? tune.engine.rpmLimit, 0, lang)} rpm`,
    },
    {
      label: 'Limiter strategy',
      value: packet.engineSpec?.limiterStrategy ?? 'Timed cut',
    },
    {
      label: 'Cut duration',
      value: `${packet.engineSpec?.cutDurationMs ?? Math.round(tune.engine.rpmCutTime * 1000)} ms`,
    },
    {
      label: 'Wastegate opening',
      value: isBoosted
        ? `${(packet.engineSpec?.wastegateBar ?? tune.engine.wastegatePsi / 14.5038).toFixed(2)} Bar`
        : '—',
    },
    {
      label: 'Fuel system',
      value:
        packet.engineSpec?.fuelSystem ??
        (isEv ? 'High-Voltage Battery' : setup.aspiration === 'diesel' ? 'Direct Injection Diesel' : 'Standard gasoline'),
    },
    {
      label: 'Fuel in use',
      value:
        packet.engineSpec?.fuelInUse ??
        (isEv
          ? 'Electric'
          : setup.aspiration === 'diesel'
            ? 'Diesel'
            : tune.engine.fuelGrade === 'n90'
              ? 'Nitro 90 (N90)'
              : tune.engine.fuelGrade === 'm100'
                ? 'Methanol (M100)'
                : tune.engine.fuelGrade === 'e85'
                  ? 'E85 Ethanol'
                  : tune.engine.fuelGrade === 'premium_93'
                    ? 'Premium (93 AKI)'
                    : 'Regular (87 AKI)'),
    },
    {
      label: 'Fuel octane',
      value:
        packet.engineSpec?.fuelOctane ??
        (isEv
          ? '—'
          : setup.aspiration === 'diesel'
            ? '50 Cetane'
            : tune.engine.fuelGrade === 'n90'
              ? 'N90 Race'
              : tune.engine.fuelGrade === 'm100'
                ? 'M100 Race'
                : tune.engine.fuelGrade === 'e85'
                  ? 'E85 (~105 AKI)'
                  : tune.engine.fuelGrade === 'premium_93'
                    ? '93 AKI'
                    : '87 AKI'),
    },
  ];

  const dt = packet.drivetrainSpec;
  const drivetrainInfo = {
    forwardGears: dt?.forwardGears ?? tune.transmission.gearCount,
    transferCase:
      dt?.transferCase ??
      (setup.drivetrain === '4wd'
        ? 'Selectable 4WD Transfer Case (2H / 4H / 4L)'
        : setup.drivetrain === 'awd'
          ? 'Sport Active AWD Transfer Case'
          : setup.drivetrain === 'rwd'
            ? 'RWD Driveshaft Direct'
            : 'FWD Transaxle'),
    shiftResponse: dt?.shiftResponse ?? 'Normal',
    clutchCondition: dt?.clutchCondition ?? 'Normal',
    clutchTempC: Math.round(dt?.clutchTempC ?? (24 + packet.clutch * 36 + (packet.speedKmh > 60 ? 12 : 0))),
    fluidQualityPct: Math.round(dt?.fluidQualityPct ?? 88),
    fluidLevelPct: Math.round(dt?.fluidLevelPct ?? 92),
    frontDiff:
      dt?.frontDiff ??
      (setup.drivetrain === 'rwd'
        ? 'None (Steer Hub)'
        : setup.drivetrain === '4wd'
          ? tune.differentials.hasRaceDiff
            ? `Locking Race Front LSD (${tune.differentials.frontPowerLockPct}% / ${tune.differentials.frontCoastLockPct}%)`
            : 'Locking Front Differential (Stock 4WD)'
          : tune.differentials.hasRaceDiff
            ? `Race Adjustable LSD (${tune.differentials.frontPowerLockPct}% / ${tune.differentials.frontCoastLockPct}%)`
            : 'Stock Front Differential'),
    frontFinalDrive:
      dt?.frontFinalDrive ??
      (tune.differentials.hasRaceDiff
        ? tune.differentials.frontFinalDrive
        : tune.transmission.finalDrive),
    rearDiff:
      dt?.rearDiff ??
      (setup.drivetrain === 'fwd'
        ? 'None (Trailing Hub)'
        : setup.drivetrain === '4wd'
          ? tune.differentials.hasRaceDiff
            ? `Locking Race Rear LSD (${tune.differentials.rearPowerLockPct}% / ${tune.differentials.rearCoastLockPct}%)`
            : 'Locking Rear Differential (Stock 4WD)'
          : tune.differentials.hasRaceDiff
            ? `Race Adjustable LSD (${tune.differentials.rearPowerLockPct}% / ${tune.differentials.rearCoastLockPct}%)`
            : 'Stock Rear Differential'),
    rearFinalDrive:
      dt?.rearFinalDrive ??
      (tune.differentials.hasRaceDiff
        ? tune.differentials.rearFinalDrive
        : tune.transmission.finalDrive),
    rearPreloadNm: Math.round(
      dt?.rearPreloadNm ??
        (tune.differentials.hasRaceDiff
          ? tune.differentials.rearPreloadNm
          : setup.goal === 'drift'
            ? 110
            : setup.drivetrain === '4wd'
              ? 90
              : 65)
    ),
    transmissionCondition: dt?.transmissionCondition ?? 'Normal',
  };

  return {
    vehicleName,
    connectionLabel:
      packet.source === 'extended'
        ? 'CONNECTED (Full Lua + OutGauge)'
        : packet.source === 'outgauge'
          ? 'CONNECTED (OutGauge)'
          : packet.source === 'demo'
            ? (en ? 'DEMO SIMULATION' : 'SIMULASI UJI')
            : 'WAITING',
    isConnected,
    ignitionLabel: engineRunning ? 'Engine running' : 'Standby / Off',
    engineLoadPct,
    diagnosticSummary: hasCritical
      ? 'Action needed'
      : hasWarning
        ? 'Minor warnings'
        : 'No issues detected',
    diagnosticHealthy: !hasCritical && !hasWarning,
    engineSpecRows,
    diagnosticsRows,
    drivetrainInfo,
  };
}

/**
 * Live Auto-Tuner engine (100% offline).
 * Membaca data live telemetry (suspensi, roll, slip ban, AFR, boost) lalu
 * otomatis menyesuaikan parameter di app & mengirim pesan santai ke Teman Mekanik
 * lengkap dengan patch Undo agar pengguna bebas membatalkan kapan saja.
 */
export function evaluateLiveAutoTune(
  packet: TelemetryPacket,
  setup: VehicleSetup,
  tune: TuningState,
  lastAppliedByRule: Record<string, number>,
  nowMs = Date.now(),
  cooldownMs = 7000,
  lang: 'en' | 'id' = 'id'
): AutoTuneEvent | null {
  if (packet.source === 'idle' || !packet.source) return null;
  const en = lang === 'en';
  const f = (v: number, d = 0) => fmt(v, d, lang);

  const canRun = (ruleKey: string) =>
    nowMs - (lastAppliedByRule[ruleKey] ?? 0) >= cooldownMs;

  const vehicleLimits = getVehicleLimits(setup.carName);
  const bands = applyVehicleLimitsToBands(
    getGoalTargetBands(setup.goal, setup.drivetrain),
    vehicleLimits
  );
  const { suspension: sus, engine: eng } = tune;
  const isEv = setup.aspiration === 'ev';
  const isBoosted =
    setup.aspiration === 'turbo' ||
    setup.aspiration === 'supercharged' ||
    (setup.aspiration === 'diesel' && setup.dieselHasTurbo !== false);

  // 1. Suspensi terlalu empuk / mentok bump stop (bottom-out)
  if (packet.wheels && canRun('auto-bottom-out')) {
    const frontHit = packet.wheels.fl.bottomedOut || packet.wheels.fr.bottomedOut;
    const rearHit = packet.wheels.rl.bottomedOut || packet.wheels.rr.bottomedOut;
    if (frontHit || rearHit) {
      const nextPatchSus: Partial<TuningState['suspension']> = {};
      const undoSus: Partial<TuningState['suspension']> = {};
      const changes: AutoTuneChangeItem[] = [];

      if (frontHit && sus.springFront < bands.springFront.max * 0.92) {
        const nextSf = clamp(roundTo(sus.springFront * 1.14, 1000), bands.springFront.min, bands.springFront.max);
        const nextBf = clamp(roundTo(sus.bumpFront * 1.15, 100), bands.bumpFront.min, bands.bumpFront.max);
        nextPatchSus.springFront = nextSf;
        nextPatchSus.bumpFront = nextBf;
        undoSus.springFront = sus.springFront;
        undoSus.bumpFront = sus.bumpFront;
        changes.push(
          { label: en ? 'Front Spring' : 'Spring Depan', fromText: `${f(sus.springFront)} N/m`, toText: `${f(nextSf)} N/m` },
          { label: en ? 'Front Bump' : 'Bump Depan', fromText: `${f(sus.bumpFront)} N/m/s`, toText: `${f(nextBf)} N/m/s` }
        );
      }
      if (rearHit && sus.springRear < bands.springRear.max * 0.92) {
        const nextSr = clamp(roundTo(sus.springRear * 1.14, 1000), bands.springRear.min, bands.springRear.max);
        const nextBr = clamp(roundTo(sus.bumpRear * 1.15, 100), bands.bumpRear.min, bands.bumpRear.max);
        nextPatchSus.springRear = nextSr;
        nextPatchSus.bumpRear = nextBr;
        undoSus.springRear = sus.springRear;
        undoSus.bumpRear = sus.bumpRear;
        changes.push(
          { label: en ? 'Rear Spring' : 'Spring Belakang', fromText: `${f(sus.springRear)} N/m`, toText: `${f(nextSr)} N/m` },
          { label: en ? 'Rear Bump' : 'Bump Belakang', fromText: `${f(sus.bumpRear)} N/m/s`, toText: `${f(nextBr)} N/m/s` }
        );
      }

      if (changes.length > 0) {
        const pos = en
          ? (frontHit && rearHit ? 'front & rear' : frontHit ? 'front' : 'rear')
          : (frontHit && rearHit ? 'depan-belakang' : frontHit ? 'depan' : 'belakang');
        return {
          id: `at-${nowMs}-bottom`,
          ruleKey: 'auto-bottom-out',
          title: en
            ? `Suspension bottoming (${pos}) — stiffened automatically`
            : `Suspensi ${pos} mentok — otomatis dikencengin`,
          message: en
            ? `Live sensors caught the ${pos} suspension hitting the bump stops. I raised spring and bump damping so it stops slamming over bumps. Copy the updated values into BeamNG.`
            : `Wah, kebaca live suspensi ${pos} hampir mentok bump stop nih! Udah aku settingin spring & bump-nya lebih kokoh di app biar nggak jeduk lagi. Tinggal kamu input angkanya ke BeamNG ya.`,
          changes,
          patch: { suspension: nextPatchSus },
          undoPatch: { suspension: undoSus },
          createdAt: nowMs,
        };
      }
    }
  }

  // 2. Suspensi terlalu keras / kurang lembut (di rally atau kecepatan guncangan tinggi tapi travel minim)
  if (packet.wheels && canRun('auto-soften-susp')) {
    const wheels = [packet.wheels.fl, packet.wheels.fr, packet.wheels.rl, packet.wheels.rr];
    const maxShockVel = Math.max(...wheels.map((w) => Math.abs(w.suspensionVelMs)));
    const avgAbsPos = wheels.reduce((acc, w) => acc + Math.abs(w.suspensionPosMm), 0) / 4;
    const isStiffOverTarget = sus.springFront > bands.springFront.idealMax * 1.05;
    if (isStiffOverTarget && maxShockVel >= 0.25 && avgAbsPos < 36) {
      const nextSf = clamp(roundTo(sus.springFront * 0.86, 1000), bands.springFront.idealMin, bands.springFront.max);
      const nextSr = clamp(roundTo(sus.springRear * 0.86, 1000), bands.springRear.idealMin, bands.springRear.max);
      const nextBf = clamp(roundTo(sus.bumpFront * 0.88, 100), bands.bumpFront.idealMin, bands.bumpFront.max);
      if (Math.abs(nextSf - sus.springFront) >= 1000) {
        return {
          id: `at-${nowMs}-soften`,
          ruleKey: 'auto-soften-susp',
          title: en
            ? 'Suspension too stiff — softened automatically'
            : 'Suspensi kurang lembut — otomatis diempukin',
          message: en
            ? 'Shock velocity spiked with minimal travel, meaning the springs feel overly stiff and bouncy. I softened spring and bump rates so the tires stay planted.'
            : `Dari bacaan sensor shock live, suspensimu kerasa kurang lembut & gampang mental nih! Udah aku settingin spring & bump-nya biar lebih empuk dan ban tetap nempel. Tinggal kamu salin angkanya ke settingan BeamNG ya.`,
          changes: [
            { label: en ? 'Front Spring' : 'Spring Depan', fromText: `${f(sus.springFront)} N/m`, toText: `${f(nextSf)} N/m` },
            { label: en ? 'Rear Spring' : 'Spring Belakang', fromText: `${f(sus.springRear)} N/m`, toText: `${f(nextSr)} N/m` },
            { label: en ? 'Front Bump' : 'Bump Depan', fromText: `${f(sus.bumpFront)} N/m/s`, toText: `${f(nextBf)} N/m/s` },
          ],
          patch: { suspension: { springFront: nextSf, springRear: nextSr, bumpFront: nextBf } },
          undoPatch: { suspension: { springFront: sus.springFront, springRear: sus.springRear, bumpFront: sus.bumpFront } },
          createdAt: nowMs,
        };
      }
    }
  }

  // 3. Body roll terlalu miring saat belok (limbung)
  if (
    packet.rollDeg !== null &&
    packet.rollDeg !== undefined &&
    Math.abs(packet.rollDeg) >= 2.8 &&
    canRun('auto-roll')
  ) {
    const nextSf = clamp(roundTo(sus.springFront * 1.12, 1000), bands.springFront.min, bands.springFront.max);
    const nextRf = clamp(roundTo(sus.reboundFront * 1.12, 100), bands.reboundFront.min, bands.reboundFront.max);
    if (nextSf > sus.springFront && sus.springFront < bands.springFront.idealMax * 1.15) {
      return {
        id: `at-${nowMs}-roll`,
        ruleKey: 'auto-roll',
        title: en
          ? `Body roll (${Math.abs(packet.rollDeg).toFixed(1)}°) — roll support tightened`
          : `Limbung (${Math.abs(packet.rollDeg).toFixed(1)}°) — anti-roll disesuaikan`,
        message: en
          ? `Cornering roll hit ${Math.abs(packet.rollDeg).toFixed(1)}°. I bumped front spring and rebound slightly so the car settles quicker mid-corner.`
          : `Pas nikung barusan bodi kebaca miring ${Math.abs(packet.rollDeg).toFixed(1)}° nih! Udah aku kencengin spring & rebound depan sedikit biar lebih anteng & satset. Tinggal kamu input ke BeamNG ya.`,
        changes: [
          { label: en ? 'Front Spring' : 'Spring Depan', fromText: `${f(sus.springFront)} N/m`, toText: `${f(nextSf)} N/m` },
          { label: en ? 'Front Rebound' : 'Rebound Depan', fromText: `${f(sus.reboundFront)} N/m/s`, toText: `${f(nextRf)} N/m/s` },
        ],
        patch: { suspension: { springFront: nextSf, reboundFront: nextRf } },
        undoPatch: { suspension: { springFront: sus.springFront, reboundFront: sus.reboundFront } },
        createdAt: nowMs,
      };
    }
  }

  // 4. AFR terlalu kurus saat boost tinggi
  if (
    !isEv &&
    packet.afr !== null &&
    packet.afr !== undefined &&
    packet.throttle > 0.65 &&
    packet.boostBar > 0.35 &&
    packet.afr > eng.targetAfr + 0.8 &&
    canRun('auto-afr-lean')
  ) {
    const nextAfr = Number(clamp(eng.targetAfr - 0.3, 10.6, 13.0).toFixed(1));
    const nextTiming = Number(clamp(eng.ignitionTimingDeg - 1.5, 8, 28).toFixed(1));
    if (nextAfr !== eng.targetAfr) {
      return {
        id: `at-${nowMs}-afr`,
        ruleKey: 'auto-afr-lean',
        title: en
          ? 'Lean AFR under boost — fuel enriched'
          : 'AFR kurus saat boost — bahan bakar ditebalin',
        message: en
          ? `Live AFR read lean (${packet.afr.toFixed(1)}) at +${packet.boostBar.toFixed(2)} Bar boost. I enriched Target AFR and pulled a bit of timing to help prevent knock.`
          : `Eh, AFR live kebaca agak kering (${packet.afr.toFixed(1)}) pas boost +${packet.boostBar.toFixed(2)} Bar! Biar mesin aman dari knocking, udah aku tebelin Target AFR & mundurin sedikit timing. Tinggal input di ECU/RLS kamu ya.`,
        changes: [
          { label: 'Target AFR', fromText: `${eng.targetAfr.toFixed(1)}`, toText: `${nextAfr.toFixed(1)}` },
          { label: 'Ignition Timing', fromText: `${eng.ignitionTimingDeg.toFixed(1)}°`, toText: `${nextTiming.toFixed(1)}°` },
        ],
        patch: { engine: { targetAfr: nextAfr, ignitionTimingDeg: nextTiming } },
        undoPatch: { engine: { targetAfr: eng.targetAfr, ignitionTimingDeg: eng.ignitionTimingDeg } },
        createdAt: nowMs,
      };
    }
  }

  // 5. Boost live mepet Boost Cut
  if (
    isBoosted &&
    eng.boostCutBar > 0 &&
    packet.boostBar >= eng.boostCutBar - 0.12 &&
    canRun('auto-boost-cut')
  ) {
    const nextCut = Number(clamp(packet.boostBar + 0.35, 0.8, 4.2).toFixed(2));
    return {
      id: `at-${nowMs}-cut`,
      ruleKey: 'auto-boost-cut',
      title: en
        ? 'Boost near limit — Boost Cut raised'
        : 'Boost mepet limit — Boost Cut dilonggarin',
      message: en
        ? `Live boost (+${packet.boostBar.toFixed(2)} Bar) almost tripped Boost Cut (${eng.boostCutBar.toFixed(2)} Bar). I gave it a small safety margin so it stops fuel-cutting.`
        : `Boost live (+${packet.boostBar.toFixed(2)} Bar) hampir nyentuh Boost Cut (${eng.boostCutBar.toFixed(2)} Bar) nih! Udah aku naikin tipis batas amannya biar nggak fuel cut nyendat-nyendat.`,
      changes: [
        { label: 'Boost Cut', fromText: `${eng.boostCutBar.toFixed(2)} Bar`, toText: `${nextCut.toFixed(2)} Bar` },
      ],
      patch: { engine: { boostCutBar: nextCut } },
      undoPatch: { engine: { boostCutBar: eng.boostCutBar } },
      createdAt: nowMs,
    };
  }

  // 6. Ban selip tinggi saat akselerasi
  if (packet.wheels && packet.throttle > 0.6 && canRun('auto-slip')) {
    const rearSlip = Math.max(packet.wheels.rl.slipRatio, packet.wheels.rr.slipRatio);
    const frontSlip = Math.max(packet.wheels.fl.slipRatio, packet.wheels.fr.slipRatio);
    if (rearSlip >= 0.25 && setup.drivetrain !== 'fwd' && setup.goal !== 'drift') {
      const nextPr = Number(clamp(sus.tirePressureRear - 1.5, 16, 40).toFixed(1));
      const undoPatch: PartialTuningPatch = { suspension: { tirePressureRear: sus.tirePressureRear } };
      const patch: PartialTuningPatch = { suspension: { tirePressureRear: nextPr } };
      const changes: AutoTuneChangeItem[] = [
        { label: en ? 'Rear Tire PSI' : 'PSI Ban Belakang', fromText: `${sus.tirePressureRear.toFixed(1)} PSI`, toText: `${nextPr.toFixed(1)} PSI` },
      ];
      if (isBoosted && eng.boostByGear[0] > 0.6) {
        const nextB0 = Number(clamp(eng.boostByGear[0] * 0.9, 0.5, 3.2).toFixed(2));
        patch.engine = { boostByGear: eng.boostByGear.map((b, i) => (i === 0 ? nextB0 : b)) };
        undoPatch.engine = { boostByGear: [...eng.boostByGear] };
        changes.push({ label: en ? 'Gear 1 Boost' : 'Boost Gigi 1', fromText: `${eng.boostByGear[0].toFixed(2)} Bar`, toText: `${nextB0.toFixed(2)} Bar` });
      }
      if (nextPr !== sus.tirePressureRear) {
        return {
          id: `at-${nowMs}-slip-r`,
          ruleKey: 'auto-slip',
          title: en
            ? 'Rear wheelspin — added grip'
            : 'Ban belakang selip — grip ditambah',
          message: en
            ? `Rear tires hit ${Math.round(rearSlip * 100)}% slip at throttle. I dropped rear PSI${patch.engine ? ' and trimmed 1st-gear boost' : ''} so power hooks up cleanly.`
            : `Kebaca ban belakang selip ${Math.round(rearSlip * 100)}% pas gas dalem! Udah aku turunin sedikit PSI belakang${patch.engine ? ' & jinakkin boost gigi 1' : ''} biar tenaga langsung nempel aspal.`,
          changes,
          patch,
          undoPatch,
          createdAt: nowMs,
        };
      }
    } else if (frontSlip >= 0.25 && setup.drivetrain !== 'rwd' && setup.goal !== 'drift') {
      const nextPf = Number(clamp(sus.tirePressureFront - 1.5, 16, 40).toFixed(1));
      if (nextPf !== sus.tirePressureFront) {
        return {
          id: `at-${nowMs}-slip-f`,
          ruleKey: 'auto-slip',
          title: en
            ? 'Front wheelspin — lowered front PSI'
            : 'Ban depan selip — PSI diturunin dikit',
          message: en
            ? `Front tires hit ${Math.round(frontSlip * 100)}% slip. I dropped front tire pressure slightly for better traction under power.`
            : `Ban depan kebaca selip ${Math.round(frontSlip * 100)}% nih! Udah aku turunin tekanan ban depan sedikit biar tapak karet lebih gigit saat narik.`,
          changes: [
            { label: en ? 'Front Tire PSI' : 'PSI Ban Depan', fromText: `${sus.tirePressureFront.toFixed(1)} PSI`, toText: `${nextPf.toFixed(1)} PSI` },
          ],
          patch: { suspension: { tirePressureFront: nextPf } },
          undoPatch: { suspension: { tirePressureFront: sus.tirePressureFront } },
          createdAt: nowMs,
        };
      }
    }
  }

  return null;
}
