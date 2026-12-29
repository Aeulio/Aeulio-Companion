import { getGoalTargetBands } from '../data/presets';
import { BuildGoalType, TuningState, VehicleSetup } from '../types/tuning';
import { calcRpmAtSpeed } from './physics';

type BenchLang = 'en' | 'id';

export interface BuildMetricScore {
  id: string;
  label: string;
  score: number;
  valueText: string;
  targetText: string;
}

export interface GoalBuildEvaluation {
  goal: Exclude<BuildGoalType, 'drag'>;
  labTitle: string;
  tabLabel: string;
  subtitle: string;
  overallScore: number;
  metrics: BuildMetricScore[];
  highlights: string[];
  visualValue: number;
  visualUnit: string;
  visualLabel: string;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function bandScore(value: number, idealMin: number, idealMax: number, tolerance: number): number {
  if (value >= idealMin && value <= idealMax) return 100;
  const dist = value < idealMin ? idealMin - value : value - idealMax;
  const pct = 100 - (dist / Math.max(0.001, tolerance)) * 100;
  return Math.round(clamp(pct, 20, 99));
}

export function getGoalLabTabLabel(goal: BuildGoalType): string {
  switch (goal) {
    case 'drag':
      return 'Drag Lab';
    case 'track':
      return 'Track Lab';
    case 'drift':
      return 'Drift Lab';
    case 'rally':
      return 'Rally Lab';
    case 'daily_cargo':
      return 'Hauling Lab';
  }
}

export function evaluateGoalBuild(
  setup: VehicleSetup,
  tune: TuningState,
  lang: BenchLang = 'id'
): GoalBuildEvaluation {
  const en = lang === 'en';
  const goal: Exclude<BuildGoalType, 'drag'> =
    setup.goal === 'drag' ? 'track' : setup.goal;
  const bands = getGoalTargetBands(goal, setup.drivetrain);
  const { suspension: sus, alignment: aln, engine: eng, transmission: tr } = tune;
  const highlights: string[] = [];

  if (goal === 'track') {
    const cornerGrip = Math.round(
      bandScore(aln.camberFront, bands.camberFront.idealMin, bands.camberFront.idealMax, 2.2) * 0.55 +
        bandScore(sus.tirePressureFront, bands.tirePressureFront.idealMin, bands.tirePressureFront.idealMax, 10) * 0.45
    );
    const rollControl = Math.round(
      bandScore(sus.springFront, bands.springFront.idealMin, bands.springFront.idealMax, 45000) * 0.4 +
        bandScore(sus.springRear, bands.springRear.idealMin, bands.springRear.idealMax, 45000) * 0.35 +
        bandScore(sus.heightFront, bands.heightFront.idealMin, bands.heightFront.idealMax, 0.08) * 0.25
    );
    const brakeStability = Math.round(
      bandScore(aln.brakeForcePct, bands.brakeForcePct.idealMin, bands.brakeForcePct.idealMax, 28) * 0.6 +
        bandScore(aln.toeAdjustRear, bands.toeAdjustRear.idealMin, bands.toeAdjustRear.idealMax, 0.6) * 0.4
    );

    const drops = tr.gearRatios.slice(0, -1).map((r, i) => {
      const next = tr.gearRatios[i + 1];
      return (tr.shiftRpm - tr.shiftRpm * (next / Math.max(0.1, r))) / Math.max(1000, tr.shiftRpm);
    });
    const worstDrop = drops.length > 0 ? Math.max(...drops) : 0.25;
    const gearScore = Math.round(clamp(100 - Math.max(0, worstDrop - 0.28) * 240, 35, 100));

    const overall = Math.round((cornerGrip + rollControl + brakeStability + gearScore) / 4);
    const estLateralG = Number((0.88 + (overall / 100) * 0.46).toFixed(2));

    if (aln.camberFront > -1.4) {
      highlights.push(
        en
          ? 'Front camber is mild. Go between -2.0% and -3.0% for stronger mid-corner bite.'
          : 'Camber depan masih agak tegak. Tambah negatif ke -2.0% s/d -3.0% agar grip tikungan naik.'
      );
    } else {
      highlights.push(
        en
          ? `Front camber (${aln.camberFront.toFixed(2)}%) keeps the outer tire shoulder planted at the apex.`
          : `Camber depan ${aln.camberFront.toFixed(2)}% mantap menahan bahu ban di apex tikungan.`
      );
    }
    if (sus.heightFront > 0.01) {
      highlights.push(
        en
          ? 'Front ride height is tall. Lower toward -0.035 m to reduce body roll.'
          : 'Ride height depan masih tinggi. Turunkan ke kisaran -0.035 m untuk memangkas body roll.'
      );
    } else {
      highlights.push(
        en
          ? `Low front ride height (${sus.heightFront.toFixed(3)} m) sharpens side-to-side transitions.`
          : `Center of gravity rendah (${sus.heightFront.toFixed(3)} m) membantu transisi kiri-kanan lebih presisi.`
      );
    }
    if (brakeStability >= 85) {
      highlights.push(
        en
          ? `Brake force (${aln.brakeForcePct}%) and rear toe stay composed under late braking.`
          : `Setelan rem (${aln.brakeForcePct}%) dan toe belakang stabil untuk late braking.`
      );
    } else {
      highlights.push(
        en
          ? 'Check brake force or add slight rear toe-in so the tail tracks straight under braking.'
          : 'Cek ulang Brake Force atau tambah sedikit toe-in belakang biar pantat anteng saat ngerem.'
      );
    }

    return {
      goal,
      labTitle: en ? 'Track & Circuit Lab' : 'Track / Circuit Lab',
      tabLabel: 'Track Lab',
      subtitle: en
        ? 'Checks cornering grip, roll control, braking stability, and shift RPM spacing.'
        : 'Evaluasi grip tikungan, anti-roll, stabilitas pengereman, dan rapatnya rasio gigi.',
      overallScore: overall,
      metrics: [
        { id: 'grip', label: en ? 'Corner Grip' : 'Grip Tikungan', score: cornerGrip, valueText: `${aln.camberFront.toFixed(2)}% / ${sus.tirePressureFront.toFixed(1)} PSI`, targetText: `${bands.camberFront.idealMin}..${bands.camberFront.idealMax}%` },
        { id: 'roll', label: en ? 'Roll Control' : 'Kontrol Body Roll', score: rollControl, valueText: `${Math.round(sus.springFront / 1000)}k / ${sus.heightFront.toFixed(3)} m`, targetText: '78–105k N/m' },
        { id: 'brake', label: en ? 'Brake Stability' : 'Stabilitas Rem', score: brakeStability, valueText: `${aln.brakeForcePct}%`, targetText: '96–108%' },
        { id: 'gear', label: en ? 'Ratio Spacing' : 'Kepadatan Rasio', score: gearScore, valueText: `${en ? 'Max drop' : 'Drop maks'} ${Math.round(worstDrop * 100)}%`, targetText: '≤ 28% drop' },
      ],
      highlights,
      visualValue: estLateralG,
      visualUnit: 'G',
      visualLabel: en ? 'Est. lateral grip' : 'Estimasi grip lateral',
    };
  }

  if (goal === 'drift') {
    const frontBite = Math.round(
      bandScore(aln.camberFront, bands.camberFront.idealMin, bands.camberFront.idealMax, 2.5) * 0.5 +
        bandScore(aln.upperCasterFront, bands.casterFront.idealMin, bands.casterFront.idealMax, 2.8) * 0.5
    );
    const rearSlide = Math.round(
      bandScore(sus.tirePressureRear, bands.tirePressureRear.idealMin, bands.tirePressureRear.idealMax, 14) * 0.55 +
        bandScore(aln.camberRear, bands.camberRear.idealMin, bands.camberRear.idealMax, 2.5) * 0.45
    );
    const angleControl = Math.round(
      bandScore(sus.springFront, bands.springFront.idealMin, bands.springFront.idealMax, 45000) * 0.45 +
        bandScore(sus.springRear, bands.springRear.idealMin, bands.springRear.idealMax, 38000) * 0.35 +
        bandScore(aln.toeAdjustFront, bands.toeAdjustFront.idealMin, bands.toeAdjustFront.idealMax, 0.7) * 0.2
    );
    const spoolScore =
      setup.aspiration === 'ev'
        ? 96
        : setup.aspiration === 'turbo'
          ? Math.round(clamp(55 + eng.maxAntiLagPower * 55 + (eng.decelExtraFuelPct >= 15 ? 10 : 0), 40, 100))
          : 90;
    const overall = Math.round((frontBite + rearSlide + angleControl + spoolScore) / 4);
    const estAngle = Math.round(28 + (overall / 100) * 26);

    if (sus.tirePressureRear < 30) {
      highlights.push(
        en
          ? `Rear tire pressure (${sus.tirePressureRear.toFixed(1)} PSI) is low for drifting. Raise to 34–44 PSI to break traction cleanly.`
          : `PSI ban belakang (${sus.tirePressureRear.toFixed(1)}) agak rendah. Naikkan ke 34–44 PSI agar belakang lebih mudah lepas.`
      );
    } else {
      highlights.push(
        en
          ? `Rear pressure (${sus.tirePressureRear.toFixed(1)} PSI) keeps predictable wheelspin without gripping up mid-corner.`
          : `Tekanan ban belakang ${sus.tirePressureRear.toFixed(1)} PSI pas menjaga putaran roda saat drift.`
      );
    }
    if (aln.upperCasterFront >= 3) {
      highlights.push(
        en
          ? `Front caster (${aln.upperCasterFront.toFixed(2)}%) gives strong self-steer during transitions.`
          : `Caster depan ${aln.upperCasterFront.toFixed(2)}% kuat membantu setir self-steer.`
      );
    } else {
      highlights.push(
        en
          ? 'Front caster is mild. Raise to 3.0–5.5% for smoother counter-steer.'
          : 'Caster depan masih rendah. Naikkan ke 3.0–5.5% agar counter-steer natural.'
      );
    }
    highlights.push(
      setup.drivetrain === 'rwd'
        ? en
          ? 'RWD layout is ready for long drift angles and smooth transitions.'
          : 'Platform RWD siap jaga sudut panjang dan transisi halus.'
        : en
          ? `${setup.drivetrain.toUpperCase()} needs more aggressive power or angle than RWD to hold drifts.`
          : `Catatan: mobil ${setup.drivetrain.toUpperCase()} butuh tenaga atau sudut lebih agresif dibanding RWD.`
    );

    return {
      goal,
      labTitle: 'Drift Lab',
      tabLabel: 'Drift Lab',
      subtitle: en
        ? 'Focuses on front bite, predictable rear slide, transition balance, and turbo spool.'
        : 'Fokus gigitan depan saat counter-steer, kebebasan ban belakang, transisi, dan respon spool.',
      overallScore: overall,
      metrics: [
        { id: 'front', label: en ? 'Front Bite' : 'Gigitan Depan', score: frontBite, valueText: `Camber ${aln.camberFront.toFixed(1)}% · Caster ${aln.upperCasterFront.toFixed(1)}%`, targetText: '-4.2..-2.6%' },
        { id: 'rear', label: en ? 'Rear Slide' : 'Slide Ban Belakang', score: rearSlide, valueText: `${sus.tirePressureRear.toFixed(1)} PSI`, targetText: '34–44 PSI' },
        { id: 'angle', label: en ? 'Transition Stability' : 'Stabilitas Transisi', score: angleControl, valueText: `Toe F ${aln.toeAdjustFront.toFixed(2)}%`, targetText: '-0.50..-0.15%' },
        { id: 'spool', label: en ? 'Spool / Response' : 'Respon Tenaga', score: spoolScore, valueText: setup.aspiration === 'turbo' ? `Anti-lag ${Math.round(eng.maxAntiLagPower * 100)}%` : setup.aspiration.toUpperCase(), targetText: en ? 'Instant' : 'Spontan' },
      ],
      highlights,
      visualValue: estAngle,
      visualUnit: '°',
      visualLabel: en ? 'Comfortable drift angle' : 'Target sudut drift nyaman',
    };
  }

  if (goal === 'rally') {
    const clearance = Math.round(
      bandScore(sus.heightFront, bands.heightFront.idealMin, bands.heightFront.idealMax, 0.08) * 0.5 +
        bandScore(sus.heightRear, bands.heightRear.idealMin, bands.heightRear.idealMax, 0.08) * 0.5
    );
    const absorption = Math.round(
      bandScore(sus.springFront, bands.springFront.idealMin, bands.springFront.idealMax, 35000) * 0.4 +
        bandScore(sus.springRear, bands.springRear.idealMin, bands.springRear.idealMax, 35000) * 0.35 +
        bandScore(sus.bumpFront, bands.bumpFront.idealMin, bands.bumpFront.idealMax, 4500) * 0.25
    );
    const gravelGrip = Math.round(
      bandScore(sus.tirePressureFront, bands.tirePressureFront.idealMin, bands.tirePressureFront.idealMax, 12) * 0.5 +
        bandScore(sus.tirePressureRear, bands.tirePressureRear.idealMin, bands.tirePressureRear.idealMax, 12) * 0.5
    );
    const brakeControl = bandScore(aln.brakeForcePct, bands.brakeForcePct.idealMin, bands.brakeForcePct.idealMax, 24);
    const overall = Math.round((clearance + absorption + gravelGrip + brakeControl) / 4);
    const clearanceMm = Math.round((sus.heightFront + sus.heightRear) * 500 + 165);

    if (sus.springFront > 56000) {
      highlights.push(
        en
          ? `Front springs (${Math.round(sus.springFront / 1000)}k N/m) are stiff for gravel. Soften to 42–48k N/m.`
          : `Spring depan ${Math.round(sus.springFront / 1000)}k N/m kelewat keras untuk gravel. Empukkan ke 42–48k N/m.`
      );
    } else {
      highlights.push(
        en
          ? 'Spring rates stay compliant over ruts and bumpy gravel.'
          : 'Kekerasan spring rally cukup lentur melibas lubang dan jalan tanah.'
      );
    }
    if (sus.heightFront < 0.02) {
      highlights.push(
        en
          ? 'Front ride height risks hitting rocks. Raise to +0.030 to +0.090 m.'
          : 'Tinggi suspensi depan rawan nyangkut batu. Naikkan ke +0.030 sampai +0.090 m.'
      );
    } else {
      highlights.push(
        en
          ? `Extra +${Math.round(sus.heightFront * 1000)} mm front height adds jump landing travel.`
          : `Clearance tambahan +${Math.round(sus.heightFront * 1000)} mm memberi ruang travel ekstra buat loncatan.`
      );
    }
    if (aln.brakeForcePct > 105) {
      highlights.push(
        en
          ? 'Brake force is high for loose gravel and may lock up before turn-in.'
          : 'Brake force agak tinggi untuk tanah/kerikil, rawan mengunci sebelum tikungan.'
      );
    } else {
      highlights.push(
        en
          ? `Brake force (${aln.brakeForcePct}%) modulates cleanly on loose surfaces.`
          : `Brake force ${aln.brakeForcePct}% pas untuk pengereman halus di permukaan lepas.`
      );
    }

    return {
      goal,
      labTitle: en ? 'Rally & Off-Road Lab' : 'Rally / Off-Road Lab',
      tabLabel: 'Rally Lab',
      subtitle: en
        ? 'Checks ground clearance, bump absorption, loose-surface tire grip, and braking modulation.'
        : 'Cek ground clearance, kelembutan redaman loncatan, traksi gravel, dan kontrol rem non-aspal.',
      overallScore: overall,
      metrics: [
        { id: 'clear', label: 'Ground Clearance', score: clearance, valueText: `${sus.heightFront >= 0 ? '+' : ''}${sus.heightFront.toFixed(3)} m`, targetText: '+0.03..+0.09 m' },
        { id: 'absorb', label: en ? 'Bump Absorption' : 'Serap Gundukan', score: absorption, valueText: `${Math.round(sus.springFront / 1000)}k N/m`, targetText: '42–48k N/m' },
        { id: 'gravel', label: en ? 'Gravel Traction' : 'Traksi Gravel', score: gravelGrip, valueText: `${sus.tirePressureFront.toFixed(1)} / ${sus.tirePressureRear.toFixed(1)} PSI`, targetText: '22–27 PSI' },
        { id: 'brake', label: en ? 'Loose Braking' : 'Kontrol Rem', score: brakeControl, valueText: `${aln.brakeForcePct}%`, targetText: '88–100%' },
      ],
      highlights,
      visualValue: clearanceMm,
      visualUnit: 'mm',
      visualLabel: en ? 'Est. ground clearance' : 'Estimasi ground clearance',
    };
  }

  // daily_cargo
  const isDiesel = setup.aspiration === 'diesel';
  const isHeavy = isDiesel || tr.type === 'heavy_truck' || tr.cargoWeightTons >= 6;
  const firstRatio = tr.gearRatios[0] ?? 1;
  const effectiveFirst = firstRatio * tr.finalDrive;
  const minEffFirst = isHeavy ? 32 : 14.5;
  const topRatio = tr.gearRatios[tr.gearRatios.length - 1] ?? 0.8;
  const cruiseRpm = Math.round(
    calcRpmAtSpeed(tr.cruiseSpeedKmh, tr.tireCircumferenceM, topRatio, tr.finalDrive)
  );
  const minCruise = isDiesel ? 1150 : 1850;
  const maxCruise = isDiesel ? 1850 : 2850;

  const hillScore =
    effectiveFirst >= minEffFirst
      ? Math.round(clamp(85 + Math.min(15, (effectiveFirst - minEffFirst) * 1.4), 85, 100))
      : Math.round(clamp((effectiveFirst / minEffFirst) * 85, 25, 84));
  const cruiseScore = bandScore(cruiseRpm, minCruise, maxCruise, 800);
  const rearSupport = Math.round(
    bandScore(sus.springRear, bands.springRear.idealMin, bands.springRear.idealMax, 45000) * 0.55 +
      bandScore(sus.tirePressureRear, bands.tirePressureRear.idealMin, bands.tirePressureRear.idealMax, 18) * 0.45
  );
  const brakeSafety = bandScore(aln.brakeForcePct, bands.brakeForcePct.idealMin, bands.brakeForcePct.idealMax, 28);
  const overall = Math.round((hillScore + cruiseScore + rearSupport + brakeSafety) / 4);
  const maxGradePct = Math.round(clamp((effectiveFirst / (isHeavy ? 38 : 16)) * 14, 5, 24));

  if (effectiveFirst < minEffFirst) {
    highlights.push(
      en
        ? `1st gear (total ${effectiveFirst.toFixed(1)}) is tall for pulling ${tr.cargoWeightTons.toFixed(1)} tons uphill. Shorten the ratio.`
        : `Gigi 1 (total ${effectiveFirst.toFixed(1)}) agak berat bawa ${tr.cargoWeightTons.toFixed(1)} ton di tanjakan. Pendekkan rasio.`
    );
  } else {
    highlights.push(
      en
        ? `1st gear reduction (total ${effectiveFirst.toFixed(1)}) pulls ${tr.cargoWeightTons.toFixed(1)} tons comfortably up grades.`
        : `Torsi gigi 1 (total ${effectiveFirst.toFixed(1)}) mantap mengangkat muatan ${tr.cargoWeightTons.toFixed(1)} ton di tanjakan.`
    );
  }
  if (cruiseRpm > maxCruise) {
    highlights.push(
      en
        ? `Cruise RPM at ${tr.cruiseSpeedKmh} km/h (${cruiseRpm} RPM) runs high. Lengthen top gear.`
        : `RPM cruise di ${tr.cruiseSpeedKmh} km/h (${cruiseRpm} RPM) agak tinggi. Panjangkan gigi tertinggi.`
    );
  } else if (cruiseRpm < minCruise) {
    highlights.push(
      en
        ? `Cruise RPM (${cruiseRpm} RPM) is low and may lug when passing with cargo.`
        : `RPM cruise terlalu rendah (${cruiseRpm} RPM), rawan berat saat menyalip bawa beban.`
    );
  } else {
    highlights.push(
      en
        ? `Cruising at ${tr.cruiseSpeedKmh} km/h sits comfortably at ${cruiseRpm} RPM.`
        : `Cruise ${tr.cruiseSpeedKmh} km/h nyaman dan hemat di ${cruiseRpm} RPM.`
    );
  }
  if (rearSupport < 75) {
    highlights.push(
      en
        ? 'Add rear spring rate and tire pressure to stop sagging under full load.'
        : 'Per dan tekanan ban belakang perlu ditambah agar tidak ambles saat muatan penuh.'
    );
  } else {
    highlights.push(
      en
        ? `Rear springs (${Math.round(sus.springRear / 1000)}k N/m) support cargo without excessive sway.`
        : `Topangan spring belakang (${Math.round(sus.springRear / 1000)}k N/m) siap menahan beban.`
    );
  }

  return {
    goal: 'daily_cargo',
    labTitle: en ? 'Daily & Cargo Hauling Lab' : 'Daily & Hauling Kargo Lab',
    tabLabel: 'Hauling Lab',
    subtitle: en
      ? 'Evaluates hill-start torque, highway cruise RPM, rear load support, and braking safety.'
      : 'Evaluasi kekuatan start di tanjakan, efisiensi cruise tol, topangan kargo, dan rem aman.',
    overallScore: overall,
    metrics: [
      { id: 'hill', label: en ? 'Hill-Start Torque (G1)' : 'Torsi Tanjakan (G1)', score: hillScore, valueText: `Total ${effectiveFirst.toFixed(1)}`, targetText: `≥ ${minEffFirst.toFixed(1)}` },
      { id: 'cruise', label: en ? 'Cruise Efficiency' : 'Efisiensi Cruise', score: cruiseScore, valueText: `${cruiseRpm} RPM`, targetText: `${minCruise}–${maxCruise} RPM` },
      { id: 'support', label: en ? 'Cargo Support' : 'Topangan Kargo', score: rearSupport, valueText: `${Math.round(sus.springRear / 1000)}k · ${sus.tirePressureRear.toFixed(0)} PSI`, targetText: `${Math.round(bands.springRear.idealMin / 1000)}–${Math.round(bands.springRear.idealMax / 1000)}k` },
      { id: 'brake', label: en ? 'Loaded Braking' : 'Rem Beban Berat', score: brakeSafety, valueText: `${aln.brakeForcePct}%`, targetText: '95–108%' },
    ],
    highlights,
    visualValue: maxGradePct,
    visualUnit: '%',
    visualLabel: en ? 'Est. max climb grade' : 'Estimasi kuat tanjakan',
  };
}
