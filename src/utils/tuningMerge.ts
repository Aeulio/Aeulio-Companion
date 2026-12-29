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

  return {
    suspension: {
      ...prev.suspension,
      ...(patch.suspension ?? {}),
    },
    alignment: {
      ...prev.alignment,
      ...(patch.alignment ?? {}),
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
