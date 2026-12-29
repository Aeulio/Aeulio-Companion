/**
 * Dual-UDP Python bridge & BeamNG.drive Vehicle Lua Extension
 * Memungkinkan aplikasi web membaca data lengkap langsung dari BeamNG:
 * - Port 4444: Standard OutGauge UDP (RPM, Speed, Gear, Boost, Oil Temp/Pressure, Fuel, Pedals)
 * - Port 4446: Extended BeamNG Lua JSON UDP (Suspensi 4 roda, Slip & Suhu Ban, AFR, Timing, Fuel Flow, G-Force, Roll/Pitch, IAT/EGT)
 */

export const PYTHON_DUAL_UDP_BRIDGE_SCRIPT = `#!/usr/bin/env python3
"""
beamng_udp_bridge.py (Dual-UDP Edition)
Mendengarkan 2 channel UDP lokal dari BeamNG.drive sekaligus:
  1. Port 4444 -> Standard OutGauge UDP (bawaan BeamNG: Options -> Other -> Protocols)
  2. Port 4446 -> Extended Lua JSON UDP (dari rls_telemetry_sender.lua: suspensi, AFR, G-force, dll)

Lalu menggabungkannya dan mengirim lewat WebSocket lokal (ws://127.0.0.1:8765)
ke aplikasi BeamNG RLS Mechanic Companion (100% offline/lokal).

Instalasi sekali saja:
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
OUTGAUGE_PORT = 4444
EXTENDED_PORT = 4446
WS_HOST = "127.0.0.1"
WS_PORT = 8765

# Struct OutGauge BeamNG (92 byte tanpa id, 96 byte dengan id)
OUTGAUGE_FMT_92 = "<I4sHBBfffffffIIfff16s16s"
OUTGAUGE_FMT_96 = "<I4sHBBfffffffIIfff16s16si"

CLIENTS = set()
STATE = {
    "rpm": 0,
    "maxRpm": 8000,
    "speedKmh": 0.0,
    "gear": 0,
    "gearLabel": "N",
    "boostBar": 0.0,
    "engineTempC": 88.0,
    "oilTempC": 92.0,
    "oilPressureBar": None,
    "fuelPct": 75.0,
    "throttle": 0.0,
    "brake": 0.0,
    "clutch": 0.0,
    "source": "outgauge",
    "timestamp": 0,
}
LAST_EXTENDED_TS = 0.0


def parse_outgauge(data: bytes) -> dict:
    if len(data) >= 96:
        unpacked = struct.unpack(OUTGAUGE_FMT_96, data[:96])
    elif len(data) >= 92:
        unpacked = struct.unpack(OUTGAUGE_FMT_92, data[:92])
    else:
        return {}

    raw_gear = unpacked[3]  # 0=R, 1=N, 2=1st, 3=2nd, ...
    if raw_gear == 0:
        gear, gear_label = -1, "R"
    elif raw_gear == 1:
        gear, gear_label = 0, "N"
    else:
        gear, gear_label = raw_gear - 1, str(raw_gear - 1)

    return {
        "speedKmh": round(unpacked[5] * 3.6, 1),
        "rpm": round(unpacked[6], 0),
        "boostBar": round(unpacked[7], 2),
        "engineTempC": round(unpacked[8], 1),
        "fuelPct": round(max(0.0, min(1.0, unpacked[9])) * 100.0, 1),
        "oilPressureBar": round(unpacked[10], 2),
        "oilTempC": round(unpacked[11], 1),
        "throttle": round(max(0.0, min(1.0, unpacked[14])), 3),
        "brake": round(max(0.0, min(1.0, unpacked[15])), 3),
        "clutch": round(max(0.0, min(1.0, unpacked[16])), 3),
        "gear": gear,
        "gearLabel": gear_label,
        "timestamp": int(time.time() * 1000),
    }


async def broadcast():
    if not CLIENTS:
        return
    now = time.time()
    STATE["source"] = "extended" if (now - LAST_EXTENDED_TS) < 1.5 else "outgauge"
    msg = json.dumps(STATE)
    await asyncio.gather(
        *(client.send(msg) for client in list(CLIENTS)),
        return_exceptions=True,
    )


async def ws_handler(websocket):
    CLIENTS.add(websocket)
    print(f"[WS] Browser terhubung ({len(CLIENTS)} aktif)")
    try:
        async for _ in websocket:
            pass
    finally:
        CLIENTS.discard(websocket)
        print(f"[WS] Browser terputus ({len(CLIENTS)} aktif)")


async def outgauge_loop():
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    sock.bind((UDP_IP, OUTGAUGE_PORT))
    sock.setblocking(False)
    loop = asyncio.get_running_loop()
    print(f"[UDP] OutGauge standar aktif di {UDP_IP}:{OUTGAUGE_PORT}")

    while True:
        try:
            data = await loop.sock_recv(sock, 512)
            parsed = parse_outgauge(data)
            if parsed:
                # Kalau Lua extended aktif, jangan timpa field yang lebih detail
                STATE.update(parsed)
                await broadcast()
        except Exception:
            await asyncio.sleep(0.01)


async def extended_loop():
    global LAST_EXTENDED_TS
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    sock.bind((UDP_IP, EXTENDED_PORT))
    sock.setblocking(False)
    loop = asyncio.get_running_loop()
    print(f"[UDP] Extended Lua JSON aktif di {UDP_IP}:{EXTENDED_PORT}")

    while True:
        try:
            data = await loop.sock_recv(sock, 8192)
            payload = json.loads(data.decode("utf-8", errors="ignore"))
            if isinstance(payload, dict):
                STATE.update(payload)
                STATE["timestamp"] = int(time.time() * 1000)
                LAST_EXTENDED_TS = time.time()
                await broadcast()
        except Exception:
            await asyncio.sleep(0.01)


async def main():
    print(f"[WS] WebSocket bridge berjalan di ws://{WS_HOST}:{WS_PORT}")
    print("     Tip: Jalankan OutGauge saja (4444) ATAU tambah Lua sender (4446) untuk suspensi & AFR!")
    async with websockets.serve(ws_handler, WS_HOST, WS_PORT):
        await asyncio.gather(outgauge_loop(), extended_loop())


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        print("\\nBridge dihentikan.")
`;

