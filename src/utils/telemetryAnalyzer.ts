import {
  TelemetryPacket,
  TelemetrySourceType,
  WheelTelemetry,
  WheelTelemetrySet,
} from '../types/tuning';

export interface LiveTelemetryAlert {
  id: string;
  severity: 'critical' | 'warning';
  message: string;
}

const MAX_STROKE_HALF_MM = 90;

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function toFiniteNumber(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  return null;
}

function normalizeWheel(
  raw: unknown,
  fallback: WheelTelemetry
): WheelTelemetry {
  if (!raw || typeof raw !== 'object') return fallback;
  const obj = raw as Record<string, unknown>;
  const posMm = toFiniteNumber(obj.suspensionPosMm) ?? fallback.suspensionPosMm;
  const rawPct = toFiniteNumber(obj.suspensionPct);
  const pct =
    rawPct !== null
      ? clamp(rawPct, 0, 100)
      : clamp(((posMm + MAX_STROKE_HALF_MM) / (MAX_STROKE_HALF_MM * 2)) * 100, 0, 100);
  const velMs = toFiniteNumber(obj.suspensionVelMs) ?? fallback.suspensionVelMs;
  const wheelSpeedKmh = Math.max(
    0,
    toFiniteNumber(obj.wheelSpeedKmh) ?? fallback.wheelSpeedKmh
  );
  const slipRatio = clamp(toFiniteNumber(obj.slipRatio) ?? fallback.slipRatio, 0, 2);
  const tireTempC = clamp(toFiniteNumber(obj.tireTempC) ?? fallback.tireTempC, -20, 220);
  const bottomedOut =
    typeof obj.bottomedOut === 'boolean' ? obj.bottomedOut : pct >= 94 || posMm >= 80;

  return {
    suspensionPosMm: Number(posMm.toFixed(1)),
    suspensionPct: Number(pct.toFixed(1)),
    suspensionVelMs: Number(velMs.toFixed(2)),
    bottomedOut,
    wheelSpeedKmh: Number(wheelSpeedKmh.toFixed(1)),
    slipRatio: Number(slipRatio.toFixed(2)),
    tireTempC: Number(tireTempC.toFixed(1)),
  };
}

export function createIdleWheel(): WheelTelemetry {
  return {
    suspensionPosMm: 0,
    suspensionPct: 50,
    suspensionVelMs: 0,
    bottomedOut: false,
    wheelSpeedKmh: 0,
    slipRatio: 0,
    tireTempC: 32,
  };
}

export function createIdleWheels(): WheelTelemetrySet {
  return {
    fl: createIdleWheel(),
    fr: createIdleWheel(),
    rl: createIdleWheel(),
    rr: createIdleWheel(),
  };
}

export function createIdleTelemetryPacket(redlineRpm: number): TelemetryPacket {
  return {
    rpm: 0,
    maxRpm: redlineRpm,
    speedKmh: 0,
    gear: 0,
    gearLabel: 'N',
    boostBar: 0,
    engineTempC: 88,
    oilTempC: 92,
    fuelPct: 76,
    throttle: 0,
    brake: 0,
    clutch: 0,
    timestamp: 0,
    source: 'idle',
    oilPressureBar: null,
    afr: null,
    afrEstimated: false,
    ignitionTimingDeg: null,
    fuelFlowLph: null,
    intakeTempC: null,
    exhaustTempC: null,
    steering: 0,
    gLat: 0,
    gLong: 0,
    gVert: 1,
    pitchDeg: 0,
    rollDeg: 0,
    wheels: null,
  };
}

