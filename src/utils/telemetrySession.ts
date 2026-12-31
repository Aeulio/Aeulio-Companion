import {
  BuildGoalType,
  TelemetryPacket,
  TelemetrySessionSummary,
  TuningState,
} from '../types/tuning';

const SIXTY_FT_M = 18.288;
const EIGHTH_MILE_M = 201.168;
const QUARTER_MILE_M = 402.336;

export function createEmptyTelemetrySession(): TelemetrySessionSummary {
  return {
    sampleCount: 0,
    durationSec: 0,
    maxSpeedKmh: 0,
    maxRpm: 0,
    maxBoostBar: 0,
    minBoostBar: 0,
    maxEngineTempC: 0,
    maxOilTempC: 0,
    minOilPressureBar: null,
    maxWotAfr: null,
    minWotAfr: null,
    boostCutHits: 0,
    maxRollDeg: 0,
    maxPitchDeg: 0,
    maxLatG: 0,
    maxLongG: 0,
    maxFrontSlipPct: 0,
    maxRearSlipPct: 0,
    launchSlipPct: 0,
    frontBottomOuts: 0,
    rearBottomOuts: 0,
    maxShockVelMs: 0,
    runActive: false,
    runCompleted: false,
    runElapsedSec: 0,
    runDistanceM: 0,
    zeroToHundredSec: null,
    sixtyFtSec: null,
    eighthMileSec: null,
    quarterMileSec: null,
    quarterTrapKmh: null,
  };
}

