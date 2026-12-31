-- rls_telemetry_sender.lua
-- Lightweight Vehicle Lua extension for BeamNG.drive (30 Hz, minimal FPS impact)
-- Sends extended data (4-corner suspension, Tire Slip, AFR/Fuel/Timing, G-Force, Roll/Pitch)
-- to beamng_udp_bridge.py or the Windows desktop app on UDP 127.0.0.1:4446
--
-- INSTALL (auto via desktop app):
--   <UserFolder>/current/mods/unpacked/rls_telemetry/lua/vehicle/extensions/auto/rls_telemetry_sender.lua
--   If UDP 4446 stays 0 while OutGauge 4444 works, add -nosandbox to BeamNG Steam Launch Options.

local M = {}

local okSocket, socket = pcall(require, "socket")
local udp = nil
local TARGET_IP = "127.0.0.1"
local TARGET_PORT = 4446
local SEND_INTERVAL = 1 / 30
local timer = 0
local warnedNoSocket = false
local warnedSendErr = false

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
  local u = string.upper(tostring(name))
  if string.find(u, "FRONT.*LEFT") then return "fl" end
  if string.find(u, "FRONT.*RIGHT") then return "fr" end
  if string.find(u, "REAR.*LEFT") then return "rl" end
  if string.find(u, "REAR.*RIGHT") then return "rr" end
  if string.find(u, "FL") or string.find(u, "F%d+L") then return "fl" end
  if (string.find(u, "FR") and not string.find(u, "FRONT")) or string.find(u, "F%d+R") then return "fr" end
  if string.find(u, "RL") or string.find(u, "R%d+L") then return "rl" end
  if string.find(u, "RR") or string.find(u, "R%d+R") then return "rr" end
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
  local engineLoadPct = round(safeNum(ev.throttle, 0) * 100, 0)

  -- Read directly from electrics.values (compatible with RLS Fuel & Ignition / ECU mods)
  afr = ev.afr or ev.airFuelRatio or (ev.lambda and ev.lambda * 14.7) or nil
  ignDeg = ev.ignitionTiming or ev.sparkAdvance or ev.timingAdvance or nil
  fuelFlowLph = ev.fuelFlowLph or ev.instantFuelConsumptionLph or nil
  iatC = ev.intakeAirTemp or ev.intakeTemp or nil
  egtC = ev.exhaustGasTemp or ev.exhaustTemp or nil

  local okEngines, engines = pcall(function()
    return powertrain and powertrain.getDevicesByCategory("engine") or nil
  end)
  if okEngines and engines and engines[1] then
    local eng = engines[1]
    if eng.maxRPM then maxRpm = eng.maxRPM end
    if not ignDeg and eng.ignitionTiming then ignDeg = eng.ignitionTiming end
    if not afr and eng.afr then afr = eng.afr end
    if eng.instantEngineLoad then
      local load = math.max(0, math.min(1, safeNum(eng.instantEngineLoad, safeNum(ev.throttle, 0))))
      engineLoadPct = round(load * 100, 0)
      if not fuelFlowLph then
        local rpm = safeNum(ev.rpm, 0)
        fuelFlowLph = math.max(1.2, (rpm / math.max(1000, maxRpm)) * load * 52.0)
      end
    end
  end

  -- Fallback AFR estimate when vanilla vehicles do not expose AFR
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

  return maxRpm, afr, afrEstimated, ignDeg, fuelFlowLph, iatC, egtC, engineLoadPct
end

local function resetBaselines()
  baselineHeight = {}
  prevPosMm = {}
end

local function ensureUdp()
  if udp then return true end
  if not okSocket or not socket or not socket.udp then
    if not warnedNoSocket then
      warnedNoSocket = true
      log("W", "rls_telemetry_sender", "LuaSocket unavailable in vehicle VM; cannot send UDP 4446")
    end
    return false
  end
  local ok, sock = pcall(socket.udp)
  if ok and sock then
    pcall(function() sock:settimeout(0) end)
    udp = sock
    log("I", "rls_telemetry_sender", "Active -> sending JSON UDP to " .. TARGET_IP .. ":" .. TARGET_PORT)
    return true
  end
  return false