export function normalizeTelemetryPacket(
  raw: unknown,
  prev: TelemetryPacket,
  fallbackMaxRpm: number
): TelemetryPacket {
  if (!raw || typeof raw !== 'object') return prev;
  const obj = raw as Record<string, unknown>;

  const rawSource = obj.source;
  const source: TelemetrySourceType =
    rawSource === 'extended' || rawSource === 'outgauge' || rawSource === 'demo'
      ? rawSource
      : obj.wheels || obj.afr !== undefined || obj.gLat !== undefined
        ? 'extended'
        : 'outgauge';

  const rawWheels = obj.wheels;
  let wheels = prev.wheels ?? null;
  if (rawWheels && typeof rawWheels === 'object' && !Array.isArray(rawWheels)) {
    const wObj = rawWheels as Record<string, unknown>;
    const hasAnyCorner = Boolean(
      (wObj.fl && typeof wObj.fl === 'object') ||
      (wObj.fr && typeof wObj.fr === 'object') ||
      (wObj.rl && typeof wObj.rl === 'object') ||
      (wObj.rr && typeof wObj.rr === 'object')
    );
    if (hasAnyCorner) {
      const base = prev.wheels ?? createIdleWheels();
      wheels = {
        fl: normalizeWheel(wObj.fl, base.fl),
        fr: normalizeWheel(wObj.fr, base.fr),
        rl: normalizeWheel(wObj.rl, base.rl),
        rr: normalizeWheel(wObj.rr, base.rr),
      };
    }
  }

  const maxRpm = Math.max(1000, toFiniteNumber(obj.maxRpm) ?? prev.maxRpm ?? fallbackMaxRpm);
  const gear = toFiniteNumber(obj.gear) ?? prev.gear;
  const gearLabel =
    typeof obj.gearLabel === 'string' && obj.gearLabel.length > 0
      ? obj.gearLabel
      : gear < 0
        ? 'R'
        : gear === 0
          ? 'N'
          : String(Math.round(gear));

  return {
    rpm: clamp(toFiniteNumber(obj.rpm) ?? prev.rpm, 0, maxRpm * 1.15),
    maxRpm,
    speedKmh: Math.max(0, toFiniteNumber(obj.speedKmh) ?? prev.speedKmh),
    gear,
    gearLabel,
    boostBar: clamp(toFiniteNumber(obj.boostBar) ?? prev.boostBar, -1.0, 5.0),
    engineTempC: clamp(toFiniteNumber(obj.engineTempC) ?? prev.engineTempC, -20, 200),
    oilTempC: clamp(toFiniteNumber(obj.oilTempC) ?? prev.oilTempC, -20, 220),
    fuelPct: clamp(toFiniteNumber(obj.fuelPct) ?? prev.fuelPct, 0, 100),
    throttle: clamp(toFiniteNumber(obj.throttle) ?? prev.throttle, 0, 1),
    brake: clamp(toFiniteNumber(obj.brake) ?? prev.brake, 0, 1),
    clutch: clamp(toFiniteNumber(obj.clutch) ?? prev.clutch, 0, 1),
    timestamp: toFiniteNumber(obj.timestamp) ?? Date.now(),
    source,
    oilPressureBar: (() => {
      const rawOil = toFiniteNumber(obj.oilPressureBar);
      if (rawOil !== null && rawOil > 0) return rawOil;
      return prev.source === 'idle' ? null : (prev.oilPressureBar ?? null);
    })(),
    afr: toFiniteNumber(obj.afr) ?? prev.afr ?? null,
    afrEstimated:
      typeof obj.afrEstimated === 'boolean' ? obj.afrEstimated : prev.afrEstimated ?? false,
    ignitionTimingDeg: toFiniteNumber(obj.ignitionTimingDeg) ?? prev.ignitionTimingDeg ?? null,
    fuelFlowLph: toFiniteNumber(obj.fuelFlowLph) ?? prev.fuelFlowLph ?? null,
    intakeTempC: toFiniteNumber(obj.intakeTempC) ?? prev.intakeTempC ?? null,
    exhaustTempC: toFiniteNumber(obj.exhaustTempC) ?? prev.exhaustTempC ?? null,
    steering: toFiniteNumber(obj.steering) ?? prev.steering ?? null,
    gLat: toFiniteNumber(obj.gLat) ?? prev.gLat ?? null,
    gLong: toFiniteNumber(obj.gLong) ?? prev.gLong ?? null,
    gVert: toFiniteNumber(obj.gVert) ?? prev.gVert ?? null,
    pitchDeg: toFiniteNumber(obj.pitchDeg) ?? prev.pitchDeg ?? null,
    rollDeg: toFiniteNumber(obj.rollDeg) ?? prev.rollDeg ?? null,
    wheels,
    vehicleName:
      typeof obj.vehicleName === 'string' && obj.vehicleName.length > 0
        ? obj.vehicleName
        : prev.vehicleName ?? null,
    engineRunning:
      typeof obj.engineRunning === 'boolean' ? obj.engineRunning : prev.engineRunning,
    engineLoadPct: toFiniteNumber(obj.engineLoadPct) ?? prev.engineLoadPct ?? null,
    engineSpec:
      obj.engineSpec && typeof obj.engineSpec === 'object'
        ? { ...(prev.engineSpec ?? {}), ...(obj.engineSpec as Record<string, unknown>) }
        : prev.engineSpec ?? null,
    drivetrainSpec:
      obj.drivetrainSpec && typeof obj.drivetrainSpec === 'object'
        ? { ...(prev.drivetrainSpec ?? {}), ...(obj.drivetrainSpec as Record<string, unknown>) }
        : prev.drivetrainSpec ?? null,
    diagnostics:
      obj.diagnostics && typeof obj.diagnostics === 'object'
        ? { ...(prev.diagnostics ?? {}), ...(obj.diagnostics as Record<string, unknown>) }
        : prev.diagnostics ?? null,
  };
}

