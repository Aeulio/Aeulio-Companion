import { PartialTuningPatch, TuningState } from '../types/tuning';

export function applyTuningPatch(
  prev: TuningState,
  patch: PartialTuningPatch
): TuningState {
  const nextGearCount =
    patch.transmission?.gearCount ?? prev.transmission.gearCount;

  const nextEngine = {
    ...prev.engine,
    ...(patch.engine ?? {}),
  };

  if (patch.engine?.boostByGear) {
    nextEngine.boostByGear = [...patch.engine.boostByGear];
  } else if (nextGearCount !== prev.engine.boostByGear.length) {
    const last =
      prev.engine.boostByGear[prev.engine.boostByGear.length - 1] ?? 1.0;
    nextEngine.boostByGear = Array.from(
      { length: nextGearCount },
      (_, idx) => prev.engine.boostByGear[idx] ?? last
    );
  }

  if (patch.engine?.boostByRpm) {
    nextEngine.boostByRpm = [...patch.engine.boostByRpm];
  }

  return {
    suspension: {
      ...prev.suspension,
      ...(patch.suspension ?? {}),
    },
    alignment: {
      ...prev.alignment,
      ...(patch.alignment ?? {}),
    },
    differentials: {
      ...prev.differentials,
      ...(patch.differentials ?? {}),
    },
    engine: nextEngine,
    transmission: {
      ...prev.transmission,
      ...(patch.transmission ?? {}),
      gearRatios: patch.transmission?.gearRatios
        ? [...patch.transmission.gearRatios]
        : prev.transmission.gearRatios,
      heavyTruck: {
        ...prev.transmission.heavyTruck,
        ...(patch.transmission?.heavyTruck ?? {}),
      },
    },
  };
}

/**
 * Mengisi field baru secara aman agar data localStorage versi lama tidak pernah error.
 */
export function hydrateTuningState(
  saved: Partial<TuningState> | null | undefined,
  defaults: TuningState
): TuningState {
  if (!saved) return defaults;
  return {
    suspension: {
      ...defaults.suspension,
      ...(saved.suspension ?? {}),
    },
    alignment: {
      ...defaults.alignment,
      ...(saved.alignment ?? {}),
    },
    differentials: {
      ...defaults.differentials,
      ...(saved.differentials ?? {}),
    },
    engine: {
      ...defaults.engine,
      ...(saved.engine ?? {}),
      boostByGear:
        Array.isArray(saved.engine?.boostByGear) && saved.engine!.boostByGear.length > 0
          ? [...saved.engine!.boostByGear]
          : [...defaults.engine.boostByGear],
      boostByRpm:
        Array.isArray(saved.engine?.boostByRpm) && saved.engine!.boostByRpm.length === 6
          ? [...saved.engine!.boostByRpm]
          : [...defaults.engine.boostByRpm],
    },
    transmission: {
      ...defaults.transmission,
      ...(saved.transmission ?? {}),
      gearRatios:
        Array.isArray(saved.transmission?.gearRatios) && saved.transmission!.gearRatios.length > 0
          ? [...saved.transmission!.gearRatios]
          : [...defaults.transmission.gearRatios],
      heavyTruck: {
        ...defaults.transmission.heavyTruck,
        ...(saved.transmission?.heavyTruck ?? {}),
      },
    },
  };
}
