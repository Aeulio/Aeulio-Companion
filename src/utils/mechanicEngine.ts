import { getGoalTargetBands } from '../data/presets';
import {
  MechanicAdvice,
  TuningState,
  VehicleSetup,
} from '../types/tuning';
import { calcRpmAtSpeed, BAR_TO_PSI } from './physics';

function formatIdNum(val: number, decimals = 0): string {
  return val.toLocaleString('id-ID', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function goalLabel(goal: VehicleSetup['goal']): string {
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
  tune: TuningState
): MechanicAdvice[] {
  const advice: MechanicAdvice[] = [];
  const bands = getGoalTargetBands(setup.goal, setup.drivetrain);
  const { suspension: sus, alignment: aln, differentials: diff, engine: eng, transmission: tr } = tune;
  const gText = goalLabel(setup.goal);
  const isBoosted =
    setup.aspiration === 'turbo' ||
    setup.aspiration === 'supercharged' ||
    (setup.aspiration === 'diesel' && setup.dieselHasTurbo !== false);
  const isEv = setup.aspiration === 'ev';
  const isDiesel = setup.aspiration === 'diesel';

  // 1. SPRING RATE DEPAN
  const sfIdealMid = Math.round(
    (bands.springFront.idealMin + bands.springFront.idealMax) / 2
  );
  if (sus.springFront > bands.springFront.idealMax * 1.08) {
    advice.push({
      id: 'spring-front-stiff',
      severity: sus.springFront > bands.springFront.idealMax * 1.35 ? 'critical' : 'warning',
      category: 'suspension',
      title: 'Spring depan terlalu keras',
      message: `Wah, spring depan ${formatIdNum(sus.springFront)} N/m terlalu keras untuk ${gText}. Ban gampang mantul dan grip depan bisa hilang di permukaan nggak rata; coba empukin ke ~${formatIdNum(bands.springFront.idealMin)}–${formatIdNum(bands.springFront.idealMax)} N/m.`,
      currentText: `${formatIdNum(sus.springFront)} N/m`,
      targetText: `${formatIdNum(bands.springFront.idealMin)}–${formatIdNum(bands.springFront.idealMax)} N/m`,
      fixLabel: 'Terapkan Saran Mekanik',
      patch: { suspension: { springFront: sfIdealMid } },
    });
  } else if (sus.springFront < bands.springFront.idealMin * 0.92) {
    advice.push({
      id: 'spring-front-soft',
      severity: sus.springFront < bands.springFront.idealMin * 0.72 ? 'critical' : 'warning',
      category: 'suspension',
      title: 'Spring depan terlalu empuk',
      message: `Spring depan ${formatIdNum(sus.springFront)} N/m kelewat empuk buat ${gText}. Hidung mobil bakal gampang nungging (nose dive) dan limbung. Naikkin ke kisaran ${formatIdNum(bands.springFront.idealMin)}–${formatIdNum(bands.springFront.idealMax)} N/m.`,
      currentText: `${formatIdNum(sus.springFront)} N/m`,
      targetText: `${formatIdNum(bands.springFront.idealMin)}–${formatIdNum(bands.springFront.idealMax)} N/m`,
      fixLabel: 'Terapkan Saran Mekanik',
      patch: { suspension: { springFront: sfIdealMid } },
    });
  }

  // 2. SPRING RATE BELAKANG
  const srIdealMid = Math.round(
    (bands.springRear.idealMin + bands.springRear.idealMax) / 2
  );
  if (sus.springRear > bands.springRear.idealMax * 1.1) {
    advice.push({
      id: 'spring-rear-stiff',
      severity: 'warning',
      category: 'suspension',
      title: 'Spring belakang kelewat kaku',
      message: `Belakang di ${formatIdNum(sus.springRear)} N/m bikin pantat gampang selip atau loncat-loncat di ${gText}. Turunin ke ${formatIdNum(bands.springRear.idealMin)}–${formatIdNum(bands.springRear.idealMax)} N/m biar traksi lebih nempel.`,
      currentText: `${formatIdNum(sus.springRear)} N/m`,
      targetText: `${formatIdNum(bands.springRear.idealMin)}–${formatIdNum(bands.springRear.idealMax)} N/m`,
      fixLabel: 'Terapkan Saran Mekanik',
      patch: { suspension: { springRear: srIdealMid } },
    });
  } else if (sus.springRear < bands.springRear.idealMin * 0.9) {
    advice.push({
      id: 'spring-rear-soft',
      severity: setup.goal === 'daily_cargo' ? 'critical' : 'warning',
      category: 'suspension',
      title: 'Spring belakang kurang menopang',
      message:
        setup.goal === 'daily_cargo'
          ? `Spring belakang ${formatIdNum(sus.springRear)} N/m terlalu empuk kalau bawa kargo — pantat bisa ambles & limbung. Naikkin ke ${formatIdNum(bands.springRear.idealMin)}–${formatIdNum(bands.springRear.idealMax)} N/m.`
          : `Spring belakang ${formatIdNum(sus.springRear)} N/m terlalu lemas buat ${gText}. Idealnya di ${formatIdNum(bands.springRear.idealMin)}–${formatIdNum(bands.springRear.idealMax)} N/m biar respon sasis padat.`,
      currentText: `${formatIdNum(sus.springRear)} N/m`,
      targetText: `${formatIdNum(bands.springRear.idealMin)}–${formatIdNum(bands.springRear.idealMax)} N/m`,
      fixLabel: 'Terapkan Saran Mekanik',
      patch: { suspension: { springRear: srIdealMid } },
    });
  }

  // 3. DAMPING RATIO (Rebound vs Bump)
  const frontRebRatio = sus.bumpFront > 0 ? sus.reboundFront / sus.bumpFront : 0;
  if (setup.goal !== 'drag' && frontRebRatio < 1.15) {
    const recReb = Math.round(sus.bumpFront * 1.5);
    advice.push({
      id: 'damping-rebound-low',
      severity: 'warning',
      category: 'suspension',
      title: 'Rebound depan kurang nahan',
      message: `Rasio rebound/bump depan cuma ${frontRebRatio.toFixed(2)}x. Habis kena gundukan, suspensi bakal mental balik terlalu cepat. Set rebound depan ke ~${formatIdNum(recReb)} N/m/s (sekitar 1,5× bump).`,
      currentText: `${formatIdNum(sus.reboundFront)} N/m/s`,
      targetText: `~${formatIdNum(recReb)} N/m/s`,
      fixLabel: 'Terapkan Saran Mekanik',
      patch: { suspension: { reboundFront: recReb } },
    });
  }

  // 4. TIRE PRESSURE IMBALANCE (khusus AWD/4WD drag & umum)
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
      title: `Tekanan ban ${dtLabel} drag timpang`,
      message: `Untuk ${dtLabel} drag, tekanan ban depan ${sus.tirePressureFront.toFixed(1)} PSI vs belakang ${sus.tirePressureRear.toFixed(1)} PSI terlalu timpang (beda ${pDiff.toFixed(1)} PSI). Biar ${setup.drivetrain === '4wd' ? 'transfer case 4H & diff' : 'center diff'} nggak stres & launch lurus, ratakan ke ${setup.drivetrain === '4wd' ? '21–25 PSI depan & 19–23 PSI belakang' : '22–25 PSI depan & 19–22 PSI belakang'}.`,
      currentText: `${sus.tirePressureFront.toFixed(1)} / ${sus.tirePressureRear.toFixed(1)} PSI`,
      targetText: `${recPf.toFixed(1)} / ${recPr.toFixed(1)} PSI`,
      fixLabel: 'Terapkan Saran Mekanik',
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
        title: 'Tekanan ban meleset dari target',
        message: `Tekanan ban sekarang (${sus.tirePressureFront.toFixed(1)} PSI depan / ${sus.tirePressureRear.toFixed(1)} PSI belakang) kurang pas buat ${gText} ${setup.drivetrain.toUpperCase()}. Coba setel ke ${bands.tirePressureFront.idealMin}–${bands.tirePressureFront.idealMax} PSI depan & ${bands.tirePressureRear.idealMin}–${bands.tirePressureRear.idealMax} PSI belakang.`,
        currentText: `${sus.tirePressureFront.toFixed(1)} / ${sus.tirePressureRear.toFixed(1)} PSI`,
        targetText: `${pfIdeal} / ${prIdeal} PSI`,
        fixLabel: 'Terapkan Saran Mekanik',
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
      title: 'Ground clearance rally terlalu ceper',
      message: `Tinggi suspensi depan (${sus.heightFront.toFixed(3)} m) rawan mentok bump-stop & nyangkut batu pas rally. Naikkin ke kisaran +0.030 sampai +0.090 m.`,
      currentText: `${sus.heightFront.toFixed(3)} m`,
      targetText: '+0.060 m',
      fixLabel: 'Terapkan Saran Mekanik',
      patch: { suspension: { heightFront: 0.06, heightRear: Math.max(0.055, sus.heightRear) } },
    });
  } else if (setup.goal === 'track' && sus.heightFront > 0.015) {
    advice.push({
      id: 'track-height-high',
      severity: 'warning',
      category: 'suspension',
      title: 'Center of gravity terlalu tinggi',
      message: `Buat sirkuit, tinggi depan +${sus.heightFront.toFixed(3)} m bikin body roll terasa banget. Coba turunin ke -0.050 sampai -0.020 m (asal nggak gesrot fender).`,
      currentText: `+${sus.heightFront.toFixed(3)} m`,
      targetText: '-0.035 m',
      fixLabel: 'Terapkan Saran Mekanik',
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
      title: 'Camber depan terlalu miring negatif',
      message: `Camber depan ${aln.camberFront.toFixed(2)}% terlalu ekstrem untuk ${gText}. Kontak ban saat lurus/ngerem jadi berkurang; tarik ke ${bands.camberFront.idealMin} s/d ${bands.camberFront.idealMax}%.`,
      currentText: `${aln.camberFront.toFixed(2)}%`,
      targetText: `${cfIdeal.toFixed(2)}%`,
      fixLabel: 'Terapkan Saran Mekanik',
      patch: { alignment: { camberFront: cfIdeal } },
    });
  } else if (aln.camberFront > bands.camberFront.idealMax + 0.8) {
    advice.push({
      id: 'camber-front-positive',
      severity: 'warning',
      category: 'alignment',
      title: 'Camber depan kurang menggigit di tikungan',
      message: `Di ${gText}, camber depan ${aln.camberFront.toFixed(2)}% bikin bahu ban luar kerja terlalu berat. Tambahin camber negatif ke ${bands.camberFront.idealMin} s/d ${bands.camberFront.idealMax}%.`,
      currentText: `${aln.camberFront.toFixed(2)}%`,
      targetText: `${cfIdeal.toFixed(2)}%`,
      fixLabel: 'Terapkan Saran Mekanik',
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
      title: 'Toe depan terlalu liar',
      message: `Toe depan ${aln.toeAdjustFront.toFixed(2)}% bikin setir gelisah pas lurus dan ban cepat habis. Rapatkan ke ${tfIdeal.toFixed(2)}%.`,
      currentText: `${aln.toeAdjustFront.toFixed(2)}%`,
      targetText: `${tfIdeal.toFixed(2)}%`,
      fixLabel: 'Terapkan Saran Mekanik',
      patch: { alignment: { toeAdjustFront: tfIdeal } },
    });
  }

  // 7. BRAKE FORCE & BIAS
  if (aln.brakeForcePct > 118) {
    advice.push({
      id: 'brake-overboost',
      severity: 'warning',
      category: 'alignment',
      title: 'Tenaga rem kelewat galak',
      message: `Brake Force ${aln.brakeForcePct}% gampang bikin ban mengunci (lock-up) kalau nggak pakai ABS. Turunin ke ${bands.brakeForcePct.idealMin}–${bands.brakeForcePct.idealMax}% biar modulasi pedal enak.`,
      currentText: `${aln.brakeForcePct}%`,
      targetText: '102%',
      fixLabel: 'Terapkan Saran Mekanik',
      patch: { alignment: { brakeForcePct: 102 } },
    });
  }

  const biasMid = Math.round((bands.brakeBiasFrontPct.idealMin + bands.brakeBiasFrontPct.idealMax) / 2);
  if (aln.brakeBiasFrontPct < bands.brakeBiasFrontPct.idealMin - 5) {
    advice.push({
      id: 'brake-bias-rear-heavy',
      severity: 'warning',
      category: 'alignment',
      title: 'Brake bias terlalu ke belakang',
      message: `Front/Rear Bias ${aln.brakeBiasFrontPct}% bikin pantat mobil gampang ngunci & melintir pas hard braking. Naikkin bias depan ke ${bands.brakeBiasFrontPct.idealMin}–${bands.brakeBiasFrontPct.idealMax}%.`,
      currentText: `${aln.brakeBiasFrontPct}%`,
      targetText: `${biasMid}%`,
      fixLabel: 'Terapkan Saran Mekanik',
      patch: { alignment: { brakeBiasFrontPct: biasMid } },
    });
  } else if (aln.brakeBiasFrontPct > bands.brakeBiasFrontPct.idealMax + 6) {
    advice.push({
      id: 'brake-bias-front-heavy',
      severity: 'warning',
      category: 'alignment',
      title: 'Brake bias terlalu berat ke depan',
      message: `Front/Rear Bias ${aln.brakeBiasFrontPct}% bikin rem depan cepat lock-up sementara rem belakang nganggur. Seimbangkan ke ${bands.brakeBiasFrontPct.idealMin}–${bands.brakeBiasFrontPct.idealMax}%.`,
      currentText: `${aln.brakeBiasFrontPct}%`,
      targetText: `${biasMid}%`,
      fixLabel: 'Terapkan Saran Mekanik',
      patch: { alignment: { brakeBiasFrontPct: biasMid } },
    });
  }

  // 7B. RACE DIFFERENTIAL (hanya jika Race / Adjustable Differential terpasang)
  if (diff && diff.hasRaceDiff) {
    const isAllWheelDiff = setup.drivetrain === 'awd' || setup.drivetrain === '4wd';
    if (isAllWheelDiff && setup.goal === 'drift' && diff.centerTorqueSplitPct < 70) {
      advice.push({
        id: 'diff-center-drift-split',
        severity: 'warning',
        category: 'transmission',
        title: 'Torque split center diff kurang ke belakang buat drift',
        message: `Center Base Torque Split ${diff.centerTorqueSplitPct}% masih terlalu netral buat drift. Geser ke 75–85% biar tenaga dominan ke roda belakang tapi depan tetap bantu narik sudut.`,
        currentText: `${diff.centerTorqueSplitPct}%`,
        targetText: '80%',
        fixLabel: 'Terapkan Saran Mekanik',
        patch: { differentials: { centerTorqueSplitPct: 80 } },
      });
    } else if (isAllWheelDiff && setup.goal === 'rally' && diff.centerTorqueSplitPct > 72) {
      advice.push({
        id: 'diff-center-rally-split',
        severity: 'warning',
        category: 'transmission',
        title: 'Torque split terlalu belakang buat rally/off-road',
        message: `Di tanah/gravel, Base Torque Split ${diff.centerTorqueSplitPct}% gampang bikin oversteer liar. Tarik lebih seimbang ke ~50–60%.`,
        currentText: `${diff.centerTorqueSplitPct}%`,
        targetText: '55%',
        fixLabel: 'Terapkan Saran Mekanik',
        patch: { differentials: { centerTorqueSplitPct: 55 } },
      });
    } else if (isAllWheelDiff && setup.goal === 'drag' && diff.centerPowerLockPct < 30) {
      advice.push({
        id: 'diff-center-drag-lock',
        severity: 'warning',
        category: 'transmission',
        title: 'Center Power Lock kurang menggigit buat launch drag',
        message: `Power Lock Rate center diff (${diff.centerPowerLockPct}%) agak longgar buat launch ${setup.drivetrain.toUpperCase()} bertenaga besar. Naikkin ke 35–55% biar torsi nggak bocor.`,
        currentText: `${diff.centerPowerLockPct}%`,
        targetText: '40%',
        fixLabel: 'Terapkan Saran Mekanik',
        patch: { differentials: { centerPowerLockPct: 40 } },
      });
    }

    if (setup.drivetrain !== 'fwd' && setup.goal === 'drift' && diff.rearPowerLockPct < 65) {
      advice.push({
        id: 'diff-rear-drift-lock',
        severity: 'warning',
        category: 'transmission',
        title: 'Rear Power Lock kurang ngunci untuk drift',
        message: `Rear Power Lock Rate ${diff.rearPowerLockPct}% bisa bikin tenaga lari ke satu ban belakang doang. Naikkin ke 75–95% & preload ~160–200 N/m biar slide konsisten.`,
        currentText: `${diff.rearPowerLockPct}%`,
        targetText: '85%',
        fixLabel: 'Terapkan Saran Mekanik',
        patch: { differentials: { rearPowerLockPct: 85, rearPreloadNm: 180 } },
      });
    }
  }

  // 8. ENGINE MANAGEMENT (kecuali EV)
  if (!isEv) {
    if (!isDiesel && isBoosted && eng.targetAfr > 12.6) {
      advice.push({
        id: 'afr-lean-boost',
        severity: eng.targetAfr > 13.4 ? 'critical' : 'warning',
        category: 'engine',
        title: 'AFR terlalu kering (lean) untuk mesin boost',
        message: `Target AFR ${eng.targetAfr.toFixed(1)} bahaya banget buat mesin turbo/supercharger saat boost masuk — suhu ruang bakar meroket & rawan knocking! Tebalin ke 11.4–12.0.`,
        currentText: `${eng.targetAfr.toFixed(1)} AFR`,
        targetText: '11.6 AFR',
        fixLabel: 'Terapkan Saran Mekanik',
        patch: { engine: { targetAfr: 11.6 } },
      });
    } else if (!isDiesel && !isBoosted && eng.targetAfr < 11.8) {
      advice.push({
        id: 'afr-rich-na',
        severity: 'warning',
        category: 'engine',
        title: 'AFR NA terlalu basah (rich)',
        message: `Mesin NA di AFR ${eng.targetAfr.toFixed(1)} kebanyakan bensin — tenaga atas jadi loyo dan busi cepat kotor. Keringin dikit ke 12.6–13.1.`,
        currentText: `${eng.targetAfr.toFixed(1)} AFR`,
        targetText: '12.8 AFR',
        fixLabel: 'Terapkan Saran Mekanik',
        patch: { engine: { targetAfr: 12.8 } },
      });
    }

    if (!isDiesel && isBoosted && eng.ignitionTimingDeg > 24) {
      advice.push({
        id: 'timing-too-advanced',
        severity: 'critical',
        category: 'engine',
        title: 'Ignition timing kelewat maju saat boost',
        message: `Timing ${eng.ignitionTimingDeg.toFixed(1)}° terlalu agresif buat mesin turbo/blower. Risiko ngelitik/detonasi tinggi; mundurin ke 14°–18° biar blok mesin awet.`,
        currentText: `${eng.ignitionTimingDeg.toFixed(1)}°`,
        targetText: '16.0°',
        fixLabel: 'Terapkan Saran Mekanik',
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
          title: 'Boost Cut terlalu dekat dengan target boost',
          message: `Boost target puncak ${maxGearBoost.toFixed(2)} Bar sudah mepet/melewati Boost Cut ${eng.boostCutBar.toFixed(2)} Bar. Mobil bakal nyendat-nyendat (fuel cut) pas ngegas! Naikkin Boost Cut ke ${safeCut.toFixed(2)} Bar.`,
          currentText: `${eng.boostCutBar.toFixed(2)} Bar`,
          targetText: `${safeCut.toFixed(2)} Bar`,
          fixLabel: 'Terapkan Saran Mekanik',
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
          title: 'Per wastegate terlalu lemah',
          message: `Wastegate ${eng.wastegatePsi.toFixed(1)} PSI susah nahan target boost ${maxGearBoost.toFixed(2)} Bar (~${maxTargetPsi.toFixed(1)} PSI). Naikkin ke sekitar ${recWg.toFixed(1)} PSI biar boost stabil.`,
          currentText: `${eng.wastegatePsi.toFixed(1)} PSI`,
          targetText: `${recWg.toFixed(1)} PSI`,
          fixLabel: 'Terapkan Saran Mekanik',
          patch: { engine: { wastegatePsi: recWg } },
        });
      }
    }

    if (isBoosted && eng.maxAntiLagPower > 0.85 && setup.goal === 'daily_cargo') {
      advice.push({
        id: 'antilag-daily-high',
        severity: 'warning',
        category: 'engine',
        title: 'Anti-lag ketinggian untuk hauling/daily',
        message: `Max Anti-lag ${Math.round(eng.maxAntiLagPower * 100)}% bikin suhu turbo cepat mendidih dan boros BBM saat harian. Turunin ke 0.15–0.25 atau matiin pas jalan santai.`,
        currentText: `${Math.round(eng.maxAntiLagPower * 100)}%`,
        targetText: '20%',
        fixLabel: 'Terapkan Saran Mekanik',
        patch: { engine: { maxAntiLagPower: 0.2 } },
      });
    }
  }

  // 9. TRANSMISI & EVALUASI KHUSUS DAILY / HAULING KARGO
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
        title: 'Gigi 1 terlalu panjang buat start di tanjakan',
        message: `Total reduksi gigi 1 (${firstRatio.toFixed(2)} × FD ${tr.finalDrive.toFixed(2)} = ${effectiveFirst.toFixed(1)}) terlalu berat buat start bawa kargo ${tr.cargoWeightTons.toFixed(1)} ton di tanjakan! Kopling bisa kebakar. Pendekin gigi 1 ke ~${newRatios[0].toFixed(2)} biar torsi awal ngangkat enteng.`,
        currentText: `Total ${effectiveFirst.toFixed(1)} (G1: ${firstRatio.toFixed(2)})`,
        targetText: `G1: ${newRatios[0].toFixed(2)}`,
        fixLabel: 'Terapkan Saran Mekanik',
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
        title: 'RPM cruise gigi tertinggi terlalu boros',
        message: `Di kecepatan cruise ${tr.cruiseSpeedKmh} km/h pakai gigi ${tr.gearCount} (${topRatio.toFixed(2)}), mesin muter ${formatIdNum(topCruiseRpm)} RPM — agak boros BBM dan berisik. Panjangin gigi tertinggi ke ~${recTop.toFixed(2)} biar RPM turun ke zona hemat (~${formatIdNum(Math.round(maxTopCruiseRpm * 0.92))} RPM).`,
        currentText: `${formatIdNum(topCruiseRpm)} RPM`,
        targetText: `~${formatIdNum(Math.round(maxTopCruiseRpm * 0.92))} RPM`,
        fixLabel: 'Terapkan Saran Mekanik',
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
        title: 'RPM cruise terlalu rendah (lugging)',
        message: `Di ${tr.cruiseSpeedKmh} km/h pakai gigi tertinggi, mesin cuma muter ${formatIdNum(topCruiseRpm)} RPM — rawan ngos-ngosan pas nyalip atau nanjak tol. Pendekin dikit gigi tertinggi ke ~${recTop.toFixed(2)}.`,
        currentText: `${formatIdNum(topCruiseRpm)} RPM`,
        targetText: `~${formatIdNum(Math.round(minTopCruiseRpm * 1.12))} RPM`,
        fixLabel: 'Terapkan Saran Mekanik',
        patch: { transmission: { gearRatios: newRatios } },
      });
    } else if (effectiveFirst >= minEffectiveFirst) {
      advice.push({
        id: 'cargo-gear-optimal',
        severity: 'optimal',
        category: 'transmission',
        title: 'Rasio hauling & cruise sudah pas',
        message: `Gigi 1 (total ${effectiveFirst.toFixed(1)}) kuat buat start nanjak bawa kargo ${tr.cargoWeightTons.toFixed(1)} ton, sementara cruise ${tr.cruiseSpeedKmh} km/h di gigi ${tr.gearCount} nyaman & hemat di ${formatIdNum(topCruiseRpm)} RPM.`,
        currentText: `${formatIdNum(topCruiseRpm)} RPM`,
        targetText: `${formatIdNum(minTopCruiseRpm)}–${formatIdNum(maxTopCruiseRpm)} RPM`,
      });
    }
  } else {
    // Cek loncatan RPM drop antar gigi untuk build performa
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
        title: `Jarak gigi ${worstDrop.gearFrom} → ${worstDrop.gearFrom + 1} kelewat jauh`,
        message: `Habis upshift dari gigi ${worstDrop.gearFrom} di ${formatIdNum(tr.shiftRpm)} RPM, jarum turun ke ${formatIdNum(worstDrop.landingRpm)} RPM (drop ${formatIdNum(worstDrop.delta)} RPM). Turbo bisa drop boost atau tenaga bolong; rapatin rasio gigi ${worstDrop.gearFrom}–${worstDrop.gearFrom + 1}.`,
        currentText: `Drop ${formatIdNum(worstDrop.delta)} RPM`,
        targetText: `< ${formatIdNum(Math.round(tr.shiftRpm * maxHealthyDeltaPct))} RPM`,
      });
    }
  }

  // Jika belum ada peringatan critical/warning sama sekali, beri pesan optimal!
  const hasIssues = advice.some((a) => a.severity !== 'optimal');
  if (!hasIssues) {
    advice.unshift({
      id: 'overall-optimal',
      severity: 'optimal',
      category: 'suspension',
      title: 'Setup mobil sudah mantap, siap gas!',
      message: `Semua angka utama untuk ${gText} (${setup.drivetrain.toUpperCase()}) sudah berada di rentang aman & optimal. Silakan uji di aspal BeamNG atau cek live telemetry biar makin presisi.`,
      currentText: 'Seimbang',
      targetText: 'Optimal',
    });
  }

  return advice.sort((a, b) => {
    const order = { critical: 0, warning: 1, optimal: 2 };
    return order[a.severity] - order[b.severity];
  });
}
