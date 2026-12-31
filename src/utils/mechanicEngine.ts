import { getGoalTargetBands } from '../data/presets';
import { applyVehicleLimitsToBands, getVehicleLimits } from '../data/vehicleLimits';
import {
  CustomOptimizationBands,
  GoalTargetBands,
  MechanicAdvice,
  TuningState,
  VehicleSetup,
} from '../types/tuning';
import { calcRpmAtSpeed, BAR_TO_PSI } from './physics';

type EngineLang = 'en' | 'id';

export interface MechanicEvalOptions {
  optimizationRequested?: boolean;
  customBands?: CustomOptimizationBands;
}

function formatNum(val: number, decimals = 0, lang: EngineLang = 'id'): string {
  return val.toLocaleString(lang === 'en' ? 'en-US' : 'id-ID', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function goalLabel(goal: VehicleSetup['goal'], lang: EngineLang): string {
  if (lang === 'en') {
    switch (goal) {
      case 'drag':
        return 'drag racing';
      case 'track':
        return 'track/circuit';
      case 'drift':
        return 'drifting';
      case 'rally':
        return 'rally/off-road';
      case 'daily_cargo':
        return 'daily/cargo hauling';
    }
  }
  switch (goal) {
    case 'drag':
      return 'drag race';
    case 'track':
      return 'track/circuit';
    case 'drift':
      return 'drift';
    case 'rally':
      return 'rally/off-road';
    case 'daily_cargo':
      return 'daily/hauling kargo';
  }
}

export function evaluateMechanicAdvice(
  setup: VehicleSetup,
  tune: TuningState,
  lang: EngineLang = 'id',
  options?: MechanicEvalOptions
): MechanicAdvice[] {
  const en = lang === 'en';
  const optimizationRequested = options?.optimizationRequested ?? true;
  const customBands = options?.customBands;
  const fixLbl = en ? 'Apply Fix' : 'Terapkan Saran Mekanik';
  const fmt = (v: number, d = 0) => formatNum(v, d, lang);
  const advice: MechanicAdvice[] = [];
  const vehicleLimits = getVehicleLimits(setup.carName);
  const baseBands = applyVehicleLimitsToBands(
    getGoalTargetBands(setup.goal, setup.drivetrain),
    vehicleLimits
  );
  const mergeBand = <K extends keyof GoalTargetBands>(key: K) => {
    const custom = customBands?.[key];
    return custom
      ? { ...baseBands[key], idealMin: custom.idealMin, idealMax: custom.idealMax }
      : baseBands[key];
  };
  const bands: GoalTargetBands = {
    springFront: mergeBand('springFront'),
    springRear: mergeBand('springRear'),
    bumpFront: mergeBand('bumpFront'),
    bumpRear: mergeBand('bumpRear'),
    reboundFront: mergeBand('reboundFront'),
    reboundRear: mergeBand('reboundRear'),
    heightFront: mergeBand('heightFront'),
    heightRear: mergeBand('heightRear'),
    tirePressureFront: mergeBand('tirePressureFront'),
    tirePressureRear: mergeBand('tirePressureRear'),
    camberFront: mergeBand('camberFront'),
    camberRear: mergeBand('camberRear'),
    casterFront: mergeBand('casterFront'),
    toeAdjustFront: mergeBand('toeAdjustFront'),
    toeAdjustRear: mergeBand('toeAdjustRear'),
    brakeBiasFrontPct: mergeBand('brakeBiasFrontPct'),
    brakeForcePct: mergeBand('brakeForcePct'),
  };
  const { suspension: sus, alignment: aln, differentials: diff, engine: eng, transmission: tr } = tune;
  const gText = goalLabel(setup.goal, lang);
  const isBoosted =
    setup.aspiration === 'turbo' ||
    setup.aspiration === 'supercharged' ||
    (setup.aspiration === 'diesel' && setup.dieselHasTurbo !== false);
  const isEv = setup.aspiration === 'ev';
  const isDiesel = setup.aspiration === 'diesel';

  // Before the user asks Mechanic Buddy to optimize for their car & target,
  // only flag hard physical safety hazards (do not guess "Optimal" or subjective bands).
  if (!optimizationRequested) {
    if (!isEv) {
      if (!isDiesel && isBoosted && eng.targetAfr > 13.4) {
        advice.push({
          id: 'afr-lean-boost',
          severity: 'critical',
          category: 'engine',
          title: en ? 'AFR dangerously lean under boost' : 'AFR terlalu kering (bahaya untuk boost)',
          message: en
            ? `Target AFR ${eng.targetAfr.toFixed(1)} runs dangerously hot under boost and risks knock. Richen to 11.4–12.0.`
            : `Target AFR ${eng.targetAfr.toFixed(1)} terlalu kering dan rawan knocking saat boost masuk. Tebalkan ke 11.4–12.0.`,
          currentText: `${eng.targetAfr.toFixed(1)} AFR`,
          targetText: '11.6 AFR',
          fixLabel: fixLbl,
          patch: { engine: { targetAfr: 11.6 } },
        });
      }
      if (!isDiesel && isBoosted && eng.ignitionTimingDeg > 26) {
        advice.push({
          id: 'timing-too-advanced',
          severity: 'critical',
          category: 'engine',
          title: en ? 'Ignition timing too advanced for boost' : 'Ignition timing terlalu maju saat boost',
          message: en
            ? `${eng.ignitionTimingDeg.toFixed(1)}° risks detonation under boost. Pull back into 14°–18°.`
            : `Timing ${eng.ignitionTimingDeg.toFixed(1)}° berisiko detonasi saat boost masuk. Mundurkan ke 14°–18°.`,
          currentText: `${eng.ignitionTimingDeg.toFixed(1)}°`,
          targetText: '16.0°',
          fixLabel: fixLbl,
          patch: { engine: { ignitionTimingDeg: 16 } },
        });
      }
      if (isBoosted && eng.boostOverride && eng.boostByGear.length > 0) {
        const maxGearBoost = Math.max(...eng.boostByGear);
        if (maxGearBoost >= eng.boostCutBar - 0.1) {
          const safeCut = Number((maxGearBoost + 0.35).toFixed(2));
          advice.push({
            id: 'boost-cut-too-close',
            severity: 'critical',
            category: 'engine',
            title: en ? 'Boost cut too close to target' : 'Boost Cut terlalu dekat dengan target boost',
            message: en
              ? `Peak boost ${maxGearBoost.toFixed(2)} Bar is brushing the ${eng.boostCutBar.toFixed(2)} Bar cut limit. Raise cut to ${safeCut.toFixed(2)} Bar to prevent fuel cut.`
              : `Boost puncak ${maxGearBoost.toFixed(2)} Bar terlalu mepet dengan Boost Cut ${eng.boostCutBar.toFixed(2)} Bar. Naikkan ke ${safeCut.toFixed(2)} Bar agar tidak nyendat.`,
            currentText: `${eng.boostCutBar.toFixed(2)} Bar`,
            targetText: `${safeCut.toFixed(2)} Bar`,
            fixLabel: fixLbl,
            patch: { engine: { boostCutBar: safeCut } },
          });
        }
      }
    }
    return advice;
  }

  // 1. FRONT SPRING RATE
  const sfIdealMid = Math.round(
    (bands.springFront.idealMin + bands.springFront.idealMax) / 2
  );
  if (sus.springFront > bands.springFront.idealMax * 1.08) {
    advice.push({
      id: 'spring-front-stiff',
      severity: sus.springFront > bands.springFront.idealMax * 1.35 ? 'critical' : 'warning',
      category: 'suspension',
      title: en ? 'Front springs too stiff' : 'Spring depan terlalu keras',
      message: en
        ? `${fmt(sus.springFront)} N/m front springs are stiff for ${gText}. The front tires will skip over bumps and lose grip. Soften toward ${fmt(bands.springFront.idealMin)}–${fmt(bands.springFront.idealMax)} N/m.`
        : `Spring depan ${fmt(sus.springFront)} N/m terlalu keras untuk ${gText}. Ban gampang mantul dan kehilangan grip di permukaan tidak rata; turunkan ke ${fmt(bands.springFront.idealMin)}–${fmt(bands.springFront.idealMax)} N/m.`,
      currentText: `${fmt(sus.springFront)} N/m`,
      targetText: `${fmt(bands.springFront.idealMin)}–${fmt(bands.springFront.idealMax)} N/m`,
      fixLabel: fixLbl,
      patch: { suspension: { springFront: sfIdealMid } },
    });
  } else if (sus.springFront < bands.springFront.idealMin * 0.92) {
    advice.push({
      id: 'spring-front-soft',
      severity: sus.springFront < bands.springFront.idealMin * 0.72 ? 'critical' : 'warning',
      category: 'suspension',
      title: en ? 'Front springs too soft' : 'Spring depan terlalu empuk',
      message: en
        ? `${fmt(sus.springFront)} N/m front springs are soft for ${gText}, causing dive under braking and extra body roll. Raise into ${fmt(bands.springFront.idealMin)}–${fmt(bands.springFront.idealMax)} N/m.`
        : `Spring depan ${fmt(sus.springFront)} N/m terlalu empuk untuk ${gText}. Hidung gampang menukik dan bodi limbung; naikkan ke ${fmt(bands.springFront.idealMin)}–${fmt(bands.springFront.idealMax)} N/m.`,
      currentText: `${fmt(sus.springFront)} N/m`,
      targetText: `${fmt(bands.springFront.idealMin)}–${fmt(bands.springFront.idealMax)} N/m`,
      fixLabel: fixLbl,
      patch: { suspension: { springFront: sfIdealMid } },
    });
  }

  // 2. REAR SPRING RATE
  const srIdealMid = Math.round(
    (bands.springRear.idealMin + bands.springRear.idealMax) / 2
  );
  if (sus.springRear > bands.springRear.idealMax * 1.1) {
    advice.push({
      id: 'spring-rear-stiff',
      severity: 'warning',
      category: 'suspension',
      title: en ? 'Rear springs too stiff' : 'Spring belakang kelewat kaku',
      message: en
        ? `${fmt(sus.springRear)} N/m rear springs make the rear hop and break traction in ${gText}. Soften to ${fmt(bands.springRear.idealMin)}–${fmt(bands.springRear.idealMax)} N/m.`
        : `Spring belakang ${fmt(sus.springRear)} N/m bikin buritan gampang selip atau loncat di ${gText}. Turunkan ke ${fmt(bands.springRear.idealMin)}–${fmt(bands.springRear.idealMax)} N/m.`,
      currentText: `${fmt(sus.springRear)} N/m`,
      targetText: `${fmt(bands.springRear.idealMin)}–${fmt(bands.springRear.idealMax)} N/m`,
      fixLabel: fixLbl,
      patch: { suspension: { springRear: srIdealMid } },
    });
  } else if (sus.springRear < bands.springRear.idealMin * 0.9) {
    advice.push({
      id: 'spring-rear-soft',
      severity: setup.goal === 'daily_cargo' ? 'critical' : 'warning',
      category: 'suspension',
      title: en ? 'Rear springs under-sprung' : 'Spring belakang kurang menopang',
      message: en
        ? setup.goal === 'daily_cargo'
          ? `${fmt(sus.springRear)} N/m rear springs will sag and sway under cargo. Stiffen to ${fmt(bands.springRear.idealMin)}–${fmt(bands.springRear.idealMax)} N/m.`
          : `${fmt(sus.springRear)} N/m rear springs feel loose for ${gText}. Raise to ${fmt(bands.springRear.idealMin)}–${fmt(bands.springRear.idealMax)} N/m.`
        : setup.goal === 'daily_cargo'
          ? `Spring belakang ${fmt(sus.springRear)} N/m terlalu empuk saat bawa kargo. Naikkan ke ${fmt(bands.springRear.idealMin)}–${fmt(bands.springRear.idealMax)} N/m.`
          : `Spring belakang ${fmt(sus.springRear)} N/m kurang padat untuk ${gText}. Naikkan ke ${fmt(bands.springRear.idealMin)}–${fmt(bands.springRear.idealMax)} N/m.`,
      currentText: `${fmt(sus.springRear)} N/m`,
      targetText: `${fmt(bands.springRear.idealMin)}–${fmt(bands.springRear.idealMax)} N/m`,
      fixLabel: fixLbl,
      patch: { suspension: { springRear: srIdealMid } },
    });
  }

  // 3. DAMPING RATIO
  const frontRebRatio = sus.bumpFront > 0 ? sus.reboundFront / sus.bumpFront : 0;
  if (setup.goal !== 'drag' && frontRebRatio < 1.15) {
    const recReb = Math.round(sus.bumpFront * 1.5);
    advice.push({
      id: 'damping-rebound-low',
      severity: 'warning',
      category: 'suspension',
      title: en ? 'Front rebound damping too low' : 'Rebound depan kurang nahan',
      message: en
        ? `Front rebound/bump ratio is ${frontRebRatio.toFixed(2)}x, so the nose bounces back quickly over bumps. Raise rebound to about ${fmt(recReb)} N/m/s (1.5x bump).`
        : `Rasio rebound/bump depan cuma ${frontRebRatio.toFixed(2)}x sehingga suspensi cepat memantul balik. Set rebound depan ke ~${fmt(recReb)} N/m/s (sekitar 1,5x bump).`,
      currentText: `${fmt(sus.reboundFront)} N/m/s`,
      targetText: `~${fmt(recReb)} N/m/s`,
      fixLabel: fixLbl,
      patch: { suspension: { reboundFront: recReb } },
    });
  }

  // 4. TIRE PRESSURE IMBALANCE
  const pDiff = Math.abs(sus.tirePressureFront - sus.tirePressureRear);
  const isAllWheel = setup.drivetrain === 'awd' || setup.drivetrain === '4wd';
  const dtLabel = setup.drivetrain.toUpperCase();
  if (
    isAllWheel &&
    setup.goal === 'drag' &&
    (pDiff >= 5 ||
      sus.tirePressureFront < 20 ||
      sus.tirePressureFront > 26 ||
      sus.tirePressureRear < 18 ||
      sus.tirePressureRear > 24)
  ) {
    const recPf = setup.drivetrain === '4wd' ? 23.0 : 23.5;
    const recPr = setup.drivetrain === '4wd' ? 21.0 : 20.5;
    advice.push({
      id: 'tire-awd-drag-imbalance',
      severity: pDiff >= 8 ? 'critical' : 'warning',
      category: 'suspension',
      title: en ? `${dtLabel} drag tire pressures uneven` : `Tekanan ban ${dtLabel} drag timpang`,
      message: en
        ? `Front ${sus.tirePressureFront.toFixed(1)} PSI vs rear ${sus.tirePressureRear.toFixed(1)} PSI is ${pDiff.toFixed(1)} PSI apart. Balance them to ${recPf.toFixed(1)} / ${recPr.toFixed(1)} PSI so the ${setup.drivetrain === '4wd' ? '4H transfer case' : 'center diff'} tracks straight.`
        : `Tekanan ban depan ${sus.tirePressureFront.toFixed(1)} PSI vs belakang ${sus.tirePressureRear.toFixed(1)} PSI terpaut ${pDiff.toFixed(1)} PSI. Samakan ke ${recPf.toFixed(1)} / ${recPr.toFixed(1)} PSI agar ${setup.drivetrain === '4wd' ? 'transfer case 4H' : 'center diff'} tetap lurus saat start.`,
      currentText: `${sus.tirePressureFront.toFixed(1)} / ${sus.tirePressureRear.toFixed(1)} PSI`,
      targetText: `${recPf.toFixed(1)} / ${recPr.toFixed(1)} PSI`,
      fixLabel: fixLbl,
      patch: { suspension: { tirePressureFront: recPf, tirePressureRear: recPr } },
    });
  } else {
    const pfIdeal = Number(
      ((bands.tirePressureFront.idealMin + bands.tirePressureFront.idealMax) / 2).toFixed(1)
    );
    const prIdeal = Number(
      ((bands.tirePressureRear.idealMin + bands.tirePressureRear.idealMax) / 2).toFixed(1)
    );
    if (
      sus.tirePressureFront < bands.tirePressureFront.idealMin - 2 ||
      sus.tirePressureFront > bands.tirePressureFront.idealMax + 2 ||
      sus.tirePressureRear < bands.tirePressureRear.idealMin - 2 ||
      sus.tirePressureRear > bands.tirePressureRear.idealMax + 2
    ) {
      advice.push({
        id: 'tire-pressure-range',
        severity: pDiff >= 12 && isAllWheel ? 'critical' : 'warning',
        category: 'suspension',
        title: en ? 'Tire pressures outside target' : 'Tekanan ban meleset dari target',
        message: en
          ? `${sus.tirePressureFront.toFixed(1)} / ${sus.tirePressureRear.toFixed(1)} PSI is outside the ideal range for ${dtLabel} ${gText}. Aim for ${bands.tirePressureFront.idealMin}–${bands.tirePressureFront.idealMax} PSI front and ${bands.tirePressureRear.idealMin}–${bands.tirePressureRear.idealMax} PSI rear.`
          : `Tekanan ${sus.tirePressureFront.toFixed(1)} / ${sus.tirePressureRear.toFixed(1)} PSI kurang pas untuk ${dtLabel} ${gText}. Target idealnya ${bands.tirePressureFront.idealMin}–${bands.tirePressureFront.idealMax} PSI depan dan ${bands.tirePressureRear.idealMin}–${bands.tirePressureRear.idealMax} PSI belakang.`,
        currentText: `${sus.tirePressureFront.toFixed(1)} / ${sus.tirePressureRear.toFixed(1)} PSI`,
        targetText: `${pfIdeal} / ${prIdeal} PSI`,
        fixLabel: fixLbl,
        patch: { suspension: { tirePressureFront: pfIdeal, tirePressureRear: prIdeal } },
      });
    }
  }

  // 5. SPRING HEIGHT
  if (setup.goal === 'rally' && sus.heightFront < 0.02) {
    advice.push({
      id: 'rally-height-low',
      severity: 'warning',
      category: 'suspension',
      title: en ? 'Rally ride height too low' : 'Ground clearance rally terlalu ceper',
      message: en
        ? `Front height (${sus.heightFront.toFixed(3)} m) risks bottoming out on rocks and landings. Raise it between +0.030 and +0.090 m.`
        : `Tinggi depan (${sus.heightFront.toFixed(3)} m) rawan mentok batu saat rally. Naikkan ke kisaran +0.030 sampai +0.090 m.`,
      currentText: `${sus.heightFront.toFixed(3)} m`,
      targetText: '+0.060 m',
      fixLabel: fixLbl,
      patch: { suspension: { heightFront: 0.06, heightRear: Math.max(0.055, sus.heightRear) } },
    });
  } else if (setup.goal === 'track' && sus.heightFront > 0.015) {
    advice.push({
      id: 'track-height-high',
      severity: 'warning',
      category: 'suspension',
      title: en ? 'Ride height too tall for track' : 'Center of gravity terlalu tinggi',
      message: en
        ? `Front height +${sus.heightFront.toFixed(3)} m adds extra body roll on circuit corners. Drop to -0.050 to -0.020 m if tires clear the fenders.`
        : `Tinggi depan +${sus.heightFront.toFixed(3)} m bikin body roll terasa di sirkuit. Turunkan ke -0.050 sampai -0.020 m selama tidak gesrot fender.`,
      currentText: `+${sus.heightFront.toFixed(3)} m`,
      targetText: '-0.035 m',
      fixLabel: fixLbl,
      patch: { suspension: { heightFront: -0.035, heightRear: -0.025 } },
    });
  }

  // 6. ALIGNMENT: CAMBER & TOE
  const cfIdeal = Number(
    ((bands.camberFront.idealMin + bands.camberFront.idealMax) / 2).toFixed(2)
  );
  if (aln.camberFront < bands.camberFront.idealMin - 0.8) {
    advice.push({
      id: 'camber-front-excess',
      severity: 'warning',
      category: 'alignment',
      title: en ? 'Excessive front negative camber' : 'Camber depan terlalu miring negatif',
      message: en
        ? `${aln.camberFront.toFixed(2)}% front camber shrinks the straight-line braking patch for ${gText}. Pull back into ${bands.camberFront.idealMin}% to ${bands.camberFront.idealMax}%.`
        : `Camber depan ${aln.camberFront.toFixed(2)}% terlalu ekstrem untuk ${gText}. Tarik kembali ke ${bands.camberFront.idealMin} s/d ${bands.camberFront.idealMax}%.`,
      currentText: `${aln.camberFront.toFixed(2)}%`,
      targetText: `${cfIdeal.toFixed(2)}%`,
      fixLabel: fixLbl,
      patch: { alignment: { camberFront: cfIdeal } },
    });
  } else if (aln.camberFront > bands.camberFront.idealMax + 0.8) {
    advice.push({
      id: 'camber-front-positive',
      severity: 'warning',
      category: 'alignment',
      title: en ? 'Not enough front camber' : 'Camber depan kurang menggigit di tikungan',
      message: en
        ? `At ${aln.camberFront.toFixed(2)}%, the outer tire shoulder takes too much load in ${gText}. Add negative camber to ${bands.camberFront.idealMin}%–${bands.camberFront.idealMax}%.`
        : `Di ${gText}, camber depan ${aln.camberFront.toFixed(2)}% membebani bahu ban luar. Tambah negatif ke ${bands.camberFront.idealMin} s/d ${bands.camberFront.idealMax}%.`,
      currentText: `${aln.camberFront.toFixed(2)}%`,
      targetText: `${cfIdeal.toFixed(2)}%`,
      fixLabel: fixLbl,
      patch: { alignment: { camberFront: cfIdeal } },
    });
  }

  if (Math.abs(aln.toeAdjustFront) > 0.7 && setup.goal !== 'drift') {
    const tfIdeal = Number(
      ((bands.toeAdjustFront.idealMin + bands.toeAdjustFront.idealMax) / 2).toFixed(2)
    );
    advice.push({
      id: 'toe-front-wild',
      severity: 'warning',
      category: 'alignment',
      title: en ? 'Front toe too aggressive' : 'Toe depan terlalu liar',
      message: en
        ? `${aln.toeAdjustFront.toFixed(2)}% front toe makes the car wander on straights and wears tires faster. Bring it near ${tfIdeal.toFixed(2)}%.`
        : `Toe depan ${aln.toeAdjustFront.toFixed(2)}% bikin setir gelisah di jalur lurus. Rapatkan ke ${tfIdeal.toFixed(2)}%.`,
      currentText: `${aln.toeAdjustFront.toFixed(2)}%`,
      targetText: `${tfIdeal.toFixed(2)}%`,
      fixLabel: fixLbl,
      patch: { alignment: { toeAdjustFront: tfIdeal } },
    });
  }

  // 7. BRAKE FORCE & BIAS
  if (aln.brakeForcePct > 118) {
    advice.push({
      id: 'brake-overboost',
      severity: 'warning',
      category: 'alignment',
      title: en ? 'Brake force too high' : 'Tenaga rem kelewat galak',
      message: en
        ? `${aln.brakeForcePct}% brake force locks tires easily without ABS. Lower to ${bands.brakeForcePct.idealMin}–${bands.brakeForcePct.idealMax}% for better modulation.`
        : `Brake Force ${aln.brakeForcePct}% gampang mengunci ban tanpa ABS. Turunkan ke ${bands.brakeForcePct.idealMin}–${bands.brakeForcePct.idealMax}%.`,
      currentText: `${aln.brakeForcePct}%`,
      targetText: '102%',
      fixLabel: fixLbl,
      patch: { alignment: { brakeForcePct: 102 } },
    });
  }

  const biasMid = Math.round((bands.brakeBiasFrontPct.idealMin + bands.brakeBiasFrontPct.idealMax) / 2);
  if (aln.brakeBiasFrontPct < bands.brakeBiasFrontPct.idealMin - 5) {
    advice.push({
      id: 'brake-bias-rear-heavy',
      severity: 'warning',
      category: 'alignment',
      title: en ? 'Brake bias too far rear' : 'Brake bias terlalu ke belakang',
      message: en
        ? `${aln.brakeBiasFrontPct}% front bias makes the rear lock and step out under hard braking. Move forward to ${bands.brakeBiasFrontPct.idealMin}–${bands.brakeBiasFrontPct.idealMax}%.`
        : `Front/Rear Bias ${aln.brakeBiasFrontPct}% bikin belakang mudah mengunci saat ngerem keras. Naikkan ke ${bands.brakeBiasFrontPct.idealMin}–${bands.brakeBiasFrontPct.idealMax}%.`,
      currentText: `${aln.brakeBiasFrontPct}%`,
      targetText: `${biasMid}%`,
      fixLabel: fixLbl,
      patch: { alignment: { brakeBiasFrontPct: biasMid } },
    });
  } else if (aln.brakeBiasFrontPct > bands.brakeBiasFrontPct.idealMax + 6) {
    advice.push({
      id: 'brake-bias-front-heavy',
      severity: 'warning',
      category: 'alignment',
      title: en ? 'Brake bias too far front' : 'Brake bias terlalu berat ke depan',
      message: en
        ? `${aln.brakeBiasFrontPct}% front bias overworks the front brakes while the rears barely help. Balance to ${bands.brakeBiasFrontPct.idealMin}–${bands.brakeBiasFrontPct.idealMax}%.`
        : `Front/Rear Bias ${aln.brakeBiasFrontPct}% bikin rem depan cepat ngunci sementara belakang kurang bekerja. Seimbangkan ke ${bands.brakeBiasFrontPct.idealMin}–${bands.brakeBiasFrontPct.idealMax}%.`,
      currentText: `${aln.brakeBiasFrontPct}%`,
      targetText: `${biasMid}%`,
      fixLabel: fixLbl,
      patch: { alignment: { brakeBiasFrontPct: biasMid } },
    });
  }

  // 7B. RACE DIFFERENTIAL
  if (diff && diff.hasRaceDiff) {
    const isAllWheelDiff = setup.drivetrain === 'awd' || setup.drivetrain === '4wd';
    if (
      isAllWheelDiff &&
      Math.abs(diff.frontFinalDrive - diff.rearFinalDrive) > 0.01
    ) {
      const targetFd = Number(diff.frontFinalDrive.toFixed(2));
      advice.push({
        id: 'diff-final-drive-mismatch',
        severity: 'critical',
        category: 'transmission',
        title: en
          ? 'Front & rear final drive ratios do not match'
          : 'Final Drive Gear Ratio depan & belakang berbeda',
        message: en
          ? `Front ${diff.frontFinalDrive.toFixed(2)}:1 vs Rear ${diff.rearFinalDrive.toFixed(2)}:1 causes severe ${setup.drivetrain.toUpperCase()} drivetrain binding, heat, and instability. Match both axles.`
          : `Depan ${diff.frontFinalDrive.toFixed(2)}:1 vs Belakang ${diff.rearFinalDrive.toFixed(2)}:1 bikin drivetrain ${setup.drivetrain.toUpperCase()} mengunci (binding), panas, dan selip liar. Samakan keduanya.`,
        currentText: `${diff.frontFinalDrive.toFixed(2)} / ${diff.rearFinalDrive.toFixed(2)}`,
        targetText: `${targetFd.toFixed(2)}:1`,
        fixLabel: fixLbl,
        patch: {
          differentials: { frontFinalDrive: targetFd, rearFinalDrive: targetFd },
          transmission: { finalDrive: targetFd },
        },
      });
    }
    if (isAllWheelDiff && setup.goal === 'drift' && diff.centerTorqueSplitPct < 70) {
      advice.push({
        id: 'diff-center-drift-split',
        severity: 'warning',
        category: 'transmission',
        title: en ? 'Center diff split too neutral for drift' : 'Torque split center diff kurang ke belakang',
        message: en
          ? `${diff.centerTorqueSplitPct}% rear split pulls too evenly for drifting. Shift to 75–85% rear bias.`
          : `Center Base Torque Split ${diff.centerTorqueSplitPct}% masih terlalu netral untuk drift. Geser ke 75–85%.`,
        currentText: `${diff.centerTorqueSplitPct}%`,
        targetText: '80%',
        fixLabel: fixLbl,
        patch: { differentials: { centerTorqueSplitPct: 80 } },
      });
    } else if (isAllWheelDiff && setup.goal === 'rally' && diff.centerTorqueSplitPct > 72) {
      advice.push({
        id: 'diff-center-rally-split',
        severity: 'warning',
        category: 'transmission',
        title: en ? 'Torque split too rear-biased for gravel' : 'Torque split terlalu belakang untuk rally',
        message: en
          ? `${diff.centerTorqueSplitPct}% rear split causes twitchy oversteer on gravel. Balance closer to 50–60%.`
          : `Di tanah/gravel, Base Torque Split ${diff.centerTorqueSplitPct}% mudah bikin oversteer liar. Seimbangkan ke ~50–60%.`,
        currentText: `${diff.centerTorqueSplitPct}%`,
        targetText: '55%',
        fixLabel: fixLbl,
        patch: { differentials: { centerTorqueSplitPct: 55 } },
      });
    } else if (isAllWheelDiff && setup.goal === 'drag' && diff.centerPowerLockPct < 30) {
      advice.push({
        id: 'diff-center-drag-lock',
        severity: 'warning',
        category: 'transmission',
        title: en ? 'Center diff lock too soft for launch' : 'Center Power Lock kurang menggigit',
        message: en
          ? `${diff.centerPowerLockPct}% power lock lets torque bleed off on high-power ${setup.drivetrain.toUpperCase()} launches. Raise to 35–55%.`
          : `Power Lock Rate ${diff.centerPowerLockPct}% agak longgar saat launch ${setup.drivetrain.toUpperCase()}. Naikkan ke 35–55%.`,
        currentText: `${diff.centerPowerLockPct}%`,
        targetText: '40%',
        fixLabel: fixLbl,
        patch: { differentials: { centerPowerLockPct: 40 } },
      });
    }

    if (setup.drivetrain !== 'fwd' && setup.goal === 'drift' && diff.rearPowerLockPct < 65) {
      advice.push({
        id: 'diff-rear-drift-lock',
        severity: 'warning',
        category: 'transmission',
        title: en ? 'Rear diff lock too low for drift' : 'Rear Power Lock kurang ngunci untuk drift',
        message: en
          ? `${diff.rearPowerLockPct}% rear power lock lets the inside tire spin alone. Raise to 75–95% with ~180 N/m preload.`
          : `Rear Power Lock Rate ${diff.rearPowerLockPct}% bikin tenaga lari ke satu roda saja. Naikkan ke 75–95% dengan preload ~180 N/m.`,
        currentText: `${diff.rearPowerLockPct}%`,
        targetText: '85%',
        fixLabel: fixLbl,
        patch: { differentials: { rearPowerLockPct: 85, rearPreloadNm: 180 } },
      });
    }
  }

  // 8. ENGINE MANAGEMENT
  if (!isEv) {
    if (!isDiesel) {
      const peakBoost =
        eng.boostByGear.length > 0 ? Math.max(...eng.boostByGear) : 0;
      if (
        eng.fuelGrade === 'regular_87' &&
        (isBoosted || eng.boostOverride) &&
        peakBoost > 1.0
      ) {
        advice.push({
          id: 'fuel-87-high-boost',
          severity: 'critical',
          category: 'engine',
          title: en ? '87 Regular fuel running high boost' : 'Bensin 87 Regular dipakai di boost tinggi',
          message: en
            ? `Peak boost ${peakBoost.toFixed(2)} Bar on Regular 87 AKI risks severe knock. Switch to Premium 93 or E85.`
            : `Boost puncak ${peakBoost.toFixed(2)} Bar pakai bensin 87 AKI sangat rawan knocking. Ganti ke Premium 93 atau E85.`,
          currentText: '87 Regular',
          targetText: '93 Premium',
          fixLabel: fixLbl,
          patch: { engine: { fuelGrade: 'premium_93' } },
        });
      } else if (
        (eng.fuelGrade === 'e85' || eng.fuelGrade === 'm100' || eng.fuelGrade === 'n90') &&
        eng.targetAfr > 12.2
      ) {
        const fuelName = eng.fuelGrade.toUpperCase();
        advice.push({
          id: 'fuel-race-lean-afr',
          severity: 'warning',
          category: 'engine',
          title: en ? `${fuelName} target AFR looks too lean` : `Target AFR terlalu kering untuk ${fuelName}`,
          message: en
            ? `Alcohol and nitromethane race fuels (${fuelName}) need richer fueling under load. Pull Target AFR down toward 11.2 or richer.`
            : `Bahan bakar balap (${fuelName}) butuh suplai lebih kaya saat beban tinggi. Turunkan Target AFR ke sekitar 11.2 atau lebih rich.`,
          currentText: `${eng.targetAfr.toFixed(1)} AFR`,
          targetText: '11.2 AFR',
          fixLabel: fixLbl,
          patch: { engine: { targetAfr: 11.2 } },
        });
      }
    }

    if (eng.n2oEnabled) {
      if (!isDiesel && eng.targetAfr > 12.2) {
        advice.push({
          id: 'n2o-lean-afr',
          severity: 'critical',
          category: 'engine',
          title: en ? 'AFR too lean with Nitrous Oxide active' : 'AFR terlalu kering saat N2O aktif',
          message: en
            ? `Nitrous injects extra oxygen into the cylinders. Target AFR ${eng.targetAfr.toFixed(1)} risks severe detonation — richen to 11.2–11.6.`
            : `Nitrous menyuntikkan oksigen ekstra ke ruang bakar. Target AFR ${eng.targetAfr.toFixed(1)} rawan knocking parah — tebalkan ke 11.2–11.6.`,
          currentText: `${eng.targetAfr.toFixed(1)} AFR`,
          targetText: '11.4 AFR',
          fixLabel: fixLbl,
          patch: { engine: { targetAfr: 11.4 } },
        });
      }
      if (eng.n2oMinGear <= 1) {
        advice.push({
          id: 'n2o-gear-one-warning',
          severity: 'warning',
          category: 'engine',
          title: en ? 'N2O armed in 1st gear' : 'N2O aktif mulai gigi 1',
          message: en
            ? 'Spraying nitrous in 1st gear spikes wheel torque off the line and triggers wheelspin. Raise Minimum Gear to 2.'
            : 'N2O aktif di gigi 1 bikin torsi meledak terlalu awal dan rawan wheelspin. Naikkan Minimum Gear ke 2.',
          currentText: `${eng.n2oMinGear} Gear`,
          targetText: '2 Gear',
          fixLabel: fixLbl,
          patch: { engine: { n2oMinGear: 2 } },
        });
      }
      if (eng.n2oMinRpm < 2500) {
        advice.push({
          id: 'n2o-low-rpm-warning',
          severity: 'warning',
          category: 'engine',
          title: en ? 'N2O Minimum RPM too low' : 'Minimum RPM N2O terlalu rendah',
          message: en
            ? `Arming N2O at ${eng.n2oMinRpm} RPM spikes cylinder pressure under heavy load. Raise to 3000 RPM for safer torque delivery.`
            : `Menyemprot N2O di ${eng.n2oMinRpm} RPM membebani piston & stang piston. Naikkan ke 3000 RPM biar lebih aman.`,
          currentText: `${eng.n2oMinRpm} RPM`,
          targetText: '3000 RPM',
          fixLabel: fixLbl,
          patch: { engine: { n2oMinRpm: 3000 } },
        });
      }
    }

    if (!isDiesel && isBoosted && eng.targetAfr > 12.6) {
      advice.push({
        id: 'afr-lean-boost',
        severity: eng.targetAfr > 13.4 ? 'critical' : 'warning',
        category: 'engine',
        title: en ? 'AFR too lean under boost' : 'AFR terlalu kering (lean) untuk mesin boost',
        message: en
          ? `Target AFR ${eng.targetAfr.toFixed(1)} runs dangerously hot under boost and risks knock. Richen to 11.4–12.0.`
          : `Target AFR ${eng.targetAfr.toFixed(1)} rawan panas berlebih dan knocking saat boost masuk. Tebalkan ke 11.4–12.0.`,
        currentText: `${eng.targetAfr.toFixed(1)} AFR`,
        targetText: '11.6 AFR',
        fixLabel: fixLbl,
        patch: { engine: { targetAfr: 11.6 } },
      });
    } else if (!isDiesel && !isBoosted && eng.targetAfr < 11.8) {
      advice.push({
        id: 'afr-rich-na',
        severity: 'warning',
        category: 'engine',
        title: en ? 'NA AFR running too rich' : 'AFR NA terlalu basah (rich)',
        message: en
          ? `${eng.targetAfr.toFixed(1)} AFR on a naturally aspirated build costs top-end power. Lean out toward 12.6–13.1.`
          : `Mesin NA di AFR ${eng.targetAfr.toFixed(1)} kebanyakan bensin sehingga tenaga atas loyo. Sesuaikan ke 12.6–13.1.`,
        currentText: `${eng.targetAfr.toFixed(1)} AFR`,
        targetText: '12.8 AFR',
        fixLabel: fixLbl,
        patch: { engine: { targetAfr: 12.8 } },
      });
    }

    if (!isDiesel && isBoosted && eng.ignitionTimingDeg > 24) {
      advice.push({
        id: 'timing-too-advanced',
        severity: 'critical',
        category: 'engine',
        title: en ? 'Ignition timing too advanced for boost' : 'Ignition timing kelewat maju saat boost',
        message: en
          ? `${eng.ignitionTimingDeg.toFixed(1)}° risks detonation under boost. Pull back into 14°–18°.`
          : `Timing ${eng.ignitionTimingDeg.toFixed(1)}° terlalu agresif untuk mesin boost. Mundurkan ke 14°–18° supaya mesin aman.`,
        currentText: `${eng.ignitionTimingDeg.toFixed(1)}°`,
        targetText: '16.0°',
        fixLabel: fixLbl,
        patch: { engine: { ignitionTimingDeg: 16 } },
      });
    }

    if (isBoosted && eng.boostOverride && eng.boostByGear.length > 0) {
      const maxGearBoost = Math.max(...eng.boostByGear);
      if (maxGearBoost >= eng.boostCutBar - 0.1) {
        const safeCut = Number((maxGearBoost + 0.35).toFixed(2));
        advice.push({
          id: 'boost-cut-too-close',
          severity: 'critical',
          category: 'engine',
          title: en ? 'Boost cut too close to target' : 'Boost Cut terlalu dekat dengan target boost',
          message: en
            ? `Peak boost ${maxGearBoost.toFixed(2)} Bar is brushing the ${eng.boostCutBar.toFixed(2)} Bar cut limit. Raise cut to ${safeCut.toFixed(2)} Bar to prevent fuel cut.`
            : `Boost puncak ${maxGearBoost.toFixed(2)} Bar terlalu mepet dengan Boost Cut ${eng.boostCutBar.toFixed(2)} Bar. Naikkan ke ${safeCut.toFixed(2)} Bar agar tidak nyendat.`,
          currentText: `${eng.boostCutBar.toFixed(2)} Bar`,
          targetText: `${safeCut.toFixed(2)} Bar`,
          fixLabel: fixLbl,
          patch: { engine: { boostCutBar: safeCut } },
        });
      }

      const maxTargetPsi = maxGearBoost * BAR_TO_PSI;
      if (eng.wastegatePsi > 0 && eng.wastegatePsi < maxTargetPsi * 0.65) {
        const recWg = Number((maxTargetPsi * 0.85).toFixed(1));
        advice.push({
          id: 'wastegate-too-soft',
          severity: 'warning',
          category: 'engine',
          title: en ? 'Wastegate spring too soft' : 'Per wastegate terlalu lemah',
          message: en
            ? `A ${eng.wastegatePsi.toFixed(1)} PSI spring struggles to hold ${maxGearBoost.toFixed(2)} Bar (~${maxTargetPsi.toFixed(1)} PSI). Step up to around ${recWg.toFixed(1)} PSI.`
            : `Wastegate ${eng.wastegatePsi.toFixed(1)} PSI susah menahan target boost ${maxGearBoost.toFixed(2)} Bar (~${maxTargetPsi.toFixed(1)} PSI). Naikkan ke ~${recWg.toFixed(1)} PSI.`,
          currentText: `${eng.wastegatePsi.toFixed(1)} PSI`,
          targetText: `${recWg.toFixed(1)} PSI`,
          fixLabel: fixLbl,
          patch: { engine: { wastegatePsi: recWg } },
        });
      }
    }

    if (isBoosted && eng.maxAntiLagPower > 0.85 && setup.goal === 'daily_cargo') {
      advice.push({
        id: 'antilag-daily-high',
        severity: 'warning',
        category: 'engine',
        title: en ? 'Anti-lag too high for daily hauling' : 'Anti-lag ketinggian untuk hauling/daily',
        message: en
          ? `${Math.round(eng.maxAntiLagPower * 100)}% anti-lag spikes turbo heat and fuel burn on daily drives. Lower to 15–25%.`
          : `Max Anti-lag ${Math.round(eng.maxAntiLagPower * 100)}% bikin turbo cepat panas dan boros BBM saat harian. Turunkan ke 15–25%.`,
        currentText: `${Math.round(eng.maxAntiLagPower * 100)}%`,
        targetText: '20%',
        fixLabel: fixLbl,
        patch: { engine: { maxAntiLagPower: 0.2 } },
      });
    }
  }

  // 9. TRANSMISSION & HAULING
  const firstRatio = tr.gearRatios[0] ?? 1;
  const topRatio = tr.gearRatios[tr.gearRatios.length - 1] ?? 0.8;
  const topCruiseRpm = Math.round(
    calcRpmAtSpeed(tr.cruiseSpeedKmh, tr.tireCircumferenceM, topRatio, tr.finalDrive)
  );
  const effectiveFirst = firstRatio * tr.finalDrive;

  if (setup.goal === 'daily_cargo') {
    const isHeavy = isDiesel || tr.type === 'heavy_truck' || tr.cargoWeightTons >= 6;
    const minEffectiveFirst = isHeavy ? 32 : 14.5;
    const minTopCruiseRpm = isDiesel ? 1150 : 1850;
    const maxTopCruiseRpm = isDiesel ? 1850 : 2850;

    if (effectiveFirst < minEffectiveFirst) {
      const targetFirst = Number((minEffectiveFirst / tr.finalDrive).toFixed(2));
      const newRatios = [...tr.gearRatios];
      newRatios[0] = Math.max(targetFirst, isHeavy ? 10.5 : 4.2);
      advice.push({
        id: 'cargo-first-too-tall',
        severity: 'critical',
        category: 'transmission',
        title: en ? '1st gear too tall for uphill starts' : 'Gigi 1 terlalu panjang buat start di tanjakan',
        message: en
          ? `Total 1st gear reduction (${effectiveFirst.toFixed(1)}) is tall for pulling ${tr.cargoWeightTons.toFixed(1)} tons uphill. Shorten 1st gear to ~${newRatios[0].toFixed(2)}.`
          : `Total reduksi gigi 1 (${effectiveFirst.toFixed(1)}) terlalu berat untuk muatan ${tr.cargoWeightTons.toFixed(1)} ton di tanjakan. Pendekkan ke ~${newRatios[0].toFixed(2)}.`,
        currentText: en ? `Total ${effectiveFirst.toFixed(1)} (G1: ${firstRatio.toFixed(2)})` : `Total ${effectiveFirst.toFixed(1)} (G1: ${firstRatio.toFixed(2)})`,
        targetText: `G1: ${newRatios[0].toFixed(2)}`,
        fixLabel: fixLbl,
        patch: { transmission: { gearRatios: newRatios } },
      });
    }

    if (topCruiseRpm > maxTopCruiseRpm) {
      const recTop = Number(
        Math.max(
          0.55,
          ((maxTopCruiseRpm * 0.92 * tr.tireCircumferenceM * 60) /
            (tr.cruiseSpeedKmh * tr.finalDrive * 1000))
        ).toFixed(2)
      );
      const newRatios = [...tr.gearRatios];
      newRatios[newRatios.length - 1] = recTop;
      advice.push({
        id: 'cargo-cruise-rpm-high',
        severity: 'warning',
        category: 'transmission',
        title: en ? 'Highway cruise RPM too high' : 'RPM cruise gigi tertinggi terlalu boros',
        message: en
          ? `At ${tr.cruiseSpeedKmh} km/h in gear ${tr.gearCount}, the engine spins ${fmt(topCruiseRpm)} RPM. Lengthen top gear to ~${recTop.toFixed(2)} for quieter, more efficient cruising.`
          : `Di ${tr.cruiseSpeedKmh} km/h gigi ${tr.gearCount}, mesin berputar ${fmt(topCruiseRpm)} RPM. Panjangkan gigi atas ke ~${recTop.toFixed(2)}.`,
        currentText: `${fmt(topCruiseRpm)} RPM`,
        targetText: `~${fmt(Math.round(maxTopCruiseRpm * 0.92))} RPM`,
        fixLabel: fixLbl,
        patch: { transmission: { gearRatios: newRatios } },
      });
    } else if (topCruiseRpm < minTopCruiseRpm) {
      const recTop = Number(
        Math.min(
          1.2,
          ((minTopCruiseRpm * 1.12 * tr.tireCircumferenceM * 60) /
            (tr.cruiseSpeedKmh * tr.finalDrive * 1000))
        ).toFixed(2)
      );
      const newRatios = [...tr.gearRatios];
      newRatios[newRatios.length - 1] = recTop;
      advice.push({
        id: 'cargo-cruise-rpm-low',
        severity: 'warning',
        category: 'transmission',
        title: en ? 'Cruise RPM too low (lugging)' : 'RPM cruise terlalu rendah (lugging)',
        message: en
          ? `At ${tr.cruiseSpeedKmh} km/h in top gear, RPM drops to ${fmt(topCruiseRpm)}, making highway grades feel sluggish. Shorten top gear to ~${recTop.toFixed(2)}.`
          : `Di ${tr.cruiseSpeedKmh} km/h gigi tertinggi, mesin cuma berputar ${fmt(topCruiseRpm)} RPM sehingga berat saat menyalip. Pendekkan ke ~${recTop.toFixed(2)}.`,
        currentText: `${fmt(topCruiseRpm)} RPM`,
        targetText: `~${fmt(Math.round(minTopCruiseRpm * 1.12))} RPM`,
        fixLabel: fixLbl,
        patch: { transmission: { gearRatios: newRatios } },
      });
    } else if (effectiveFirst >= minEffectiveFirst) {
      advice.push({
        id: 'cargo-gear-optimal',
        severity: 'optimal',
        category: 'transmission',
        title: en ? 'Hauling and cruise ratios look solid' : 'Rasio hauling & cruise sudah pas',
        message: en
          ? `1st gear (total ${effectiveFirst.toFixed(1)}) handles ${tr.cargoWeightTons.toFixed(1)} tons uphill, and ${tr.cruiseSpeedKmh} km/h cruises cleanly at ${fmt(topCruiseRpm)} RPM.`
          : `Gigi 1 (total ${effectiveFirst.toFixed(1)}) kuat bawa muatan ${tr.cargoWeightTons.toFixed(1)} ton di tanjakan, dan cruise ${tr.cruiseSpeedKmh} km/h stabil di ${fmt(topCruiseRpm)} RPM.`,
        currentText: `${fmt(topCruiseRpm)} RPM`,
        targetText: `${fmt(minTopCruiseRpm)}–${fmt(maxTopCruiseRpm)} RPM`,
      });
    }
  } else {
    let worstDrop = { gearFrom: 1, landingRpm: tr.shiftRpm, delta: 0 };
    for (let i = 0; i < tr.gearRatios.length - 1; i++) {
      const landing = Math.round(
        tr.shiftRpm * (tr.gearRatios[i + 1] / Math.max(0.1, tr.gearRatios[i]))
      );
      const delta = tr.shiftRpm - landing;
      if (delta > worstDrop.delta) {
        worstDrop = { gearFrom: i + 1, landingRpm: landing, delta };
      }
    }
    const maxHealthyDeltaPct = setup.goal === 'drag' ? 0.36 : 0.42;
    if (worstDrop.delta > tr.shiftRpm * maxHealthyDeltaPct) {
      advice.push({
        id: 'gear-gap-wide',
        severity: 'warning',
        category: 'transmission',
        title: en
          ? `Wide gap between gears ${worstDrop.gearFrom} and ${worstDrop.gearFrom + 1}`
          : `Jarak gigi ${worstDrop.gearFrom} → ${worstDrop.gearFrom + 1} kelewat jauh`,
        message: en
          ? `Shifting at ${fmt(tr.shiftRpm)} RPM drops to ${fmt(worstDrop.landingRpm)} RPM (-${fmt(worstDrop.delta)} RPM). Close up gears ${worstDrop.gearFrom}–${worstDrop.gearFrom + 1} to stay in the powerband.`
          : `Upshift dari gigi ${worstDrop.gearFrom} di ${fmt(tr.shiftRpm)} RPM turun ke ${fmt(worstDrop.landingRpm)} RPM (drop ${fmt(worstDrop.delta)} RPM). Rapatkan rasio gigi ${worstDrop.gearFrom}–${worstDrop.gearFrom + 1}.`,
        currentText: `-${fmt(worstDrop.delta)} RPM`,
        targetText: `< ${fmt(Math.round(tr.shiftRpm * maxHealthyDeltaPct))} RPM`,
      });
    }
  }

  const hasIssues = advice.some((a) => a.severity !== 'optimal');
  if (!hasIssues) {
    advice.unshift({
      id: 'overall-optimal',
      severity: 'optimal',
      category: 'suspension',
      title: en ? 'Target checks passed' : 'Target ceklis terpenuhi',
      message: en
        ? `Settings for ${setup.drivetrain.toUpperCase()} ${gText} match your active target bands. Test it in BeamNG or adjust if you want a new target.`
        : `Setelan untuk ${gText} (${setup.drivetrain.toUpperCase()}) sudah masuk rentang target yang diminta. Uji di BeamNG atau chat lagi kalau targetnya mau dinaikkan.`,
      currentText: en ? 'On target' : 'Sesuai target',
      targetText: en ? 'Recommended' : 'Rekomendasi',
    });
  }

  return advice.sort((a, b) => {
    const order = { critical: 0, warning: 1, optimal: 2 };
    return order[a.severity] - order[b.severity];
  });
}