function makeDemoWheel(
  posMm: number,
  velMs: number,
  speedKmh: number,
  slipRatio: number,
  tireTempC: number
): WheelTelemetry {
  const clampedMm = clamp(posMm, -90, 90);
  const pct = clamp(((clampedMm + MAX_STROKE_HALF_MM) / (MAX_STROKE_HALF_MM * 2)) * 100, 0, 100);
  return {
    suspensionPosMm: Number(clampedMm.toFixed(1)),
    suspensionPct: Number(pct.toFixed(1)),
    suspensionVelMs: Number(velMs.toFixed(2)),
    bottomedOut: clampedMm >= 74,
    wheelSpeedKmh: Number(Math.max(0, speedKmh).toFixed(1)),
    slipRatio: Number(clamp(slipRatio, 0, 1.5).toFixed(2)),
    tireTempC: Number(tireTempC.toFixed(1)),
  };
}

export function generateDemoTelemetryPacket(
  tSec: number,
  redlineRpm: number,
  targetAfr: number
): TelemetryPacket {
  // 14s realistic run: hard launch -> high-speed sweep corner -> heavy braking
  const cycle = ((tSec % 14) + 14) % 14;
  let gear = 1;
  let speed = 0;
  let throttle = 0.96;
  let brake = 0;
  let clutch = 0;
  let steering = 0;
  let gLong = 0.72;
  let gLat = 0;

  if (cycle < 1.9) {
    gear = 1;
    speed = (cycle / 1.9) * 64;
    gLong = 0.92 - (cycle / 1.9) * 0.14;
    steering = Math.sin(cycle * 3) * 0.05;
  } else if (cycle < 3.9) {
    gear = 2;
    speed = 64 + ((cycle - 1.9) / 2.0) * 52;
    if (cycle < 2.08) {
      clutch = 0.85;
      gLong = -0.15;
    } else {
      gLong = 0.68;
    }
    steering = Math.sin((cycle - 1.9) * 1.4) * 0.1;
  } else if (cycle < 6.4) {
    gear = 3;
    speed = 116 + ((cycle - 3.9) / 2.5) * 44;
    if (cycle < 4.08) clutch = 0.78;
    // Fast right sweeper -> shows suspension roll + lateral G!
    steering = Math.sin(((cycle - 3.9) / 2.5) * Math.PI) * 0.42;
    gLat = Math.sin(((cycle - 3.9) / 2.5) * Math.PI) * 1.18;
    gLong = 0.42;
  } else if (cycle < 9.2) {
    gear = 4;
    speed = 160 + ((cycle - 6.4) / 2.8) * 48;
    if (cycle < 6.58) clutch = 0.75;
    // Fast left sweeper
    steering = -Math.sin(((cycle - 6.4) / 2.8) * Math.PI) * 0.34;
    gLat = -Math.sin(((cycle - 6.4) / 2.8) * Math.PI) * 0.95;
    gLong = 0.34;
  } else if (cycle < 11.4) {
    gear = 5;
    speed = 208 + ((cycle - 9.2) / 2.2) * 28;
    if (cycle < 9.38) clutch = 0.72;
    gLong = 0.24;
    gLat = 0.08 * Math.sin(cycle * 2);
  } else {
    gear = cycle > 12.7 ? 3 : 4;
    const brakeProgress = (cycle - 11.4) / 2.6;
    speed = Math.max(24, 236 - brakeProgress * 196);
    throttle = 0;
    brake = brakeProgress < 0.85 ? 0.88 : 0.45;
    gLong = -1.08 * (brake / 0.88);
    gLat = Math.sin(brakeProgress * Math.PI * 2) * 0.14;
  }

  const gearMaxSpd = [0, 66, 118, 166, 212, 256][gear] ?? 240;
  const rawRpm = Math.max(
    1180,
    Math.min(redlineRpm * 0.96, (speed / gearMaxSpd) * redlineRpm)
  );
  const rpmRatio = rawRpm / Math.max(1000, redlineRpm);
  const effThrottle = throttle * (1 - clutch * 0.72);
  const boost =
    effThrottle > 0.5 ? clamp(rpmRatio * 1.95 - 0.28, -0.2, 1.72) : -0.56;

  // AFR tracks throttle & boost against targetAfr (lean spike briefly on shift lift)
  const afrBase =
    effThrottle < 0.12
      ? 16.4
      : boost > 0.6
        ? targetAfr + Math.sin(tSec * 5.2) * 0.35 + (cycle > 8.4 && cycle < 9.0 ? 0.9 : 0)
        : 13.6 + Math.sin(tSec * 2.1) * 0.25;
  const afr = Number(clamp(afrBase, 9.8, 19.5).toFixed(2));

  // Ignition timing drops as boost rises
  const ignDeg =
    effThrottle < 0.12
      ? 12.0
      : clamp(28 - Math.max(0, boost) * 7.2 - rpmRatio * 2.5, 8.5, 34);

  const fuelFlowLph =
    effThrottle < 0.1 ? 3.2 : Number((12 + rpmRatio * Math.max(0.4, effThrottle) * 58).toFixed(1));

  // Body squat/dive & roll driven directly by G-forces
  const pitchDeg = Number((-gLong * 2.1).toFixed(2)); // + squat (nose up) on accel? Use -nose down dive on brake
  const rollDeg = Number((gLat * 2.6).toFixed(2));
  const roadRipple = Math.sin(tSec * 17.5) * 6.5 + Math.cos(tSec * 27) * 3.2;

  // 4-corner suspension displacement (+mm = bump/compression, -mm = droop/rebound)
  const frontPitchMm = -gLong * 32;
  const rearPitchMm = gLong * 30;
  const leftRollMm = gLat * 28; // positive gLat = right turn -> loads left wheels
  const rightRollMm = -gLat * 28;

  const flPos = frontPitchMm + leftRollMm + roadRipple + (cycle > 11.7 && cycle < 12.2 ? 42 : 0);
  const frPos = frontPitchMm + rightRollMm + roadRipple * 0.9 + (cycle > 11.7 && cycle < 12.2 ? 40 : 0);
  const rlPos = rearPitchMm + leftRollMm - roadRipple * 0.7;
  const rrPos = rearPitchMm + rightRollMm - roadRipple * 0.65;

  const velBase = Math.cos(tSec * 17.5) * 0.34;
  const launchSlip = gear === 1 && cycle < 1.1 ? 0.28 * (1 - cycle / 1.1) : 0;
  const cornerSlip = Math.abs(gLat) > 0.85 ? 0.16 : 0;
  const brakeLockSlip = brake > 0.78 ? 0.2 : 0;

  return {
    rpm: Math.round(rawRpm),
    maxRpm: redlineRpm,
    speedKmh: Number(speed.toFixed(1)),
    gear,
    gearLabel: String(gear),
    boostBar: Number(boost.toFixed(2)),
    engineTempC: Number((89 + rpmRatio * 10.5).toFixed(1)),
    oilTempC: Number((94 + (speed / 250) * 14).toFixed(1)),
    oilPressureBar: Number((1.6 + rpmRatio * 4.1).toFixed(2)),
    fuelPct: Number(Math.max(15, 78 - ((tSec * 0.18) % 40)).toFixed(1)),
    throttle: Number(effThrottle.toFixed(2)),
    brake: Number(brake.toFixed(2)),
    clutch: Number(clutch.toFixed(2)),
    timestamp: Date.now(),
    source: 'demo',
    afr,
    afrEstimated: false,
    ignitionTimingDeg: Number(ignDeg.toFixed(1)),
    fuelFlowLph,
    intakeTempC: Number((31 + Math.max(0, boost) * 16).toFixed(1)),
    exhaustTempC: Number((520 + rpmRatio * 340 + Math.max(0, boost) * 55).toFixed(0)),
    steering: Number(steering.toFixed(2)),
    gLat: Number(gLat.toFixed(2)),
    gLong: Number(gLong.toFixed(2)),
    gVert: Number((1 + Math.sin(tSec * 14) * 0.08).toFixed(2)),
    pitchDeg,
    rollDeg,
    wheels: {
      fl: makeDemoWheel(flPos, velBase + (brake > 0.5 ? 0.32 : -0.05), speed * (1 - brakeLockSlip * 0.3), brakeLockSlip + cornerSlip * 0.7, 74 + Math.abs(gLat) * 16),
      fr: makeDemoWheel(frPos, velBase * 0.9, speed * (1 - brakeLockSlip * 0.25), brakeLockSlip * 0.8 + cornerSlip * 0.5, 76 + Math.abs(gLat) * 18),
      rl: makeDemoWheel(rlPos, -velBase * 0.8 + (gear === 1 ? 0.24 : 0), speed * (1 + launchSlip * 0.6), launchSlip + cornerSlip * 0.85, 79 + launchSlip * 25),
      rr: makeDemoWheel(rrPos, -velBase * 0.75 + (gear === 1 ? 0.22 : 0), speed * (1 + launchSlip * 0.55), launchSlip * 0.95 + cornerSlip * 0.9, 80 + launchSlip * 25),
    },
  };
}