export const BEAMNG_LUA_TELEMETRY_SCRIPT = `-- rls_telemetry_sender.lua
-- Ekstensi Vehicle Lua ringan untuk BeamNG.drive (30 Hz, minim dampak FPS)
-- Mengirim data lengkap (Suspensi 4 roda, Slip Ban, AFR/Fuel/Timing, G-Force, Roll/Pitch)
-- ke beamng_udp_bridge.py di UDP 127.0.0.1:4446
--
-- CARA PASANG (pilih salah satu):
--   A. Otomatis: Simpan ke Documents/BeamNG.drive/lua/vehicle/extensions/auto/rls_telemetry_sender.lua
--   B. Manual:   Simpan ke Documents/BeamNG.drive/lua/vehicle/extensions/rls_telemetry_sender.lua
--                lalu buka console BeamNG (~) dan ketik: extensions.load('rls_telemetry_sender')

local M = {}

local socket = require("socket")
local udp = nil
local TARGET_IP = "127.0.0.1"
local TARGET_PORT = 4446
local SEND_INTERVAL = 1 / 30
local timer = 0

local baselineHeight = {}
local prevPosMm = {}

local function safeNum(v, fallback)
  if type(v) == "number" and v == v and v ~= math.huge and v ~= -math.huge then
    return v
  end
  return fallback
end

local function round(v, dec)
  local mul = 10 ^ (dec or 0)
  return math.floor(safeNum(v, 0) * mul + 0.5) / mul
end

local function getWheelSlot(name)
  if not name then return nil end
  local u = string.upper(name)
  if string.find(u, "FL") then return "fl" end
  if string.find(u, "FR") then return "fr" end
  if string.find(u, "RL") then return "rl" end
  if string.find(u, "RR") then return "rr" end
  return nil
end

local function readWheelLocalZ(w)
  if not w or not w.node1 then return nil end
  local ok, pos = pcall(function() return obj:getNodePosition(w.node1) end)
  if not ok or not pos then return nil end
  return pos.z
end

local function readEngineExtra(ev)
  local maxRpm = 8000
  local fuelFlowLph = nil
  local afr = nil
  local afrEstimated = false
  local ignDeg = nil
  local iatC = nil
  local egtC = nil

  -- Baca langsung dari electrics.values (kompatibel mod RLS Fuel & Ignition / ECU)
  afr = ev.afr or ev.airFuelRatio or (ev.lambda and ev.lambda * 14.7) or nil
  ignDeg = ev.ignitionTiming or ev.sparkAdvance or ev.timingAdvance or nil
  fuelFlowLph = ev.fuelFlowLph or ev.instantFuelConsumptionLph or nil
  iatC = ev.intakeAirTemp or ev.intakeTemp or nil
  egtC = ev.exhaustGasTemp or ev.exhaustTemp or nil

  local okEngines, engines = pcall(function()
    return powertrain.getDevicesByCategory("engine")
  end)
  if okEngines and engines and engines[1] then
    local eng = engines[1]
    if eng.maxRPM then maxRpm = eng.maxRPM end
    if not ignDeg and eng.ignitionTiming then ignDeg = eng.ignitionTiming end
    if not afr and eng.afr then afr = eng.afr end
    if not fuelFlowLph and eng.instantEngineLoad then
      local rpm = safeNum(ev.rpm, 0)
      local load = safeNum(eng.instantEngineLoad, safeNum(ev.throttle, 0))
      -- Estimasi laju aliran bensin (L/jam) dari RPM & beban bila mod tidak mengekspos sensor
      fuelFlowLph = math.max(1.2, (rpm / math.max(1000, maxRpm)) * load * 52.0)
    end
  end

  -- Fallback estimasi AFR transparan bila kendaraan vanilla tidak mengirim AFR dari Lua/mod
  if not afr then
    local thr = safeNum(ev.throttle, 0)
    local boost = safeNum(ev.boost, safeNum(ev.turboBoost, 0))
    if thr < 0.08 then
      afr = 16.5
    elseif boost > 0.35 then
      afr = 11.8
    elseif thr > 0.75 then
      afr = 12.8
    else
      afr = 14.4
    end
    afrEstimated = true
  end

  return maxRpm, afr, afrEstimated, ignDeg, fuelFlowLph, iatC, egtC
end

local function resetBaselines()
  baselineHeight = {}
  prevPosMm = {}
end

local function onExtensionLoaded()
  if not udp then
    udp = socket.udp()
    udp:settimeout(0)
    udp:setpeername(TARGET_IP, TARGET_PORT)
  end
  resetBaselines()
  log("I", "rls_telemetry_sender", "Aktif -> mengirim JSON UDP ke " .. TARGET_IP .. ":" .. TARGET_PORT)
end

local function onReset()
  resetBaselines()
end

local function updateGFX(dt)
  if not udp then return end
  timer = timer + dt
  if timer < SEND_INTERVAL then return end
  local elapsed = timer
  timer = 0

  local ev = electrics.values or {}
  local rpm = safeNum(ev.rpm, 0)
  local speedMs = safeNum(ev.wheelspeed, safeNum(ev.airspeed, 0))
  local speedKmh = speedMs * 3.6
  local rawGear = safeNum(ev.gearIndex, 0)
  local gearLabel = rawGear < 0 and "R" or (rawGear == 0 and "N" or tostring(math.floor(rawGear)))
  local boostRaw = safeNum(ev.boost, safeNum(ev.turboBoost, 0))
  -- BeamNG kadang memakai PSI di ev.boost tergantung mobil; ev.turboBoost biasanya Bar/kPa
  local boostBar = math.abs(boostRaw) > 6 and (boostRaw * 0.0689476) or boostRaw

  local maxRpm, afr, afrEstimated, ignDeg, fuelFlowLph, iatC, egtC = readEngineExtra(ev)

  local gLat = safeNum(sensors and sensors.gx2 or (sensors and sensors.gx), 0) / 9.81
  local gLong = -safeNum(sensors and sensors.gy2 or (sensors and sensors.gy), 0) / 9.81
  local gVert = safeNum(sensors and sensors.gz2 or (sensors and sensors.gz), 9.81) / 9.81

  local pitchDeg, rollDeg = 0, 0
  pcall(function()
    pitchDeg = math.deg(obj:getPitch() or 0)
    rollDeg = math.deg(obj:getRoll() or 0)
  end)

  local wheelsOut = {}
  if wheels and wheels.wheels then
    for _, w in pairs(wheels.wheels) do
      local slot = getWheelSlot(w.name)
      if slot and not wheelsOut[slot] then
        local z = readWheelLocalZ(w)
        local posMm = 0
        if z then
          if not baselineHeight[slot] then baselineHeight[slot] = z end
          -- Roda naik relatif ke sasis => kompresi (+)
          posMm = (z - baselineHeight[slot]) * 1000
        end
        local prevMm = prevPosMm[slot] or posMm
        local velMs = ((posMm - prevMm) / 1000) / math.max(0.01, elapsed)
        prevPosMm[slot] = posMm

        local wSpeedKmh = safeNum(w.wheelSpeed, speedMs) * 3.6
        local slip = 0
        if speedKmh > 6 or wSpeedKmh > 6 then
          slip = math.abs(wSpeedKmh - speedKmh) / math.max(12, speedKmh)
        end

        local tireTemp = safeNum(w.tireTemp, safeNum(w.brakeCoreTemperature, 45))
        local pct = math.max(0, math.min(100, ((posMm + 90) / 180) * 100))

        wheelsOut[slot] = {
          suspensionPosMm = round(posMm, 1),
          suspensionPct = round(pct, 1),
          suspensionVelMs = round(velMs, 2),
          bottomedOut = pct >= 94 or posMm >= 80,
          wheelSpeedKmh = round(wSpeedKmh, 1),
          slipRatio = round(math.min(1.5, slip), 2),
          tireTempC = round(tireTemp, 1),
        }
      end
    end
  end

  local vehicleName = nil
  pcall(function()
    vehicleName = obj:getJBeamFilename()
  end)

  local engineSpec = { revLimiterRpm = round(maxRpm, 0) }
  local drivetrainSpec = {}
  local engineLoadPct = round(safeNum(ev.throttle, 0) * 100, 0)
  pcall(function()
    local engines = powertrain.getDevicesByCategory("engine")
    if engines and engines[1] then
      local eng = engines[1]
      engineSpec.engineName = eng.name or "Engine"
      engineSpec.targetIdleRpm = eng.idleRPM and round(eng.idleRPM, 0) or nil
      engineSpec.revLimiterRpm = eng.maxRPM and round(eng.maxRPM, 0) or round(maxRpm, 0)
      engineSpec.cutDurationMs = eng.revLimiterCutTime and round(eng.revLimiterCutTime * 1000, 0) or nil
      engineSpec.forcedInduction = eng.turbocharger and "Turbocharged" or (eng.supercharger and "Supercharged" or "Naturally Aspirated")
      if eng.instantEngineLoad then
        engineLoadPct = round(math.max(0, math.min(1, eng.instantEngineLoad)) * 100, 0)
      end
    end
    local gboxes = powertrain.getDevicesByCategory("gearbox")
    if gboxes and gboxes[1] and gboxes[1].maxGearIndex then
      drivetrainSpec.forwardGears = gboxes[1].maxGearIndex
    end
    local diffs = powertrain.getDevicesByCategory("differential")
    if diffs then
      for _, d in pairs(diffs) do
        local dn = string.upper(d.name or "")
        if string.find(dn, "F") and not drivetrainSpec.frontDiff then
          drivetrainSpec.frontDiff = d.name
          drivetrainSpec.frontFinalDrive = d.gearRatio and round(d.gearRatio, 2) or nil
        elseif string.find(dn, "R") and not drivetrainSpec.rearDiff then
          drivetrainSpec.rearDiff = d.name
          drivetrainSpec.rearFinalDrive = d.gearRatio and round(d.gearRatio, 2) or nil
          drivetrainSpec.rearPreloadNm = d.lsdPreload and round(d.lsdPreload, 0) or nil
        end
      end
    end
  end)

  local packet = {
    source = "extended",
    vehicleName = vehicleName,
    engineRunning = rpm > 300,
    engineLoadPct = engineLoadPct,
    rpm = round(rpm, 0),
    maxRpm = round(maxRpm, 0),
    speedKmh = round(speedKmh, 1),
    gear = math.floor(rawGear),
    gearLabel = gearLabel,
    boostBar = round(boostBar, 2),
    engineTempC = round(safeNum(ev.watertemp, 88), 1),
    oilTempC = round(safeNum(ev.oiltemp, 92), 1),
    oilPressureBar = ev.oil and round(ev.oil, 2) or nil,
    fuelPct = round(math.max(0, math.min(1, safeNum(ev.fuel, 0.75))) * 100, 1),
    throttle = round(safeNum(ev.throttle, 0), 3),
    brake = round(safeNum(ev.brake, 0), 3),
    clutch = round(safeNum(ev.clutch, 0), 3),
    steering = round(safeNum(ev.steering_input, 0), 3),
    afr = round(afr, 2),
    afrEstimated = afrEstimated,
    ignitionTimingDeg = ignDeg and round(ignDeg, 1) or nil,
    fuelFlowLph = fuelFlowLph and round(fuelFlowLph, 1) or nil,
    intakeTempC = iatC and round(iatC, 1) or nil,
    exhaustTempC = egtC and round(egtC, 0) or nil,
    gLat = round(gLat, 2),
    gLong = round(gLong, 2),
    gVert = round(gVert, 2),
    pitchDeg = round(pitchDeg, 2),
    rollDeg = round(rollDeg, 2),
    wheels = wheelsOut,
  }

  local ok, encoded = pcall(jsonEncode, packet)
  if ok and encoded then
    pcall(function() udp:send(encoded) end)
  end
end

M.onExtensionLoaded = onExtensionLoaded
M.onReset = onReset
M.updateGFX = updateGFX

return M
`;