end

local function onExtensionLoaded()
  resetBaselines()
  ensureUdp()
end

local function onExtensionUnloaded()
  if udp then
    pcall(function() udp:close() end)
    udp = nil
  end
end

local function onReset()
  resetBaselines()
end

local function updateGFX(dt)
  if not ensureUdp() then return end
  timer = timer + (dt or 0)
  if timer < SEND_INTERVAL then return end
  local elapsed = timer
  timer = 0

  local ev = (electrics and electrics.values) or {}
  local rpm = safeNum(ev.rpm, 0)
  local speedMs = safeNum(ev.wheelspeed, safeNum(ev.airspeed, 0))
  local speedKmh = speedMs * 3.6
  local rawGear = safeNum(ev.gearIndex, 0)
  local gearLabel = rawGear < 0 and "R" or (rawGear == 0 and "N" or tostring(math.floor(rawGear)))
  local boostRaw = safeNum(ev.boost, safeNum(ev.turboBoost, 0))
  -- Some vehicles report PSI in ev.boost while ev.turboBoost is typically Bar/kPa
  local boostBar = math.abs(boostRaw) > 6 and (boostRaw * 0.0689476) or boostRaw

  local maxRpm, afr, afrEstimated, ignDeg, fuelFlowLph, iatC, egtC, engineLoadPct = readEngineExtra(ev)

  local gLat = safeNum(sensors and (sensors.gx2 or sensors.gx), 0) / 9.81
  local gLong = -safeNum(sensors and (sensors.gy2 or sensors.gy), 0) / 9.81
  local gVert = safeNum(sensors and (sensors.gz2 or sensors.gz), 9.81) / 9.81

  local pitchDeg, rollDeg = 0, 0
  pcall(function()
    if obj then
      pitchDeg = math.deg(obj:getPitch() or 0)
      rollDeg = math.deg(obj:getRoll() or 0)
    end
  end)

  local wheelsOut = {}
  local wheelCount = 0
  if wheels and wheels.wheels then
    for _, w in pairs(wheels.wheels) do
      local slot = getWheelSlot(w.name)
      if slot and not wheelsOut[slot] then
        local z = readWheelLocalZ(w)
        local posMm = 0
        if z then
          if not baselineHeight[slot] then baselineHeight[slot] = z end
          -- Wheel moving upward relative to chassis = compression (+)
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

        local tireTemp = safeNum(w.tireTemp, safeNum(w.tireTempC, safeNum(w.brakeCoreTemperature, 45)))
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
        wheelCount = wheelCount + 1
      end
    end
  end

  local vehicleName = nil
  pcall(function()
    if obj then vehicleName = obj:getJBeamFilename() end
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
    oilPressureBar = (type(ev.oilPressure) == "number" and ev.oilPressure > 0) and round(ev.oilPressure, 2) or nil,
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
    wheels = wheelCount > 0 and wheelsOut or nil,
  }

  if jsonEncode then
    local ok, encoded = pcall(jsonEncode, packet)
    if ok and encoded then
      local sendOk, sent, err = pcall(function() return udp:sendto(encoded, TARGET_IP, TARGET_PORT) end)
      if (not sendOk or not sent) and not warnedSendErr then
        warnedSendErr = true
        log("E", "rls_telemetry_sender", "UDP 4446 send failed (check -nosandbox Steam flag): " .. tostring(err or sent))
      end
    end
  end
end

M.onInit = onExtensionLoaded
M.onExtensionLoaded = onExtensionLoaded
M.onExtensionUnloaded = onExtensionUnloaded
M.onReset = onReset
M.updateGFX = updateGFX

return M