export function evaluateLiveTelemetryAlerts(
  packet: TelemetryPacket,
  targetAfr: number,
  lang: 'en' | 'id' = 'id'
): LiveTelemetryAlert[] {
  const en = lang === 'en';
  const alerts: LiveTelemetryAlert[] = [];

  if (
    packet.afr !== null &&
    packet.afr !== undefined &&
    packet.throttle > 0.65 &&
    packet.boostBar > 0.35 &&
    packet.afr > targetAfr + 0.8
  ) {
    alerts.push({
      id: 'lean-boost',
      severity: 'critical',
      message: en
        ? `Lean AFR (${packet.afr.toFixed(1)} vs target ${targetAfr.toFixed(1)}) at +${packet.boostBar.toFixed(2)} Bar boost — add fuel right away to avoid knock.`
        : `AFR kurus (${packet.afr.toFixed(1)} vs target ${targetAfr.toFixed(1)}) saat boost +${packet.boostBar.toFixed(2)} Bar — kaya-in fuel segera biar aman dari knocking.`,
    });
  }

  if (packet.engineTempC > 105) {
    alerts.push({
      id: 'overheat',
      severity: 'critical',
      message: en
        ? `High coolant temp (${packet.engineTempC.toFixed(1)}°C) — lift off and check cooling or AFR.`
        : `Suhu mesin tinggi (${packet.engineTempC.toFixed(1)}°C) — lepas gas sejenak & cek pendingin/AFR.`,
    });
  }

  if (
    packet.oilPressureBar !== null &&
    packet.oilPressureBar !== undefined &&
    packet.oilPressureBar > 0 &&
    packet.rpm > 2000 &&
    packet.oilPressureBar < 1.2
  ) {
    alerts.push({
      id: 'low-oil-pressure',
      severity: 'critical',
      message: en
        ? `Low oil pressure (${packet.oilPressureBar.toFixed(2)} Bar) at ${Math.round(packet.rpm)} RPM.`
        : `Tekanan oli drop (${packet.oilPressureBar.toFixed(2)} Bar) di ${Math.round(packet.rpm)} RPM.`,
    });
  }

  if (packet.wheels) {
    const entries = [
      ['FL', packet.wheels.fl],
      ['FR', packet.wheels.fr],
      ['RL', packet.wheels.rl],
      ['RR', packet.wheels.rr],
    ] as const;

    const bottomed = entries.filter(([, w]) => w.bottomedOut).map(([name]) => name);
    if (bottomed.length > 0) {
      alerts.push({
        id: 'bottom-out',
        severity: 'warning',
        message: en
          ? `${bottomed.join('/')} suspension near bump stops — stiffen springs or bump damping.`
          : `Suspensi ${bottomed.join('/')} hampir mentok bump stop — pertimbangkan kerasin spring atau bump damping.`,
      });
    }

    const highSlip = entries.filter(([, w]) => w.slipRatio >= 0.25).map(([name]) => name);
    if (highSlip.length > 0) {
      alerts.push({
        id: 'wheel-slip',
        severity: 'warning',
        message: en
          ? `High tire slip on ${highSlip.join('/')} — trim low-gear boost or lower drive-tire PSI.`
          : `Slip ban tinggi di ${highSlip.join('/')} — kurangi boost gigi rendah atau turunkan PSI ban penggerak.`,
      });
    }
  }

  if (packet.rollDeg !== null && packet.rollDeg !== undefined && Math.abs(packet.rollDeg) >= 3.0) {
    alerts.push({
      id: 'heavy-roll',
      severity: 'warning',
      message: en
        ? `Heavy body roll (${Math.abs(packet.rollDeg).toFixed(1)}°) in corners — tighten springs or rebound damping.`
        : `Body roll ${Math.abs(packet.rollDeg).toFixed(1)}° cukup miring saat belok — kencengin spring / rebound biar lebih stabil.`,
    });
  }

  return alerts;
}

