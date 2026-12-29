import {
  PartialTuningPatch,
  TuningState,
  VehicleSetup,
} from '../types/tuning';

export interface FeedbackChangePreview {
  label: string;
  fromText: string;
  toText: string;
}

export interface FeedbackRecommendation {
  id: string;
  query: string;
  matchedTopics: string[];
  reply: string;
  changes: FeedbackChangePreview[];
  patch?: PartialTuningPatch;
  suggestedTab?: 'suspension' | 'alignment' | 'engine' | 'transmission' | 'drag_lab';
  createdAt: number;
}

type FeedbackLang = 'en' | 'id';

export const QUICK_FEEDBACK_PROMPTS = [
  'Mobil terlalu limbung, mau lebih satset pas belok',
  'Ban gampang selip pas launch / start',
  'Suspensi kerasa keras banget & mental-mental',
  'Turbo lag parah, mau lebih responsif',
];

export function getQuickFeedbackPrompts(goal: VehicleSetup['goal'], lang: FeedbackLang = 'id'): string[] {
  if (lang === 'en') {
    switch (goal) {
      case 'track':
        return [
          'Too much body roll in corners',
          'Brakes lock up on late braking',
          'Rear steps out on corner exit',
        ];
      case 'rally':
        return [
          'Suspension feels harsh and bouncy',
          'Too low, bottoms out on rocks',
          'Rear feels loose on gravel',
        ];
      case 'drift':
        return [
          'Hard to kick the rear out',
          'Turbo lag feels slow',
          'Front lacks bite on transitions',
        ];
      case 'daily_cargo':
        return [
          'Struggles uphill with cargo',
          'Rear sags and sways when loaded',
          'RPM too high cruising on highway',
        ];
      case 'drag':
      default:
        return [
          'Wheelspin on launch',
          'Turbo lag feels slow',
          'Too much body roll in corners',
        ];
    }
  }
  switch (goal) {
    case 'track':
      return [
        'Mobil terlalu limbung, mau lebih satset pas belok',
        'Rem gampang ngunci pas late braking',
        'Pantat nyapu pas keluar tikungan cepat',
      ];
    case 'rally':
      return [
        'Suspensi kerasa keras banget & mental-mental',
        'Mobil terlalu ceper, sering mentok batu',
        'Pantat liar pas keluar tikungan tanah',
      ];
    case 'drift':
      return [
        'Pantat kurang bebas pas mau masuk drift',
        'Turbo lag parah, mau lebih responsif',
        'Depan kurang gigit pas belok / transisi',
      ];
    case 'daily_cargo':
      return [
        'Gigi 1 berat banget pas start nanjak bawa kargo',
        'Belakang ambles & limbung bawa muatan',
        'RPM tol terlalu tinggi & boros',
      ];
    case 'drag':
    default:
      return [
        'Ban gampang selip pas launch / start',
        'Turbo lag parah, mau lebih responsif',
        'Mobil terlalu limbung, mau lebih satset pas belok',
      ];
  }
}

