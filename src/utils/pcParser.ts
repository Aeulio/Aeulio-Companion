import { GearCount, ParsedPcResult, PartialTuningPatch } from '../types/tuning';

const GEAR_KEY_REGEX = /^\$gear_(\d+)$/i;

function pickNumber(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string') {
    const parsed = Number(raw);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function closestGearCount(count: number): GearCount {
  const valid: GearCount[] = [2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 14, 18];
  let best: GearCount = 6;
  let bestDiff = Infinity;
  for (const v of valid) {
    const d = Math.abs(v - count);
    if (d < bestDiff) {
      bestDiff = d;
      best = v;
    }
  }
  return best;
}

/**
 * Mengurai file konfigurasi .pc BeamNG (JSON) dan memetakan `vars` ke parameter tuning.
 */
export function parseBeamNgPcJson(
  text: string,
  fileName = 'config.pc'
): ParsedPcResult {
  let json: Record<string, unknown>;
  try {
    json = JSON.parse(text);
  } catch {
    return {
      success: false,
      fileName,
      matchedFields: [],
      ignoredVarsCount: 0,
      patch: {},
      error: 'Format file bukan JSON .pc yang valid. Pastikan kamu memilih file .pc asli dari folder BeamNG.',
    };
  }

  const vars =
    json && typeof json.vars === 'object' && json.vars !== null
      ? (json.vars as Record<string, unknown>)
      : null;

  if (!vars) {
    return {
      success: false,
      fileName,
      modelName: typeof json.model === 'string' ? json.model : undefined,
      matchedFields: [],
      ignoredVarsCount: 0,
      patch: {},
      error: 'File .pc terbaca, tapi tidak ditemukan objek "vars" tuning di dalamnya.',
    };
  }

  const patch: PartialTuningPatch = {};
  const matchedFields: ParsedPcResult['matchedFields'] = [];
  let ignoredVarsCount = 0;

  const ensureSus = () => {
    if (!patch.suspension) patch.suspension = {};
    return patch.suspension;
  };
  const ensureAln = () => {
    if (!patch.alignment) patch.alignment = {};
    return patch.alignment;
  };
  const ensureDiff = () => {
    if (!patch.differentials) patch.differentials = { hasRaceDiff: true };
    return patch.differentials;
  };
  const ensureEng = () => {
    if (!patch.engine) patch.engine = {};
    return patch.engine;
  };
  const ensureTr = () => {
    if (!patch.transmission) patch.transmission = {};
    return patch.transmission;
  };

  const gearMap = new Map<number, number>();

  for (const [key, raw] of Object.entries(vars)) {
    const val = pickNumber(raw);
    if (val === null) {
      ignoredVarsCount++;
      continue;
    }

    const gearMatch = key.match(GEAR_KEY_REGEX);
    if (gearMatch) {
      const idx = Number(gearMatch[1]);
      if (idx >= 1 && idx <= 18) {
        gearMap.set(idx, Number(val.toFixed(2)));
        matchedFields.push({
          label: `Rasio Gigi ${idx}`,
          rawKey: key,
          rawValue: val,
          mappedValue: val.toFixed(2),
        });
        continue;
      }
    }

    const lower = key.toLowerCase();
    if (lower.includes('spring') && lower.includes('height')) {
      if (lower.endsWith('_f')) {
        ensureSus().heightFront = Number(val.toFixed(3));
        matchedFields.push({ label: 'Tinggi Spring Depan', rawKey: key, rawValue: val, mappedValue: `${val.toFixed(3)} m` });
      } else if (lower.endsWith('_r')) {
        ensureSus().heightRear = Number(val.toFixed(3));
        matchedFields.push({ label: 'Tinggi Spring Belakang', rawKey: key, rawValue: val, mappedValue: `${val.toFixed(3)} m` });
      } else {
        ignoredVarsCount++;
      }
    } else if ((lower.includes('arb') || lower.includes('antiroll') || lower.includes('swaybar')) && lower.endsWith('_f')) {
      ensureSus().arbFront = Math.round(val);
      matchedFields.push({ label: 'Anti-Roll Spring Rate Depan', rawKey: key, rawValue: val, mappedValue: `${Math.round(val)} N/m` });
    } else if ((lower.includes('arb') || lower.includes('antiroll') || lower.includes('swaybar')) && lower.endsWith('_r')) {
      ensureSus().arbRear = Math.round(val);
      matchedFields.push({ label: 'Anti-Roll Spring Rate Belakang', rawKey: key, rawValue: val, mappedValue: `${Math.round(val)} N/m` });
    } else if (lower.includes('spring') && lower.endsWith('_f')) {
      ensureSus().springFront = Math.round(val);
      matchedFields.push({ label: 'Spring Rate Depan', rawKey: key, rawValue: val, mappedValue: `${Math.round(val)} N/m` });
    } else if (lower.includes('spring') && lower.endsWith('_r')) {
      ensureSus().springRear = Math.round(val);
      matchedFields.push({ label: 'Spring Rate Belakang', rawKey: key, rawValue: val, mappedValue: `${Math.round(val)} N/m` });
    } else if (lower.includes('bump') && lower.endsWith('_f')) {
      ensureSus().bumpFront = Math.round(val);
      matchedFields.push({ label: 'Bump Damping Depan', rawKey: key, rawValue: val, mappedValue: `${Math.round(val)} N/m/s` });
    } else if (lower.includes('bump') && lower.endsWith('_r')) {
      ensureSus().bumpRear = Math.round(val);
      matchedFields.push({ label: 'Bump Damping Belakang', rawKey: key, rawValue: val, mappedValue: `${Math.round(val)} N/m/s` });
    } else if (lower.includes('rebound') && lower.endsWith('_f')) {
      ensureSus().reboundFront = Math.round(val);
      matchedFields.push({ label: 'Rebound Damping Depan', rawKey: key, rawValue: val, mappedValue: `${Math.round(val)} N/m/s` });
    } else if (lower.includes('rebound') && lower.endsWith('_r')) {
      ensureSus().reboundRear = Math.round(val);
      matchedFields.push({ label: 'Rebound Damping Belakang', rawKey: key, rawValue: val, mappedValue: `${Math.round(val)} N/m/s` });
    } else if (lower.includes('tirepressure') && lower.endsWith('_f')) {
      ensureSus().tirePressureFront = Number(val.toFixed(1));
      matchedFields.push({ label: 'Tekanan Ban Depan', rawKey: key, rawValue: val, mappedValue: `${val.toFixed(1)} PSI` });
    } else if (lower.includes('tirepressure') && lower.endsWith('_r')) {
      ensureSus().tirePressureRear = Number(val.toFixed(1));
      matchedFields.push({ label: 'Tekanan Ban Belakang', rawKey: key, rawValue: val, mappedValue: `${val.toFixed(1)} PSI` });
    } else if (lower.includes('camber') && lower.includes('_f')) {
      ensureAln().camberFront = Number(val.toFixed(2));
      matchedFields.push({ label: 'Camber Depan', rawKey: key, rawValue: val, mappedValue: `${val.toFixed(2)}%` });
    } else if (lower.includes('camber') && lower.includes('_r')) {
      ensureAln().camberRear = Number(val.toFixed(2));
      matchedFields.push({ label: 'Camber Belakang', rawKey: key, rawValue: val, mappedValue: `${val.toFixed(2)}%` });
    } else if (lower.includes('caster') && lower.includes('_f')) {
      ensureAln().upperCasterFront = Number(val.toFixed(2));
      matchedFields.push({ label: 'Upper Caster Depan', rawKey: key, rawValue: val, mappedValue: `${val.toFixed(2)}%` });
    } else if (lower.includes('toe') && lower.includes('_f')) {
      ensureAln().toeAdjustFront = Number(val.toFixed(2));
      matchedFields.push({ label: 'Toe Depan', rawKey: key, rawValue: val, mappedValue: `${val.toFixed(2)}%` });
    } else if (lower.includes('toe') && lower.includes('_r')) {
      ensureAln().toeAdjustRear = Number(val.toFixed(2));
      matchedFields.push({ label: 'Toe Belakang', rawKey: key, rawValue: val, mappedValue: `${val.toFixed(2)}%` });
    } else if (lower.includes('wheeloffset') && lower.endsWith('_f')) {
      ensureSus().wheelOffsetFront = Number(val.toFixed(3));
      matchedFields.push({ label: 'Wheel Offset Depan', rawKey: key, rawValue: val, mappedValue: `${val.toFixed(3)} +m` });
    } else if (lower.includes('wheeloffset') && lower.endsWith('_r')) {
      ensureSus().wheelOffsetRear = Number(val.toFixed(3));
      matchedFields.push({ label: 'Wheel Offset Belakang', rawKey: key, rawValue: val, mappedValue: `${val.toFixed(3)} +m` });
    } else if (lower.includes('brakebias')) {
      const pct = val <= 1.2 ? Math.round(val * 100) : Math.round(val);
      ensureAln().brakeBiasFrontPct = pct;
      matchedFields.push({ label: 'Brake Bias Depan/Belakang', rawKey: key, rawValue: val, mappedValue: `${pct}%` });
    } else if (lower.includes('brakestrength') || lower.includes('brakeforce')) {
      const pct = val <= 2.5 ? Math.round(val * 100) : Math.round(val);
      ensureAln().brakeForcePct = pct;
      matchedFields.push({ label: 'Brake Force', rawKey: key, rawValue: val, mappedValue: `${pct}%` });
    } else if (lower.includes('ffb') && lower.includes('coef')) {
      const pct = val <= 3 ? Math.round(val * 100) : Math.round(val);
      ensureAln().ffbMultiplierPct = pct;
      matchedFields.push({ label: 'FFB Multiplier', rawKey: key, rawValue: val, mappedValue: `${pct}%` });
    } else if (lower.includes('difftorquesplit')) {
      const pct = val <= 1.2 ? Math.round(val * 100) : Math.round(val);
      ensureDiff().centerTorqueSplitPct = pct;
      matchedFields.push({ label: 'Center Diff Torque Split', rawKey: key, rawValue: val, mappedValue: `${pct}%` });
    } else if (lower.includes('lsdpreload') && (lower.includes('_c') || lower.includes('center'))) {
      ensureDiff().centerPreloadNm = Math.round(val);
      matchedFields.push({ label: 'Center Diff Pre-load', rawKey: key, rawValue: val, mappedValue: `${Math.round(val)} N/m` });
    } else if (lower.includes('lsdpreload') && lower.includes('_f')) {
      ensureDiff().frontPreloadNm = Math.round(val);
      matchedFields.push({ label: 'Front Diff Pre-load', rawKey: key, rawValue: val, mappedValue: `${Math.round(val)} N/m` });
    } else if (lower.includes('lsdpreload') && lower.includes('_r')) {
      ensureDiff().rearPreloadNm = Math.round(val);
      matchedFields.push({ label: 'Rear Diff Pre-load', rawKey: key, rawValue: val, mappedValue: `${Math.round(val)} N/m` });
    } else if (lower.includes('lsdlockcoefrev') || (lower.includes('coastlock') && lower.includes('diff'))) {
      const pct = val <= 1.2 ? Math.round(val * 100) : Math.round(val);
      if (lower.includes('_f')) {
        ensureDiff().frontCoastLockPct = pct;
        matchedFields.push({ label: 'Front Coast Lock', rawKey: key, rawValue: val, mappedValue: `${pct}%` });
      } else if (lower.includes('_c') || lower.includes('center')) {
        ensureDiff().centerCoastLockPct = pct;
        matchedFields.push({ label: 'Center Coast Lock', rawKey: key, rawValue: val, mappedValue: `${pct}%` });
      } else {
        ensureDiff().rearCoastLockPct = pct;
        matchedFields.push({ label: 'Rear Coast Lock', rawKey: key, rawValue: val, mappedValue: `${pct}%` });
      }
    } else if (lower.includes('lsdlockcoef')) {
      const pct = val <= 1.2 ? Math.round(val * 100) : Math.round(val);
      if (lower.includes('_f')) {
        ensureDiff().frontPowerLockPct = pct;
        matchedFields.push({ label: 'Front Power Lock', rawKey: key, rawValue: val, mappedValue: `${pct}%` });
      } else if (lower.includes('_c') || lower.includes('center')) {
        ensureDiff().centerPowerLockPct = pct;
        matchedFields.push({ label: 'Center Power Lock', rawKey: key, rawValue: val, mappedValue: `${pct}%` });
      } else {
        ensureDiff().rearPowerLockPct = pct;
        matchedFields.push({ label: 'Rear Power Lock', rawKey: key, rawValue: val, mappedValue: `${pct}%` });
      }
    } else if (lower.includes('turbotargetrpm')) {
      const rpm = Math.round(val);
      ensureEng().turboTargetRpm = rpm;
      matchedFields.push({ label: 'Turbo Target RPM', rawKey: key, rawValue: val, mappedValue: `${rpm} RPM` });
    } else if (lower.includes('n2o') && lower.includes('gear')) {
      const g = Math.max(1, Math.round(val));
      ensureEng().n2oEnabled = true;
      ensureEng().n2oMinGear = g;
      matchedFields.push({ label: 'N2O Minimum Gear', rawKey: key, rawValue: val, mappedValue: `${g} Gear` });
    } else if (lower.includes('n2o') && lower.includes('rpm')) {
      const rpm = Math.round(val);
      ensureEng().n2oEnabled = true;
      ensureEng().n2oMinRpm = rpm;
      matchedFields.push({ label: 'N2O Minimum RPM', rawKey: key, rawValue: val, mappedValue: `${rpm} RPM` });
    } else if (
      lower.includes('n2o') &&
      (lower.includes('liter') || lower.includes('bottle') || lower.includes('capacity') || lower.includes('size') || lower.includes('volume'))
    ) {
      const liters = Math.max(1, Math.round(val));
      ensureEng().n2oEnabled = true;
      ensureEng().n2oBottleLiters = liters;
      matchedFields.push({ label: 'N2O Bottle Capacity', rawKey: key, rawValue: val, mappedValue: `${liters} Liters` });
    } else if (lower.includes('wastegate')) {
      ensureEng().wastegatePsi = Number(val.toFixed(1));
      ensureEng().boostOverride = true;
      matchedFields.push({ label: 'Wastegate Pressure', rawKey: key, rawValue: val, mappedValue: `${val.toFixed(1)} PSI` });
    } else if (lower.includes('revlimiter') && lower.includes('time')) {
      ensureEng().rpmCutTime = Number(val.toFixed(2));
      matchedFields.push({ label: 'RPM Cut Time', rawKey: key, rawValue: val, mappedValue: `${val.toFixed(2)} s` });
    } else if (lower.includes('revlimiter') || lower.includes('rpmlimit')) {
      const rpm = Math.round(val);
      ensureEng().rpmLimit = rpm;
      ensureTr().redlineRpm = rpm;
      matchedFields.push({ label: 'RPM Limit', rawKey: key, rawValue: val, mappedValue: `${rpm} RPM` });
    } else if (lower.includes('gear_r')) {
      ensureTr().reverseRatio = Number(Math.abs(val).toFixed(2));
      matchedFields.push({ label: 'Reverse Gear Ratio', rawKey: key, rawValue: val, mappedValue: `${Math.abs(val).toFixed(2)} :1` });
    } else if (lower.includes('finaldrive')) {
      const fd = Number(val.toFixed(2));
      if (lower.includes('_f')) {
        ensureDiff().frontFinalDrive = fd;
        ensureTr().finalDrive = fd;
        matchedFields.push({ label: 'Front Final Drive Ratio', rawKey: key, rawValue: val, mappedValue: `${fd.toFixed(2)} :1` });
      } else if (lower.includes('_r')) {
        ensureDiff().rearFinalDrive = fd;
        if (patch.transmission?.finalDrive === undefined) {
          ensureTr().finalDrive = fd;
        }
        matchedFields.push({ label: 'Rear Final Drive Ratio', rawKey: key, rawValue: val, mappedValue: `${fd.toFixed(2)} :1` });
      } else {
        ensureTr().finalDrive = fd;
        ensureDiff().frontFinalDrive = fd;
        ensureDiff().rearFinalDrive = fd;
        matchedFields.push({ label: 'Final Drive Ratio', rawKey: key, rawValue: val, mappedValue: `${fd.toFixed(2)} :1` });
      }
    } else {
      ignoredVarsCount++;
    }
  }

  if (gearMap.size > 0) {
    const maxGear = Math.max(...Array.from(gearMap.keys()));
    const gearCount = closestGearCount(maxGear);
    const ratios = Array.from({ length: gearCount }, (_, idx) => {
      const found = gearMap.get(idx + 1);
      return found !== undefined ? found : Number(Math.max(0.7, 3.2 - idx * 0.42).toFixed(2));
    });
    ensureTr().gearCount = gearCount;
    ensureTr().gearRatios = ratios;
  }

  if (matchedFields.length === 0) {
    return {
      success: false,
      fileName,
      modelName: typeof json.model === 'string' ? json.model : undefined,
      matchedFields: [],
      ignoredVarsCount,
      patch: {},
      error: 'Tidak ada variabel tuning yang dikenali di dalam "vars" file .pc ini.',
    };
  }

  return {
    success: true,
    fileName,
    modelName: typeof json.model === 'string' ? json.model : undefined,
    matchedFields,
    ignoredVarsCount,
    patch,
  };
}
