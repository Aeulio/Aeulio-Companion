import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createIdleTelemetryPacket,
  evaluateLiveTelemetryAlerts,
  generateDemoTelemetryPacket,
  normalizeTelemetryPacket,
} from './telemetryAnalyzer.ts';

test('normalizeTelemetryPacket safely merges OutGauge & Extended Lua fields', () => {
  const idle = createIdleTelemetryPacket(7800);
  const outgaugeOnly = normalizeTelemetryPacket(
    {
      rpm: 4200,
      speedKmh: 112.5,
      gear: 3,
      boostBar: 0.9,
      oilPressureBar: 3.4,
      throttle: 1.5, // clamped to 1
    },
    idle,
    7800
  );

  assert.equal(outgaugeOnly.source, 'outgauge');
  assert.equal(outgaugeOnly.rpm, 4200);
  assert.equal(outgaugeOnly.throttle, 1);
  assert.equal(outgaugeOnly.oilPressureBar, 3.4);
  assert.equal(outgaugeOnly.wheels, null);

  const extended = normalizeTelemetryPacket(
    {
      source: 'extended',
      afr: 12.1,
      afrEstimated: false,
      ignitionTimingDeg: 18.5,
      fuelFlowLph: 42.3,
      gLat: 1.05,
      gLong: -0.6,
      rollDeg: 2.4,
      wheels: {
        fl: { suspensionPosMm: 82, suspensionVelMs: 0.42, slipRatio: 0.31, tireTempC: 91 },
      },
    },
    outgaugeOnly,
    7800
  );

  assert.equal(extended.source, 'extended');
  assert.equal(extended.afr, 12.1);
  assert.equal(extended.wheels?.fl.bottomedOut, true);
  assert.equal(extended.wheels?.fl.slipRatio, 0.31);
  // Preserves prior OutGauge fields when Lua packet omits them
  assert.equal(extended.rpm, 4200);
});

test('generateDemoTelemetryPacket produces full 4-corner suspension, AFR, and cornering roll', () => {
  const launch = generateDemoTelemetryPacket(0.5, 7800, 11.4);
  assert.equal(launch.source, 'demo');
  assert.ok(launch.wheels !== null && launch.wheels !== undefined);
  assert.ok((launch.gLong ?? 0) > 0.5);
  assert.ok((launch.afr ?? 0) > 9 && (launch.afr ?? 0) < 20);
  assert.ok((launch.wheels!.rl.suspensionPosMm ?? 0) > (launch.wheels!.fl.suspensionPosMm ?? 0));

  const corner = generateDemoTelemetryPacket(5.15, 7800, 11.4);
  assert.ok((corner.gLat ?? 0) > 0.9);
  assert.ok(Math.abs(corner.rollDeg ?? 0) > 2.0);
  assert.ok(corner.wheels!.fl.suspensionPosMm > corner.wheels!.fr.suspensionPosMm);
});

test('evaluateLiveTelemetryAlerts detects lean AFR, bottom-out, wheel slip, and heavy roll', () => {
  const idle = createIdleTelemetryPacket(8000);
  const badPacket = normalizeTelemetryPacket(
    {
      source: 'extended',
      rpm: 6200,
      boostBar: 1.2,
      throttle: 0.95,
      afr: 13.8,
      engineTempC: 108,
      oilPressureBar: 0.9,
      rollDeg: 3.6,
      wheels: {
        fl: { suspensionPosMm: 86, slipRatio: 0.08, tireTempC: 85 },
        fr: { suspensionPosMm: 40, slipRatio: 0.08, tireTempC: 85 },
        rl: { suspensionPosMm: 10, slipRatio: 0.34, tireTempC: 92 },
        rr: { suspensionPosMm: 12, slipRatio: 0.3, tireTempC: 90 },
      },
    },
    idle,
    8000
  );

  const alerts = evaluateLiveTelemetryAlerts(badPacket, 11.5);
  const ids = alerts.map((a) => a.id);
  assert.ok(ids.includes('lean-boost'));
  assert.ok(ids.includes('overheat'));
  assert.ok(ids.includes('low-oil-pressure'));
  assert.ok(ids.includes('bottom-out'));
  assert.ok(ids.includes('wheel-slip'));
  assert.ok(ids.includes('heavy-roll'));
});

test('normalizeTelemetryPacket keeps wheels null when Lua sends empty wheels object or array', () => {
  const idle = createIdleTelemetryPacket(7800);
  const withEmptyObj = normalizeTelemetryPacket({ source: 'extended', rpm: 1500, wheels: {} }, idle, 7800);
  assert.equal(withEmptyObj.wheels, null);

  const withEmptyArr = normalizeTelemetryPacket({ source: 'extended', rpm: 1500, wheels: [] }, idle, 7800);
  assert.equal(withEmptyArr.wheels, null);
});

test('BEAMNG_LUA_TELEMETRY_SCRIPT includes UDP lifecycle, error logging, and unpacked mod guidance', async () => {
  const { BEAMNG_LUA_TELEMETRY_SCRIPT } = await import('../data/telemetryScripts.ts');
  assert.ok(BEAMNG_LUA_TELEMETRY_SCRIPT.includes('ensureUdp'));
  assert.ok(BEAMNG_LUA_TELEMETRY_SCRIPT.includes('udp:sendto'));
  assert.ok(BEAMNG_LUA_TELEMETRY_SCRIPT.includes('onExtensionUnloaded'));
  assert.ok(BEAMNG_LUA_TELEMETRY_SCRIPT.includes('warnedSendErr'));
  assert.ok(BEAMNG_LUA_TELEMETRY_SCRIPT.includes('mods/unpacked/rls_telemetry'));
  assert.ok(BEAMNG_LUA_TELEMETRY_SCRIPT.includes('-nosandbox'));
});