function fmt(val: number, decimals = 0, lang: FeedbackLang = 'id'): string {
  return val.toLocaleString(lang === 'en' ? 'en-US' : 'id-ID', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

function roundTo(val: number, step: number): number {
  return Math.round(val / step) * step;
}

/**
 * Offline handling-feedback parser supporting both English and Bahasa Indonesia queries.
 */
export function analyzeUserFeedback(
  rawQuery: string,
  setup: VehicleSetup,
  tune: TuningState,
  lang: FeedbackLang = 'id'
): FeedbackRecommendation {
  const en = lang === 'en';
  const query = rawQuery.trim();
  const q = query.toLowerCase();
  const { suspension: sus, alignment: aln, engine: eng, transmission: tr } = tune;

  const isBoosted =
    setup.aspiration === 'turbo' ||
    setup.aspiration === 'supercharged' ||
    (setup.aspiration === 'diesel' && setup.dieselHasTurbo !== false);

  const nextSus: Partial<TuningState['suspension']> = {};
  const nextAln: Partial<TuningState['alignment']> = {};
  const nextEng: Partial<TuningState['engine']> = {};
  const nextTr: Partial<TuningState['transmission']> = {};
  const changes: FeedbackChangePreview[] = [];
  const matchedTopics: string[] = [];
  const replyParts: string[] = [];
  let suggestedTab: FeedbackRecommendation['suggestedTab'] = 'suspension';

  const setSus = (
    key: keyof TuningState['suspension'],
    val: number,
    label: string,
    unit: string,
    decimals = 0
  ) => {
    if (nextSus[key] !== undefined) return;
    if (Math.abs(val - sus[key]) < (decimals === 0 ? 1 : 0.004)) return;
    nextSus[key] = val;
    changes.push({
      label,
      fromText: `${fmt(sus[key], decimals, lang)} ${unit}`,
      toText: `${fmt(val, decimals, lang)} ${unit}`,
    });
  };

  const setAln = (
    key: keyof TuningState['alignment'],
    val: number,
    label: string,
    unit: string,
    decimals = 2
  ) => {
    if (nextAln[key] !== undefined) return;
    if (Math.abs(val - aln[key]) < 0.02) return;
    nextAln[key] = val;
    changes.push({
      label,
      fromText: `${fmt(aln[key], decimals, lang)}${unit}`,
      toText: `${fmt(val, decimals, lang)}${unit}`,
    });
  };

  const setEng = (
    key: 'targetAfr' | 'ignitionTimingDeg' | 'maxAntiLagPower' | 'decelExtraFuelPct' | 'decelSparkRetard' | 'afterfireInstantAmt' | 'boostCutBar',
    val: number,
    label: string,
    unit: string,
    decimals = 1
  ) => {
    if (nextEng[key] !== undefined) return;
    if (Math.abs(val - eng[key]) < 0.02) return;
    nextEng[key] = val;
    changes.push({
      label,
      fromText: `${fmt(eng[key], decimals, lang)}${unit}`,
      toText: `${fmt(val, decimals, lang)}${unit}`,
    });
  };

  // 1. BODY ROLL / LIMBUNG / SAGS
  if (/limbung|goyang|miring|ayun|ngelo?yor|body\s*roll|empuk|lemas|ambles|sway|sag|roll/.test(q)) {
    matchedTopics.push(
      en
        ? setup.goal === 'daily_cargo'
          ? 'Cargo Anti-Roll'
          : 'Anti-Roll'
        : setup.goal === 'daily_cargo'
          ? 'Topangan Kargo Anti-Limbung'
          : 'Anti-Limbung'
    );
    const sf = clamp(roundTo(sus.springFront * (setup.goal === 'daily_cargo' ? 1.12 : 1.18), 1000), 20000, 160000);
    const sr = clamp(roundTo(sus.springRear * (setup.goal === 'daily_cargo' ? 1.24 : 1.18), 1000), 20000, 180000);
    const bf = clamp(roundTo(sus.bumpFront * 1.16, 100), 2000, 16000);
    const rf = clamp(roundTo(sus.reboundFront * 1.18, 100), 3000, 22000);
    setSus('springFront', sf, en ? 'Front Springs' : 'Spring Depan', 'N/m');
    setSus('springRear', sr, en ? 'Rear Springs' : 'Spring Belakang', 'N/m');
    setSus('bumpFront', bf, en ? 'Front Bump' : 'Bump Depan', 'N/m/s');
    setSus('reboundFront', rf, en ? 'Front Rebound' : 'Rebound Depan', 'N/m/s');
    if (setup.goal === 'daily_cargo') {
      const hr = Number(clamp(sus.heightRear + 0.02, -0.05, 0.16).toFixed(3));
      setSus('heightRear', hr, en ? 'Rear Height' : 'Tinggi Belakang', 'm', 3);
      replyParts.push(
        en
          ? 'Stiffened the rear springs (+24%), raised rear height to fight sag under load, and added front damping to calm body sway.'
          : 'Spring belakang dikencangkan +24%, tinggi belakang dinaikkan sedikit supaya tidak ambles bawa beban, dan redaman depan ditambah agar bodi stabil.'
      );
    } else if (setup.goal === 'rally') {
      replyParts.push(
        en
          ? 'Firmly bumped springs and damping to trim roll while keeping enough ground clearance for rough surfaces.'
          : 'Spring dan redaman dinaikkan secukupnya untuk mengurangi limbung sambil menjaga ground clearance aman.'
      );
    } else {
      const hf = Number(clamp(sus.heightFront - 0.015, -0.08, 0.14).toFixed(3));
      setSus('heightFront', hf, en ? 'Front Height' : 'Tinggi Depan', 'm', 3);
      replyParts.push(
        en
          ? 'Stiffened springs ~18%, raised front bump and rebound to settle weight transfer, and lowered front height slightly.'
          : 'Spring depan-belakang dikencangkan ~18%, redaman bump/rebound dinaikkan, dan tinggi depan diturunkan sedikit.'
      );
    }
  }

  // 2. TURN-IN / UNDERSTEER
  const isTurnInComplaint =
    /sat\s*set|satset|belok|turn\s*in|understeer|nyelonong|lincah|agresif|responsif\s*setir|push(es)?\s*wide|sharper/.test(q) ||
    (/(nikung|tikung|corner)/.test(q) && !/keluar\s*tikung|exit|rear|pantat/.test(q));
  if (isTurnInComplaint) {
    matchedTopics.push(en ? 'Sharper Turn-In' : 'Belok Satset');
    const cf = Number(clamp(Math.min(aln.camberFront - 0.8, -1.6), -4.5, 0).toFixed(2));
    const tf = Number(clamp(aln.toeAdjustFront - 0.15, -0.8, 0.2).toFixed(2));
    const caster = Number(clamp(aln.upperCasterFront + 0.8, 0, 5.5).toFixed(2));
    const pf = Number(clamp(sus.tirePressureFront - 1.5, 16, 40).toFixed(1));
    setAln('camberFront', cf, en ? 'Front Camber' : 'Camber Depan', '%', 2);
    setAln('toeAdjustFront', tf, en ? 'Front Toe (Toe-Out)' : 'Toe Depan (Sedikit Toe-Out)', '%', 2);
    setAln('upperCasterFront', caster, en ? 'Front Caster' : 'Caster Depan', '%', 2);
    setSus('tirePressureFront', pf, en ? 'Front Tire Pressure' : 'Tekanan Ban Depan', 'PSI', 1);
    if (!matchedTopics.includes('Anti-Limbung') && !matchedTopics.includes('Anti-Roll')) {
      suggestedTab = 'alignment';
    }
    replyParts.push(
      en
        ? 'Added front negative camber, slight toe-out, extra caster for steering feel, and dropped front tire pressure for more bite on entry.'
        : 'Tambah camber negatif depan, sedikit toe-out, extra caster, dan turunkan sedikit PSI ban depan agar hidung lebih tajam masuk tikungan.'
    );
  }

  // 3. HARSH / BOUNCY / STIFF
  if (/keras|kaku|mental|loncat|mantul|sakit\s*pinggang|kasar|stiff|harsh|bounc/.test(q)) {
    matchedTopics.push(en ? 'Softer Ride' : 'Lebih Empuk');
    const sf = clamp(roundTo(sus.springFront * 0.82, 1000), 18000, 140000);
    const sr = clamp(roundTo(sus.springRear * 0.82, 1000), 18000, 140000);
    const bf = clamp(roundTo(sus.bumpFront * 0.84, 100), 1800, 14000);
    const br = clamp(roundTo(sus.bumpRear * 0.84, 100), 1800, 14000);
    setSus('springFront', sf, en ? 'Front Springs' : 'Spring Depan', 'N/m');
    setSus('springRear', sr, en ? 'Rear Springs' : 'Spring Belakang', 'N/m');
    setSus('bumpFront', bf, en ? 'Front Bump' : 'Bump Depan', 'N/m/s');
    setSus('bumpRear', br, en ? 'Rear Bump' : 'Bump Belakang', 'N/m/s');
    replyParts.push(
      en
        ? 'Softened springs and bump damping by ~16–18% so the tires stay planted over rough patches instead of skipping.'
        : 'Spring dan bump damping dilunakkan sekitar 16–18% supaya ban tetap menempel di jalan tidak rata.'
    );
  }

  // 4. OVERSTEER / REAR SNAPS
  if (/oversteer|pantat\s*(nyapu|buang|liar|geser)|ngepot|melintir|ekor|rear\s*(snaps?|steps?|loose|skips?)/.test(q)) {
    matchedTopics.push(en ? 'Rear Stability' : 'Stabilkan Belakang');
    const sr = clamp(roundTo(sus.springRear * 0.88, 1000), 18000, 140000);
    const trRear = Number(clamp(Math.max(aln.toeAdjustRear + 0.15, 0.2), -0.5, 0.6).toFixed(2));
    const pr = Number(clamp(sus.tirePressureRear - 2, 15, 45).toFixed(1));
    const rbRear = clamp(roundTo(sus.reboundRear * 1.12, 100), 3000, 22000);
    setSus('springRear', sr, en ? 'Rear Springs' : 'Spring Belakang', 'N/m');
    setSus('reboundRear', rbRear, en ? 'Rear Rebound' : 'Rebound Belakang', 'N/m/s');
    setAln('toeAdjustRear', trRear, en ? 'Rear Toe (Toe-In)' : 'Toe Belakang (Toe-In)', '%', 2);
    setSus('tirePressureRear', pr, en ? 'Rear Tire Pressure' : 'Tekanan Ban Belakang', 'PSI', 1);
    replyParts.push(
      en
        ? 'Softened rear springs, added rear toe-in (+0.20%), increased rear rebound, and lowered rear tire pressure to keep the tail settled.'
        : 'Spring belakang dilunakkan, ditambah sedikit toe-in belakang (+0.20%), rebound belakang dinaikkan, dan tekanan ban belakang diturunkan.'
    );
  }

  // 5. DRIFT SLIDE vs WHEELSPIN
  if (/kurang\s*(bebas|ngepot|slide|buang)|susah\s*(drift|nyamping)|hard\s*to\s*(kick|slide|drift)/.test(q)) {
    matchedTopics.push(en ? 'Easier Rear Slide' : 'Drift Rear Slide');
    setSus('tirePressureRear', Number(clamp(Math.max(sus.tirePressureRear + 5, 38), 28, 50).toFixed(1)), en ? 'Rear Tire Pressure' : 'Tekanan Ban Belakang', 'PSI', 1);
    setAln('camberRear', -0.3, en ? 'Rear Camber' : 'Camber Belakang', '%', 2);
    setAln('upperCasterFront', Number(clamp(Math.max(aln.upperCasterFront + 0.8, 4.0), 1, 5.8).toFixed(2)), en ? 'Front Caster' : 'Caster Depan', '%', 2);
    replyParts.push(
      en
        ? 'Raised rear tire pressure toward 38 PSI, stood rear camber closer to -0.3%, and added front caster for smooth self-steer.'
        : 'PSI ban belakang dinaikkan ke kisaran 38 PSI, camber belakang ditegakkan ke -0.3%, dan caster depan ditambah agar self-steer lancar.'
    );
  } else if (/selip|slip|spin|launch|start\s*(licin|lambat|berat)|wheelspin|60\s*ft/.test(q)) {
    matchedTopics.push(
      en
        ? setup.goal === 'drag'
          ? 'Launch Grip'
          : 'Driven Traction'
        : setup.goal === 'drag'
          ? 'Grip Launch'
          : 'Traksi Roda Penggerak'
    );
    if (setup.goal === 'drag') {
      if (setup.drivetrain === 'awd') {
        setSus('tirePressureFront', 23.5, en ? 'Front Tire Pressure' : 'Tekanan Ban Depan', 'PSI', 1);
        setSus('tirePressureRear', 20.5, en ? 'Rear Tire Pressure' : 'Tekanan Ban Belakang', 'PSI', 1);
      } else if (setup.drivetrain === '4wd') {
        setSus('tirePressureFront', 23.0, en ? 'Front Tire Pressure' : 'Tekanan Ban Depan', 'PSI', 1);
        setSus('tirePressureRear', 21.0, en ? 'Rear Tire Pressure' : 'Tekanan Ban Belakang', 'PSI', 1);
      } else if (setup.drivetrain === 'rwd') {
        setSus('tirePressureRear', 16.5, en ? 'Rear Tire Pressure' : 'Tekanan Ban Belakang', 'PSI', 1);
      } else {
        setSus('tirePressureFront', 18.5, en ? 'Front Tire Pressure' : 'Tekanan Ban Depan', 'PSI', 1);
      }
      setAln('camberFront', -0.2, en ? 'Front Camber' : 'Camber Depan', '%', 2);
      setAln('camberRear', -0.2, en ? 'Rear Camber' : 'Camber Belakang', '%', 2);
      setSus('reboundFront', clamp(roundTo(Math.min(sus.reboundFront, 5000), 100), 2500, 12000), en ? 'Front Rebound' : 'Rebound Depan', 'N/m/s');
      replyParts.push(
        en
          ? `Squared up camber near -0.2%, matched ${setup.drivetrain.toUpperCase()} drag tire pressures, and freed up front rebound for cleaner weight transfer off the line.`
          : `Camber diluruskan mendekati -0.2%, tekanan ban disesuaikan untuk ${setup.drivetrain.toUpperCase()}, dan rebound depan dibuka sedikit agar transfer bobot lancar.`
      );
    } else {
      const targetRearPsi = setup.goal === 'rally' ? 23.5 : 27.0;
      if (setup.drivetrain !== 'fwd') {
        setSus('tirePressureRear', Number(clamp(sus.tirePressureRear - 2.5, 21, targetRearPsi).toFixed(1)), en ? 'Rear Tire Pressure' : 'Tekanan Ban Belakang', 'PSI', 1);
      }
      if (setup.drivetrain !== 'rwd') {
        setSus('tirePressureFront', Number(clamp(sus.tirePressureFront - 2.0, 22, 28.5).toFixed(1)), en ? 'Front Tire Pressure' : 'Tekanan Ban Depan', 'PSI', 1);
      }
      if (isBoosted && eng.boostByGear.length > 0) {
        const tamed = eng.boostByGear.map((b, i) => (i === 0 ? Number(clamp(b * 0.82, 0.4, 3.2).toFixed(2)) : b));
        nextEng.boostByGear = tamed;
        changes.push({
          label: en ? '1st Gear Boost' : 'Boost Gigi 1 (Anti-Spin)',
          fromText: `${eng.boostByGear[0].toFixed(2)} Bar`,
          toText: `${tamed[0].toFixed(2)} Bar`,
        });
      }
      replyParts.push(
        en
          ? `Lowered driven tire pressure${isBoosted ? ' and trimmed 1st-gear boost' : ''} to reduce wheelspin without giving up cornering camber.`
          : `Tekanan ban penggerak diturunkan sedikit${isBoosted ? ' dan boost gigi 1 dijinakkan' : ''} agar traksi naik tanpa mengorbankan camber tikungan.`
      );
    }
  }

  // 6. LOW / BOTTOMS OUT
  if (/ceper|mentok|gesrot|nyangkut|batu|tanah|lubang|ground\s*clearance|pendek|bottom(s)?\s*out|too\s*low/.test(q)) {
    matchedTopics.push(en ? 'Raise Ride Height' : 'Naikkan Tinggi Mobil');
    const hf = Number(clamp(sus.heightFront + 0.035, -0.05, 0.16).toFixed(3));
    const hr = Number(clamp(sus.heightRear + 0.035, -0.05, 0.16).toFixed(3));
    setSus('heightFront', hf, en ? 'Front Height' : 'Tinggi Depan', 'm', 3);
    setSus('heightRear', hr, en ? 'Rear Height' : 'Tinggi Belakang', 'm', 3);
    replyParts.push(
      en
        ? 'Raised front and rear ride height by +0.035 m to add ground clearance and shock travel.'
        : 'Tinggi suspensi depan dan belakang dinaikkan +0.035 m untuk menambah ground clearance.'
    );
  }

  // 7. BRAKES
  if (/rem|ngerem|lock|ngunci|pakem|blong|brake/.test(q)) {
    matchedTopics.push(en ? 'Brake Tuning' : 'Setelan Rem');
    suggestedTab = 'alignment';
    if (/ngunci|lock|liar/.test(q)) {
      const bf = clamp(aln.brakeForcePct - 10, 70, 115);
      setAln('brakeForcePct', bf, 'Brake Force', '%', 0);
      setSus('reboundRear', clamp(roundTo(sus.reboundRear * 1.15, 100), 3000, 22000), en ? 'Rear Rebound' : 'Rebound Belakang', 'N/m/s');
      replyParts.push(
        en
          ? 'Dropped brake force slightly and added rear rebound damping to keep weight transfer calm under hard braking.'
          : 'Brake Force diturunkan sedikit dan rebound belakang dikencangkan supaya roda tidak gampang mengunci.'
      );
    } else {
      const bf = clamp(Math.min(aln.brakeForcePct + 8, 112), 80, 115);
      setAln('brakeForcePct', bf, 'Brake Force', '%', 0);
      replyParts.push(
        en
          ? `Raised Brake Force Multiplier to ${bf}% for stronger bite before lock-up.`
          : `Brake Force Multiplier dinaikkan ke ${bf}% agar rem lebih pakem tanpa cepat mengunci.`
      );
    }
  }

  // 8. TURBO LAG
  if (/lag|loyo|jambak|ngos|lemot|lambat\s*naik|boost|turbo|tenaga|spool/.test(q) && isBoosted) {
    matchedTopics.push(en ? 'Turbo Response' : 'Respon Turbo & Boost');
    suggestedTab = 'engine';
    const nextAl = Number(clamp(Math.max(eng.maxAntiLagPower, 0.58), 0, 0.9).toFixed(2));
    setEng('maxAntiLagPower', nextAl, 'Max Anti-lag Power', '', 2);
    const boosted = eng.boostByGear.map((b, i) =>
      i === 0 ? Number(clamp(b + 0.1, 0, 3.6).toFixed(2)) : Number(clamp(b + 0.18, 0, 3.6).toFixed(2))
    );
    const maxB = Math.max(...boosted);
    nextEng.boostByGear = boosted;
    nextEng.boostOverride = true;
    changes.push({
      label: en ? 'Peak Boost-by-Gear' : 'Boost-by-Gear (Puncak)',
      fromText: `${Math.max(...eng.boostByGear).toFixed(2)} Bar`,
      toText: `${maxB.toFixed(2)} Bar`,
    });
    if (maxB >= eng.boostCutBar - 0.25) {
      setEng('boostCutBar', Number((maxB + 0.35).toFixed(2)), 'Boost Cut Limit', ' Bar', 2);
    }
    replyParts.push(
      en
        ? 'Raised anti-lag to keep the turbo spooled, bumped boost-by-gear slightly, and pushed boost cut safely above peak target.'
        : 'Anti-lag dinaikkan agar spool turbo selalu siap, Boost-by-Gear ditambah sedikit, dan Boost Cut disesuaikan di atas puncak.'
    );
  }

  // 9. POPS & BANGS
  if (/letup|meletup|pop|bang|overrun|backfire|knalpot|api|flame/.test(q) && setup.aspiration !== 'ev') {
    matchedTopics.push('Pops & Bangs');
    suggestedTab = 'engine';
    setEng('decelExtraFuelPct', clamp(Math.max(eng.decelExtraFuelPct, 28), 0, 60), 'Decel Extra Fuel', '%', 0);
    setEng('decelSparkRetard', clamp(Math.min(eng.decelSparkRetard, -20), -40, 5), 'Decel Spark Retard', '°', 0);
    setEng('afterfireInstantAmt', clamp(Math.max(eng.afterfireInstantAmt, 60), 0, 100), 'Instant Afterfire', '%', 0);
    replyParts.push(
      en
        ? 'Increased overrun fuel, retarded decel spark further, and raised instant afterfire for sharper pops and bangs.'
        : 'Extra fuel overrun ditambah, spark retard dimundurkan, dan Instant Afterfire dinaikkan untuk letupan knalpot.'
    );
  }

  // 10. GEARING / UPHILL / HIGHWAY RPM
  if (/top\s*speed|mentok|napas|gigi\s*(pendek|panjang)|nanjak|tanjak|kargo|berat|hemat|boros|uphill|highway|rpm\s*too\s*high/.test(q)) {
    matchedTopics.push(en ? 'Gear Ratios' : 'Rasio Gigi');
    suggestedTab = 'transmission';
    if (/nanjak|tanjak|kargo|berat|gigi\s*panjang|uphill|cargo|struggle/.test(q)) {
      const nextFd = Number(clamp(tr.finalDrive + 0.3, 1.5, 7.2).toFixed(2));
      nextTr.finalDrive = nextFd;
      changes.push({
        label: en ? 'Final Drive (Shorter)' : 'Final Drive (Lebih Pendek)',
        fromText: tr.finalDrive.toFixed(2),
        toText: nextFd.toFixed(2),
      });
      replyParts.push(
        en
          ? 'Shortened the final drive slightly to add wheel torque for steep hills and heavy loads.'
          : 'Final Drive dipendekkan sedikit agar torsi roda lebih kuat di tanjakan dan beban berat.'
      );
    } else {
      const nextFd = Number(clamp(tr.finalDrive - 0.25, 1.5, 7.2).toFixed(2));
      nextTr.finalDrive = nextFd;
      changes.push({
        label: en ? 'Final Drive (Taller)' : 'Final Drive (Lebih Panjang)',
        fromText: tr.finalDrive.toFixed(2),
        toText: nextFd.toFixed(2),
      });
      replyParts.push(
        en
          ? 'Lengthened the final drive slightly to drop highway RPM and gain top-speed headroom.'
          : 'Final Drive dipanjangkan sedikit agar RPM tol lebih rendah dan napas gigi lebih panjang.'
      );
    }
  }

  const hasPatch =
    Object.keys(nextSus).length > 0 ||
    Object.keys(nextAln).length > 0 ||
    Object.keys(nextEng).length > 0 ||
    Object.keys(nextTr).length > 0;

  if (!hasPatch) {
    return {
      id: `fb-${Date.now()}`,
      query,
      matchedTopics: [],
      reply: en
        ? 'Try a specific symptom like "body roll in corners", "wheelspin on launch", "suspension too stiff", "rear steps out", "turbo lag", or "struggles uphill".'
        : 'Belum ada gejala spesifik yang terbaca. Coba tulis seperti: "limbung pas belok", "ban selip pas launch", "suspensi terlalu keras", "pantat nyapu", "turbo lag", atau "gigi kurang panjang".',
      changes: [],
      createdAt: Date.now(),
    };
  }

  const patch: PartialTuningPatch = {};
  if (Object.keys(nextSus).length > 0) patch.suspension = nextSus;
  if (Object.keys(nextAln).length > 0) patch.alignment = nextAln;
  if (Object.keys(nextEng).length > 0) patch.engine = nextEng;
  if (Object.keys(nextTr).length > 0) patch.transmission = nextTr;

  return {
    id: `fb-${Date.now()}`,
    query,
    matchedTopics,
    reply: replyParts.join(' '),
    changes,
    patch,
    suggestedTab,
    createdAt: Date.now(),
  };
}