export function updateTelemetrySession(
  session: TelemetrySessionSummary,
  packet: TelemetryPacket,
  prevTimestampMs: number | null,
  tune: TuningState,
  goal: BuildGoalType = 'drag'
): { next: TelemetrySessionSummary; justCompletedRun: boolean } {
  if (packet.source === 'idle' || !packet.source) {
    return { next: session, justCompletedRun: false };
  }

  const nowTs = packet.timestamp > 0 ? packet.timestamp : Date.now();
  const rawDtSec =
    prevTimestampMs !== null && nowTs > prevTimestampMs
      ? (nowTs - prevTimestampMs) / 1000
      : 0.033;
  const dtSec = Math.max(0.005, Math.min(0.35, rawDtSec));

  const next: TelemetrySessionSummary = {
    ...session,
    sampleCount: session.sampleCount + 1,
    durationSec: Number((session.durationSec + dtSec).toFixed(2)),
    maxSpeedKmh: Math.max(session.maxSpeedKmh, packet.speedKmh),
    maxRpm: Math.max(session.maxRpm, packet.rpm),
    maxBoostBar: Math.max(session.maxBoostBar, packet.boostBar),
    minBoostBar:
      session.sampleCount === 0
        ? packet.boostBar
        : Math.min(session.minBoostBar, packet.boostBar),
    maxEngineTempC: Math.max(session.maxEngineTempC, packet.engineTempC),
    maxOilTempC: Math.max(session.maxOilTempC, packet.oilTempC),
  };

  if (
    packet.oilPressureBar !== null &&
    packet.oilPressureBar !== undefined &&
    packet.oilPressureBar > 0 &&
    packet.rpm > 1200
  ) {
    next.minOilPressureBar =
      session.minOilPressureBar === null
        ? packet.oilPressureBar
        : Math.min(session.minOilPressureBar, packet.oilPressureBar);
  }

  if (
    packet.afr !== null &&
    packet.afr !== undefined &&
    packet.throttle >= 0.65 &&
    packet.rpm >= 2000
  ) {
    next.maxWotAfr =
      session.maxWotAfr === null ? packet.afr : Math.max(session.maxWotAfr, packet.afr);
    next.minWotAfr =
      session.minWotAfr === null ? packet.afr : Math.min(session.minWotAfr, packet.afr);
  }

  if (
    tune.engine.boostCutBar > 0 &&
    packet.boostBar >= tune.engine.boostCutBar - 0.08
  ) {
    next.boostCutHits += 1;
  }

  if (packet.rollDeg !== null && packet.rollDeg !== undefined) {
    next.maxRollDeg = Math.max(next.maxRollDeg, Math.abs(packet.rollDeg));
  }
  if (packet.pitchDeg !== null && packet.pitchDeg !== undefined) {
    next.maxPitchDeg = Math.max(next.maxPitchDeg, Math.abs(packet.pitchDeg));
  }
  if (packet.gLat !== null && packet.gLat !== undefined) {
    next.maxLatG = Math.max(next.maxLatG, Math.abs(packet.gLat));
  }
  if (packet.gLong !== null && packet.gLong !== undefined) {
    next.maxLongG = Math.max(next.maxLongG, Math.abs(packet.gLong));
  }

  if (packet.wheels) {
    const fl = packet.wheels.fl;
    const fr = packet.wheels.fr;
    const rl = packet.wheels.rl;
    const rr = packet.wheels.rr;

    const frontSlipPct = Math.round(Math.max(fl.slipRatio, fr.slipRatio) * 100);
    const rearSlipPct = Math.round(Math.max(rl.slipRatio, rr.slipRatio) * 100);
    next.maxFrontSlipPct = Math.max(next.maxFrontSlipPct, frontSlipPct);
    next.maxRearSlipPct = Math.max(next.maxRearSlipPct, rearSlipPct);

    if (packet.throttle >= 0.5 && packet.speedKmh <= 75) {
      next.launchSlipPct = Math.max(next.launchSlipPct, frontSlipPct, rearSlipPct);
    }

    if (fl.bottomedOut || fr.bottomedOut) {
      next.frontBottomOuts += 1;
    }
    if (rl.bottomedOut || rr.bottomedOut) {
      next.rearBottomOuts += 1;
    }

    const shockPeak = Math.max(
      Math.abs(fl.suspensionVelMs),
      Math.abs(fr.suspensionVelMs),
      Math.abs(rl.suspensionVelMs),
      Math.abs(rr.suspensionVelMs)
    );
    next.maxShockVelMs = Math.max(next.maxShockVelMs, Number(shockPeak.toFixed(2)));
  }

  let justCompletedRun = false;

  // Detect acceleration launch / run integration
  const speedMs = Math.max(0, packet.speedKmh / 3.6);
  const canStartLaunch =
    !next.runActive &&
    !next.runCompleted &&
    packet.speedKmh >= 2.5 &&
    packet.speedKmh <= 38 &&
    packet.throttle >= 0.45 &&
    packet.gear >= 1;

  if (canStartLaunch) {
    next.runActive = true;
    next.runElapsedSec = dtSec;
    next.runDistanceM = speedMs * dtSec;
  } else if (next.runActive && !next.runCompleted) {
    const prevElapsed = next.runElapsedSec;
    const prevDist = next.runDistanceM;
    const nextElapsed = prevElapsed + dtSec;
    const nextDist = prevDist + speedMs * dtSec;

    next.runElapsedSec = Number(nextElapsed.toFixed(3));
    next.runDistanceM = Number(nextDist.toFixed(2));

    if (next.zeroToHundredSec === null && packet.speedKmh >= 100) {
      next.zeroToHundredSec = Number(nextElapsed.toFixed(3));
    }
    if (next.sixtyFtSec === null && nextDist >= SIXTY_FT_M) {
      next.sixtyFtSec = Number(nextElapsed.toFixed(3));
    }
    if (next.eighthMileSec === null && nextDist >= EIGHTH_MILE_M) {
      next.eighthMileSec = Number(nextElapsed.toFixed(3));
    }
    if (next.quarterMileSec === null && nextDist >= QUARTER_MILE_M) {
      next.quarterMileSec = Number(nextElapsed.toFixed(3));
      next.quarterTrapKmh = Number(packet.speedKmh.toFixed(1));
      next.runActive = false;
      next.runCompleted = true;
      justCompletedRun = true;
    } else if (
      nextDist >= 90 &&
      packet.throttle < 0.1 &&
      (packet.brake > 0.25 || packet.speedKmh < next.maxSpeedKmh * 0.72)
    ) {
      // Driver lifted / braked after a partial pull
      next.runActive = false;
      next.runCompleted = true;
      justCompletedRun = true;
    }
  } else if (
    goal !== 'drag' &&
    !next.runCompleted &&
    next.durationSec >= 9 &&
    next.sampleCount >= 40 &&
    next.maxSpeedKmh >= 55 &&
    (next.maxLatG >= 0.45 || next.maxShockVelMs >= 0.18 || packet.brake > 0.35)
  ) {
    // Non-drag stint (track, drift, rally, cargo) collected rich cornering/bump data
    next.runCompleted = true;
    justCompletedRun = true;
  }

  return { next, justCompletedRun };
}