export interface AlertStabilizerEntry {
  alert: LiveTelemetryAlert;
  firstSeenMs: number;
  lastSeenMs: number;
  shown: boolean;
}

export interface AlertStabilizerState {
  entries: Record<string, AlertStabilizerEntry>;
}

export const ALERT_WARNING_CONFIRM_MS = 280;
export const ALERT_WARNING_HOLD_MS = 3500;
export const ALERT_CRITICAL_HOLD_MS = 4500;

export function createAlertStabilizerState(): AlertStabilizerState {
  return { entries: {} };
}

export function updateAlertStabilizer(
  prev: AlertStabilizerState,
  rawAlerts: LiveTelemetryAlert[],
  nowMs: number,
  options?: {
    warningConfirmMs?: number;
    warningHoldMs?: number;
    criticalHoldMs?: number;
  }
): { state: AlertStabilizerState; visible: LiveTelemetryAlert[] } {
  const warningConfirmMs = options?.warningConfirmMs ?? ALERT_WARNING_CONFIRM_MS;
  const warningHoldMs = options?.warningHoldMs ?? ALERT_WARNING_HOLD_MS;
  const criticalHoldMs = options?.criticalHoldMs ?? ALERT_CRITICAL_HOLD_MS;

  const nextEntries: Record<string, AlertStabilizerEntry> = {};
  const rawIds = new Set<string>();

  for (const alert of rawAlerts) {
    rawIds.add(alert.id);
    const existing = prev.entries[alert.id];
    if (existing) {
      const sustained =
        alert.severity === 'critical' || nowMs - existing.firstSeenMs >= warningConfirmMs;
      nextEntries[alert.id] = {
        alert,
        firstSeenMs: existing.firstSeenMs,
        lastSeenMs: nowMs,
        shown: existing.shown || sustained,
      };
    } else {
      nextEntries[alert.id] = {
        alert,
        firstSeenMs: nowMs,
        lastSeenMs: nowMs,
        shown: alert.severity === 'critical' || warningConfirmMs <= 0,
      };
    }
  }

  for (const [id, entry] of Object.entries(prev.entries)) {
    if (rawIds.has(id) || !entry.shown) continue;
    const holdMs = entry.alert.severity === 'critical' ? criticalHoldMs : warningHoldMs;
    if (nowMs - entry.lastSeenMs < holdMs) {
      nextEntries[id] = entry;
    }
  }

  const visible = Object.values(nextEntries)
    .filter((entry) => entry.shown)
    .sort((a, b) => {
      if (a.alert.severity !== b.alert.severity) {
        return a.alert.severity === 'critical' ? -1 : 1;
      }
      return b.lastSeenMs - a.lastSeenMs;
    })
    .map((entry) => entry.alert);

  return { state: { entries: nextEntries }, visible };
}

